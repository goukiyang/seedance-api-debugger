import { storageKey } from '../lib/base';
// App-wide clipboard for image layers. Copies survive page and project
// switches (sessionStorage + an in-memory fallback, kept apart from the
// project store so it cannot eat its quota), and the selection is also
// mirrored to the OS clipboard when the browser allows it, so an image copied
// here can be pasted into other apps too.
import { rasterize } from './layers';

const KEY = storageKey('lovart_clipboard');
const MAX_BYTES = 4 * 1024 * 1024;

let memory = null;
let memoryAt = 0;

function readStored() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.items) ? parsed : null;
  } catch (e) {
    return null;
  }
}

function announce() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('lovart-clipboard'));
}

export function writeLayers(layers, board = null) {
  const items = (Array.isArray(layers) ? layers : [])
    .filter((l) => l && l.image)
    .map((l) => ({
      name: l.name || '图层',
      image: l.image,
      naturalW: l.naturalW || 1024,
      naturalH: l.naturalH || 1536,
      rect: l.rect ? { ...l.rect } : { x: 0, y: 0, w: 1, h: 1 },
      flipH: Boolean(l.flipH),
      flipV: Boolean(l.flipV),
    }));
  if (!items.length) return 0;
  const size = board && board.w > 0 && board.h > 0 ? { w: Math.round(board.w), h: Math.round(board.h) } : null;
  const entry = { items, board: size, at: Date.now() };
  memory = entry;
  memoryAt = entry.at;
  try {
    const raw = JSON.stringify(entry);
    if (raw.length <= MAX_BYTES && items.every(item => item.image.startsWith('/api/'))) {
      window.sessionStorage.setItem(KEY, raw);
    } else {
      window.sessionStorage.removeItem(KEY);
    }
  } catch (e) {
    // Out of room: the in-memory copy still works for this session.
    try {
      window.sessionStorage.removeItem(KEY);
    } catch (err) {
      /* ignore */
    }
  }
  announce();
  return items.length;
}

export function readClipboard() {
  if (typeof window === 'undefined') return { items: [], board: null };
  const stored = readStored();
  if (stored && (stored.at || 0) >= memoryAt) {
    memory = stored;
    memoryAt = stored.at || 0;
  }
  const entry = memory;
  if (!entry || !Array.isArray(entry.items)) return { items: [], board: null };
  const board = entry.board && entry.board.w > 0 && entry.board.h > 0 ? { ...entry.board } : null;
  return {
    board,
    items: entry.items
      .filter((i) => i && i.image)
      .map((i) => ({ ...i, rect: i.rect ? { ...i.rect } : { x: 0, y: 0, w: 1, h: 1 } })),
  };
}

export function readLayers() {
  return readClipboard().items;
}

function dataUrlToBlob(dataUrl) {
  const m = /^data:([^;]+);base64,(.*)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch (e) {
    return null;
  }
}

// Best effort: a denied permission simply means the internal clipboard is the
// only destination, which is still useful.
export async function copyImageToSystem(dataUrl) {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.write) return false;
    if (typeof ClipboardItem === 'undefined') return false;
    const blob = dataUrlToBlob(dataUrl);
    if (!blob) return false;
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
    return true;
  } catch (e) {
    return false;
  }
}

export async function readImageFromSystem() {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.read) return null;
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((t) => /^image\//.test(t));
      if (!type) continue;
      const blob = await item.getType(type);
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (dataUrl) return dataUrl;
    }
    return null;
  } catch (e) {
    return null;
  }
}

export async function copyLayersToSystem(layers, board) {
  if (!Array.isArray(layers) || !layers.length || !board) return false;
  try {
    const canvas = await rasterize(layers, board, null);
    return await copyImageToSystem(canvas.toDataURL('image/png'));
  } catch (e) {
    return false;
  }
}
