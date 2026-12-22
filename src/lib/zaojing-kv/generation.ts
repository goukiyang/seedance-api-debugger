import { createHash } from 'node:crypto';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { assertCanGenerateInProject } from '@/lib/projects/permissions';
import { getImageStudioSettings } from '@/lib/image-studio/settings';
import { prepareImageBillingQuote } from '@/lib/image-studio/billing-quote-service';
import { submitStudioBatch, StudioError, studioBusinessErrorStatus, publicImageTaskStatus } from '@/lib/image-studio/tasks';
import { readStudioSubmitReceipt, rejectStudioSubmission, studioSubmitFailureDetail, validStudioSubmitRequestId } from '@/lib/image-studio/submit-receipts.server';
import { studioTaskHasViewableOutput } from '@/lib/image-studio/dimension-mismatch';
import { externalStudioTaskError } from '@/lib/image-studio/external-task-projection';
import { withLegacyImageReasons } from '@/lib/image-studio/provider-error-evidence';
import { defaultStudioReferencePolicy } from '@/lib/image-studio/reference-policy';
import { resolveImageGenerationRequestChannel } from '@/lib/integrations/image-generation-defaults';
import { captureImageGenerationRequestChannel } from '@/lib/integrations/image-generation';
import { sumCredits } from '@/lib/credits/precision';
import { publicPricingBillingState } from '@/lib/image-studio/pricing-state';
import { readKvDocument, saveKvDocument, kvKey, kvId } from './store';
import { registerKvImage, kvUseAsset, kvImageBytes } from './media';
import { kvLibrary } from './library';
import type { JsonObject } from './types';

export type KvReference = { assetId: string; hash: string; referenceImageId?: string; label: string };
export type KvJob = { id: string; runId: string; index: number; name: string; body: JsonObject; context: string;
  references: KvReference[]; inputHash: string; state: 'prepared' | 'sending' | 'accepted' | 'unknown' | 'rejected'; quote?: JsonObject; error?: string };
type KvBatch = { id: string; draftId?: string; sourceHash: string; state: 'preparing' | 'ready'; archive: JsonObject | null; createdAt: number;
  jobIds: string[]; inputHash?: string; total?: number; expiresAt?: string; confirmed: boolean; stopped: boolean };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const source = (user: SessionUser, job: KvJob) => ({ kind: 'zaojing_kv' as const, source: { user, requestId: job.id } });
