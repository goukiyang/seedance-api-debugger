import type { NextRequest } from 'next/server';
import type { ApiQuote } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { SITE_UPLOAD_MAX_SIZE_BY_KIND } from '@/lib/assets/site-upload';
import { AuthError } from '@/lib/auth/session';
import { getAiMediaKitApiSettings, isAiMediaKitApiReady } from '@/lib/integrations/aimediakit';
import { quoteVideoPricing, videoPricingError, type VideoPricingQuote } from '@/lib/pricing/video';
import { assertCanViewTask } from '@/lib/projects/permissions';
import { enhanceVideoSourcePricing } from '@/lib/tasks/enhance-video-create';
import { bindApiVideoReceipt, lockApiVideoRequest, originalApiRequest, rememberRejectedApiRequest, submissionRetry } from './admission';
import { apiError, apiJson, CUSTOMER_API_REQUEST_PREFIX, CustomerApiError, digest, recheckApiContext, type ApiContext, type ApiTx } from './auth';
import { budgetPeriod } from './contracts';
import { createEnhanceApiVideo } from './enhance-create.server';
import { apiOutputFile } from './output';
import { projectApiTask } from './tasks';

const quoteProduct = 'video_enhance';
const resolutions = ['720p', '1080p', '2k', '4k'] as const;
type EnhanceInput = {
  source_id: string;
  resolution: typeof resolutions[number];
  tool_version: 'standard' | 'professional';
  fps: 30 | 60 | null;
};

function assertInternalVideoCustomer(context: ApiContext) {
  if (context.user.account_type !== 'internal') {
    throw new CustomerApiError('ENHANCE_NOT_ENABLED', '视频超分创建仅向已获批的站内视频客户开放。', 403);
  }
}

function sourceNotFound() {
  return new CustomerApiError('SOURCE_TASK_NOT_FOUND', '找不到当前客户有权超分的原片。', 404);
}

function normalizeInput(value: unknown): EnhanceInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CustomerApiError('INVALID_INPUT', '需要完整的超分 input。');
  }
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !['source_id', 'resolution', 'tool_version', 'fps'].includes(key))
    || typeof input.source_id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.source_id)
    || !resolutions.some(resolution => resolution === input.resolution)
    || (input.tool_version !== 'standard' && input.tool_version !== 'professional')
    || (input.fps !== null && input.fps !== 30 && input.fps !== 60)) {
    throw new CustomerApiError('INVALID_INPUT', '请核对原片编号、目标分辨率、版本和帧率。');
  }
  return {
    source_id: input.source_id, resolution: input.resolution as EnhanceInput['resolution'],
    tool_version: input.tool_version, fps: input.fps,
  };
}

async function resolveSourceId(context: ApiContext, id: string) {
  const match = await prisma.apiRequest.findFirst({
    where: { customer_id: context.customer.id, OR: [{ id }, { task_id: id }] }, select: { task_id: true },
  });
  if (!match) throw sourceNotFound();
  return match.task_id;
}

async function readSource(tx: ApiTx, context: ApiContext, id: string) {
  const receipt = await tx.apiRequest.findFirst({ where: { task_id: id, customer_id: context.customer.id }, include: { task: {
    select: { id: true, user_id: true, source_type: true, project_id: true, retention_status: true,
      local_status: true, generation_mode: true, duration: true, raw_status_response: true },
  } } });
  const source = receipt?.task;
  if (!source || source.source_type !== 'customer_api' || source.user_id !== context.user.id) throw sourceNotFound();
  try { await assertCanViewTask(context.user, source, tx); }
  catch (error) { if (error instanceof AuthError) throw sourceNotFound(); throw error; }
  if (source.generation_mode === 'enhance_video') {
    throw new CustomerApiError('SOURCE_TASK_UNSUPPORTED', '请选择原始生成视频。');
  }
  if (source.local_status !== 'succeeded') {
    throw new CustomerApiError('SOURCE_NOT_READY', '原片尚未生成成功。', 409);
  }
  const file = await apiOutputFile(source.id, tx).catch(() => null);
  if (!file) {
    throw new CustomerApiError('SOURCE_VIDEO_UNAVAILABLE', '原片尚未保存或文件已不可读。', 409);
  }
  const metadata = enhanceVideoSourcePricing(source);
  const duration = source.duration ?? (metadata.sourceDuration ? Math.ceil(metadata.sourceDuration) : null);
  if (!duration) throw new CustomerApiError('SOURCE_METADATA_UNAVAILABLE', '无法核对原片时长。', 409);
  return { duration, metadata,
    version: JSON.stringify([receipt.id, receipt.output_version, file.bytes, file.sha256, duration, metadata]) };
}

