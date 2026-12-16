// Layer model and raster helpers for the canvas board.
// A layer's rect is normalized against the board: { x, y, w, h } in 0..1.
// The layers array is ordered bottom -> top (the last one paints on top).

let seq = 0;

export function uid(prefix = 'l') {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}`;
}

export function makeLayer(image, opts = {}) {
  return {
    id: opts.id || uid('l'),
    name: opts.name || '图片',
    image,
    naturalW: Math.max(1, Number(opts.naturalW) || 1024),
    naturalH: Math.max(1, Number(opts.naturalH) || 1536),
    rect: opts.rect ? { ...opts.rect } : { x: 0, y: 0, w: 1, h: 1 },
    flipH: Boolean(opts.flipH),
    flipV: Boolean(opts.flipV),
    visible: opts.visible !== false,
    locked: Boolean(opts.locked),
    group: opts.group || null,
    groupName: opts.groupName || null,
  };
}

export function parseSize(size) {
  const m = /^(\d{2,5})\s*[x×]\s*(\d{2,5})$/i.exec(String(size || '').trim());
  if (!m) return null;
  return { w: Number(m[1]), h: Number(m[2]) };
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法读取图片'));
    img.src = src;
  });
}

export async function probeSize(src) {
  try {
    const img = await loadImage(src);
    return { w: img.naturalWidth || 1, h: img.naturalHeight || 1 };
  } catch (e) {
    return null;
  }
}

export function unionRect(layers) {
  const list = (layers || []).filter(Boolean);
  if (!list.length) return null;
  const left = Math.min(...list.map((l) => l.rect.x));
  const top = Math.min(...list.map((l) => l.rect.y));
  const right = Math.max(...list.map((l) => l.rect.x + l.rect.w));
  const bottom = Math.max(...list.map((l) => l.rect.y + l.rect.h));
  return { x: left, y: top, w: Math.max(0.001, right - left), h: Math.max(0.001, bottom - top) };
}

// Contain a layer's natural aspect ratio inside a normalized cell.
export function fitRect(cell, naturalW, naturalH, boardW, boardH) {
  const cellPxW = cell.w * boardW;
  const cellPxH = cell.h * boardH;
  const s = Math.min(cellPxW / naturalW, cellPxH / naturalH);
  const wPx = naturalW * s;
  const hPx = naturalH * s;
  return {
    x: (cell.x * boardW + (cellPxW - wPx) / 2) / boardW,
    y: (cell.y * boardH + (cellPxH - hPx) / 2) / boardH,
    w: wPx / boardW,
    h: hPx / boardH,
  };
}

// Paint layers onto a canvas. `rect` is the region to capture (normalized);
// defaults to the union of the layers. Resolves with an HTMLCanvasElement.
export async function rasterize(layers, board, rect, opts = {}) {
  const list = (layers || []).filter((l) => l && l.visible !== false);
  const target = rect || unionRect(list) || { x: 0, y: 0, w: 1, h: 1 };
  const scale = Number(opts.scale) || 1;
  const W = Math.max(1, Math.round(board.w * target.w * scale));
  const H = Math.max(1, Math.round(board.h * target.h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (opts.background) {
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, W, H);
  }
  const baseX = target.x * board.w * scale;
  const baseY = target.y * board.h * scale;
  for (const layer of list) {
    let img;
    try {
      img = await loadImage(layer.image);
    } catch (e) {
      continue;
    }
    const bw = layer.rect.w * board.w * scale;
    const bh = layer.rect.h * board.h * scale;
    const dx = layer.rect.x * board.w * scale - baseX;
    const dy = layer.rect.y * board.h * scale - baseY;
    const s = Math.min(bw / (img.naturalWidth || 1), bh / (img.naturalHeight || 1));
    const iw = (img.naturalWidth || 1) * s;
    const ih = (img.naturalHeight || 1) * s;
    ctx.save();
    ctx.translate(dx + bw / 2, dy + bh / 2);
    ctx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
    ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
  }
  return canvas;
}

export function downloadCanvas(canvas, name, type = 'png') {
  const url = canvas.toDataURL(type === 'jpg' ? 'image/jpeg' : 'image/png', 0.92);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return url;
}

export function safeName(name) {
  const clean = String(name || 'lovart')
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return clean || 'lovart';
}

export function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
