import { createHash, randomUUID } from 'node:crypto';
import type { SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { availableStudioImageModels, normalizeImageInput, type ApiImageInput } from '@/lib/customer-api/image-contracts';
import { CustomerApiError } from '@/lib/customer-api/auth';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { prepareImageBillingQuote } from '@/lib/image-studio/billing-quote-service';
import { defaultStudioReferencePolicy } from '@/lib/image-studio/reference-policy';
import { getImageStudioSettings } from '@/lib/image-studio/settings';
import { matchesFormLabSource } from '@/lib/image-studio/headless-source';
import { listStudioTasks, safeImageChannelSnapshot, StudioError, submitStudioBatch } from '@/lib/image-studio/tasks';
import { captureImageGenerationRequestChannel } from '@/lib/integrations/image-generation';
import { resolveImageGenerationRequestChannel } from '@/lib/integrations/image-generation-defaults';

type Quote = Awaited<ReturnType<typeof prepareImageBillingQuote>> & {
  id: string; inputHash: string; amount: number; count: number; channelId: string;
};
type RecordValue = {
  version: 1; owner: string; requestId: string; inputHash: string; input?: ApiImageInput;
  state: 'preparing' | 'quoted' | 'submitting' | 'accepted' | 'cancelled'; quote?: Quote;
};
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
const key = (owner: string, id: string) => `formlab:image-request:v1:${owner}:${id}`;
const batchId = (owner: string, id: string) => createHash('sha256').update(`${owner}:${id}`).digest('hex');
const idPattern = /^[a-f0-9-]{36}$/i;

async function record(owner: string, id: string) {
  const row = await prisma.platformSetting.findUnique({ where: { key: key(owner, id) } });
  if (!row) return null;
  const value = JSON.parse(row.value_json) as RecordValue;
  if (value.version !== 1 || value.owner !== owner || value.requestId !== id) throw new StudioError('原生图记录不匹配', 409);
  return { value, raw: row.value_json };
}
async function replace(owner: string, before: NonNullable<Awaited<ReturnType<typeof record>>>, value: RecordValue) {
  const changed = await prisma.platformSetting.updateMany({ where: { key: key(owner, value.requestId), value_json: before.raw },
    data: { value_json: JSON.stringify(value), updated_by: owner } });
  if (!changed.count) throw new StudioError('原生图记录已变化，请按原号核对', 409);
}
async function originalTasks(owner: string, id: string, hash?: string) {
  const rows = await prisma.imageStudioTask.findMany({ where: { batch_id: batchId(owner, id), owner_id: owner },
    select: { id: true, snapshot_json: true } });
  if (rows.some(row => !matchesFormLabSource(row.snapshot_json, id, hash))) throw new StudioError('原编号不属于 FormLab 生图', 404);
  return rows;
}
function source(value: RecordValue) {
  return { kind: 'formlab' as const, ownerId: value.owner, requestId: value.requestId, inputHash: value.inputHash };
}
async function validateInput(user: SessionUser, input: ApiImageInput) {
  if (input.count > 4 || !input.reference_assets.length) throw new StudioError('请连接参考图，每次生成 1 到 4 张', 400);
  const model = (await availableStudioImageModels(() => canUseCompanyTemplates(user))).find(item => item.id === input.model);
  const option = model?.quality_options.find(item => item.quality === input.quality);
  if (!option?.resolutions.some(value => value === input.resolution) || !model?.aspect_ratios.some(value => value === input.aspect_ratio) && input.aspect_ratio !== 'auto') {
    throw new StudioError('当前模型或规格不可用，请更新目录后明确选择', 409);
  }
  if (input.reference_assets.length > option.max_reference_images) throw new StudioError(`当前规格最多支持 ${option.max_reference_images} 张参考图`, 400);
  const count = await prisma.asset.count({ where: { id: { in: input.reference_assets }, owner_id: user.id, type: 'image', status: 'active' } });
  if (count !== input.reference_assets.length) throw new StudioError('请选择本人可用的参考图', 404);
}
function originalInput(value: RecordValue) {
  if (!value.input) throw new StudioError('原报价未保存输入，不能提交', 409);
  return value.input;
}
function taskInput(value: RecordValue, revision: unknown, channelId: string, imageChannel?: unknown) {
  const input = originalInput(value);
  return { requestId: value.requestId, prompt: input.prompt, count: input.count, model: input.model,
    quality: input.quality, resolution: input.resolution, aspectRatio: input.aspect_ratio,
    referenceIds: input.reference_assets, revision, channelId, ...(imageChannel ? { imageChannel } : {}),
    draft: { styleGroupIds: [], skillIds: [], referencePolicy: {
      ...defaultStudioReferencePolicy(input.reference_assets), primaryIds: input.reference_assets, useFixedReferences: false,
    } } };
}

async function quote(user: SessionUser, id: string, body: Record<string, unknown>) {
  let saved = await record(user.id, id);
  if (saved?.value.state === 'cancelled') throw new StudioError('原报价已取消，原编号不能重新开启', 409);
  if ((await originalTasks(user.id, id, saved?.value.inputHash)).length || saved && ['submitting', 'accepted'].includes(saved.value.state)) {
    throw new StudioError('本次已提交或结果尚未确认，请按原号查询，不能重新报价', 409);
  }
  const input = body.input === undefined && saved ? originalInput(saved.value) : normalizeImageInput(body.input);
  const inputHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  if (saved && saved.value.inputHash !== inputHash) throw new StudioError('原编号的输入不能修改，请保留原记录并新建独立任务', 409);
  await validateInput(user, input);
  if (!saved) {
    const value: RecordValue = { version: 1, owner: user.id, requestId: id, inputHash, input, state: 'preparing' };
    try { await prisma.platformSetting.create({ data: { key: key(user.id, id), value_json: JSON.stringify(value), updated_by: user.id } }); }
    catch (error) { if ((error as { code?: string }).code !== 'P2002') throw error; }
    saved = await record(user.id, id);
    if (!saved || saved.value.inputHash !== inputHash) throw new StudioError('原编号已用于其他输入，请核对原任务', 409);
  }
  if (saved.value.state === 'cancelled' || ['submitting', 'accepted'].includes(saved.value.state)) {
    throw new StudioError('原报价已取消或提交，请按原号核对，不能重新报价', 409);
  }
  if (saved.value.quote && body.requote !== true && Date.parse(saved.value.quote.expiresAt) > Date.now()) return saved.value.quote;
  const channelId = await resolveImageGenerationRequestChannel(input.model, undefined, prisma, input.quality) || 'original';
  const { revision } = await getImageStudioSettings();
  const imageChannel = channelId === 'original' ? undefined : await captureImageGenerationRequestChannel(input.model, input.quality, channelId);
  const prepared = await prepareImageBillingQuote(user.id, taskInput(saved.value, revision, channelId, imageChannel),
    undefined, undefined, undefined, 0, undefined, source(saved.value));
  const value: Quote = { ...prepared, id: randomUUID(), inputHash, amount: prepared.estimatedCredits, count: input.count, channelId };
  await replace(user.id, saved, { ...saved.value, state: 'quoted', quote: value });
  return value;
}

async function submit(user: SessionUser, id: string, body: Record<string, unknown>) {
  const saved = await record(user.id, id);
  if (!saved) throw new StudioError('原报价尚未保存，本次未提交', 409);
  const value = saved.value, confirmed = value.quote;
  if (value.state === 'cancelled') throw new StudioError('原报价已取消，不能再次提交', 409);
  if ((await originalTasks(user.id, id, value.inputHash)).length) return { requestId: id, accepted: true };
  if (value.state === 'submitting' || value.state === 'accepted') return { requestId: id, pending: true, error: '原提交结果待核对，请勿重复提交' };
  if (body.confirmed !== true || !confirmed || body.quoteId !== confirmed.id || body.inputHash !== value.inputHash) {
    throw Object.assign(new StudioError('请明确确认本次完整报价，原报价变化时需重新核对', 409), { notSubmitted: true });
  }
  if (Date.parse(confirmed.expiresAt) <= Date.now()) throw Object.assign(new StudioError('原报价已过期，请重新报价后确认；尚未提交', 409), { notSubmitted: true });
  try { await validateInput(user, originalInput(value)); }
  catch (error) { if (error instanceof StudioError) Object.assign(error, { notSubmitted: true }); throw error; }
  await replace(user.id, saved, { ...value, state: 'submitting' });
  const locked = await record(user.id, id);
  try {
    await submitStudioBatch(user.id, { ...taskInput(value, confirmed.revision, confirmed.channelId, safeImageChannelSnapshot(confirmed.imageChannel)),
      billingQuoteId: confirmed.billingQuoteId ?? undefined, pricingRevision: confirmed.pricingRevision,
      maxEstimatedCost: confirmed.amount }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source(value));
  } catch (error) {
    // A transaction-level rejection creates no task or reservation. Unknown outcomes stay locked to this original ID.
    if (error instanceof StudioError && error.status >= 400 && error.status < 500 && locked
      && !(await originalTasks(user.id, id, value.inputHash)).length) {
      await replace(user.id, locked, { ...value, state: 'quoted' });
      Object.assign(error, { notSubmitted: true });
    }
    throw error;
  }
  if (locked) await replace(user.id, locked, { ...value, state: 'accepted' });
  return { requestId: id, accepted: true };
}

const cancelled = (id: string) => ({ requestId: id, cancelled: true, accepted: false, pending: false,
  done: true, poll: false, items: [], error: '已取消未提交报价，输入保留' });
async function cancel(owner: string, id: string) {
  const saved = await record(owner, id);
  if (saved?.value.state === 'cancelled') return cancelled(id);
  if (saved && ['submitting', 'accepted'].includes(saved.value.state) || (await originalTasks(owner, id, saved?.value.inputHash)).length) {
    throw new StudioError('原提交已受理或尚未确认，只能按原号查询，不能取消后重发', 409);
  }
  if (saved) await replace(owner, saved, { ...saved.value, state: 'cancelled' });
  else {
    // This tombstone wins against a quote that has not reached its initial create yet.
    const value: RecordValue = { version: 1, owner, requestId: id, inputHash: '', state: 'cancelled' };
    try { await prisma.platformSetting.create({ data: { key: key(owner, id), value_json: JSON.stringify(value), updated_by: owner } }); }
    catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      if ((await record(owner, id))?.value.state !== 'cancelled') throw new StudioError('原记录已变化，请核对原号后再处理', 409);
    }
  }
  return cancelled(id);
}