async function validateQuote(tx: ApiTx, context: ApiContext, quote: ApiQuote, input: EnhanceInput) {
  if (quote.customer_revision !== context.customer.revision || quote.expires_at.getTime() <= Date.now()
    || quote.input_hash !== digest(JSON.stringify(input))) {
    throw new CustomerApiError('QUOTE_CHANGED', '报价已过期或参数已变化，请重新报价。', 409);
  }
  const source = await readSource(tx, context, input.source_id);
  if (source.version !== quote.asset_versions_json) {
    throw new CustomerApiError('QUOTE_CHANGED', '原片版本已变化，请重新报价。', 409);
  }
  return source;
}

export async function createApiEnhanceQuote(context: ApiContext, body: Record<string, unknown>) {
  assertInternalVideoCustomer(context);
  if (Object.keys(body).some(key => !['input', 'max_cost_points'].includes(key))) {
    throw new CustomerApiError('INVALID_INPUT', '报价包含不支持的字段。');
  }
  const input = normalizeInput(body.input);
  const limit = body.max_cost_points;
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0 || limit > 10_000_000) {
    throw new CustomerApiError('COST_CEILING_REQUIRED', '需要明确的 max_cost_points。');
  }
  input.source_id = await resolveSourceId(context, input.source_id);
  return prisma.$transaction(async tx => {
    const fresh = await recheckApiContext(tx, context, 'video:write');
    assertInternalVideoCustomer(fresh);
    if (!isAiMediaKitApiReady(await getAiMediaKitApiSettings(tx))) {
      throw new CustomerApiError('PROVIDER_UNAVAILABLE', '超分服务暂未就绪。', 503);
    }
    const source = await readSource(tx, fresh, input.source_id);
    if (input.fps === null && !source.metadata.sourceFps) {
      throw new CustomerApiError('SOURCE_FPS_UNKNOWN', '原片帧率尚未确认，请明确选择 30 或 60 fps 后重新报价。', 409);
    }
    let price: VideoPricingQuote;
    try {
      price = await quoteVideoPricing({
        provider: 'volcengine_mediakit', model: 'enhance-video', duration: source.duration,
        resolution: input.resolution, toolVersion: input.tool_version, fps: input.fps, ...source.metadata,
      }, tx);
    } catch (error) {
      const problem = videoPricingError(error);
      if (!problem) throw error;
      throw new CustomerApiError('PRICE_REQUIRED', '当前超分规格暂无有效报价。', 409);
    }
    const points = price.pricing.estimatedCost;
    if (points > limit) throw new CustomerApiError('COST_CEILING', '报价超过本次费用上限。', 409);
    const quote = await tx.apiQuote.create({ data: { customer_id: fresh.customer.id, product: quoteProduct,
      input_json: JSON.stringify(input), input_hash: digest(JSON.stringify(input)), asset_versions_json: source.version,
      pricing_json: JSON.stringify(price), customer_revision: fresh.customer.revision,
      rate_id: price.pricing.pricingRuleId!, rate_revision: price.pricing.pricingRuleVersion,
      points, max_cost_points: limit, expires_at: new Date(Date.now() + 10 * 60_000) } });
    return apiJson({ id: quote.id, input, points, max_cost_points: limit, expires_at: quote.expires_at.toISOString() });
  });
}

