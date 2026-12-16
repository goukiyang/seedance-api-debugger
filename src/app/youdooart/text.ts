import type { SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { cashToPointCents, readTextCharge, textScope } from '@/lib/canvas-roles/text-provider';
import { reserveRolePointCents, ROLE_TEXT_POINTS_PER_USD } from '@/lib/canvas-roles/text-billing';
import { allocateTaskCredits, settleTaskCredits } from '@/lib/credits/policy';
import { readStudioPreview } from '@/lib/image-studio/media';
import { StudioError } from '@/lib/image-studio/tasks';
import { createMuskChatCompletion, fetchMuskUpstreamModels, getMuskApiSettings, isMuskApiReady,
  MuskApiError, resolveMuskChatModels, type MuskChatMessage } from '@/lib/integrations/musk';
import { assertSupplementaryModelEnabled, readModelAccessSettings } from '@/lib/pricing/model-access.server';
import { supplementaryModelEnabled } from '@/lib/pricing/model-availability-contract';
import { ownedImages } from './images';
import { messages, parseReply } from './prompts';

// This is a per-request authorization ceiling. Only the matching supplier receipt sets the price.
const limitMicros = 100000;
const reserve = reserveRolePointCents(limitMicros) / 100;
export async function textOffer(refresh = false) {
  const settings = await getMuskApiSettings();
  if (!isMuskApiReady(settings) || new URL(settings.base_url).origin !== 'https://api.muskapis.com') return null;
  const catalog = await fetchMuskUpstreamModels(settings, { force: refresh });
  if (!catalog) return null;
  const access = await readModelAccessSettings();
  const models = (await resolveMuskChatModels(settings, catalog)).filter(model => supplementaryModelEnabled(access, 'text', model));
  if (!models.length) return null;
  const activeDefault = models.includes(settings.default_model);
  return { model: activeDefault ? settings.default_model : models[0], models, reserve, activeDefault };
}

type Receipt = {
  model: string; scope: string; started: number; finished?: number; snapshot: string; reserved: number;
  limit: number; rate: number; reference?: string | null; input?: number; output?: number;
  rejected?: boolean; cost?: number; amountMicros?: number;
};
const receiptKey = (owner: string, id: string) => 'youdooart-text:' + owner + ':' + id;

export async function reconcileText(owner: string, id: string) {
  const key = receiptKey(owner, id);
  const row = await prisma.platformSetting.findUnique({ where: { key } });
  if (!row) throw new StudioError('未查到原对话，请保留原编号核对', 404);
  const receipt: Receipt = JSON.parse(row.value_json);
  if (receipt.cost !== undefined) return receipt.cost;
  let amountMicros = 0;
  if (!receipt.rejected) {
    if (!receipt.reference || !receipt.finished || receipt.input === undefined || receipt.output === undefined) return null;
    const charge = await readTextCharge(await getMuskApiSettings(), receipt.scope, receipt.reference, receipt.model).catch(() => null);
    if (!charge || charge.occurredAt < receipt.started - 1000 || charge.occurredAt > receipt.finished + 300000
      || charge.promptTokens !== receipt.input || charge.completionTokens !== receipt.output || charge.amountMicros > receipt.limit) return null;
    amountMicros = charge.amountMicros;
  }
  const cost = cashToPointCents(amountMicros, receipt.rate) / 100;
  return prisma.$transaction(async tx => {
    const claimed = await tx.platformSetting.updateMany({ where: { key, value_json: row.value_json },
      data: { value_json: JSON.stringify({ ...receipt, cost, amountMicros }) } });
    if (!claimed.count) return null;
    const settlement = await settleTaskCredits(tx, { taskId: key, userId: owner, terminalStatus: receipt.rejected ? 'failed' : 'succeeded',
      frozenAmount: receipt.reserved, freezeSnapshot: receipt.snapshot, actualCost: cost });
    await tx.creditLedger.create({ data: { user_id: owner, type: receipt.rejected ? 'task_failure_refund' : 'task_success_deduct',
      amount: -cost, balance_before: settlement.balanceBefore, balance_after: settlement.balanceAfter,
      frozen_before: settlement.frozenBefore, frozen_after: settlement.frozenAfter, related_task_id: key,
      idempotency_key: key + ':settle', reason: receipt.rejected ? 'Youdooart 文字请求被拒，释放预留' : 'Youdooart 文字原账单结算',
      metadata_json: JSON.stringify({ model: receipt.model, supplierReference: receipt.reference, amountMicros }) } });
    return cost;
  });
}

export async function requestText(user: SessionUser, id: string, action: string, body: Record<string, unknown>) {
  const prompt = String(body.prompt || '').trim().slice(0, 2000);
  if (!prompt) throw new StudioError('请输入设计需求', 400);
  const offer = await textOffer();
  const model = String(body.textModel || '');
  if (!offer?.models.includes(model) || body.reserve !== reserve) throw new StudioError('文字服务或预留额度已变化，请刷新确认', 409);
  const settings = await getMuskApiSettings();
  const ids = body.referenceIds ?? [];
  if (!Array.isArray(ids) || ids.length > 2) throw new StudioError('最多选择两张参考图', 400);
  const assets = await ownedImages(user, ids);
  const references = await Promise.all(assets.map(async asset => {
    const bytes = await readStudioPreview(asset.original);
    return 'data:image/webp;base64,' + bytes.toString('base64');
  }));
  const input = messages(action, { ...body, references }, prompt) as MuskChatMessage[];
  const key = receiptKey(user.id, id);
  const receipt: Receipt = await prisma.$transaction(async tx => {
    if (await tx.platformSetting.findUnique({ where: { key } })) throw new StudioError('对话已受理，请核对原编号', 409);
    await assertSupplementaryModelEnabled('text', model, tx);
    const freeze = await allocateTaskCredits(tx, user, reserve, key);
    const data = { model, scope: textScope(settings), started: Date.now(), snapshot: freeze.snapshot,
      reserved: reserve, limit: limitMicros, rate: ROLE_TEXT_POINTS_PER_USD };
    await tx.platformSetting.create({ data: { key, value_json: JSON.stringify(data), updated_by: user.id } });
    await tx.creditLedger.create({ data: { user_id: user.id, type: 'task_freeze', amount: 0, balance_before: freeze.balance_before,
      balance_after: freeze.balance_after, frozen_before: freeze.frozen_before, frozen_after: freeze.frozen_after,
      related_task_id: key, idempotency_key: key + ':freeze', reason: 'Youdooart 文字请求预留',
      metadata_json: JSON.stringify({ model, action, allocations: freeze.allocations }) } });
    return data;
  });

  let result;
  try {
    let sent = false;
    result = await createMuskChatCompletion({ settings, model, messages: input, jsonMode: action !== 'arti', timeoutMs: 90000,
      fetchImpl: (url, init) => {
        if (sent) throw new Error('同一对话不会再次派发');
        sent = true;
        const payload = JSON.parse(String(init?.body));
        return fetch(url, { ...init, redirect: 'error', body: JSON.stringify({ ...payload, max_completion_tokens: 2048 }) });
      } });
    receipt.reference = result.diagnostics.upstreamRequestId;
    if (result.model === model && result.usage) {
      const usage = result.usage as { prompt_tokens: number; completion_tokens: number };
      receipt.input = usage.prompt_tokens;
      receipt.output = usage.completion_tokens;
    }
  } catch (error) {
    if (error instanceof MuskApiError) {
      receipt.reference = error.diagnostics?.upstreamRequestId;
      receipt.rejected = error.code === 'musk_api_model_unavailable'
        || [400, 401, 403, 404, 429].includes(error.diagnostics?.httpStatus ?? 0);
    }
  }
  receipt.finished = Date.now();
  await prisma.platformSetting.update({ where: { key }, data: { value_json: JSON.stringify(receipt) } });
  const cost = await reconcileText(user.id, id);
  if (receipt.rejected) throw new StudioError('文字服务拒绝请求，已释放预留', 502);
  if (!result) throw new StudioError('文字结果或账单待核对，请勿重复提交。原编号 ' + id, 409);
  try {
    return { ...parseReply(action, result.content), model, cost };
  } catch {
    throw new StudioError('文字回复格式异常，' + (cost === null ? '账单待核对' : '已结算 ' + cost + ' 积分') + '。原编号 ' + id, 502);
  }
}
