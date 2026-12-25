import { randomUUID } from 'node:crypto';
import type { Model3DTask } from '@prisma/client';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { allocateTaskCredits, settleTaskCredits } from '@/lib/credits/policy';
import { CustomerApiError, requestId, recheckApiContext, type ApiContext, type ApiTx } from '@/lib/customer-api/auth';
import { assertSingleModelDelivery, estimatedTripoCredits, model3dHash, normalizeModel3DInput, QUEUE_TIMEOUT_MS, sitePoints, type Model3DInput, type Model3DCostEvidence } from './contract';
import { runnerState, freshState, requestReadiness, waitForReadiness, model3dSettings } from './settings';
import { model3dSchemaReady } from './schema';

export async function inputAssets(tx: ApiTx, userId: string, ids: string[]) {
  const aliases = await tx.apiAsset.findMany({ where: { id: { in: ids }, active: true, customer: { user_id: userId } }, select: { id: true, asset_id: true } });
  const sourceIds = ids.map(id => aliases.find(alias => alias.id === id)?.asset_id || id);
  const rows = await tx.asset.findMany({ where: { id: { in: sourceIds }, owner_id: userId, type: 'image', status: 'active' },
    select: { id: true, hash: true, original_url: true, mime_type: true } });
  if (new Set(sourceIds).size !== rows.length || rows.some(a => !a.hash || !a.original_url)) throw new CustomerApiError('ASSET_UNAVAILABLE', '输入图片不可用或不属于本人。', 403);
  return ids.map((id, index) => ({ ...rows.find(row => row.id === sourceIds[index])!, id, sourceId: sourceIds[index] }));
}
export async function quoteModel3D(context: ApiContext, raw: Record<string, unknown>) {
  const input = normalizeModel3DInput(raw);
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    await recheckApiContext(tx, context, 'model3d:write');
    const assets = await inputAssets(tx, context.user.id, input.assetIds);
    const settings = await model3dSettings(tx);
    if (!settings.pointsPerCredit) throw new CustomerApiError('PRICING_REQUIRED', '3D 换算率尚未保存。', 503);
    if (process.env.MODEL3D_DRY_RUN_ONLY !== '0' && !input.dryRun) throw new CustomerApiError('DRY_RUN_REQUIRED', '当前服务只接受演练任务。', 403);
    const estimate = estimatedTripoCredits(input), points = sitePoints(estimate, settings.pointsPerCredit);
    const frozen = sitePoints(input.maxTripoCredits, settings.pointsPerCredit);
    const quote = await tx.apiQuote.create({ data: {
      customer_id: context.customer.id, product: 'model3d', input_json: JSON.stringify(input), input_hash: model3dHash(input),
      asset_versions_json: JSON.stringify(assets), pricing_json: JSON.stringify(settings), customer_revision: context.customer.revision,
      rate_id: 'tripo', rate_revision: settings.revision, points, max_cost_points: frozen, expires_at: new Date(Date.now() + 10 * 60_000),
    } });
    return { quoteId: quote.id, estimatedTripoCredits: estimate, maxTripoCredits: input.maxTripoCredits,
      points, frozenPoints: frozen, pointsPerCredit: settings.pointsPerCredit, expiresAt: quote.expires_at, dryRun: input.dryRun };
  }));
}
export function model3dTaskView(task: Model3DTask) {
  const stage = task.status === 'generating' && task.stage === 'uploading' ? 'uploading' : task.status;
  const hasProviderTask = !!task.tripo_task_id;
  const reviewCode = task.review_required && hasProviderTask && task.error_code === 'SUBMISSION_UNCONFIRMED'
    ? 'RESULT_UNCONFIRMED' : task.error_code;
  const staged = task.review_required && reviewCode === 'COST_UNVERIFIED' && !!task.completion_hash;
  const message = reviewCode !== task.error_code ? '已取得上游任务号，原单结果或费用待核对。' : task.error_message;
  return { id: task.id, taskId: task.id, requestId: task.request_id, status: task.status, stage, source: 'api', dryRun: task.dry_run,
    hasProviderTask, delivery: task.status === 'succeeded' && !task.dry_run ? 'available' : staged ? 'held' : 'unavailable',
    reviewRequired: task.review_required, estimatedTripoCredits: task.estimated_credits, maxTripoCredits: task.max_tripo_credits,
    reservedPoints: task.frozen_cost, chargedPoints: task.actual_cost, refundedPoints: task.refund_amount,
    tripoCredits: task.tripo_credits, error: reviewCode ? { code: reviewCode, message } : null,
    createdAt: task.created_at, completedAt: task.completed_at,
    downloadUrl: task.status === 'succeeded' && !task.dry_run ? `/api/v1/3d/tasks/${task.id}/files/glb` : null };
}
export async function ownModel3DTask(context: ApiContext, id: string, byRequest = false) {
  const task = await prisma.model3DTask.findFirst({ where: { user_id: context.user.id, [byRequest ? 'request_id' : 'id']: id } });
  if (!task) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  return task;
}
export async function createModel3DTask(context: ApiContext, raw: Record<string, unknown>, idempotency: unknown) {
  const original = requestId(idempotency);
  if (Object.keys(raw).some(k => k !== 'quoteId') || typeof raw.quoteId !== 'string') throw new CustomerApiError('QUOTE_REQUIRED', '请提供 quoteId。');
  const admission = (probe?: string) => retrySqliteBusy(() => prisma.$transaction(async tx => {
    const fresh = await recheckApiContext(tx, context, 'model3d:write');
    const prior = await tx.model3DTask.findUnique({ where: { user_id_request_id: { user_id: fresh.user.id, request_id: original } } });
    if (prior) {
      if (prior.quote_id !== raw.quoteId) throw new CustomerApiError('IDEMPOTENCY_CONFLICT', '原请求号已经用于另一个报价。', 409);
      return model3dTaskView(prior);
    }
    const state = await runnerState(tx);
    const proof = state?.probes?.find(item => item.id === probe);
    if (!freshState(state) || (probe && (!proof?.confirmed || proof.until <= Date.now()))) {
      throw new CustomerApiError('MODEL3D_RUNNER_UNAVAILABLE', '3D 暂停接单，本次未创建任务或预留积分，请稍后重试。', 503);
    }
    const quote = await tx.apiQuote.findFirst({ where: { id: raw.quoteId as string, customer_id: fresh.customer.id, product: 'model3d' } });
    if (!quote || quote.expires_at.getTime() <= Date.now()) throw new CustomerApiError('QUOTE_EXPIRED', '报价已过期，请重新报价。', 409);
    if (await tx.model3DTask.findUnique({ where: { quote_id: quote.id } })) throw new CustomerApiError('QUOTE_USED', '此报价已用于原任务。', 409);
    const settings = await model3dSettings(tx);
    if (settings.revision !== quote.rate_revision) throw new CustomerApiError('PRICING_CHANGED', '价格已变化，请重新报价。', 409);
    const input = JSON.parse(quote.input_json) as Model3DInput;
    assertSingleModelDelivery(input);
    if (process.env.MODEL3D_DRY_RUN_ONLY !== '0' && !input.dryRun) throw new CustomerApiError('DRY_RUN_REQUIRED', '当前服务只接受演练任务。', 403);
    const assets = await inputAssets(tx, fresh.user.id, input.assetIds);
    if (JSON.stringify(assets) !== quote.asset_versions_json) throw new CustomerApiError('ASSET_CHANGED', '输入图片已变化，请重新报价。', 409);
    const now = new Date(), day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now);
    const start = new Date(`${day}T00:00:00+08:00`), end = new Date(start.getTime() + 86_400_000);
    const usage = await tx.model3DTask.findMany({ where: { user_id: fresh.user.id, created_at: { gte: start, lt: end } },
      select: { settled_at: true, tripo_credits: true, max_tripo_credits: true, dry_run: true } });
    const used = usage.reduce((sum, row) => sum + (row.settled_at ? row.tripo_credits ?? 0 : row.max_tripo_credits), 0);
    const limit = settings.memberDailyCredits[fresh.user.id] ?? settings.dailyCredits;
    if (used + input.maxTripoCredits > limit) throw new CustomerApiError('DAILY_LIMIT', '已达到本人每日 Tripo 积分上限。', 429);
    const id = randomUUID();
    const owner = await tx.user.findUniqueOrThrow({ where: { id: fresh.user.id } });
    if (state?.started && !probe) {
      const challenge = randomUUID();
      await requestReadiness(tx, state, challenge);
      return { challenge };
    }
    const allocation = await allocateTaskCredits(tx, owner, quote.max_cost_points, id);
    const task = await tx.model3DTask.create({ data: { id, user_id: owner.id, key_id: fresh.key.id, request_id: original,
      quote_id: quote.id, input_hash: quote.input_hash, input_json: quote.input_json, asset_versions_json: quote.asset_versions_json,
      dry_run: input.dryRun, max_tripo_credits: input.maxTripoCredits, points_per_credit: JSON.parse(quote.pricing_json).pointsPerCredit,
      estimated_credits: estimatedTripoCredits(input), frozen_cost: quote.max_cost_points, freeze_snapshot: allocation.snapshot } });
    await tx.creditLedger.create({ data: { user_id: owner.id, type: 'task_freeze', amount: -quote.max_cost_points,
      balance_before: allocation.balance_before, balance_after: allocation.balance_after, frozen_before: allocation.frozen_before,
      frozen_after: allocation.frozen_after, related_task_id: id, reason: '3D API 任务预留积分', metadata_json: JSON.stringify({ product: 'model3d', dryRun: input.dryRun }) } });
    return model3dTaskView(task);
  }));
  const first = await admission();
  if (!('challenge' in first)) return first;
  // Never wait on the runner while holding SQLite's write lock. Recheck the original id first.
  await waitForReadiness(first.challenge);
  const result = await admission(first.challenge);
  if ('challenge' in result) throw new Error('Duplicate runner challenge');
  return result;
}
/** Called only while holding the task's write transaction; settled_at makes callback replay a no-op. */
export async function settleModel3DTask(tx: ApiTx, task: Model3DTask, status: string, credits: number, actual: number, costEvidence: Model3DCostEvidence | null = null) {
  if (task.settled_at) return task;
  const result = await settleTaskCredits(tx, { taskId: task.id, userId: task.user_id, terminalStatus: status,
    frozenAmount: task.frozen_cost, freezeSnapshot: task.freeze_snapshot, actualCost: actual });
  await tx.creditLedger.create({ data: { user_id: task.user_id, type: status === 'succeeded' ? 'task_success_deduct' : 'task_failed_refund',
    amount: status === 'succeeded' ? -result.actualCost : result.refundedAmount,
    balance_before: result.balanceBefore, balance_after: result.balanceAfter,
    frozen_before: result.frozenBefore, frozen_after: result.frozenAfter, related_task_id: task.id,
    reason: status === 'succeeded' ? '3D API 按实际积分结算' : '3D API 未提交任务退回',
    metadata_json: JSON.stringify({ product: 'model3d', refunded: result.refundedAmount, dryRun: task.dry_run, ...(costEvidence && { costEvidence }) }) } });
  return tx.model3DTask.update({ where: { id: task.id }, data: { status, actual_cost: result.actualCost,
    tripo_credits: credits, refund_amount: result.refundedAmount, settled_at: new Date(), completed_at: new Date(), lease_until: null } });
}
export async function cancelModel3DTask(context: ApiContext, id: string) {
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    await recheckApiContext(tx, context, 'model3d:write');
    const task = await tx.model3DTask.findFirst({ where: { id, user_id: context.user.id } });
    if (!task) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
    if (task.status === 'canceled') return model3dTaskView(task);
    if (task.status !== 'queued' || task.claimed_at) throw new CustomerApiError('TASK_ALREADY_CLAIMED', '任务已被领取，请查询原任务。', 409);
    return model3dTaskView(await settleModel3DTask(tx, task, 'canceled', 0, 0));
  }));
}
export async function expireQueuedModel3DTasks(now = new Date()) {
  if (!await model3dSchemaReady()) return 0;
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const tasks = await tx.model3DTask.findMany({ where: { status: 'queued', claimed_at: null, created_at: { lt: new Date(now.getTime() - QUEUE_TIMEOUT_MS) } }, take: 100 });
    for (const task of tasks) {
      await settleModel3DTask(tx, task, 'failed', 0, 0);
      await tx.model3DTask.update({ where: { id: task.id }, data: { error_code: 'RUNNER_OFFLINE_TIMEOUT', error_message: '排队超过 24 小时，已退回预留积分。' } });
    }
    return tasks.length;
  }));
}
