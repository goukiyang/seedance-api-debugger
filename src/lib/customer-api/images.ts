import { withLegacyImageReasons } from '@/lib/image-studio/provider-error-evidence';
import { imageIssue } from '@/lib/image-studio/image-issue.cjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ApiImageRequest, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { siteUploadPathFromUrl } from '@/lib/assets/site-url';
import { getImageStudioSettings } from '@/lib/image-studio/settings';
import { defaultStudioReferencePolicy } from '@/lib/image-studio/reference-policy';
import { prepareImageBillingQuote } from '@/lib/image-studio/billing-quote-service';
import { publicImageTaskStatus, StudioError, studioBusinessErrorStatus, submitStudioBatch } from '@/lib/image-studio/tasks';
import { studioTaskHasViewableOutput } from '@/lib/image-studio/dimension-mismatch';
import { canReadStudioAsset } from '@/lib/image-studio/protected-assets';
import type { StudioHeadlessSource } from '@/lib/image-studio/headless-source';
import { MAX_STUDIO_GENERATED_BYTES } from '@/lib/image-studio/limits';
import { resolveImageGenerationRequestChannel } from '@/lib/integrations/image-generation-defaults';
import { captureImageGenerationRequestChannel, ImageGenerationChannelError } from '@/lib/integrations/image-generation';
import type { ImageGenerationChannelSnapshot } from '@/lib/integrations/image-generation-channel';
import { sumCredits } from '@/lib/credits/precision';
import { CustomerApiError, digest, recheckApiContext, type ApiContext } from './auth';
import { customerApiTaskUrl } from './api-links';
import { apiFolderAssignmentKey, parseApiFolderId, recordApiFolderAssignment, requireApiFolder, resolveApiAssetFolders } from './asset-folders';
import { budgetPeriod } from './contracts';
import { assertImageModel, imageInputHash, imageRequestFingerprint, normalizeImageInput, type ApiImageInput } from './image-contracts';

type Client = Prisma.TransactionClient | typeof prisma;
type StoredPricing = { billingQuoteId: string | null; billingMode: 'fixed' | 'actual'; unitCredits: number; estimatedCredits: number;
  revision: number; pricingRevision?: string; imageChannel?: ImageGenerationChannelSnapshot; channelId: string };

/** The site image request id for a customer request: stable, so a retried submission finds the same batch. */
function studioRequestId(customerId: string, requestId: string) {
  return `api-${digest(`customer-image:${customerId}:${requestId}`).slice(0, 60)}`;
}

function assertImageMember(context: ApiContext) {
  // External customers stay on video until an administrator-priced image contract exists for them.
  if (context.product !== 'image' || context.user.account_type !== 'internal') {
    throw new CustomerApiError('IMAGE_API_UNAVAILABLE', '图片 API 目前只向已获批准的站内成员开放。', 403);
  }
}

async function referenceAssets(client: Client, context: ApiContext, ids: string[]) {
  const records = [];
  for (const id of ids) {
    const row = await client.apiAsset.findFirst({ where: { id, customer_id: context.customer.id, active: true } });
    const source = row && await client.asset.findUnique({ where: { id: row.asset_id } });
    if (!row || !source || source.owner_id !== context.user.id || source.status !== 'active' || source.type !== 'image'
      || source.hash !== row.sha256 || source.mime_type !== row.mime_type
      || !await canReadStudioAsset(context.user, source, client as Prisma.TransactionClient)) {
      throw new CustomerApiError('ASSET_NOT_FOUND', '参考图不存在或当前不可使用。', 404);
    }
    records.push({ id: row.id, assetId: source.id, version: row.source_version });
  }
  return records;
}

async function studioBody(context: ApiContext, input: ApiImageInput, requestId: string, assetIds: string[], revision: number, channel?: { channelId: string; imageChannel?: ImageGenerationChannelSnapshot }) {
  const channelId = channel?.channelId ?? (await resolveImageGenerationRequestChannel(input.model, undefined, prisma, input.quality) || 'original');
  const imageChannel = channel ? channel.imageChannel
    : channelId !== 'original' ? await captureImageGenerationRequestChannel(input.model, input.quality, channelId) : undefined;
  return { requestId, projectId: context.customer.project_id, prompt: input.prompt, count: input.count, revision,
    model: input.model, channelId, ...(imageChannel ? { imageChannel } : {}), quality: input.quality, resolution: input.resolution,
    aspectRatio: input.aspect_ratio, referenceIds: assetIds,
    draft: { styleGroupIds: [], skillIds: [], referencePolicy: { ...defaultStudioReferencePolicy(assetIds), primaryIds: assetIds, useFixedReferences: false } } };
}