function requestId(value: unknown): string {
  if (!validStudioSubmitRequestId(value)) throw new AuthError('本次生成编号无效，请保留输入', 400);
  return value;
}
async function optionalDocument(owner: string, kind: string, id: string) {
  const row = await prisma.platformSetting.findUnique({ where: { key: kvKey(owner, kind, id) } });
  return row ? readKvDocument(owner, kind, id) : null;
}
async function jobsFor(owner: string, batch: KvBatch): Promise<KvJob[]> {
  return Promise.all(batch.jobIds.map(async id => (await readKvDocument(owner, 'request', id)).data as KvJob));
}
function projectQuote(document: { revision: number; data: JsonObject }, jobs: KvJob[]) {
  const batch = document.data as KvBatch;
  return { id: batch.id, inputHash: batch.inputHash, total: batch.total, revision: document.revision,
    expiresAt: batch.expiresAt, stopped: batch.stopped, items: jobs.map(job => ({ id: job.id, name: job.name, state: job.state,
      estimatedCredits: job.quote?.estimatedCredits, expiresAt: job.quote?.expiresAt, model: job.body.model,
      projectId: job.body.projectId, channelId: job.body.channelId, referenceLabels: job.references?.map(ref => ref.label),
      quality: job.body.quality, resolution: job.body.resolution, aspectRatio: job.body.aspectRatio })) };
}
export async function quoteKvBatch(user: SessionUser, input: JsonObject) {
  const id = requestId(input.requestId || input.id);
  const existing = await optionalDocument(user.id, 'batch', id);
  if (existing?.data.stopped) throw new AuthError('原报价已停止，输入仍保留；请主动开始新的生成', 409);
  if (input.action === 'requote') return requoteKvBatch(user, id);
  const draftId = existing ? undefined : kvId(input.draftId);
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > 4 || typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 20000)
    throw new AuthError('请检查生成描述和张数，单批最多四张', 400);
  if (!input.settings || typeof input.settings.model !== 'string' || !input.settings.model || typeof input.projectId !== 'string')
    throw new AuthError('请先选择本站项目和生图模型', 400);
  if (!Array.isArray(input.images) || input.images.length > 10 || input.referenceAssets && (!Array.isArray(input.referenceAssets) || input.referenceAssets.length !== input.images.length))
    throw new AuthError('参考图顺序或数量无效，输入保留', 400);
  if (input.plans !== undefined && (!Array.isArray(input.plans) || input.plans.length !== input.count || input.plans.some((plan: JsonObject) => typeof plan.prompt !== 'string' || !plan.prompt.trim() || plan.prompt.length > 20000)))
    throw new AuthError('候选构图方案不完整或描述过长', 400);
  await assertCanGenerateInProject(user, input.projectId);
  const sourceHash = hash(input);
  if (existing) {
    const batch = existing.data as KvBatch;
    if (existing.data.requoting) throw new AuthError('原批次重新报价尚未完成，请按原号继续重新报价', 409);
    if (batch.sourceHash !== sourceHash) throw new AuthError('此生成编号已绑定其他输入，请核对原任务', 409);
    if (batch.state === 'ready') return projectQuote(existing, await jobsFor(user.id, batch));
  }
  const batch: KvBatch = existing ? existing.data as KvBatch : { id, draftId, sourceHash, state: 'preparing',
    archive: input.archive || null, createdAt: Date.now(), jobIds: Array.from({ length: input.count }, (_, index) => hash([id, index])), confirmed: false, stopped: false };
  let parent = existing || await saveKvDocument(user.id, 'batch', id, 0, batch);
  const references: KvReference[] = [];
  for (let index = 0; index < input.images.length; index++) {
    const reference = input.referenceAssets?.[index], registered = await registerKvImage(user, reference?.assetId
      ? { assetId: reference.assetId, referenceImageId: reference.referenceImageId }
      : { dataUrl: input.images[index], name: `造境参考-${index + 1}.png` });
    const asset = await kvUseAsset(user, { assetId: registered.assetId, referenceImageId: reference?.referenceImageId });
    references.push({ assetId: asset.id, hash: asset.hash || '', referenceImageId: reference?.referenceImageId,
      label: typeof reference?.label === 'string' ? reference.label.slice(0, 160) : `参考图${index + 1}` });
  }
  if (input.selection) {
    const registered = await registerKvImage(user, { dataUrl: input.selection, name: '造境编辑选区.png' });
    const asset = await kvUseAsset(user, { assetId: registered.assetId });
    references.push({ assetId: asset.id, hash: asset.hash || '', label: '编辑选区（白色区域可改动）' });
  }
  if (references.length > 10 || new Set(references.map(item => item.assetId)).size !== references.length)
    throw new AuthError('参考图重复或超过模型输入上限，请调整后开始新的生成；当前输入保留', 422);
  const settings = await getImageStudioSettings(), jobs: KvJob[] = [];
  for (let index = 0; index < batch.jobIds.length; index++) {
    const childId = batch.jobIds[index], saved = await optionalDocument(user.id, 'request', childId);
    if (saved) { jobs.push(saved.data as KvJob); continue; }
    const effective = await resolveImageGenerationRequestChannel(input.settings.model, input.settings.channelId, undefined, input.settings.quality) || 'original';
    const imageChannel = effective !== 'original' ? await captureImageGenerationRequestChannel(input.settings.model, input.settings.quality, input.settings.channelId) : undefined;
    const plan = input.plans?.[index];
    const prompt = [plan?.prompt || input.prompt, input.negative ? `避免出现：${String(input.negative).slice(0, 1000)}` : '', input.selection ? '最后一张参考图为编辑选区，白色区域为待修改区域。' : ''].filter(Boolean).join('\n');
    if (prompt.length > 20000) throw new AuthError('合并后的生成说明超过本站上限，输入保留', 413);
    const body = { requestId: childId, projectId: input.projectId, prompt, count: 1, revision: settings.revision,
      model: input.settings.model, channelId: effective, ...(imageChannel ? { imageChannel } : {}), quality: input.settings.quality || 'auto',
      resolution: input.settings.resolution || '1K', aspectRatio: input.settings.aspectRatio || 'auto', referenceIds: references.map(item => item.assetId),
      draft: { referencePolicy: { ...defaultStudioReferencePolicy(references.map(item => item.assetId)), useFixedReferences: false } } };
    const context = `执行造境 KV 本次构图方案。附图顺序：\n${references.map((item, position) => `第${position + 1}张：${item.label}`).join('\n')}\n保留用户指定角色与画风。`;
    const job: KvJob = { id: childId, runId: id, index, name: String(plan?.name || `方案 ${index + 1}`).slice(0, 80), body, context,
      references, inputHash: hash({ body, context, references }), state: 'prepared' };
    let doc = await saveKvDocument(user.id, 'request', childId, 0, job);
    job.quote = await prepareImageBillingQuote(user.id, body, undefined, undefined, undefined, 0, undefined, source(user, job));
    doc = await saveKvDocument(user.id, 'request', childId, doc.revision, job);
    jobs.push(doc.data as KvJob);
  }
  // A dropped quotation can leave a prepared child without its quote. Resume that original child only.
  for (const job of jobs) if (!job.quote) {
    let doc = await readKvDocument(user.id, 'request', job.id);
    if (job.state !== 'prepared') throw new AuthError('原任务已提交，请查询原编号', 409);
    if (job.body.revision !== settings.revision) {
      job.body = { ...job.body, revision: settings.revision };
      job.inputHash = hash({ body: job.body, context: job.context, references: job.references });
      doc = await saveKvDocument(user.id, 'request', job.id, doc.revision, job);
    }
    job.quote = await prepareImageBillingQuote(user.id, job.body, undefined, undefined, undefined, 0, undefined, source(user, job));
    await saveKvDocument(user.id, 'request', job.id, doc.revision, job);
  }
  parent = await saveKvDocument(user.id, 'batch', id, parent.revision, { ...batch, state: 'ready',
    inputHash: hash(jobs.map(job => [job.id, job.inputHash, job.quote])), total: sumCredits(jobs.map(job => job.quote!.estimatedCredits)),
    expiresAt: new Date(Math.min(...jobs.map(job => Date.parse(job.quote!.expiresAt)))).toISOString() });
  return projectQuote(parent, jobs);
}
export async function requoteKvBatch(user: SessionUser, id: string) {
  const parent = await readKvDocument(user.id, 'batch', requestId(id)), batch = parent.data as KvBatch;
  if (batch.stopped || batch.state !== 'ready' && !parent.data.requoting) throw new AuthError('此批次尚未完整报价或已经停止，原记录保留', 409);
  const jobs = await jobsFor(user.id, batch);
  if (jobs.some(job => ['sending', 'unknown'].includes(job.state))) throw new AuthError('此批次仍有提交待确认，请先核对原号', 409);
  const remaining = jobs.filter(job => job.state === 'prepared');
  if (!remaining.length) throw new AuthError('此批次没有未受理项，请查询原结果', 409);
  // Freeze admission before replacing a quote, so an old confirmation cannot race the new price.
  const frozen = await saveKvDocument(user.id, 'batch', id, parent.revision, { ...batch, state: 'preparing', confirmed: false, requoting: true });
  const settings = await getImageStudioSettings();
  for (const job of remaining) {
    await assertCanGenerateInProject(user, job.body.projectId);
    let record = await readKvDocument(user.id, 'request', job.id);
    const imageChannel = job.body.channelId !== 'original' ? await captureImageGenerationRequestChannel(job.body.model, job.body.quality, job.body.channelId) : undefined;
    job.body = { ...job.body, revision: settings.revision, ...(imageChannel ? { imageChannel } : {}) };
    job.inputHash = hash({ body: job.body, context: job.context, references: job.references });
    record = await saveKvDocument(user.id, 'request', job.id, record.revision, job);
    job.quote = await prepareImageBillingQuote(user.id, job.body, undefined, undefined, undefined, 0, undefined, source(user, job));
    await saveKvDocument(user.id, 'request', job.id, record.revision, job);
  }
  const updated = await saveKvDocument(user.id, 'batch', batch.id, frozen.revision, { ...batch, state: 'ready', confirmed: false, requoting: false,
    inputHash: hash(jobs.map(job => [job.id, job.inputHash, job.quote])), total: sumCredits(remaining.map(job => job.quote!.estimatedCredits)),
    expiresAt: new Date(Math.min(...remaining.map(job => Date.parse(job.quote!.expiresAt)))).toISOString() });
  return projectQuote(updated, jobs);
}

