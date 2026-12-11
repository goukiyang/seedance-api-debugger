/**
 * Seedance Video Generation API Provider
 * 
 * 按官方 Step1/Step2 结构设计：
 * - Step1: create task → 只返回 id
 * - Step2: query status → 返回完整结果含 video_url
 * 
 * Default model: dreamina-seedance-2-0-260128
 * Docs: https://docs.byteplus.com/en/docs/ModelArk/1520757
 */

import type { CreateVideoInput, GenerationMode, LocalStatus, ProviderCreateResponse, ProviderStatusResponse } from '@/types';
import { retryFailure } from '@/lib/generation-retry/contracts';
import { assertPrivateSend, privatePromptFetch } from '@/lib/security/private-prompt-send.server';
import { isPrivatePromptError, type PrivateOrigin } from '@/lib/security/private-prompts.server';
import { privateMultiviewOrigins } from '@/lib/video/private-storage.server';
import { normalizeProviderErrorMessage, providerFailureUserMessage } from './error-message';
import {
  DEFAULT_SEEDANCE_VIDEO_MODEL_ID,
  SEEDANCE_2_5_MODEL_ID,
  SEEDANCE_VIDEO_MODEL_OPTIONS,
  resolveSeedanceVideoModel,
  seedanceRatioFollowsFirstFrame,
  seedanceVideoDurationOptions,
  isSeedanceVideoDuration,
  seedanceVideoDurationError,
  type SeedanceVideoModelOption,
} from './seedance-models';
import { buildSeedanceDraftContent, SeedanceDraftSubmissionError } from './seedance-draft';
import { seedanceVideoEditParameters, type SeedanceProviderInput } from './seedance-video-edit';
import { DEFAULT_SEEDANCE_GATEWAY, SEEDANCE_EXTENSION_RATIO } from './seedance-video-extension';
import { providerCreateDiagnostic, providerCreateKnownFailure, providerSubmissionLookup, type ProviderCreateDiagnostic, type ProviderCreateKnownFailure, type ProviderCreatePhase } from './create-diagnostic';
import { createProviderReferenceMediaRedactor, sanitizeProviderReferenceMedia } from './reference-media-redaction';
import { privateMultiviewFailure } from '../video/multiview-task-privacy';

// ============================================================================
// Environment Configuration
// ============================================================================

const SEEDANCE_API_KEY = process.env.SEEDANCE_API_KEY || '';
const SEEDANCE_BASE_URL = process.env.SEEDANCE_BASE_URL || DEFAULT_SEEDANCE_GATEWAY;

// ============================================================================
// Utilities
// ============================================================================

function maskKey(_key: string): string {
  return '***';
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }

  return undefined;
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }

  return undefined;
}

const sensitiveProviderStatuses = new Set([
  'created', 'init', 'submitted', 'pending', 'queued', 'waiting', 'running', 'processing',
  'generating', 'in_progress', 'progress', 'succeeded', 'success', 'completed', 'done', 'finished',
  'ready', 'failed', 'error', 'failure', 'cancelled', 'canceled', 'aborted', 'rejected', 'expired',
  'timeout', 'unknown',
]);

function sensitiveProviderStatus(data: Record<string, unknown>): string {
  const status = pickString(data, ['status', 'state'])?.trim().toLowerCase();
  return status && sensitiveProviderStatuses.has(status) ? status : 'unknown';
}

function sensitiveCreateFailureState(diagnostic: ProviderCreateDiagnostic): 'failed' | 'unknown' {
  return diagnostic.phase === 'response_validation'
    && diagnostic.http_status !== null
    && (diagnostic.http_status < 200 || diagnostic.http_status >= 300)
    ? 'failed'
    : 'unknown';
}

type SeedanceStatusConsole = Pick<Console, 'log' | 'warn' | 'error'>;
export type SeedanceStatusQueryOptions = {
  sensitiveRecipe?: boolean;
  signal?: AbortSignal;
  fetch?: typeof fetch;
  console?: SeedanceStatusConsole;
};

function sensitiveStatusSummary(httpStatus: number, data: Record<string, unknown>) {
  const content = data.content && typeof data.content === 'object' && !Array.isArray(data.content)
    ? data.content as Record<string, unknown>
    : null;
  const billingFields = ['actual_cost', 'actualCost', 'currency_or_credit_type', 'currencyOrCreditType',
    'currency', 'billing_status', 'billingStatus', 'billing_time', 'billingTime'];
  return {
    http_status: httpStatus,
    provider_status: sensitiveProviderStatus(data),
    response_field_count: Object.keys(data).length,
    content_field_count: content ? Object.keys(content).length : 0,
    billing_field_count: billingFields.filter((key) => Object.prototype.hasOwnProperty.call(data, key)).length,
  };
}

