import { owner, storageKey, withBase } from './base';

const prefix = storageKey('image_request_');
export function pendingImageRequests(scope) {
  return Object.keys(localStorage).filter(key => key.startsWith(prefix)).flatMap(key => {
    let request;
    try { request = JSON.parse(localStorage.getItem(key)); } catch { return []; }
    if (!request?.id || !request.context || Object.entries(scope).some(([key, value]) => request.context[key] !== value)) return [];
    return [request];
  });
}
export function rememberImageRequest(id, context) {
  localStorage.setItem(prefix + id, JSON.stringify({ id, context, createdAt: Date.now() }));
}
export function forgetImageRequest(id) {
  try { localStorage.removeItem(prefix + id); return true; } catch { return false; }
}
export async function queryImageRequest(id) {
  const response = await fetch(withBase('/api/result?id=' + encodeURIComponent(id)), {
    headers: { 'x-owner': owner }, cache: 'no-store',
  });
  const value = await response.json().catch(() => ({}));
  const delivered = response.ok && typeof value.image === 'string' && value.image.length > 0;
  const pending = !delivered && (response.ok || response.status === 202 || response.status === 404 || response.status >= 500 || value.pending !== false);
  return { status: response.status, body: { ...value, requestId: id, pending,
    ...(!delivered && !value.error ? { error: pending ? '结果待核对，请按原号查询，请勿重复提交' : '本次未交付图片' } : {}) }, delivered };
}

export async function imageEditScope(layer, tool, prompt, quality, view) {
  const input = JSON.stringify([layer.image, tool, prompt || '', quality]);
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const inputFingerprint = Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
  return { kind: 'tool', tool, view, inputFingerprint };
}