function headless(context: ApiContext, requestId: string, onAccepted: (tx: Prisma.TransactionClient, batchId: string) => Promise<void> = async () => {
  throw new Error('A quote never accepts tasks');
}): StudioHeadlessSource {
  return { kind: 'customer_api', ownerId: context.user.id, requestId, customerId: context.customer.id,
    keyId: context.key.id, agentId: context.key.agent_id, onAccepted };
}

/** Site errors keep their message for members; the code tells the client whether to requote or retry. */
function siteFailure(error: unknown): never {
  if (error instanceof CustomerApiError) throw error;
  if (error instanceof Error && error.message.startsWith('点数不足')) throw new CustomerApiError('INSUFFICIENT_BALANCE', '该账号的可用积分不足。', 402);
  if (error instanceof ImageGenerationChannelError
    && ['image_channel_model_not_enabled', 'image_channel_not_available', 'image_channel_not_ready'].includes(error.code)) {
    throw new CustomerApiError('MODEL_UNAVAILABLE', error.message, 409);
  }
  const status = error instanceof StudioError ? error.status : error instanceof ImageGenerationChannelError ? error.status : studioBusinessErrorStatus(error);
  if (!status) throw error;
  const message = error instanceof Error ? error.message : '本次尚未受理。';
  if (status === 409 && /报价|价格|收费|修订|规格|设置已更新|通道/.test(message)) throw new CustomerApiError('QUOTE_CHANGED', message, 409);
  if (status === 429) throw new CustomerApiError('CONCURRENCY_LIMIT', message, 429);
  throw new CustomerApiError('REQUEST_NOT_ACCEPTED', message, status >= 400 && status < 500 ? status : 503);
}

export async function createImageQuote(context: ApiContext, body: Record<string, unknown>) {
  if (Object.keys(body).some(k => !['input', 'max_cost_points'].includes(k))) throw new CustomerApiError('UNKNOWN_FIELD', '报价包含不支持的字段。');
  const input = normalizeImageInput(body.input);
  const maxCost = body.max_cost_points;
  if (typeof maxCost !== 'number' || !Number.isFinite(maxCost) || maxCost <= 0 || maxCost > 10_000_000) throw new CustomerApiError('COST_CEILING_REQUIRED', '需要明确的 max_cost_points。');
  assertImageMember(context); assertImageModel(context, input.model);
  const fresh = await prisma.$transaction(tx => recheckApiContext(tx, context, 'image:write'));
  const assets = await referenceAssets(prisma, fresh, input.reference_assets);
  const settings = await getImageStudioSettings();
  const requestId = `apiq-${randomUUID()}`;
  let studio: Awaited<ReturnType<typeof studioBody>>;
  let quote: Awaited<ReturnType<typeof prepareImageBillingQuote>>;
  try {
    studio = await studioBody(fresh, input, requestId, assets.map(a => a.assetId), settings.revision);
    quote = await prepareImageBillingQuote(fresh.user.id, studio, undefined, undefined, undefined, 0, undefined, headless(fresh, requestId));
  } catch (error) {
    siteFailure(error);
  }
  if (quote.estimatedCredits > maxCost) throw new CustomerApiError('COST_CEILING', '报价超过本次费用上限。', 409);
  const pricing: StoredPricing = { billingQuoteId: quote.billingQuoteId, billingMode: quote.billingMode, unitCredits: quote.unitCredits,
    estimatedCredits: quote.estimatedCredits, revision: settings.revision, pricingRevision: quote.pricingRevision,
    imageChannel: quote.imageChannel ?? studio.imageChannel, channelId: studio.channelId };
  const expiresAt = new Date(Math.min(Date.parse(quote.expiresAt) || Date.now(), Date.now() + 10 * 60_000));
  const row = await prisma.apiQuote.create({ data: { customer_id: fresh.customer.id, product: 'image', input_json: JSON.stringify(input),
    input_hash: imageInputHash(input), asset_versions_json: JSON.stringify(assets.map(a => ({ id: a.id, version: a.version }))),
    pricing_json: JSON.stringify(pricing), customer_revision: fresh.customer.revision, rate_id: 'site-image', rate_revision: settings.revision,
    points: quote.estimatedCredits, max_cost_points: maxCost, expires_at: expiresAt } });
  return { id: row.id, input, points: row.points, unit_points: quote.unitCredits, billing_mode: quote.billingMode,
    max_cost_points: row.max_cost_points, expires_at: row.expires_at.toISOString() };
}

export async function originalImageRequest(context: ApiContext, requestId: string, fingerprint?: string) {
  const original = await prisma.apiImageRequest.findUnique({ where: { customer_id_request_id: { customer_id: context.customer.id, request_id: requestId } } });
  if (original && fingerprint && original.fingerprint !== fingerprint) throw new CustomerApiError('IDEMPOTENCY_CONFLICT', '原请求号已用于不同内容；请查询原请求。', 409);
  return original;
}