function sensitiveStatusQueryError(error: unknown) {
  const failure = privateMultiviewFailure(
    error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown',
    'unknown',
  ) || privateMultiviewFailure('unknown', 'unknown')!;
  const safe = new Error(failure.message) as Error & { code?: string };
  safe.code = failure.code;
  return safe;
}

function redactProviderResponseForLog(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactProviderResponseForLog(item));
  }

  if (!value || typeof value !== 'object') return value;

  return Object.entries(value as Record<string, unknown>).reduce<Record<string, unknown>>((acc, [key, current]) => {
    const normalizedKey = key.toLowerCase();
    if (
      normalizedKey.includes('token') ||
      normalizedKey.includes('secret') ||
      normalizedKey.includes('signature') ||
      normalizedKey.includes('authorization') ||
      normalizedKey.includes('api_key')
    ) {
      acc[key] = '[redacted]';
    } else if (normalizedKey.includes('url') && typeof current === 'string') {
      acc[key] = maskVideoUrl(current);
    } else {
      acc[key] = redactProviderResponseForLog(current);
    }
    return acc;
  }, {});
}

function createNonJsonProviderError(response: Response, responseText: string) {
  const contentType = response.headers.get('content-type') || 'unknown content-type';
  const compactBody = responseText.replace(/\s+/g, ' ').trim().slice(0, 160);
  const lowerBody = compactBody.toLowerCase();
  const looksHtml = contentType.toLowerCase().includes('text/html')
    || lowerBody.startsWith('<!doctype')
    || lowerBody.startsWith('<html')
    || lowerBody.includes('<html')
    || lowerBody.includes('<!--[if ');

  if (looksHtml) {
    return new Error(`Seedance 创建任务返回异常页面（HTTP ${response.status}，${contentType}）`);
  }

  return new Error(`Seedance 创建任务返回非 JSON 响应（HTTP ${response.status}，${contentType}）：${compactBody}`);
}

export function buildProviderHttpErrorStatus(
  providerTaskId: string,
  httpStatus: number,
  data: Record<string, unknown>,
): ProviderStatusResponse | null {
  const isTransientProviderError = httpStatus === 401
    || httpStatus === 403
    || httpStatus === 408
    || httpStatus === 409
    || httpStatus === 425
    || httpStatus === 429
    || httpStatus >= 500;
  if (isTransientProviderError) return null;

  const errorMessage = normalizeProviderErrorMessage(data.error ?? data.message ?? data);
  if (!errorMessage) return null;
  const userFacingError = providerFailureUserMessage(errorMessage, {
    fallbackCode: 'PROVIDER_TASK_FAILED',
  });

  return {
    provider_task_id: providerTaskId,
    provider_status: 'failed',
    local_status: 'failed',
    error_message: userFacingError.message,
    raw: data,
  };
}

// ============================================================================
// Provider Config
// ============================================================================

export interface SeedanceConfig {
  baseUrl: string;
  model: string;
  model_options: SeedanceVideoModelOption[];
  apiKeyMasked: string;
}

export function getProviderConfig(): SeedanceConfig {
  return {
    baseUrl: SEEDANCE_BASE_URL,
    model: DEFAULT_SEEDANCE_VIDEO_MODEL_ID,
    model_options: SEEDANCE_VIDEO_MODEL_OPTIONS.map(option => ({ ...option, durations: seedanceVideoDurationOptions(option.id) })),
    apiKeyMasked: maskKey(SEEDANCE_API_KEY),
  };
}

export function isApiKeyConfigured(): boolean {
  return Boolean(SEEDANCE_API_KEY && SEEDANCE_API_KEY.length > 0);
}

// ============================================================================
// Status Mapping (Step2)
// ============================================================================

/**
 * 将官方 status 映射为本地 local_status
 * 注意：未知状态按 running 处理，不要直接判 failed
 */
export function mapProviderStatus(
  status?: string,
  options: { sensitiveRecipe?: boolean; console?: Pick<Console, 'warn'> } = {},
): LocalStatus {
  switch (status) {
    case 'succeeded':
      return 'succeeded';
    case 'failed':
      return 'failed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'running':
    case 'processing':
    case 'in_progress':
      return 'running';
    case 'queued':
    case 'created':
    case 'pending':
      return 'submitted';
    default:
      // 未知状态按 running 处理，保留 raw_status_response 用于调试
      (options.console || console).warn(options.sensitiveRecipe
        ? "[mapProviderStatus] Protected task has an unknown provider status; treating as 'running'"
        : `[mapProviderStatus] Unknown status: ${status}, treating as 'running'`);
      return 'running';
  }
}

