import { owner, storageKey, withBase } from './base';
import { useEffect, useState } from 'react';
import { uploadFileToHistory } from '../../../src/lib/http/file-upload';
import { setUploadSessionOwner } from '../../../src/lib/http/upload-session';

setUploadSessionOwner(owner);
const KEY = storageKey('sd2_recent_assets');
const assetPath = '/api/image-studio/assets/';

export function pickAssets(limit = 1) {
  if (limit < 1) return Promise.reject(new Error('已达参考图数量上限'));
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.src = withBase('/picker?limit=' + limit);
    frame.title = 'SD2 选择或上传参考图';
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:none;z-index:2147483647';
    const close = () => { window.removeEventListener('message', receive); frame.remove(); };
    const receive = async event => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow || event.data?.type !== 'youdooart-selection') return;
      close();
      if (event.data.owner !== owner) return reject(new Error('账号已切换，请刷新工作台'));
      const query = new URLSearchParams();
      for (const id of event.data.ids) query.append('id', id);
      if (!query.size) return resolve([]);
      try {
        const response = await fetch(withBase('/api/assets?' + query), { headers: { 'x-owner': owner }, cache: 'no-store' });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '读取 SD2 素材失败');
        remember(data.assets);
        resolve(data.assets);
      } catch (error) { reject(error); }
    };
    window.addEventListener('message', receive);
    frame.onerror = () => { close(); reject(new Error('素材库加载失败')); };
    document.body.append(frame);
  });
}

export async function prepareRef(input, name) {
  const source = input?.src || input;
  const label = name || input?.name || '参考图';
  if (typeof source === 'string' && source.startsWith(assetPath)) {
    const id = source.slice(assetPath.length).split('?')[0];
    return { assetId: id, name: label, dataUrl: assetPath + id, thumbnail: assetPath + id + '?thumbnail=1' };
  }
  let file = source;
  if (typeof source === 'string') {
    if (!/^(data:image\/|blob:)/.test(source)) throw new Error('请从 SD2 素材库重新选择原图');
    const blob = await (await fetch(source)).blob();
    file = new File([blob], label + '.' + blob.type.split('/')[1], { type: blob.type });
  }
  const { id } = await uploadFileToHistory(file, { ownerId: owner });
  if (!id) throw new Error('上传尚未确认，请在 SD2 素材库中核对');
  remember([{ id, name: label, src: assetPath + id }]);
  return prepareRef(assetPath + id, label);
}

export async function prepareLayer(file) { return (await prepareRef(file)).dataUrl; }
export async function addAsset(item) { await prepareRef(item.src, item.name); }
export async function uploadAssets(files) {
  for (const file of files) await prepareRef(file);
}
function recent() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
function remember(items) {
  const ids = new Set(items.map(item => item.id));
  save([...items, ...recent().filter(item => !ids.has(item.id))].slice(0, 10));
}
function save(items) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { return; }
  window.dispatchEvent(new Event('lovart-assets'));
}
export function removeAsset(id) { save(recent().filter(item => item.id !== id)); }
export function useAssets() {
  const [items, setItems] = useState(recent);
  useEffect(() => {
    const sync = () => setItems(recent());
    window.addEventListener('lovart-assets', sync);
    return () => window.removeEventListener('lovart-assets', sync);
  }, []);
  return items;
}