export async function submitKvBatch(user: SessionUser, input: JsonObject) {
  const id = requestId(input.requestId || input.quoteId), parent = await readKvDocument(user.id, 'batch', id), batch = parent.data as KvBatch;
  if (batch.state !== 'ready' || input.confirmed !== true || input.quoteId !== id || input.inputHash !== batch.inputHash || input.total !== batch.total)
    throw new AuthError('请先核对并确认本批真实费用', 409);
  if (batch.stopped) return { id };
  if (!batch.confirmed) {
    const currentSettings = await getImageStudioSettings(), jobs = await jobsFor(user.id, batch);
    if (jobs.some(job => job.state === 'prepared' && job.body.revision !== currentSettings.revision)) throw new AuthError('生图设置已更新，请按原号重新报价并确认', 409);
    if (input.revision !== parent.revision || Date.parse(batch.expiresAt || '') <= Date.now()) throw new AuthError('报价已更新或到期，请重新报价并确认；原号保留', 409);
    await saveKvDocument(user.id, 'batch', id, parent.revision, { ...batch, confirmed: true });
  }
  for (const childId of batch.jobIds) await submitKvChild(user, id, childId);
  return { id };
}
async function submitKvChild(user: SessionUser, runId: string, childId: string) {
  // Parent CAS serializes admission claims with stop. The provider call stays outside the transaction.
  const claim = await prisma.$transaction(async tx => {
    const parent = await readKvDocument(user.id, 'batch', runId, tx), record = await readKvDocument(user.id, 'request', childId, tx);
    const batch = parent.data as KvBatch, job = record.data as KvJob;
    if (job.runId !== runId || !batch.jobIds.includes(job.id)) throw new AuthError('任务归属不匹配', 403);
    if (job.state !== 'prepared' || batch.stopped) return { claimed: false, job };
    if (!batch.confirmed || batch.state !== 'ready') throw new AuthError('费用尚未确认', 409);
    if (!job.quote || Date.parse(job.quote.expiresAt) <= Date.now()) throw new AuthError('原报价已到期，请保留原号核对未受理项', 409);
    const nextParent = { ...parent, revision: parent.revision + 1, updatedAt: new Date().toISOString() };
    if (!(await tx.platformSetting.updateMany({ where: { key: kvKey(user.id, 'batch', runId), value_json: JSON.stringify(parent) }, data: { value_json: JSON.stringify(nextParent) } })).count)
      throw new AuthError('批次状态已变化，请读取原编号', 409);
    const next = { ...record, revision: record.revision + 1, data: { ...job, state: 'sending' } };
    if (!(await tx.platformSetting.updateMany({ where: { key: kvKey(user.id, 'request', childId), value_json: JSON.stringify(record) }, data: { value_json: JSON.stringify(next) } })).count)
      throw new AuthError('原任务已由另一页提交，请核对原编号', 409);
    return { claimed: true, job };
  });
  if (!claim.claimed) return;
  const job = claim.job;
  try {
    await assertCanGenerateInProject(user, job.body.projectId);
    await submitStudioBatch(user.id, { ...job.body, billingQuoteId: job.quote!.billingQuoteId, pricingRevision: job.quote!.pricingRevision, maxEstimatedCost: job.quote!.estimatedCredits,
      ...(job.quote!.imageChannel ? { imageChannel: job.quote!.imageChannel } : {}) }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source(user, job));
    const record = await readKvDocument(user.id, 'request', childId);
    await saveKvDocument(user.id, 'request', childId, record.revision, { ...record.data, state: 'accepted' });
  } catch (error) {
    const expected = error instanceof StudioError || error instanceof AuthError || studioBusinessErrorStatus(error) !== null;
    const receipt = expected ? await rejectStudioSubmission(user.id, childId, studioSubmitFailureDetail(error)) : null;
    const record = await readKvDocument(user.id, 'request', childId);
    await saveKvDocument(user.id, 'request', childId, record.revision, { ...record.data,
      state: receipt?.state === 'rejected' ? 'rejected' : 'unknown', error: error instanceof Error ? error.message.slice(0, 500) : '提交结果待确认' });
  }
}