// ============================================================================
// Build Content Array (按生成模式)
// ============================================================================

interface ContentItem {
  type: string;
  text?: string;
  image_url?: { url: string };
  video_url?: { url: string };
  audio_url?: { url: string };
  role?: string;
}

export function buildContentArray(input: CreateVideoInput & { generation_mode: GenerationMode }): ContentItem[] {
  const content: ContentItem[] = [];

  // 1. 文本 prompt
  content.push({
    type: 'text',
    text: input.prompt,
  });

  // 2. 根据生成模式添加素材
  switch (input.generation_mode) {
    case 'all_in_one_reference':
      // 全能参考：支持图片、视频、音频混合参考
      // 图片最多 9 张；优先使用 base64 data URL
      if (input.reference_image_base64_data && input.reference_image_base64_data.length > 0) {
        for (const dataUrl of input.reference_image_base64_data.slice(0, 9)) {
          content.push({
            type: 'image_url',
            image_url: { url: dataUrl },
            role: 'reference_image',
          });
        }
      } else if (input.reference_image_urls && input.reference_image_urls.length > 0) {
        for (const url of input.reference_image_urls.slice(0, 9)) {
          if (!url) continue;
          content.push({
            type: 'image_url',
            image_url: { url },
            role: 'reference_image',
          });
        }
      }
      // 视频最多 3 个
      if (input.reference_video_urls && input.reference_video_urls.length > 0) {
        for (const url of input.reference_video_urls.slice(0, 3)) {
          content.push({
            type: 'video_url',
            video_url: { url },
            role: 'reference_video',
          });
        }
      }
      // 音频最多 3 个
      if (input.reference_audio_urls && input.reference_audio_urls.length > 0) {
        for (const url of input.reference_audio_urls.slice(0, 3)) {
          content.push({
            type: 'audio_url',
            audio_url: { url },
            role: 'reference_audio',
          });
        }
      }
      break;

    case 'first_last_frame':
      // 首尾帧：首帧必填，尾帧可选；优先 base64
      if (input.first_frame_base64_data) {
        content.push({
          type: 'image_url',
          image_url: { url: input.first_frame_base64_data },
          role: 'first_frame',
        });
      } else if (input.first_frame_url) {
        content.push({
          type: 'image_url',
          image_url: { url: input.first_frame_url },
          role: 'first_frame',
        });
      }
      if (input.last_frame_base64_data) {
        content.push({
          type: 'image_url',
          image_url: { url: input.last_frame_base64_data },
          role: 'last_frame',
        });
      } else if (input.last_frame_url) {
        content.push({
          type: 'image_url',
          image_url: { url: input.last_frame_url },
          role: 'last_frame',
        });
      }
      break;

    case 'smart_multi_frame':
      // 智能多帧：多张顺序帧图；优先 base64
      if (input.frame_image_base64_data && input.frame_image_base64_data.length > 0) {
        for (const dataUrl of input.frame_image_base64_data) {
          if (!dataUrl) continue;
          content.push({
            type: 'image_url',
            image_url: { url: dataUrl },
            role: 'reference_image',
          });
        }
      } else if (input.frame_image_urls && input.frame_image_urls.length > 0) {
        for (const url of input.frame_image_urls) {
          if (!url) continue;
          content.push({
            type: 'image_url',
            image_url: { url },
            role: 'reference_image',
          });
        }
      }
      break;
  }

  return content;
}

// ============================================================================
// Step1: Create Video Task (只返回 id)
// ============================================================================

