import { claimPreflight, preflightAsset } from './preflight';
import { createInAppNotification } from '@/lib/notifications';
import { requireModel3dSchema } from './schema';
import { randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { CustomerApiError, digest, type ApiTx } from '@/lib/customer-api/auth';
import type { Model3DTask } from '@prisma/client';
import { LEASE_MS, type Model3DInput, type Model3DCostEvidence, sitePoints } from './contract';
import { expireQueuedModel3DTasks, inputAssets, settleModel3DTask } from './tasks';
import { saveModel3DFile, registerModel3DWork } from './storage';
import { heartbeatId, configuredModel3DRunnerId, model3dRunnerContact, freshState, runnerState, markRunnerBusy, MODEL3D_RUNNER_SEEN } from './settings';

export function authenticateModel3DRunner(request: Request) {
  const secret = process.env.MODEL3D_RUNNER_TOKEN;
  if (!secret || secret.length < 32) throw new CustomerApiError('RUNNER_NOT_CONFIGURED', '调度接入尚未配置。', 503);
  const actual = request.headers.get('authorization') || '';
  const expected = `Bearer ${secret}`;
  if (actual.length !== expected.length || !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))) throw new CustomerApiError('INVALID_RUNNER', '需要调度凭证。', 401);
  return secret;
}
export function requireModel3DClaimRunner(runnerId: unknown) {
  const expected = configuredModel3DRunnerId();
  if (!expected) throw new CustomerApiError('RUNNER_NOT_CONFIGURED', '调度接入尚未配置。', 503);
  if (runnerId !== expected) {
    const received = typeof runnerId === 'string' ? runnerId.slice(0, 180) : null;
    console.warn(`[model3d-runner] claim rejected runnerId=${JSON.stringify(received)}`);
    throw new CustomerApiError('RUNNER_ID_MISMATCH', '该执行器无权领取 3D 任务。', 403);
  }
}
function text(value: unknown, name: string, required = true): string | null {
  if (!required && (value === null || value === undefined)) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > 180) throw new CustomerApiError('INVALID_RUNNER_BODY', `${name} 无效。`);
  return value;
}
function inputSignature(task: Pick<Model3DTask, 'id' | 'lease_digest'>, assetId: string, expires: number, token: string) {
  return createHmac('sha256', token).update(JSON.stringify([task.id, task.lease_digest, assetId, expires])).digest('hex');
}
/** Heartbeats keep the version from the most recent claim. */
async function noteRunnerSeen(runnerId: string | null, version?: string | null) {
  if (!runnerId || runnerId !== configuredModel3DRunnerId()) return;
  const last = await model3dRunnerContact();
  const reportedVersion = version === undefined ? last?.version ?? null : version;
  if (last && (last.version ?? null) === reportedVersion && Date.now() - Date.parse(last.at) < 60_000) return;
  const value_json = JSON.stringify({ runnerId, at: new Date().toISOString(), version: reportedVersion });
  await prisma.platformSetting.upsert({ where: { key: MODEL3D_RUNNER_SEEN }, create: { key: MODEL3D_RUNNER_SEEN, value_json }, update: { value_json } });
}
export async function model3dRunnerStatus() {
  return (await model3dRunnerSnapshot()).runner;
}