export async function stopKvBatch(user: SessionUser, id: string) {
  requestId(id);
  for (let attempt = 0; attempt < 2; attempt++) {
    const record = await optionalDocument(user.id, 'batch', id);
    if (record?.data.stopped) return { id, stopped: true };
    const stopped: KvBatch = record ? { ...(record.data as KvBatch), stopped: true } : {
      id, sourceHash: '', state: 'preparing', archive: null, createdAt: Date.now(), jobIds: [], confirmed: false, stopped: true,
    };
    try {
      // The same parent key and zero-revision create serialize a stop that arrives before quotation.
      await saveKvDocument(user.id, 'batch', id, record?.revision || 0, stopped);
      return { id, stopped: true };
    } catch (error) {
      const knownContention = error instanceof AuthError && error.status === 409
        || ['P2002', 'P2034'].includes(String((error as { code?: string })?.code));
      if (!knownContention || attempt) throw error;
      // A quote or admission changed this exact original key. Fresh-read once and stop that record.
    }
  }
  throw new AuthError('停止结果尚未确认，请核对原编号', 409);
}

/** Same-account, same-draft discovery only. This never restores a client context or submits a request. */
export async function activeKvBatches(user: SessionUser, draftIdValue: unknown) {
  const draftId = kvId(draftIdValue), prefix = `zaojing-kv:v1:${user.id}:batch:`;
  const records = await prisma.platformSetting.findMany({ where: { key: { startsWith: prefix } }, orderBy: { updated_at: 'desc' } });
  const active: JsonObject[] = [];
  for (const row of records) {
    const document = JSON.parse(row.value_json), batch = document.data as KvBatch;
    if (document.ownerId !== user.id || document.kind !== 'batch' || document.id !== batch.id || batch.draftId !== draftId) continue;
    const summary = { id: batch.id, title: batch.archive?.title || '造境 KV 原操作', createdAt: batch.createdAt, done: false, active: true };
    if (batch.state !== 'ready' && !batch.stopped) {
      active.push({ ...summary, state: document.data.requoting ? '重新报价待确认' : '原报价准备待确认', unknown: true, prepared: true });
      continue;
    }
    if (batch.state !== 'ready' && batch.stopped && !document.data.requoting) continue;
    let unknown = false, running = false, prepared = false, deliveryPending = false;
    const issues: string[] = [];
    try {
      const jobs = await jobsFor(user.id, batch);
      for (const job of jobs) {
        if (job.state === 'prepared') { prepared ||= !batch.stopped; continue; }
        const receipt = await readStudioSubmitReceipt(user.id, job.id);
        const batchId = createHash('sha256').update(`${user.id}:${job.id}`).digest('hex');
        const tasks = await withLegacyImageReasons(await prisma.imageStudioTask.findMany({ where: { owner_id: user.id, batch_id: batchId },
          select: { id: true, error: true, status: true, asset_id: true, usage_json: true } }));
        if (!tasks.length && !['closed', 'rejected'].includes(receipt.state)) unknown = true;
        for (const task of tasks) {
          const state = publicImageTaskStatus(task.status);
          if (studioTaskHasViewableOutput(task)) continue;
          if (state === 'uncertain' || state === 'failed') {
            const reason = externalStudioTaskError(task.error, state);
            if (reason) issues.push(jobs.length > 1 ? `第 ${job.index + 1} 张：${reason}` : reason);
          }
          if (state === 'succeeded') deliveryPending = true;
          else if (['uncertain', 'pending_reconciliation'].includes(state)) unknown = true;
          else if (!['failed', 'cancelled'].includes(state)) running = true;
        }
      }
    } catch { unknown = true; }
    // Actual terminal children end the active operation even before lazy history materialization.
    if (unknown || running || prepared || deliveryPending) active.push({ ...summary, unknown, prepared, deliveryPending,
      state: issues.join('；') || (unknown ? '原任务状态待核对' : deliveryPending ? '成图交付待核对' : running ? '生成中' : '费用待确认') });
  }
  return active;
}