export function buildSeedanceVideoPayload(input: SeedanceProviderInput & { generation_mode: GenerationMode }): Record<string, unknown> {
  const model = resolveSeedanceVideoModel(input.model);
  if (input.duration !== undefined && !isSeedanceVideoDuration(input.duration, model)) {
    throw new Error(seedanceVideoDurationError(model));
  }

  // 构建 content 数组
  const content = buildContentArray(input);

  // 构建 payload
  const payload: Record<string, unknown> = {
    apiKey: SEEDANCE_API_KEY,
    model,
    content,
  };
  const clientRequestId = input.clientRequestId || input.client_request_id;

  // 添加可选参数
  if (clientRequestId) {
    payload.clientRequestId = clientRequestId;
  }
  if (input.duration) {
    payload.duration = input.duration;
  }
  if (seedanceRatioFollowsFirstFrame(model, input.generation_mode)) {
    payload.ratio = 'adaptive';
  } else if (input.ratio) {
    payload.ratio = input.ratio;
  }
  if (input.resolution) {
    payload.resolution = input.resolution;
  }
  if (input.omni_reference_task_type === 'extend') {
    if (model !== SEEDANCE_2_5_MODEL_ID || input.generation_mode !== 'all_in_one_reference'
      || input.draft || input.reference_video_urls?.length !== 1) {
      throw new Error('续写原视频需要 Seedance 2.5 全能参考和一段参考视频。');
    }
    payload.omni_reference_task_type = 'extend';
    payload.ratio = SEEDANCE_EXTENSION_RATIO;
  } else {
    Object.assign(payload, seedanceVideoEditParameters(input));
  }
  if (input.seed !== undefined) {
    payload.seed = input.seed;
  }
  if (input.generate_audio !== undefined) {
    payload.generate_audio = input.generate_audio;
  }
  if (input.return_last_frame !== undefined) {
    payload.return_last_frame = input.return_last_frame;
  }
  if (input.watermark !== undefined) {
    payload.watermark = input.watermark;
  }
  if (input.draft === true) {
    payload.draft = true;
  }
  if (input.callback_url) {
    payload.callback_url = input.callback_url;
  }
  if (input.execution_expires_after) {
    payload.execution_expires_after = input.execution_expires_after;
  }
  return payload;
}

export const SEEDANCE_INLINE_REQUEST_MAX_BYTES = 8_000_000;

export function redactInlineImageTransport(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/data:[^,\s"'<>]*;base64,[A-Za-z0-9+/=\r\n]+/gi, '[inline image omitted]');
  if (Array.isArray(value)) return value.map(redactInlineImageTransport);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    key.toLowerCase().includes('base64') ? '[inline image omitted]' : redactInlineImageTransport(item)]));
}

export function assertPrivateSeedanceDestination(model: string, origins = privateMultiviewOrigins()) {
  if (origins.length) assertPrivateSend({ endpoint: `${SEEDANCE_BASE_URL}/call`, provider: 'seedance',
    credential: SEEDANCE_API_KEY, model }, origins);
}