export async function model3dRunnerSnapshot() {
  const [contact, state] = await Promise.all([model3dRunnerContact(), runnerState()]);
  const lastSeenAt = contact?.at ?? null;
  // The runner polls every 15 s and beats every 60 s while busy; three minutes of silence means it is down.
  const online = !!lastSeenAt && Date.now() - Date.parse(lastSeenAt) < 3 * 60_000;
  const ready = freshState(state);
  const reason = !online ? 'offline' : ready ? 'ready' : state?.readyAt ? 'expired' : state?.reason ?? 'unknown';
  const runner = { online, lastSeenAt, reason,
    runnerId: contact?.runnerId ?? configuredModel3DRunnerId(), version: contact?.version ?? null, ready };
  return { runner, heartbeatId: heartbeatId(state?.started, state?.sampled), receivedAt: state?.receivedAt ?? null };
}
function imageArgs(input: Model3DInput, urls: string[]) {
  const args: Record<string, unknown> = { ...input.args };
  if (input.inputMode === 'single') args.image_url = urls[0];
  if (input.inputMode === 'multi') args.image_urls = urls;
  if (input.inputMode === 'multiview') args.view_urls = Object.fromEntries(['front', 'left', 'right', 'back'].map((view, i) => [view, urls[i]]));
  return args;
}
export async function claimModel3D(runnerId: unknown, base: string, secret: string, canResume = true, version?: unknown, started?: unknown, supportsPreflight = false) {
  await requireModel3dSchema();
  const id = text(runnerId, 'runnerId')!;
  const reportedVersion = text(version, 'version', false)?.trim() ?? null;
  await retrySqliteBusy(() => noteRunnerSeen(id, reportedVersion));
  await expireQueuedModel3DTasks();
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const now = new Date();
    const state = await runnerState(tx);
    if (state?.started && state.started !== started) return { task: null };
    const ready = freshState(state);
    const probes = state?.probes?.filter(p => !p.confirmed && p.until > Date.now()).map(p => p.id);
    if (ready && probes?.length) return { task: null, probes };
    if (!ready && !canResume) return { task: null };
    const task = await tx.model3DTask.findFirst({ where: { review_required: false, settled_at: null,
      OR: [...(ready ? [{ status: 'queued' }] : []), ...(canResume ? [
        { runner_id: id, status: { in: ['running', 'generating'] }, lease_until: { lte: now } },
      ] : [])] }, orderBy: [{ created_at: 'asc' }, { id: 'asc' }] });
    if (!task && supportsPreflight && ready && state?.started) {
      const pending = await claimPreflight(tx, state.started);
      if (pending) {
        const { check, input } = pending;
        const { id, until } = check;
        const urls = input.assetIds.map(asset => {
          const signature = inputSignature({ id, lease_digest: null }, asset, until, secret);
          return `${base}/api/internal/model3d-runner/inputs/${id}/${asset}?expires=${until}&signature=${signature}`;
        });
        await markRunnerBusy(tx, state);
        return { task: null, preflight: { id, until, args: imageArgs(input, urls) } };
      }
    }
    if (!task) return { task: null };
    const input = JSON.parse(task.input_json) as Model3DInput;
    try {
      const assets = await inputAssets(tx, task.user_id, input.assetIds);
      if (JSON.stringify(assets) !== task.asset_versions_json) throw new CustomerApiError('ASSET_CHANGED', '原输入图片已变化。', 409);
    } catch (error) {
      if (!(error instanceof CustomerApiError) || !['ASSET_CHANGED', 'ASSET_UNAVAILABLE'].includes(error.code)) throw error;
      if (task.claimed_at) {
        await notifyReview(tx, task.id, '已领取的输入发生变化');
        await tx.model3DTask.update({ where: { id: task.id }, data: { status: 'review_required', review_required: true,
          error_code: 'INPUT_CHANGED_AFTER_CLAIM', error_message: '原输入已变化，已领任务需核对；预留积分保留。', lease_until: null } });
      } else {
        await settleModel3DTask(tx, task, 'failed', 0, 0);
        await tx.model3DTask.update({ where: { id: task.id }, data: { error_code: 'INPUT_CHANGED', error_message: '输入图片已变化，未派发并已退回预留积分。' } });
      }
      return { task: null };
    }
    await markRunnerBusy(tx, state);
    const leaseToken = randomBytes(32).toString('base64url');
    const leased = await tx.model3DTask.update({ where: { id: task.id }, data: { status: task.status === 'generating' ? 'generating' : 'running', stage: task.stage === 'queued' ? 'running' : task.stage, runner_id: id,
      claimed_at: task.claimed_at || now, lease_digest: digest(leaseToken), lease_until: new Date(now.getTime() + LEASE_MS) } });
    const expires = now.getTime() + LEASE_MS;
    const urls = input.assetIds.map(assetId => `${base}/api/internal/model3d-runner/inputs/${task.id}/${assetId}?expires=${expires}&signature=${inputSignature(leased, assetId, expires, secret)}`);
    const args = imageArgs(input, urls);
    return { task: { id: task.id, leaseToken, resumeOnly: !!task.claimed_at, tripoTaskId: task.tripo_task_id, tool: input.tool, args, maxTripoCredits: task.max_tripo_credits, dryRun: task.dry_run } };
  }));
}
async function runnerTask(tx: ApiTx, body: Record<string, unknown>, allowCompleted = false) {
  const taskId = text(body.taskId, 'taskId')!, lease = text(body.leaseToken, 'leaseToken')!;
  const task = await tx.model3DTask.findUnique({ where: { id: taskId } });
  if (!task || task.lease_digest !== digest(lease)) throw new CustomerApiError('LEASE_LOST', '租约已失效，请核对原任务。', 409);
  if (allowCompleted && (task.settled_at || task.review_required)) return task;
  if (task.review_required || task.settled_at || !['running', 'generating'].includes(task.status)
    || !task.lease_until || task.lease_until.getTime() <= Date.now()) throw new CustomerApiError('LEASE_LOST', '租约已失效，请核对原任务。', 409);
  return task;
}
// The original lease can add evidence to a review. It cannot resume or settle it.
async function retainReviewedProviderId(tx: ApiTx, task: Model3DTask, tripoId: string | null) {
  if (task.settled_at || task.status !== 'review_required' || task.dry_run || !tripoId) return;
  if (task.tripo_task_id) {
    if (task.tripo_task_id !== tripoId) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
    return;
  }
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(tripoId)) {
    throw new CustomerApiError('INVALID_RUNNER_BODY', '上游任务号无效。');
  }
  const existing = await tx.model3DTask.findFirst({ where: { tripo_task_id: tripoId, id: { not: task.id } }, select: { id: true } });
  if (existing) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游任务号已关联其他任务。', 409);
  await tx.model3DTask.update({ where: { id: task.id }, data: {
    tripo_task_id: tripoId,
    ...(task.error_code === 'SUBMISSION_UNCONFIRMED' && { error_message: '已记录上游任务号，原任务结果或费用待核对，预留积分保留。' }),
  } });
}

