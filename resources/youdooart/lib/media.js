import { storageKey } from '../lib/base';
'use client';
import { useEffect, useState } from 'react';
import { loadImage, uid } from './layers';

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
const KEY = storageKey('lovart_assets');
const MAX = 10;

// Files are decoded locally. Never pass a file name in place of image bytes.
async function readPicture(input, maxEdge, white = false) {
  const file = typeof input !== 'string';
  if (file && !IMAGE_TYPES.split(',').includes(input?.type)) throw new Error('请选择 PNG、JPG 或 WebP 图片');
  if (file && input.size > 20 * 1024 * 1024) throw new Error('单张图片不能超过 20 MB');
  const url = file ? URL.createObjectURL(input) : input;
  try {
    const image = await loadImage(url);
    const { naturalWidth: w, naturalHeight: h } = image;
    if (!w || !h || w * h > 64000000) throw new Error('图片像素过大或无法读取');
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (white) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    if (file) URL.revokeObjectURL(url);
  }
}

export async function prepareRef(input, name) {
  const canvas = await readPicture(input, 1024, true);
  const thumb = document.createElement('canvas');
  const scale = Math.min(1, 128 / Math.max(canvas.width, canvas.height));
  thumb.width = Math.max(1, Math.round(canvas.width * scale));
  thumb.height = Math.max(1, Math.round(canvas.height * scale));
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), thumbnail: thumb.toDataURL('image/jpeg', 0.8), name: name || input.name || '参考图' };
}

export async function prepareLayer(file) {
  const canvas = await readPicture(file, 4096);
  return file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.95) : canvas.toDataURL('image/png');
}

function readAssets() {
  const items = JSON.parse(localStorage.getItem(KEY) || '[]');
  if (!Array.isArray(items)) throw new Error('素材库无法读取，请保留浏览器数据');
  return items.filter((a) => a?.id && a.src);
}

function save(items) {
  if (items.length > MAX) throw new Error(`素材库最多保留 ${MAX} 张图片，请先移除不再需要的素材`);
  try { localStorage.setItem(KEY, JSON.stringify(items)); }
  catch { throw new Error('浏览器存储空间不足，素材未保存。请先下载并整理旧素材。'); }
  window.dispatchEvent(new Event('lovart-assets'));
}

export function addAsset(item) { save([item, ...readAssets()]); }
export function removeAsset(id) { save(readAssets().filter((a) => a.id !== id)); }

export async function uploadAssets(files) {
  if (!files.length) return;
  if (files.length + readAssets().length > MAX) throw new Error(`素材库最多保留 ${MAX} 张图片，请减少选择或移除旧素材`);
  const items = [];
  for (const file of files) {
    const canvas = await readPicture(file, 1200);
    items.push({ id: uid('asset'), name: file.name, at: Date.now(), folder: '本地上传', src: canvas.toDataURL('image/webp', 0.9) });
  }
  save([...items, ...readAssets()]);
}

export function useAssets() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const sync = (e) => {
      if (e?.key && e.key !== KEY) return;
      try { setItems(readAssets()); } catch { setItems([]); }
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('lovart-assets', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('lovart-assets', sync);
    };
  }, []);
  return items;
}