export async function createVideoTask(
  input: SeedanceProviderInput & { generation_mode: GenerationMode },
  onDiagnostic?: (diagnostic: ProviderCreateDiagnostic) => void,
  options: { sensitiveRecipe?: boolean; privateOrigins?: PrivateOrigin[]; signal?: AbortSignal } = {},
): Promise<ProviderCreateResponse> {
  const sensitiveRecipe = Boolean(options.sensitiveRecipe || options.privateOrigins?.length);
  const redactReferenceMedia = createProviderReferenceMediaRedactor([
    ...(input.reference_video_urls || []), ...(input.reference_image_base64_data || []), ...(input.reference_image_urls || []),
    ...(input.frame_image_base64_data || []), ...(input.frame_image_urls || []),
    input.first_frame_base64_data || '', input.last_frame_base64_data || '', input.first_frame_url || '', input.last_frame_url || '',
  ].filter(url => url.startsWith('https://')));
  if (!isApiKeyConfigured()) throw new Error('API key not configured');
  const endpoint = `${SEEDANCE_BASE_URL}/call`;
  const payload = buildSeedanceVideoPayload(input);
  const model = payload.model;
  if (typeof model !== 'string' || !model) throw new Error('视频型号无效，未发送');
  const content = payload.content as ContentItem[];
  const clientRequestId = input.clientRequestId || input.client_request_id;
  const requestBody = JSON.stringify(payload);
  const encodedJsonBytes = Buffer.byteLength(requestBody);
  const hasInlineImages = content.some(item => item.image_url?.url.startsWith('data:'));
  if (hasInlineImages
    && encodedJsonBytes > SEEDANCE_INLINE_REQUEST_MAX_BYTES) {
    throw new Error('参考图压缩后的请求仍超过8MB，未发送给视频服务');
  }

  console.log('\n========== Step1: Create Video Task ==========');
  console.log(`Endpoint:  ${endpoint}`);
  console.log(`Model:     ${model}`);
  console.log(`Mode:      ${input.generation_mode}`);
  console.log(`Prompt:    ${sensitiveRecipe ? '[protected multiview recipe]' : `${redactReferenceMedia(input.prompt)?.slice(0, 100)}...`}`);
  console.log(`Duration:  ${input.duration || 'default'}s`);
  console.log(`Ratio:     ${payload.ratio || 'default'}`);
  console.log(`Resolution: ${input.resolution || 'default'}`);
  console.log(`Seed:      ${input.seed ?? 'random'}`);
  console.log(`ClientReq: ${clientRequestId || '(none)'}`);
  console.log(`Content:   ${content.length} items`);
  console.log(`API Key:   ${maskKey(SEEDANCE_API_KEY)}`);
  console.log('================================================\n');

  const startedAt = Date.now();
  let phase: ProviderCreatePhase = 'fetch';
  let httpStatus: number | null = null;
  let providerError: ProviderCreateKnownFailure | undefined;
  const capture = (error?: unknown) => {
    const diagnostic = providerCreateDiagnostic({ phase, startedAt, encodedJsonBytes, httpStatus, error: redactReferenceMedia(error), providerError });
    try { onDiagnostic?.(diagnostic); } catch { /* Capture must not change task or refund handling. */ }
    return diagnostic;
  };
  try {
    const init: RequestInit = {
      method: 'POST',
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: requestBody,
    };
    const origins = options.privateOrigins || (sensitiveRecipe ? privateMultiviewOrigins() : []);
    const response = origins.length ? await privatePromptFetch({ endpoint, provider: 'seedance',
      credential: SEEDANCE_API_KEY, model }, origins, init) : await fetch(endpoint, init);

    httpStatus = response.status;
    phase = 'response_body';
    const responseText = redactReferenceMedia(await response.text());
    
    // 处理空响应或非 JSON 响应
    let data: Record<string, unknown> = {};
    phase = 'response_parse';
    if (responseText.trim()) {
      try {
        data = redactReferenceMedia(JSON.parse(responseText));
      } catch {
        throw Object.assign(createNonJsonProviderError(response, hasInlineImages ? String(redactInlineImageTransport(responseText)) : responseText), { providerCreateRejected: response.status >= 400 && response.status < 500 });
      }
    }
    if (hasInlineImages) data = redactInlineImageTransport(data) as Record<string, unknown>;
    const knownFailure = data.id ? undefined : providerCreateKnownFailure(data, redactReferenceMedia(response.headers.get('x-request-id') || response.headers.get('x-tt-logid')));
    // Private recipes still close on a known rejection, but keep the provider detail out of the diagnostic.
    if (!sensitiveRecipe) providerError = knownFailure;

    console.log(`[Create] HTTP Status: ${response.status}`);
    console.log(`[Create] Response:`, JSON.stringify(sensitiveRecipe
      ? { http_status: response.status, accepted: Boolean(response.ok && data.id),
          provider_status: sensitiveProviderStatus(data), response_key_count: Object.keys(data).length }
      : data, null, 2));

    phase = 'response_validation';
    if (!response.ok || knownFailure) {
      const providerErrorMessage = normalizeProviderErrorMessage(data.error ?? data.message ?? data);
      throw Object.assign(new Error(providerErrorMessage || `Seedance 创建任务失败（HTTP ${response.status}）`),
        { providerCreateRejected: Boolean(knownFailure) || response.status >= 400 && response.status < 500,
          retryFailure: retryFailure(data, response.status, 'create', response.headers.get('retry-after')) });
    }

    // 关键：只解析 id
    const providerTaskId = data.id as string;
    if (!providerTaskId) {
      const providerErrorMessage = normalizeProviderErrorMessage(data.error ?? data.message ?? data);
      throw new Error(providerErrorMessage || 'Seedance 创建任务响应缺少任务 ID');
    }

    console.log(sensitiveRecipe
      ? '\n✅ Step1 Complete: protected provider task accepted\n'
      : `\n✅ Step1 Complete: provider_task_id = ${providerTaskId}\n`);

    phase = 'complete';
    capture();
    return {
      provider_task_id: providerTaskId,
      raw: sensitiveRecipe
        ? { id: providerTaskId, status: sensitiveProviderStatus(data) }
        : data,
    };
  } catch (error) {
    if (isPrivatePromptError(error)) throw error;
    const diagnostic = capture(error);
    const safeError = redactReferenceMedia(sensitiveRecipe ? (() => {
      const failure = privateMultiviewFailure(
        error instanceof Error ? error.message : typeof error === 'string' ? error : 'unknown',
        sensitiveCreateFailureState(diagnostic),
      ) || privateMultiviewFailure('unknown', 'unknown')!;
      const sanitized = new Error(failure.message) as Error & { code?: string };
      sanitized.code = failure.code;
      return sanitized;
    })() : hasInlineImages
      ? new Error(String(redactInlineImageTransport(error instanceof Error ? error.message : 'Seedance 创建任务失败')))
      : error);
    if (safeError && typeof safeError === 'object') Object.assign(safeError, { providerCreateDiagnostic: diagnostic });
    console.error('\n❌ Step1 Create failed:', safeError instanceof Error ? safeError.message : 'Seedance 创建任务失败', diagnostic);
    if (safeError && typeof safeError === 'object' && error && typeof error === 'object' && 'retryFailure' in error) {
      Object.assign(safeError, { retryFailure: redactReferenceMedia(error.retryFailure) });
    }
    if (safeError && typeof safeError === 'object' && (error as { providerCreateRejected?: boolean })?.providerCreateRejected) Object.assign(safeError, { providerCreateRejected: true });
    throw safeError;
  }
}