export async function kvBatchResult(user: SessionUser, id: string, options: { readOnly?: boolean } = {}) {
  const record = await readKvDocument(user.id, 'batch', requestId(id)), batch = record.data as KvBatch;
  if (batch.state !== 'ready' && batch.stopped && !record.data.requoting)
    return { id, state: '已停止未受理报价', done: true, stopped: true, images: [], items: [] };
  // A stopped reprice may still have older accepted children. Keep querying those originals.
  if (batch.state !== 'ready' && !batch.stopped) return { id, state: record.data.requoting ? '重新报价尚未完成，请按原号继续报价' : '报价准备尚未完成，请恢复原输入继续核对', done: false, stopped: false, images: [], unknown: true, quotePreparing: !record.data.requoting, prepared: Boolean(record.data.requoting), requiresRequote: Boolean(record.data.requoting), quote: { id }, items: [] };
  const jobs = await jobsFor(user.id, batch), items: JsonObject[] = [];
  const images: string[] = [], delivered: { index: number; assetId: string }[] = [];
  let unknown = false, running = false, deliveryPending = false;
  for (const job of jobs) {
    if (job.state === 'prepared') { items.push({ id: job.id, index: job.index, name: job.name, state: batch.stopped ? 'cancelled' : 'prepared' }); continue; }
    const receipt = await readStudioSubmitReceipt(user.id, job.id);
    const batchId = createHash('sha256').update(`${user.id}:${job.id}`).digest('hex');
    const tasks = await withLegacyImageReasons(await prisma.imageStudioTask.findMany({ where: { owner_id: user.id, batch_id: batchId },
      select: { id: true, asset_id: true, status: true, error: true, usage_json: true, billing_status: true, actual_credits: true, unit_credits: true } }));
    let childUnknown = !tasks.length && !['rejected', 'closed'].includes(receipt.state);
    for (const task of tasks) {
      const state = publicImageTaskStatus(task.status), usable = studioTaskHasViewableOutput(task);
      if (!usable && ['uncertain', 'pending_reconciliation'].includes(state)) childUnknown = true;
      else if (!usable && !['failed', 'cancelled', 'succeeded'].includes(state)) running = true;
      const error = usable ? null : externalStudioTaskError(task.error, state, false);
      const item: JsonObject = { id: job.id, taskId: task.id, index: job.index, name: job.name, state, error, assetId: usable ? task.asset_id : null,
        billingStatus: publicPricingBillingState(task.billing_status), chargedCredits: task.actual_credits, quotedCredits: job.quote?.estimatedCredits };
      if (usable && task.asset_id) {
        try {
          const { asset, bytes } = await kvImageBytes(user, task.asset_id);
          if (!bytes.length) throw new AuthError('成图文件为空', 422);
          images.push(`data:${asset.mime_type};base64,${bytes.toString('base64')}`);
          delivered.push({ index: job.index, assetId: task.asset_id });
          item.delivered = true;
        } catch {
          deliveryPending = true;
          item.deliveryError = '原任务已有成图记录，图片暂不可读取；请按原号核对，费用状态保持原记录';
        }
      } else if (state === 'succeeded') {
        deliveryPending = true;
        item.deliveryError = '原任务标记成功，但尚未找到可读取的成图；请按原号核对，未重新生成';
      }
      items.push(item);
    }
    if (!tasks.length) items.push({ id: job.id, index: job.index, name: job.name,
      state: childUnknown ? 'unknown' : receipt.state, error: receipt.state === 'rejected' ? job.error || receipt.message : receipt.message });
    unknown ||= childUnknown;
  }
  const prepared = !batch.stopped && jobs.some(job => job.state === 'prepared');
  const done = !unknown && !running && !prepared && !deliveryPending;
  let saveError: string | undefined = deliveryPending ? '部分原任务的成图尚不可读取，其他可用图片继续保留；请核对原号，不要重复生成' : undefined;
  if (delivered.length && !options.readOnly) {
    try {
      await captureKvOutputs(user, batch, jobs, delivered, done);
      if (!deliveryPending) await writeKvDeliveryWarning(user.id, batch.id, null);
    }
    catch { saveError = '原图已保留，写入设计历史暂未成功；请核对原号继续保存，无需重新生成'; }
  }
  if (deliveryPending && !options.readOnly) {
    try { await writeKvDeliveryWarning(user.id, batch.id, saveError!); }
    catch { /* The response still exposes deliveryPending if notice storage is unavailable. */ }
  }
  if (done && !saveError && !options.readOnly) await markKvMaterialized(user.id, await readKvDocument(user.id, 'batch', batch.id));
  const errors = items.flatMap(item => {
    const reason = item.deliveryError || (['failed', 'rejected', 'uncertain'].includes(item.state) ? item.error : null);
    if (!reason) return [];
    return [items.length > 1 ? `第 ${item.index + 1} 张：${reason}` : reason];
  });
  if (saveError && errors.length) saveError = [...errors, ...(deliveryPending ? [] : [saveError])].join('；');
  const closed = done && !images.length && items.some(item => item.state === 'closed');
  return { id, state: unknown ? errors.join('；') || '提交结果待确认，请核对原号' : deliveryPending ? '部分成图交付待核对' : running ? `生成中，已完成 ${images.length} / ${jobs.length}` : prepared ? '费用待确认或尚有未受理项' : batch.stopped ? '已停止未受理项' : closed ? '已结束未生成' : errors.length ? images.length ? '部分完成' : '失败' : images.length === jobs.length ? '完成' : images.length ? '部分完成，部分项已结束未生成' : '已结束未交付图片',
    done, stopped: batch.stopped, closed, noOutput: done && !images.length, images, unknown, prepared, deliveryPending, items, ...(saveError ? { saveError } : {}), imageIndexes: delivered.map(item => item.index),
    ...(errors.length ? { error: errors.join('\n') } : {}), quote: projectQuote(record, jobs) };
}