export async function submitImageTask(context: ApiContext, requestId: string, body: Record<string, unknown>) {
  if (Object.keys(body).some(k => !['quote_id', 'input', 'folder_id'].includes(k)) || typeof body.quote_id !== 'string' || body.quote_id.length > 128) {
    throw new CustomerApiError('INVALID_INPUT', '需要 quote_id 与 input，不接受站内归属参数。');
  }
  const input = normalizeImageInput(body.input);
  const folderId = parseApiFolderId(body.folder_id);
  const fingerprint = imageRequestFingerprint(input) + (folderId ? ':folder:' + folderId : '');
  assertImageMember(context);
  const original = await originalImageRequest(context, requestId, fingerprint);
  if (original) return { receipt: original, accepted: false };
  if (folderId) await requireApiFolder(prisma, context, folderId);
  assertImageModel(context, input.model);
  const quote = await prisma.apiQuote.findFirst({ where: { id: body.quote_id, customer_id: context.customer.id, product: 'image' } });
  if (!quote) throw new CustomerApiError('QUOTE_NOT_FOUND', '报价不存在。', 404);
  if (quote.expires_at.getTime() <= Date.now() || quote.customer_revision !== context.customer.revision || quote.input_hash !== imageInputHash(input)) {
    throw new CustomerApiError('QUOTE_CHANGED', '报价已过期或输入已变化，请重新报价。', 409);
  }
  const assets = await referenceAssets(prisma, context, input.reference_assets);
  if (JSON.stringify(assets.map(a => ({ id: a.id, version: a.version }))) !== quote.asset_versions_json) throw new CustomerApiError('ASSET_CHANGED', '参考图已变化，请重新报价。', 409);
  const pricing = JSON.parse(quote.pricing_json) as StoredPricing;
  const studioId = studioRequestId(context.customer.id, requestId);
  const studio = await studioBody(context, input, studioId, assets.map(a => a.assetId), pricing.revision,
    { channelId: pricing.channelId, imageChannel: pricing.imageChannel });
  const period = budgetPeriod(context.customer.timezone);
  const accept = async (tx: Prisma.TransactionClient, batchId: string) => {
    const fresh = await recheckApiContext(tx, context, 'image:write');
    assertImageModel(fresh, input.model);
    if (await tx.apiImageRequest.findUnique({ where: { quote_id: quote.id }, select: { id: true } })) {
      throw new CustomerApiError('QUOTE_CHANGED', '此报价已用于另一个请求，请重新报价。', 409);
    }
    await tx.apiImageRequest.create({ data: { customer_id: fresh.customer.id, request_id: requestId, fingerprint, agent_id: fresh.key.agent_id,
      key_id: fresh.key.id, batch_id: batchId, quote_id: quote.id, count: input.count, reserved_points: quote.points,
      day_key: period.day, month_key: period.month, timezone: fresh.customer.timezone } });
    if (folderId) await recordApiFolderAssignment(tx, { ownerId: fresh.user.id, product: 'image', id: batchId }, folderId);
  };
  try {
    await submitStudioBatch(context.user.id, { ...studio, ...(pricing.billingQuoteId ? { billingQuoteId: pricing.billingQuoteId } : {}),
      maxEstimatedCost: quote.points, ...(pricing.pricingRevision ? { pricingRevision: pricing.pricingRevision } : {}) },
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, headless(context, studioId, accept));
  } catch (error) {
    const accepted = await originalImageRequest(context, requestId, fingerprint);
    if (accepted) return { receipt: accepted, accepted: false };
    siteFailure(error);
  }
  const receipt = await originalImageRequest(context, requestId, fingerprint);
  if (!receipt) throw new CustomerApiError('SUBMISSION_UNCONFIRMED', '提交结果待确认，请用原请求号查询，不要换号重发。', 503);
  return { receipt, accepted: true };
}

export async function ownImageRequest(context: ApiContext, id: string) {
  const receipt = await prisma.apiImageRequest.findFirst({ where: { id, customer_id: context.customer.id } });
  if (!receipt) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  return receipt;
}

async function batchTasks(context: ApiContext, receipt: ApiImageRequest) {
  if (receipt.customer_id !== context.customer.id) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  return prisma.imageStudioTask.findMany({ where: { batch_id: receipt.batch_id, owner_id: context.user.id }, orderBy: { ordinal: 'asc' } });
}