function reviewRequiredError() {
  return new CustomerApiError('REVIEW_REQUIRED', '原任务需要核对，预留积分保留。', 409);
}

export async function heartbeatModel3D(body: Record<string, unknown>) {
  if (!['queued', 'running', 'generating', 'uploading'].includes(String(body.stage))) throw new CustomerApiError('INVALID_STAGE', '执行阶段无效。');
  const tripoId = text(body.tripoTaskId, 'tripoTaskId', false);
  const result = await retrySqliteBusy(() => prisma.$transaction(async tx => {
    const task = await runnerTask(tx, body, true);
    if (task.settled_at) throw new CustomerApiError('LEASE_LOST', '租约已失效，请核对原任务。', 409);
    if (task.review_required) {
      await retainReviewedProviderId(tx, task, tripoId);
      return null;
    }
    if (tripoId && task.tripo_task_id && tripoId !== task.tripo_task_id) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
    const stages = ['queued', 'running', 'generating', 'uploading'];
    const reported = body.stage as string;
    const stage = stages.indexOf(reported) >= stages.indexOf(task.stage) ? reported : task.stage;
    await tx.model3DTask.update({ where: { id: task.id }, data: { stage, status: ['generating', 'uploading'].includes(stage) ? 'generating' : 'running',
      ...(tripoId && { tripo_task_id: tripoId }), lease_until: new Date(Date.now() + LEASE_MS) } });
    return { ok: true, runnerId: task.runner_id };
  }));
  if (!result) throw reviewRequiredError();
  await retrySqliteBusy(() => noteRunnerSeen(result.runnerId));
  return { ok: true };
}
async function notifyReview(tx: ApiTx, taskId: string, reason: string) {
  const admins = await tx.user.findMany({ where: { role: 'admin', status: 'active', account_type: 'internal',
    OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }] }, select: { id: true } });
  for (const admin of admins) {
    await createInAppNotification(tx, {
      targetUserId: admin.id, type: 'model3d_review_required', title: 'Tripo 任务需要核对',
      body: '任务 ' + taskId + '。' + reason + '，预留积分已保留，请核对原任务，勿重复提交。',
      metadata: { taskId },
    });
  }
}

function reviewReason(providerId: string | null, failureStage: unknown) {
  if (!providerId) return { error_code: 'SUBMISSION_UNCONFIRMED', error_message: '原任务是否已提交待核对，预留积分保留。' };
  switch (failureStage) {
    case 'download': return { error_code: 'GLB_DOWNLOAD_PENDING', error_message: '模型已生成，GLB 取件待核对。' };
    case 'upload': return { error_code: 'GLB_UPLOAD_PENDING', error_message: '已取得模型，GLB 回传待核对。' };
    case 'failed': return { error_code: 'PROVIDER_FAILURE_REVIEW', error_message: '上游显示生成失败，费用待核对。' };
    default: return { error_code: 'RESULT_UNCONFIRMED', error_message: '已取得上游任务号，原单结果或费用待核对。' };
  }
}