export async function createSeedanceDraftUpgradeTask(input: {
  model: string;
  providerDraftTaskId: string;
  clientRequestId: string;
}): Promise<ProviderCreateResponse> {
  if (!isApiKeyConfigured()) {
    throw new SeedanceDraftSubmissionError('API key not configured', 'not_sent');
  }

  const endpoint = `${SEEDANCE_BASE_URL}/call`;
  const payload = {
    apiKey: SEEDANCE_API_KEY,
    model: input.model,
    content: buildSeedanceDraftContent(input.providerDraftTaskId),
    resolution: '1080p',
    clientRequestId: input.clientRequestId,
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const responseText = sanitizeProviderReferenceMedia(await response.text());
    let data: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(responseText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid response object');
      data = sanitizeProviderReferenceMedia(parsed as Record<string, unknown>);
    } catch {
      throw new SeedanceDraftSubmissionError('Seedance Draft 升级响应无法确认，请查询原请求', 'unknown');
    }
    const providerTaskId = pickString(data, ['id', 'provider_task_id', 'providerTaskId', 'task_id']);
    if (response.ok && providerTaskId) return { provider_task_id: providerTaskId, raw: data };

    const providerError = data.error && typeof data.error === 'object' && !Array.isArray(data.error)
      ? data.error as Record<string, unknown> : null;
    const errorCode = typeof providerError?.code === 'string' ? providerError.code : typeof data.code === 'string' ? data.code : '';
    const rejectionStatus = response.ok || [400, 401, 403, 404, 405, 413, 415, 422, 429].includes(response.status);
    const explicitRejection = !providerTaskId && rejectionStatus && (!response.ok && Boolean(data.error)
      || /^(InvalidParameter|InvalidApiKey|AuthenticationError|Unauthorized|AccessDenied|PermissionDenied|InsufficientBalance|QuotaExceeded|Forbidden|BadRequest)([._]|$)/i.test(errorCode));
    if (explicitRejection) {
      throw new SeedanceDraftSubmissionError(normalizeProviderErrorMessage(data.error ?? data.message ?? data)
        || 'Seedance Draft 升级已被供应商拒绝', 'rejected');
    }
    throw new SeedanceDraftSubmissionError('Seedance Draft 升级受理结果待确认，请查询原请求', 'unknown');
  } catch (error) {
    if (error instanceof SeedanceDraftSubmissionError) throw error;
    throw new SeedanceDraftSubmissionError(controller.signal.aborted
      ? 'Seedance Draft 升级请求超时，请查询原请求'
      : 'Seedance Draft 升级连接结果待确认，请查询原请求', 'unknown');
  } finally {
    clearTimeout(timeout);
  }
}

// ============================================================================
// Step2: Get Video Task Status (返回完整结果)
// ============================================================================