async function result(owner: string, id: string) {
  const saved = await record(owner, id);
  if (saved?.value.state === 'cancelled') return cancelled(id);
  const rows = await originalTasks(owner, id, saved?.value.inputHash);
  if (!rows.length) {
    const prepared = saved && ['preparing', 'quoted'].includes(saved.value.state);
    return { requestId: id, accepted: false, prepared: Boolean(prepared), pending: !prepared, done: false, poll: false,
      ...(prepared ? { quote: saved.value.quote || null } : {}),
      error: prepared ? saved.value.quote ? '费用待确认，尚未提交' : '报价尚未完成，尚未提交' : '原提交结果尚未确认，请保留原号核对，勿重复提交' };
  }
  const { tasks } = await listStudioTasks(owner, undefined, undefined, false, undefined, id);
  const items = tasks.sort((a, b) => a.ordinal - b.ordinal).map(task => {
    const running = ['queued', 'running', 'processing', 'pending', 'channel_queued', 'channel_running'].includes(task.status);
    const closed = ['failed', 'cancelled'].includes(task.status);
    return { ordinal: task.ordinal, taskId: task.id, status: task.status, model: task.model,
      ...(task.asset ? { src: task.asset.original_url, assetId: task.asset.id } : {}),
      pending: !task.asset && !closed, running: !task.asset && running,
      ...(!task.asset ? { error: task.error || (running ? '原任务正在处理中' : task.status === 'succeeded'
        ? '已生成，图片尚未交付，请核对原号，勿重新生成' : closed ? '本张未交付图片' : '结果待核对，请勿重复提交') } : {}),
      delivery: task.delivery, billing: task.billing };
  });
  return { requestId: id, accepted: true, prepared: false, items, pending: items.length !== rows.length || items.some(item => item.pending),
    done: items.length > 0 && items.length === rows.length && items.every(item => !item.pending),
    poll: items.some(item => item.running) };
}

