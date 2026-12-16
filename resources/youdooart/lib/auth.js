import { useSyncExternalStore } from 'react';
import { owner, withBase } from './base';

let account;
const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useAuth() {
  return useSyncExternalStore(subscribe, () => account);
}
export function saveAuth(user) {
  if (user.id !== owner) return clearAuth();
  account = user;
  listeners.forEach(listener => listener());
}
export function clearAuth() {
  location.reload();
}
export async function ensureSession() {
  if (account) return account;
  const response = await fetch(withBase('/api/session'), { cache: 'no-store' });
  if (response.status === 401) return clearAuth();
  if (!response.ok) throw new Error('读取 SD2 账号失败，请刷新重试。');
  saveAuth(await response.json());
  return account;
}

export async function requestAI(path, options) {
  const id = crypto.randomUUID();
  const send = body => fetch(withBase(path), {
    ...options, body, headers: { ...options.headers, 'x-request-id': id },
  });
  const response = await send(options.body);
  if (response.status === 401) clearAuth();
  if (!response.ok || !['/api/generate', '/api/edit'].includes(path)) return response;
  const { model, confirm } = await response.json();
  if (!window.confirm(`${model} · 1 张，最多扣除 ${confirm.amount} SD2 积分。确认提交？`)) {
    return Response.json({ error: '已取消，未提交生成。' }, { status: 400 });
  }
  const started = Date.now();
  const original = { headers: { 'x-owner': owner }, cache: 'no-store' };
  const pending = () => Response.json({ error: `请在 SD2 核对原任务 ${id}，请勿重复提交。` }, { status: 409 });
  try {
    const submitted = await send(JSON.stringify({ ...JSON.parse(options.body), confirm }));
    if (!submitted.ok && submitted.status < 500) return submitted;
    while (Date.now() - started < 600000) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      const status = await fetch(withBase('/api/result?id=' + id), original);
      if (status.status === 202) continue;
      if (!status.ok) return status.status === 409 ? status : pending();
      const result = await status.json();
      const media = await fetch(result.image);
      if (!media.ok) return pending();
      const image = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        media.blob().then(blob => reader.readAsDataURL(blob), reject);
      });
      return Response.json({ ...result, image, elapsed: Date.now() - started });
    }
  } catch {
    return pending();
  }
  return pending();
}