async function captureKvOutputs(user: SessionUser, batch: KvBatch, jobs: KvJob[], delivered: { index: number; assetId: string }[], complete = false) {
  if (!batch.archive?.st) return;
  const id = `work:${batch.id}`, existing = await optionalDocument(user.id, 'work', id);
  if (existing && (existing.archived || !existing.data.raw)) return;
  const previous = existing?.data || null;
  const captured = delivered.map(item => ({ index: item.index, assetId: item.assetId }));
  if (previous && hash(previous.captured) === hash(captured) && previous.capturedComplete === complete) return;
  const candidates = [...(batch.archive.previous || [])];
  for (const item of delivered) {
    const job = jobs[item.index], bg = { $pic: item.assetId };
    const st = { ...batch.archive.st, bg, role: '', generated: true, engine: 'sd2', crops: {},
      generation: { ...batch.archive.generation, prompt: job.body.prompt, name: job.name, model: job.body.model, requestId: job.id } };
    candidates.push({ st, src: bg });
  }
  const focus = batch.archive.previous?.length || 0;
  await kvLibrary(user, { op: 'put', row: { id, kind: 'work', time: batch.createdAt, raw: true, captured, capturedComplete: complete,
    title: batch.archive.title || '造境 KV 原图', source: '生成原图', manual: false,
    batch: candidates, focus, st: candidates[focus].st, src: candidates[focus].src, ...(existing ? { _revision: existing.revision } : {}) } });
}

