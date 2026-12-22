import { useSyncExternalStore } from 'react';
import { loadModels, modeInfo, currentMode } from './models';
import { setWorks } from './projects';
import { prepareRef } from './media';
import { owner, storageKey, withBase } from './base';
import { rememberImageRequest, forgetImageRequest, queryImageRequest } from './image-requests';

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
  const user = await response.json();
  if (user.id !== owner) return clearAuth();
  loadModels(user.models);
  setWorks(user.works);
  saveAuth(user);
  for (const key of Object.keys(localStorage).filter(key => key.startsWith(storageKey('text_pending_')))) {
    const id = localStorage.getItem(key);
    fetch(withBase('/api/text-result?id=' + encodeURIComponent(id)), { headers: { 'x-owner': owner }, cache: 'no-store' })
      .then(async response => {
        if (response.status === 404) localStorage.removeItem(key);
        if (!response.ok) return;
        const data = await response.json();
        if (data.cost !== null) {
          localStorage.removeItem(key);
          saveAuth({ ...account, credits: data.credits });
        }
      }).catch(() => {});
  }
  return account;
}

export async function requestAI(path, options, recovery = {}) {
  const id = crypto.randomUUID();
  const send = body => fetch(withBase(path), {
    ...options, body, headers: { ...options.headers, 'x-request-id': id },
  });
  const input = JSON.parse(options.body);
  const images = ['/api/generate', '/api/edit'].includes(path);
  const refs = input.image ? [input.image] : input.references || [];
  const referenceIds = [];
  for (const ref of refs) referenceIds.push((await prepareRef(ref)).assetId);
  delete input.references;
  delete input.image;
  input.referenceIds = referenceIds;
  if (images) {
    const { model, quality, resolution } = modeInfo(input.mode || currentMode());
    if (!model) return Response.json({ error: '暂无可用的图片模型' }, { status: 409 });
    Object.assign(input, { model, quality, resolution });
  } else {
    const { offer } = await (await fetch(withBase('/api/text-offer'), { cache: 'no-store' })).json();
    if (!offer) return Response.json({ error: '暂无可用的文字模型' }, { status: 503 });
    const requested = input.textModel;
    const model = offer.models.includes(requested) ? requested : offer.model;
    const note = requested && requested !== model ? requested + ' 已不可用，改用 '
      : !requested && !offer.activeDefault ? '默认型号已不可用，改用 ' : '';
    if (!window.confirm(note + model + ' · 本次文字调用预留 ' + offer.reserve + ' SD2 积分，按实际账单扣分，多余预留自动释放。确认发送？')) {
      return Response.json({ error: '已取消文字调用' }, { status: 400 });
    }
    input.textModel = model;
    input.reserve = offer.reserve;
    const pendingKey = storageKey('text_pending_' + id);
    localStorage.setItem(pendingKey, id);
    const result = await send(JSON.stringify(input));
    if (!result.ok) {
      if ([400, 402, 403].includes(result.status)) localStorage.removeItem(pendingKey);
      return result;
    }
    const data = await result.json();
    if (data.cost === null) {
      for (const delay of [1500, 4000, 8000]) {
        await new Promise(resolve => setTimeout(resolve, delay));
        const bill = await fetch(withBase('/api/text-result?id=' + id), { headers: { 'x-owner': owner }, cache: 'no-store' });
        if (!bill.ok) break;
        Object.assign(data, await bill.json());
        if (data.cost !== null) break;
      }
    }
    if (data.cost !== null) localStorage.removeItem(pendingKey);
    else window.alert('文字账单待核对，保留预留积分。原编号 ' + id + '，请勿重复发送。');
    return Response.json(data);
  }
  const response = await send(JSON.stringify(input));
  if (response.status === 401) clearAuth();
  if (!response.ok) return response;
  const { model, confirm } = await response.json();
  if (!window.confirm(`${model} · 1 张，最多扣除 ${confirm.amount} SD2 积分。确认提交？`)) {
    return Response.json({ error: '已取消，未提交生成。' }, { status: 400 });
  }
  const started = Date.now();
  const { beforeSubmit, ...context } = recovery;
  if (context.kind === 'tool' && referenceIds[0]) context.source = '/api/image-studio/assets/' + referenceIds[0];
  const pending = () => Response.json({ requestId: id, pending: true,
    error: `原任务 ${id} 的结果待核对，请勿重复提交。` }, { status: 409 });
  try {
    rememberImageRequest(id, context);
    if (beforeSubmit && beforeSubmit(id, context) === false) throw new Error('image_request_not_saved');
  } catch {
    forgetImageRequest(id);
    return Response.json({ error: '原任务记录未能保存，本次未提交；请保留当前输入。' }, { status: 409 });
  }
  try {
    const submitted = await send(JSON.stringify({ ...input, confirm }));
    if (!submitted.ok && submitted.status < 500) {
      forgetImageRequest(id);
      return submitted;
    }
    while (Date.now() - started < 600000) {
      await new Promise(resolve => setTimeout(resolve, 3000));
      const result = await queryImageRequest(id);
      if (result.status === 202) continue;
      if (!result.delivered) {
        if (!result.body.pending) forgetImageRequest(id);
        return Response.json(result.body, { status: result.status === 409 ? 409 : 503 });
      }
      return Response.json({ ...result.body, elapsed: Date.now() - started });
    }
  } catch {
    return pending();
  }
  return pending();
}