const TERMINAL = new Set(['succeeded', 'failed', 'cancelled']);
export async function projectImageRequest(context: ApiContext, receipt: ApiImageRequest) {
  const tasks = await withLegacyImageReasons(await batchTasks(context, receipt));
  if (!tasks.length) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  const ledgers = await prisma.creditLedger.findMany({ where: { related_task_id: { in: tasks.map(t => t.id) }, user_id: context.user.id,
    type: { in: ['task_success_deduct', 'task_failed_refund', 'task_billing_release'] } }, select: { related_task_id: true, type: true, amount: true } });
  const self = customerApiTaskUrl('images', receipt.id);
  const images = tasks.map((task, index) => {
    const raw = publicImageTaskStatus(task.status);
    const status = raw === 'canceled' ? 'cancelled' : raw;
    const ready = studioTaskHasViewableOutput(task) && task.status === 'succeeded';
    const reviewRequired = status === 'uncertain';
    const issue = imageIssue(status, task.error);
    return { index, status: ['queued', 'running', 'succeeded', 'failed', 'cancelled'].includes(status) ? status : 'running',
      content_url: ready ? `/api/v1/images/tasks/${receipt.id}/images/${index}/content` : null,
      links: { content: ready ? `${self}/images/${index}/content` : null },
      review_required: reviewRequired,
      error: issue?.message ?? null,
      issue: issue ? { code: issue.code } : null };
  });
  const done = images.every(image => TERMINAL.has(image.status));
  const reviewRequired = !done && images.every(image => image.review_required || TERMINAL.has(image.status));
  const succeeded = images.filter(image => image.status === 'succeeded').length;
  const status = !done ? images.some(image => image.status === 'running') ? 'running' : 'queued'
    : succeeded === images.length ? 'succeeded' : succeeded ? 'partially_succeeded' : images.every(image => image.status === 'cancelled') ? 'cancelled' : 'failed';
  const charged = sumCredits(ledgers.filter(l => l.type === 'task_success_deduct').map(l => Math.abs(l.amount)));
  const settled = new Set(ledgers.filter(l => l.type !== 'task_billing_release').map(l => l.related_task_id)).size === tasks.length;
  const folderRef = { ownerId: context.user.id, product: 'image' as const, id: receipt.batch_id };
  const folder = (await resolveApiAssetFolders([folderRef])).get(apiFolderAssignmentKey(folderRef));
  return { id: receipt.id, request_id: receipt.request_id, agent_id: receipt.agent_id, status, images,
    links: { self, content: null, recover_delivery: null },
    ...(folder ? { folder_id: folder.id } : {}),
    fee_status: settled ? charged > 0 ? 'charged' : 'refunded' : 'reserved', reserved_points: receipt.reserved_points,
    charged_points: settled ? charged : null, retry_after_seconds: done || reviewRequired ? null : 5,
    review_required: reviewRequired, resubmit_allowed: false,
    created_at: receipt.created_at.toISOString(),
    completed_at: done ? new Date(Math.max(...tasks.map(t => (t.finished_at ?? t.updated_at).getTime()))).toISOString() : null };
}

export async function imageContentFile(context: ApiContext, receipt: ApiImageRequest, index: number) {
  const tasks = await batchTasks(context, receipt);
  const task = tasks[index];
  if (!task) throw new CustomerApiError('TASK_NOT_FOUND', '图片不存在。', 404);
  if (task.status !== 'succeeded' || !studioTaskHasViewableOutput(task) || !task.asset_id) {
    const [original] = await withLegacyImageReasons([task]);
    const status = publicImageTaskStatus(original.status);
    const issue = imageIssue(status, original.error);
    const message = ['cancelled', 'canceled'].includes(status) ? '任务已取消'
      : status === 'succeeded' ? '原图暂不可用' : '图片尚未准备好，请继续查询原任务。';
    throw new CustomerApiError('CONTENT_NOT_READY', issue?.message ?? message, 409);
  }
  const asset = await prisma.asset.findFirst({ where: { id: task.asset_id, owner_id: context.user.id, status: 'active', type: 'image' } });
  const local = asset && siteUploadPathFromUrl(asset.original_url);
  if (!asset || !local || !await canReadStudioAsset(context.user, asset)) throw new CustomerApiError('CONTENT_UNAVAILABLE', '原图暂不可用。', 409);
  const root = await fs.realpath(path.join(process.cwd(), 'public/uploads'));
  const file = await fs.realpath(path.resolve(process.cwd(), 'public', local.replace(/^\/+/, ''))).catch(() => null);
  const stat = file && await fs.stat(file);
  if (!file || !file.startsWith(`${root}${path.sep}`) || !stat || !stat.isFile() || stat.size > MAX_STUDIO_GENERATED_BYTES) {
    throw new CustomerApiError('CONTENT_UNAVAILABLE', '原图暂不可用。', 409);
  }
  const extension = asset.mime_type === 'image/jpeg' ? 'jpg' : asset.mime_type === 'image/webp' ? 'webp' : 'png';
  return { file, bytes: stat.size, mime: asset.mime_type, filename: `${receipt.id}-${index + 1}.${extension}` };
}