/** Materialize only already accepted originals when history is opened after the browser was closed. */
export async function syncKvDeliveries(user: SessionUser) {
  const prefix = `zaojing-kv:v1:${user.id}:batch:`;
  const records = await prisma.platformSetting.findMany({ where: { key: { startsWith: prefix } }, orderBy: { updated_at: 'desc' } });
  for (const record of records) {
    const data = JSON.parse(record.value_json).data, batch = data as KvBatch;
    const stoppedReprice = batch.stopped && data.requoting;
    if ((batch.state !== 'ready' || !batch.confirmed) && !stoppedReprice || !batch.archive?.st || data.materialized) continue;
    try {
      const existing = await optionalDocument(user.id, 'work', `work:${batch.id}`);
      if (existing && (existing.archived || !existing.data.raw || existing.data.capturedComplete)) {
        await writeKvDeliveryWarning(user.id, batch.id, null);
        continue;
      }
      const jobs = await jobsFor(user.id, batch), delivered = [];
      let complete = true, deliveryPending = false;
      for (const job of jobs) {
        if (job.state === 'prepared') { complete = batch.stopped && complete; continue; }
        const batchId = createHash('sha256').update(`${user.id}:${job.id}`).digest('hex');
        const tasks = await prisma.imageStudioTask.findMany({ where: { owner_id: user.id, batch_id: batchId },
          select: { status: true, asset_id: true, usage_json: true } });
        if (!tasks.length && job.state !== 'rejected' || tasks.some(task => !studioTaskHasViewableOutput(task) && !['failed', 'cancelled'].includes(publicImageTaskStatus(task.status)))) complete = false;
        for (const task of tasks) {
          if (studioTaskHasViewableOutput(task) && task.asset_id) {
            try {
              const { bytes } = await kvImageBytes(user, task.asset_id);
              if (!bytes.length) throw new AuthError('成图文件为空', 422);
              delivered.push({ index: job.index, assetId: task.asset_id });
            } catch { deliveryPending = true; complete = false; }
          } else if (publicImageTaskStatus(task.status) === 'succeeded') { deliveryPending = true; complete = false; }
        }
      }
      if (delivered.length) {
        await captureKvOutputs(user, batch, jobs, delivered, complete);
        if (!deliveryPending) await writeKvDeliveryWarning(user.id, batch.id, null);
        if (complete) await markKvMaterialized(user.id, await readKvDocument(user.id, 'batch', batch.id));
      }
      if (deliveryPending) await writeKvDeliveryWarning(user.id, batch.id, '部分原任务的成图尚不可读取，其他可用图片继续保留；请核对原号，不要重复生成');
    } catch {
      try {
        await writeKvDeliveryWarning(user.id, batch.id, '原图已保留，设计历史补存尚未完成；请按原号核对继续保存，无需重新生成');
      } catch {
        // Storage itself can be unavailable. Leave the batch unmaterialized so the next open retries it.
        console.warn('[zaojing-kv] delivery notice pending', batch.id);
      }
    }
  }
}