export function failModel3D(body: Record<string, unknown>) {
  if (typeof body.submitted !== 'boolean') throw new CustomerApiError('SUBMISSION_REQUIRED', '需要 submitted 状态。');
  const tripoId = text(body.tripoTaskId, 'tripoTaskId', false);
  const reason = typeof body.reason === 'string' ? body.reason.slice(0, 500) : '调度执行失败。';
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const task = await runnerTask(tx, body, true);
    if (task.settled_at || task.review_required) {
      await retainReviewedProviderId(tx, task, tripoId);
      return { ok: true, status: task.status };
    }
    if (tripoId && task.tripo_task_id && tripoId !== task.tripo_task_id) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
    // An identified provider task, a positive charge, or post-submit stage outweighs a false flag.
    const unknown = body.submitted || tripoId || task.tripo_task_id || Number(body.tripoCredits) > 0 || ['generating', 'uploading'].includes(task.stage);
    if (unknown) {
      const providerId = tripoId || task.tripo_task_id;
      const review = reviewReason(providerId, body.failureStage);
      await notifyReview(tx, task.id, review.error_message);
      await tx.model3DTask.update({ where: { id: task.id }, data: { status: 'review_required', review_required: true,
        tripo_task_id: providerId, ...review,
        lease_until: null } });
      return { ok: true, status: 'review_required' };
    }
    const result = await settleModel3DTask(tx, task, 'failed', 0, 0);
    await tx.model3DTask.update({ where: { id: task.id }, data: { stage: 'failed', error_code: 'RUNNER_UNSUBMITTED', error_message: body.preSubmit === true ? '生成前中断，预留积分已退回，可重新提交。' : reason } });
    return { ok: true, status: result.status };
  }));
}
export async function completeModel3D(body: Record<string, unknown>, file: File | null) {
  const tripoId = text(body.tripoTaskId, 'tripoTaskId', false);
  const task = await retrySqliteBusy(() => prisma.$transaction(async tx => {
    const current = await runnerTask(tx, body, true);
    if (typeof body.dryRun !== 'boolean' || body.dryRun !== current.dry_run) throw new CustomerApiError('DRY_RUN_MISMATCH', '演练标记与原任务不一致。', 409);
    if (current.review_required) {
      await retainReviewedProviderId(tx, current, tripoId);
      // A matching late file is evidence only. Never settle a review from a runner callback.
      if (file && tripoId && current.tripo_task_id === tripoId && !current.settled_at && !current.dry_run &&
        ['SUBMISSION_UNCONFIRMED', 'RESULT_UNCONFIRMED', 'GLB_DOWNLOAD_PENDING', 'GLB_UPLOAD_PENDING', 'COST_UNVERIFIED'].includes(current.error_code ?? '')) return current;
      return null;
    }
    return current;
  }));
  if (!task) throw reviewRequiredError();
  if (task.tripo_task_id && tripoId !== task.tripo_task_id) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
  const credits = task.dry_run ? 0 : body.tripoCredits;
  const costEvidence = task.dry_run ? null : readCostEvidence(body.costEvidence, tripoId, credits);
  if (!task.dry_run && (!costEvidence || task.review_required)) {
    if (task.settled_at) throw new CustomerApiError('COMPLETION_CONFLICT', '回报与原结算不一致。', 409);
    // Only stage the original identified by the heartbeat. No version, work or download until approved.
    const saved = file && tripoId && tripoId === task.tripo_task_id ? await saveModel3DFile(task, file) : null;
    return retrySqliteBusy(() => prisma.$transaction(async tx => {
      const current = await runnerTask(tx, body, true);
      if (current.settled_at) throw new CustomerApiError('COMPLETION_CONFLICT', '回报与原结算不一致。', 409);
      if (current.tripo_task_id && current.tripo_task_id !== tripoId) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
      if (current.review_required && (!task.review_required || !saved || current.error_code !== task.error_code)) {
        await retainReviewedProviderId(tx, current, tripoId);
        return { ok: true, status: current.status };
      }
      if (saved) {
        const other = await tx.model3DTask.findFirst({ where: { tripo_task_id: tripoId, id: { not: current.id } }, select: { id: true } });
        if (other) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游任务号已关联其他任务。', 409);
        if (current.completion_hash && current.completion_hash !== saved.sha256) throw new CustomerApiError('COMPLETION_CONFLICT', '待核对的原文件不一致。', 409);
      }
      const message = saved ? '原模型 GLB 已私有保存，待管理员核对费用后交付。' : '实际扣款凭证待核对，未按报价结算；预留积分保留。';
      if (!current.review_required) await notifyReview(tx, current.id, message);
      if (!current.review_required || !current.completion_hash) {
        await tx.model3DTask.update({ where: { id: current.id }, data: { status: 'review_required', review_required: true,
          tripo_task_id: tripoId || current.tripo_task_id, error_code: 'COST_UNVERIFIED', error_message: message,
          ...(saved && { completion_hash: saved.sha256 }), lease_until: null } });
      }
      return { ok: true, status: 'review_required' };
    }));
  }
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < 0 || (!task.dry_run && !tripoId)) throw new CustomerApiError('COST_REQUIRED', '实际积分或上游任务号不完整。', 409);
  // Charge the smaller of the balance drop and the quote: overcharges are refunded, a larger drop is never billed to the member.
  const actual = Math.min(sitePoints(Math.min(credits, task.max_tripo_credits), task.points_per_credit), task.frozen_cost);
  if (task.dry_run && file) throw new CustomerApiError('DRY_RUN_FILE', '演练不能上传生成产物。');
  const saved = task.dry_run ? null : await saveModel3DFile(task, file);
  const hash = digest(JSON.stringify([tripoId, credits, task.dry_run, saved?.sha256 || null, costEvidence]));
  const result = await retrySqliteBusy(() => prisma.$transaction(async tx => {
    const current = await runnerTask(tx, body, true);
    if (current.settled_at) {
      if (current.completion_hash !== hash) throw new CustomerApiError('COMPLETION_CONFLICT', '回报与原结算不一致。', 409);
      return { ok: true, status: current.status };
    }
    if (current.review_required) {
      await retainReviewedProviderId(tx, current, tripoId);
      return null;
    }
    if (current.tripo_task_id && tripoId !== current.tripo_task_id) throw new CustomerApiError('PROVIDER_TASK_CONFLICT', '上游原号与已受理记录不一致。', 409);
    if (saved) {
      const version = await tx.model3DVersion.create({ data: { task_id: current.id, owner_id: current.user_id, ...saved } });
      await registerModel3DWork(tx, current, version);
    }
    await settleModel3DTask(tx, current, 'succeeded', credits, actual, costEvidence);
    await tx.model3DTask.update({ where: { id: current.id }, data: { tripo_task_id: tripoId, completion_hash: hash,
      quote_feedback_json: task.dry_run ? JSON.stringify(body.quote ?? null).slice(0, 16000) : null } });
    return { ok: true, status: 'succeeded', dryRun: task.dry_run, chargedPoints: actual };
  }));
  if (!result) throw reviewRequiredError();
  return result;
}
function readCostEvidence(value: unknown, taskId: string | null, credits: unknown): Model3DCostEvidence | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const e = value as Record<string, unknown>;
  const before = e.balanceBefore, after = e.balanceAfter;
  // A balance that did not drop (or was unreadable) proves nothing; such a task goes to review.
  if (e.source !== 'tripo_balance_delta' || !taskId || e.taskId !== taskId
    || typeof before !== 'number' || typeof after !== 'number' || !Number.isFinite(before) || !Number.isFinite(after) || after < 0
    || typeof credits !== 'number' || credits <= 0 || e.credits !== credits || before - after !== credits) return null;
  return { source: 'tripo_balance_delta', taskId, balanceBefore: before, balanceAfter: after, credits };
}
export async function runnerInput(taskId: string, assetId: string, params: URLSearchParams, secret: string) {
  const expires = Number(params.get('expires')), signature = params.get('signature') || '';
  if (!Number.isSafeInteger(expires) || expires <= Date.now() || expires > Date.now() + LEASE_MS) throw new CustomerApiError('INPUT_EXPIRED', '输入读取凭证已过期。', 403);
  if (taskId.startsWith('pf-')) {
    if (digest(signature) !== digest(inputSignature({ id: taskId, lease_digest: null }, assetId, expires, secret)))
      throw new CustomerApiError('INPUT_DENIED', '无权读取预检输入。', 403);
    return preflightAsset(prisma, taskId, assetId);
  }
  const task = await prisma.model3DTask.findUnique({ where: { id: taskId } });
  if (!task?.lease_until || task.lease_until.getTime() <= Date.now() || task.settled_at || task.review_required
    || digest(signature) !== digest(inputSignature(task, assetId, expires, secret))) throw new CustomerApiError('INPUT_DENIED', '无权读取输入。', 403);
  const input = JSON.parse(task.input_json) as Model3DInput;
  if (!input.assetIds.includes(assetId)) throw new CustomerApiError('INPUT_DENIED', '图片不属于原任务。', 403);
  const assets = await inputAssets(prisma, task.user_id, input.assetIds);
  if (JSON.stringify(assets) !== task.asset_versions_json) throw new CustomerApiError('INPUT_CHANGED', '原图片已变化。', 409);
  return assets.find(a => a.id === assetId)!;
}