async function publicEnhanceError(response: Response) {
  const data = await response.json().catch(() => null);
  const code = data?.error;
  if (code === 'INSUFFICIENT_CREDITS') return new CustomerApiError('INSUFFICIENT_BALANCE', '该账号的可用积分不足。', 402);
  if (code === 'SOURCE_VIDEO_UNAVAILABLE') return new CustomerApiError(code, '原片无法读取或暂时无法传入超分服务。', 409);
  if (typeof code === 'string' && code.startsWith('pricing_')) {
    return new CustomerApiError('QUOTE_CHANGED', '超分费率已变化，请重新报价。', 409);
  }
  return new CustomerApiError('REQUEST_NOT_ACCEPTED', '本次超分尚未受理，请核对原片与账号配置。', response.status < 500 ? response.status : 503);
}

export async function submitApiEnhance(request: NextRequest, context: ApiContext, requestId: string, body: Record<string, unknown>) {
  assertInternalVideoCustomer(context);
  if (Object.keys(body).some(key => !['input', 'quote_id'].includes(key))
    || typeof body.quote_id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(body.quote_id)) {
    throw new CustomerApiError('INVALID_INPUT', '需要 quote_id 和完整的超分 input。');
  }
  const input = normalizeInput(body.input);
  input.source_id = await resolveSourceId(context, input.source_id);
  const fingerprint = `customer-api:enhance:${digest(JSON.stringify(input))}`;
  try {
    const existing = await originalApiRequest(context, requestId, fingerprint);
    if (existing) return apiJson(await projectApiTask(context, existing));
    const quote = await prisma.apiQuote.findFirst({
      where: { id: body.quote_id, customer_id: context.customer.id, product: quoteProduct },
    });
    if (!quote) throw new CustomerApiError('QUOTE_NOT_FOUND', '超分报价不存在。', 404);
    const source = await validateQuote(prisma, context, quote, input);
    const settings = await getAiMediaKitApiSettings();
    if (!isAiMediaKitApiReady(settings)) throw new CustomerApiError('PROVIDER_UNAVAILABLE', '超分服务暂未就绪。', 503);
    const priceQuote = JSON.parse(quote.pricing_json) as VideoPricingQuote;
    const response = await createEnhanceApiVideo(request, {
      source_task_id: input.source_id, resolution: input.resolution, tool_version: input.tool_version, fps: input.fps,
      duration: source.duration, project_id: context.customer.project_id, video_card_id: context.customer.video_card_id,
      idempotency_key: CUSTOMER_API_REQUEST_PREFIX + requestId, pricing_revision: priceQuote.revision,
    }, {
      settings,
      source: { source_type: 'customer_api', source_label: '客户 API · 视频超分', source_request_id: requestId,
        source_metadata: { customer_api: true, agent_id: context.key.agent_id, api_key_id: context.key.id } },
      admission: { context, priceQuote,
        async beforeCreate(tx) {
          await lockApiVideoRequest(tx, context, requestId, fingerprint);
          const fresh = await recheckApiContext(tx, context, 'video:write');
          assertInternalVideoCustomer(fresh);
          await validateQuote(tx, fresh, quote, input);
        },
        async bindTask(tx, taskId) {
          await bindApiVideoReceipt(tx, { context, quote, requestId, fingerprint, taskId,
            period: budgetPeriod(context.customer.timezone), outputReserved: BigInt(SITE_UPLOAD_MAX_SIZE_BY_KIND.video),
            configuration: JSON.stringify({ apiKey: settings.api_key, baseUrl: settings.base_url, model: 'enhance-video' }) });
        },
      },
    });
    const receipt = await originalApiRequest(context, requestId, fingerprint);
    if (receipt) return apiJson(await projectApiTask(context, receipt), 202);
    throw await publicEnhanceError(response);
  } catch (error) {
    const receipt = await originalApiRequest(context, requestId, fingerprint);
    if (receipt) return apiJson(await projectApiTask(context, receipt));
    const retry = submissionRetry(error);
    if (retry && error instanceof CustomerApiError) {
      const accepted = await rememberRejectedApiRequest(context, requestId, fingerprint, error.code, retry);
      if (accepted) return apiJson(await projectApiTask(context, accepted));
      return apiError(error, retry);
    }
    throw error;
  }
}