async function markKvMaterialized(owner: string, document: Awaited<ReturnType<typeof readKvDocument>>) {
  if (document.data.materialized) return;
  const next = { ...document, revision: document.revision + 1, updatedAt: new Date().toISOString(), data: { ...document.data, materialized: true } };
  // A concurrent stop or draft request wins. The next original query can finish the delivery marker.
  await prisma.platformSetting.updateMany({ where: { key: kvKey(owner, 'batch', document.id), value_json: JSON.stringify(document) }, data: { value_json: JSON.stringify(next) } });
}

async function writeKvDeliveryWarning(owner: string, id: string, message: string | null) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = await readKvDocument(owner, 'batch', id);
    if (message ? current.data.deliveryWarning?.message === message : !current.data.deliveryWarning) return;
    const next = { ...current, revision: current.revision + 1, updatedAt: new Date().toISOString(), data: { ...current.data,
      deliveryWarning: message ? { message, at: new Date().toISOString() } : null } };
    const changed = await prisma.platformSetting.updateMany({ where: { key: kvKey(owner, 'batch', id), value_json: JSON.stringify(current) }, data: { value_json: JSON.stringify(next) } });
    if (changed.count) return;
  }
  throw new AuthError('补存提示尚未写入，原图仍保留', 409);
}

export async function listKvDeliveryWarnings(user: SessionUser) {
  const prefix = `zaojing-kv:v1:${user.id}:batch:`;
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: prefix } }, orderBy: { updated_at: 'desc' } });
  return rows.map(row => JSON.parse(row.value_json).data as JsonObject).filter(batch => batch.deliveryWarning?.message)
    .map(batch => ({ id: batch.id, title: batch.archive?.title || '造境 KV 原图', message: batch.deliveryWarning.message }));
}