export async function getVideoTaskStatus(
  providerTaskId: string,
  options: SeedanceStatusQueryOptions = {},
): Promise<ProviderStatusResponse> {
  const endpoint = `${SEEDANCE_BASE_URL}/getResult`;
  const output = options.console || console;
  const request = options.fetch || fetch;

  const payload = {
    id: providerTaskId,
  };

  if (options.sensitiveRecipe) {
    output.log('\n---------- Step2: Query Protected Task Status ----------');
    output.log('Protected query context: active');
    output.log('------------------------------------------------------\n');
  } else {
    output.log('\n---------- Step2: Query Task Status ----------');
    output.log(`Endpoint:    ${endpoint}`);
    output.log(`Task ID:     ${providerTaskId}`);
    output.log(`API Key:     ${maskKey(SEEDANCE_API_KEY)}`);
    output.log('-------------------------------------------\n');
  }

  try {
    const response = await request(endpoint, {
      method: 'POST',
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const responseText = sanitizeProviderReferenceMedia(await response.text());
    
    // 处理空响应或非 JSON 响应
    let data: Record<string, unknown> = {};
    if (responseText.trim()) {
      try {
        data = sanitizeProviderReferenceMedia(JSON.parse(responseText));
      } catch {
        throw new Error(`Invalid JSON response: ${String(redactInlineImageTransport(responseText)).slice(0, 200)}`);
      }
    }
    data = redactInlineImageTransport(data) as Record<string, unknown>;

    output.log(`[Status] HTTP Status: ${response.status}`);
    output.log(`[Status] Response:`, JSON.stringify(options.sensitiveRecipe
      ? sensitiveStatusSummary(response.status, data)
      : redactProviderResponseForLog(data), null, 2));

    if (!response.ok) {
      const failedStatus = buildProviderHttpErrorStatus(providerTaskId, response.status, data);
      if (failedStatus) {
        output.log(`\n❌ Step2 Complete: status = failed`);
        if (!options.sensitiveRecipe) output.log(`   Error: ${failedStatus.error_message || 'Unknown error'}\n`);
        return failedStatus;
      }
      throw new Error(`Get video task failed: ${response.status} ${JSON.stringify(data)}`);
    }

    // 解析官方返回结构
    const officialStatus = data.status as string | undefined;
    const localStatus = mapProviderStatus(officialStatus, {
      sensitiveRecipe: options.sensitiveRecipe,
      console: output,
    });
    const content = data.content as Record<string, unknown> | undefined;

    // 提取视频地址
    const resultVideoUrl = content?.video_url as string | undefined;

    // 提取尾帧地址
    const resultLastFrameUrl = content?.last_frame_url as string | undefined;

    // 提取错误信息
    const errorMessage = normalizeProviderErrorMessage(data.error ?? data.message);
    const userFacingErrorMessage = errorMessage
      ? providerFailureUserMessage(errorMessage, { fallbackCode: 'PROVIDER_TASK_FAILED' }).message
      : undefined;

    // 提取扩展字段
    const providerModel = data.model as string | undefined;
    const seed = data.seed as number | undefined;
    const resolution = data.resolution as string | undefined;
    const ratio = data.ratio as string | undefined;
    const duration = data.duration as number | undefined;
    const framesPerSecond = data.framespersecond as number | undefined;
    const serviceTier = data.service_tier as string | undefined;
    const executionExpiresAfter = data.execution_expires_after as number | undefined;
    const usage = data.usage as unknown | undefined;
    const actualCost = pickNumber(data, ['actual_cost', 'actualCost']);
    const currencyOrCreditType = pickString(data, ['currency_or_credit_type', 'currencyOrCreditType', 'currency']);
    const billingStatus = pickString(data, ['billing_status', 'billingStatus']);
    const billingTime = pickNumber(data, ['billing_time', 'billingTime']);
    const clientRequestId = pickString(data, ['clientRequestId', 'client_request_id', 'client_requestId']);
    const providerTaskIdFromRaw = pickString(data, ['id', 'provider_task_id', 'providerTaskId', 'task_id']) || providerTaskId;

    // 状态日志
    if (options.sensitiveRecipe) {
      output.log(`[Status] Protected query complete: provider_status=${sensitiveProviderStatus(data)}; local_status=${localStatus}`);
    } else if (localStatus === 'succeeded') {
      output.log(`\n✅ Step2 Complete: status = succeeded`);
      output.log(`   Video URL: ${resultVideoUrl ? maskVideoUrl(resultVideoUrl) : '(none)'}`);
      output.log(`   Model:     ${providerModel || '(none)'}`);
      output.log(`   Seed:      ${seed ?? 'N/A'}`);
      output.log(`   Resolution: ${resolution || '(none)'}`);
      output.log(`   Ratio:     ${ratio || '(none)'}`);
      output.log(`   Duration:  ${duration ?? 'N/A'}s`);
      output.log(`   FPS:       ${framesPerSecond ?? 'N/A'}\n`);
      output.log(`   Billing:   ${actualCost ?? 'N/A'} ${currencyOrCreditType || ''} (${billingStatus || 'unknown'})\n`);
    } else if (localStatus === 'failed') {
      output.log(`\n❌ Step2 Complete: status = failed`);
      output.log(`   Error: ${userFacingErrorMessage || 'Unknown error'}\n`);
    } else {
      output.log(`\n⏳ Step2 Complete: status = ${officialStatus || 'unknown'} (${localStatus})\n`);
    }

    return {
      provider_task_id: providerTaskIdFromRaw,
      provider_status: officialStatus || 'unknown',
      local_status: localStatus,
      result_video_url: resultVideoUrl,
      result_last_frame_url: resultLastFrameUrl,
      error_message: userFacingErrorMessage,
      // 扩展字段
      provider_model: providerModel,
      seed: seed,
      resolution: resolution,
      ratio: ratio,
      duration: duration,
      frames_per_second: framesPerSecond,
      service_tier: serviceTier,
      execution_expires_after: executionExpiresAfter,
      usage: usage,
      actual_cost: actualCost,
      currency_or_credit_type: currencyOrCreditType,
      billing_status: billingStatus,
      billing_time: billingTime,
      client_request_id: clientRequestId,
      raw: data,
    };
  } catch (error) {
    if (options.sensitiveRecipe) {
      const safeError = sensitiveStatusQueryError(error);
      output.error('\n❌ Step2 protected query failed:', safeError.message, { code: safeError.code });
      throw safeError;
    }
    const safeError = sanitizeProviderReferenceMedia(error);
    output.error('\n❌ Step2 Query failed:', safeError);
    throw safeError;
  }
}

export async function getVideoTaskStatusByClientRequestId(
  clientRequestId: string,
  signal?: AbortSignal,
): Promise<ProviderStatusResponse & { submission_lookup: ReturnType<typeof providerSubmissionLookup>; empty_response: boolean }> {
  const endpoint = `${SEEDANCE_BASE_URL}/getResult`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientRequestId }), signal,
  });
  const responseText = sanitizeProviderReferenceMedia(await response.text());
  let data: Record<string, unknown> = {};
  if (responseText.trim()) {
    try {
      data = sanitizeProviderReferenceMedia(JSON.parse(responseText));
    } catch {
      throw new Error(`Seedance 查询返回非 JSON 响应：${String(redactInlineImageTransport(responseText)).slice(0, 200)}`);
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Seedance 原请求查询暂不可用');
  data = redactInlineImageTransport(data) as Record<string, unknown>;
  if (!response.ok && !(response.status === 404 && providerSubmissionLookup(data) === 'not_found')) {
    throw new Error(`Seedance 按 clientRequestId 查询失败（HTTP ${response.status}）`);
  }
  const providerTaskId = pickString(data, ['id', 'provider_task_id', 'providerTaskId', 'task_id']) || '';
  const officialStatus = typeof data.status === 'string' ? data.status : 'unknown';
  const content = data.content as Record<string, unknown> | undefined;
  return {
    submission_lookup: providerSubmissionLookup(data),
    // The relay answers an unknown clientRequestId with HTTP 200 and an empty body; known ids return the full record.
    empty_response: response.ok && !responseText.trim(),
    provider_task_id: providerTaskId,
    provider_status: officialStatus,
    local_status: mapProviderStatus(officialStatus),
    result_video_url: typeof content?.video_url === 'string' ? content.video_url : undefined,
    result_last_frame_url: typeof content?.last_frame_url === 'string' ? content.last_frame_url : undefined,
    error_message: normalizeProviderErrorMessage(data.error ?? data.message) || undefined,
    client_request_id: pickString(data, ['clientRequestId', 'client_request_id', 'client_requestId']),
    raw: data,
  };
}

// ============================================================================
// Helper: Mask Video URL (安全显示)
// ============================================================================

function maskVideoUrl(url?: string): string {
  if (!url) return '(none)';
  try {
    const parsed = new URL(url);
    // 只显示域名和路径，不显示签名参数
    return `${parsed.origin}${parsed.pathname}?X-Tos-Expires=***&X-Tos-Signature=***`;
  } catch {
    return url.slice(0, 60) + '...';
  }
}

// ============================================================================
// Test Connection
// ============================================================================

export async function testConnection(): Promise<{ success: boolean; message: string }> {
  console.log('\n========== Test Connection ==========');
  console.log(`Base URL:  ${SEEDANCE_BASE_URL}`);
  console.log(`API Key:   ${maskKey(SEEDANCE_API_KEY)}`);
  console.log('====================================\n');

  if (!isApiKeyConfigured()) {
    return {
      success: false,
      message: 'API key not configured',
    };
  }

  return {
    success: true,
    message: 'API key configured',
  };
}
