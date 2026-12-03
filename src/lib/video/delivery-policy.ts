import { createHmac, timingSafeEqual } from 'node:crypto';
import { isPubliclyReachableUrl } from '@/lib/assets/public-storage';

const SYSTEM_CALLBACK_PATH = '/api/provider/seedance/callback';

type FastPathTask = {
  provider?: string | null;
  generation_mode?: string | null;
};

type CallbackConfigInput = {
  baseUrl?: string | null;
  taskId: string;
  requestCallbackUrl?: string | null;
  callbackSecret?: string | null;
};

export type VideoDeliveryCallbackConfig = {
  systemCallbackUrl: string;
  providerCallbackUrl: string;
  externalCallbackUrl: string | null;
};

function normalize(value: string | null | undefined) {
  return (value || '').trim().toLowerCase();
}

export function isVideoDeliveryFastPathTask(task: FastPathTask) {
  const provider = normalize(task.provider || 'seedance');
  const generationMode = normalize(task.generation_mode);
  if (provider !== 'seedance') return false;
  if (generationMode === 'enhance_video') return false;
  return true;
}

export function resolveVideoDeliveryPublicBaseUrl(input?: string | null) {
  const baseUrl = (
    input
    || process.env.VIDEO_DELIVERY_PUBLIC_BASE_URL
    || process.env.BASE_URL
    || process.env.NEXTAUTH_URL
    || process.env.NEXT_PUBLIC_BASE_URL
    || ''
  ).trim();
  if (!baseUrl || !isPubliclyReachableUrl(baseUrl)) {
    throw new Error('缺少可公网访问的 BASE_URL / NEXTAUTH_URL / NEXT_PUBLIC_BASE_URL，无法设置视频生成回调地址');
  }
  return baseUrl.replace(/\/$/, '');
}

function normalizeExternalCallbackUrl(value: string | null | undefined) {
  const url = value?.trim();
  if (!url || !isPubliclyReachableUrl(url)) return null;
  return url;
}

export function resolveVideoDeliveryCallbackConfig(input: CallbackConfigInput): VideoDeliveryCallbackConfig {
  const url = new URL(SYSTEM_CALLBACK_PATH, resolveVideoDeliveryPublicBaseUrl(input.baseUrl));
  url.searchParams.set('taskId', input.taskId);
  const secret = input.callbackSecret?.trim();
  if (!secret) {
    throw new Error('缺少 VIDEO_DELIVERY_CALLBACK_SECRET，无法启用视频生成回调。');
  }
  url.searchParams.set('token', videoDeliveryCallbackToken(secret, input.taskId));

  const systemCallbackUrl = url.toString();
  const externalCallbackUrl = normalizeExternalCallbackUrl(input.requestCallbackUrl);

  return {
    systemCallbackUrl,
    providerCallbackUrl: systemCallbackUrl,
    externalCallbackUrl: externalCallbackUrl && externalCallbackUrl !== systemCallbackUrl ? externalCallbackUrl : null,
  };
}

function parseParams(paramsJson: string | null | undefined) {
  if (!paramsJson) return {};
  try {
    const parsed = JSON.parse(paramsJson);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

export function mergeVideoDeliveryCallbackParams(
  paramsJson: string | null | undefined,
  config: VideoDeliveryCallbackConfig,
) {
  const params = parseParams(paramsJson);
  return JSON.stringify({
    ...params,
    videoDeliveryCallback: {
      systemCallbackUrl: config.systemCallbackUrl,
      externalCallbackUrl: config.externalCallbackUrl,
    },
  });
}

export function getExternalCallbackUrlFromParams(paramsJson: string | null | undefined) {
  const params = parseParams(paramsJson);
  const callback = params.videoDeliveryCallback;
  if (!callback || typeof callback !== 'object' || Array.isArray(callback)) return null;
  const externalCallbackUrl = (callback as { externalCallbackUrl?: unknown }).externalCallbackUrl;
  return typeof externalCallbackUrl === 'string' && isPubliclyReachableUrl(externalCallbackUrl)
    ? externalCallbackUrl
    : null;
}

// Each task's callback URL carries a token valid for that task only, so a URL
// seen by its owner cannot be replayed against any other task.
const CALLBACK_TOKEN_CONTEXT = 'sd2-video-delivery-callback:v1:';

export function videoDeliveryCallbackToken(secret: string, taskId: string) {
  return createHmac('sha256', secret).update(CALLBACK_TOKEN_CONTEXT + taskId).digest('base64url');
}

function sameToken(actual: string, expected: string) {
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function storedCallbackToken(callbackUrl: string | null | undefined) {
  if (!callbackUrl) return null;
  try { return new URL(callbackUrl).searchParams.get('token'); } catch { return null; }
}

export function isValidVideoDeliveryCallbackToken(
  task: { id: string; callback_url?: string | null },
  token: string | null | undefined,
  secret: string,
) {
  if (!token) return false;
  if (sameToken(token, videoDeliveryCallbackToken(secret, task.id))) return true;
  // Tasks created before per-task tokens registered the shared secret with the
  // provider. It stays valid only for those tasks, read from their own stored URL.
  const stored = storedCallbackToken(task.callback_url);
  return stored !== null && sameToken(stored, secret) && sameToken(token, secret);
}

// Callback URLs are server-to-provider plumbing; responses to people never carry them.
export function withoutDeliveryCallback<T extends object>(task: T): T {
  const result = { ...task } as Record<string, unknown>;
  if ('callback_url' in result) result.callback_url = null;
  if (typeof result.params_json === 'string') {
    const params = parseParams(result.params_json);
    if ('videoDeliveryCallback' in params) {
      const { videoDeliveryCallback: _internal, ...visible } = params;
      result.params_json = JSON.stringify(visible);
    }
  }
  return result as T;
}