export async function handleFormLabSiteImages(request: Request, user: SessionUser) {
  if (!canUseCompanyTemplates(user)) return json({ error: '当前账号没有生图权限' }, 403);
  let id: string | undefined;
  try {
    if (request.method === 'GET') return json({ account: user.id, models: await availableStudioImageModels(() => canUseCompanyTemplates(user)) });
    if (request.method !== 'POST' || request.headers.get('x-formlab-request') !== '1') return json({ error: '请求方式无效' }, 405);
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return json({ error: '来源无效' }, 403);
    const text = await request.text();
    if (text.length > 64 * 1024) return json({ error: '请求过大，请通过共享素材上传图片' }, 413);
    const body = JSON.parse(text) as Record<string, unknown>;
    if (body.account !== user.id) return json({ error: '账号已切换，请刷新后在原账号核对任务' }, 403);
    if (typeof body.requestId !== 'string' || !idPattern.test(body.requestId)) return json({ error: '原请求编号无效' }, 400);
    id = body.requestId;
    if (body.operation === 'quote') return json({ requestId: id, quote: await quote(user, id, body) });
    if (body.operation === 'submit') return json(await submit(user, id, body));
    if (body.operation === 'result') return json(await result(user.id, id));
    if (body.operation === 'cancel') return json(await cancel(user.id, id));
    return json({ error: '生图操作无效' }, 400);
  } catch (error) {
    if (error instanceof StudioError || error instanceof CustomerApiError) return json({ requestId: id, error: error.message,
      ...((error as { notSubmitted?: boolean }).notSubmitted === true ? { notSubmitted: true } : {}) }, error.status);
    if (error instanceof SyntaxError) return json({ error: '请求内容无效' }, 400);
    return json({ requestId: id, pending: true, error: '操作结果尚未确认，请按原号核对，勿重复提交' }, 502);
  }
}
