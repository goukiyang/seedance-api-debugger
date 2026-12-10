export const clamp = (n, min = 0, max = 1) => Math.min(max, Math.max(min, n));
export const makeCanvas = (w, h) =>
  Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.round(w)),
    height: Math.max(1, Math.round(h)),
  });
export const asData = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
export const asBlob = (c, type = 'image/png') =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('图像编码失败'))), type),
  );
const imageCache = new Map(),
  maskCache = new WeakMap();
export function loadImage(src) {
  if (!imageCache.has(src)) {
    if (imageCache.size > 40) imageCache.delete(imageCache.keys().next().value);
    const p = new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => {
        imageCache.delete(src);
        reject(new Error('无法读取图片'));
      };
      im.src = src;
    });
    imageCache.set(src, p);
  }
  return imageCache.get(src);
}
function polygon(ctx, pts, w, h) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
  ctx.closePath();
  ctx.fill();
}
export async function maskImage(mask) {
  if (maskCache.has(mask)) return maskCache.get(mask);
  const p = (async () => {
    if (mask.src) return loadImage(mask.src);
    if (mask.map) {
      const im = await loadImage(mask.map),
        c = makeCanvas(im.width, im.height),
        ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(im, 0, 0);
      const pix = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < pix.data.length; i += 4) {
        const yes = pix.data[i] === mask.code;
        pix.data[i] = pix.data[i + 1] = pix.data[i + 2] = 255;
        pix.data[i + 3] = yes ? 255 : 0;
      }
      ctx.putImageData(pix, 0, 0);
      return c;
    }
    const c = makeCanvas(mask.width || 1024, mask.height || 1024),
      ctx = c.getContext('2d');
    ctx.fillStyle = 'white';
    for (const ring of mask.polygons || []) polygon(ctx, ring, c.width, c.height);
    return c;
  })();
  maskCache.set(mask, p);
  return p;
}
export function pixelsBounds(data, w, h) {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1,
    n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 15) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        n++;
      }
  return n ? { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n } : null;
}
export async function maskBounds(mask) {
  const m = await maskImage(mask),
    c = makeCanvas(m.width, m.height),
    ctx = c.getContext('2d');
  ctx.drawImage(m, 0, 0);
  return pixelsBounds(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}
async function drawFill(ctx, mask, x, y, w, h) {
  if (!mask?.fillSrc) return;
  const fill = await loadImage(mask.fillSrc);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(fill, x, y, w, h);
  ctx.restore();
}
export async function mergePartMasks(first, second, width, height) {
  const images = await Promise.all([maskImage(first), maskImage(second)]);
  const c = makeCanvas(width ?? Math.max(...images.map((im) => im.width)),
    height ?? Math.max(...images.map((im) => im.height)));
  const ctx = c.getContext('2d');
  for (const im of images) ctx.drawImage(im, 0, 0, c.width, c.height);
  const mask = { src: c.toDataURL() };
  if (first.fillSrc || second.fillSrc) {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const part of [second, first]) await drawFill(ctx, part, 0, 0, c.width, c.height);
    mask.fillSrc = c.toDataURL();
  }
  return mask;
}
export async function partThumbnail(src, mask) {
  const image = await loadImage(src);
  const matte = mask ? await maskImage(mask) : null;
  const bounds = mask ? await maskBounds(mask) : { x: 0, y: 0, w: image.width, h: image.height };
  if (!bounds) return null;

  // Crop in mask space first so a small detail on a large sheet still fills its thumbnail.
  const sx = matte ? image.width / matte.width : 1;
  const sy = matte ? image.height / matte.height : 1;
  const w = bounds.w * sx,
    h = bounds.h * sy;
  const scale = 96 / Math.max(w, h);
  const tile = makeCanvas(w * scale, h * scale);
  const ctx = tile.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, bounds.x * sx, bounds.y * sy, w, h, 0, 0, tile.width, tile.height);
  if (matte) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(matte, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, tile.width, tile.height);
    await drawFill(ctx, mask, -bounds.x * tile.width / bounds.w, -bounds.y * tile.height / bounds.h,
      matte.width * tile.width / bounds.w, matte.height * tile.height / bounds.h);
  }
  const visible = pixelsBounds(ctx.getImageData(0, 0, tile.width, tile.height).data, tile.width, tile.height);
  if (!visible) return null;
  if (visible.w === tile.width && visible.h === tile.height) return tile.toDataURL();
  const cropped = makeCanvas(visible.w, visible.h);
  cropped.getContext('2d').drawImage(tile, -visible.x, -visible.y);
  return cropped.toDataURL();
}
export async function raster(
  asset,
  { mask = null, limit = 2048, trim = !!mask, square = false, paper = false, includeFill = true } = {},
) {
  const im = await loadImage(asset.src),
    scale = Math.min(1, limit / Math.max(im.width, im.height));
  const c = makeCanvas(im.width * scale, im.height * scale),
    ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0, c.width, c.height);
  if (mask) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(await maskImage(mask), 0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
    if (includeFill) await drawFill(ctx, mask, 0, 0, c.width, c.height);
  }
  let b = { x: 0, y: 0, w: c.width, h: c.height };
  if (trim) {
    b = pixelsBounds(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (!b) throw new Error('部件在此视角没有可见像素');
  }
  const side = Math.ceil(Math.max(b.w, b.h) * 1.08);
  const out = makeCanvas(square ? Math.max(side, 64) : b.w, square ? Math.max(side, 64) : b.h),
    draw = out.getContext('2d');
  if (paper) {
    draw.fillStyle = '#ffffff';
    draw.fillRect(0, 0, out.width, out.height);
  }
  draw.drawImage(c, b.x, b.y, b.w, b.h, (out.width - b.w) / 2, (out.height - b.h) / 2, b.w, b.h);
  return out;
}
export async function markedReference(asset, mask) {
  const full = await raster(asset, { limit: 960, trim: false, paper: true });
  if (mask) {
    const tint = makeCanvas(full.width, full.height),
      ctx = tint.getContext('2d');
    ctx.drawImage(await maskImage(mask), 0, 0, tint.width, tint.height);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#00bf8c';
    ctx.fillRect(0, 0, tint.width, tint.height);
    const paint = full.getContext('2d');
    paint.globalAlpha = 0.46;
    paint.drawImage(tint, 0, 0);
  }
  return full.toDataURL('image/png');
}
function borderPoint(p, from) {
  const dx = p[0] - from[0],
    dy = p[1] - from[1],
    ts = [];
  if (dx > 0) ts.push((1 - p[0]) / dx);
  if (dx < 0) ts.push(-p[0] / dx);
  if (dy > 0) ts.push((1 - p[1]) / dy);
  if (dy < 0) ts.push(-p[1] / dy);
  const t = Math.min(...ts.filter((v) => v >= 0));
  return [clamp(p[0] + dx * t), clamp(p[1] + dy * t)];
}
function borderDist([x, y]) {
  if (y < 0.00001) return x;
  if (x > 0.99999) return 1 + y;
  if (y > 0.99999) return 3 - x;
  return 4 - y;
}
export function cutPolygon(raw, closed) {
  const pts = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 0.00001);
  if (pts.length < 2) throw new Error('请拖动绘制一条切割线');
  if (closed || (pts.length >= 6 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.052))
    return pts;
  const start = borderPoint(pts[0], pts[1]),
    end = borderPoint(pts.at(-1), pts.at(-2));
  const corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    a = borderDist(end);
  let b = borderDist(start);
  if (b < a) b += 4;
  const path = [start, ...pts, end];
  for (let k = Math.floor(a) + 1; k < b; k++) path.push(corners[k % 4]);
  return path;
}
export function clearExterior(image, w, h) {
  const data = image.data,
    corners = [0, w - 1, (h - 1) * w, w * h - 1].map((i) => i * 4);
  if (corners.some((i) => data[i + 3] < 250)) return;
  const color = [0, 1, 2].map((k) => corners.reduce((s, i) => s + data[i + k], 0) / 4);
  if (corners.some((i) => color.some((v, k) => Math.abs(data[i + k] - v) > 8))) return;
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  let tail = 0;
  function push(i) {
    if (seen[i]) return;
    seen[i] = 1;
    const k = i * 4;
    if (color.every((v, ch) => Math.abs(v - data[k + ch]) <= 13)) {
      queue[tail++] = i;
      data[k + 3] = 0;
    }
  }
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  for (let j = 0; j < tail; j++) {
    const i = queue[j],
      x = i % w;
    if (x) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i + w < w * h) push(i + w);
  }
}
export async function splitMasks(asset, points, baseMask = null, closed = false) {
  const c = await raster(asset, { mask: baseMask, trim: false, limit: 1536, includeFill: false }),
    w = c.width,
    h = c.height;
  const original = c.getContext('2d').getImageData(0, 0, w, h);
  if (!baseMask) clearExterior(original, w, h);
  const region = makeCanvas(w, h),
    ctx = region.getContext('2d');
  ctx.fillStyle = 'white';
  polygon(ctx, cutPolygon(points, closed), w, h);
  const r = ctx.getImageData(0, 0, w, h),
    results = [];
  for (const inside of [true, false]) {
    const dest = makeCanvas(w, h),
      d = dest.getContext('2d'),
      pix = d.createImageData(w, h);
    let count = 0;
    for (let i = 3; i < pix.data.length; i += 4) {
      if (original.data[i] && r.data[i] > 127 === inside) {
        pix.data[i] = 255;
        pix.data[i - 1] = pix.data[i - 2] = pix.data[i - 3] = 255;
        count++;
      }
    }
    if (count < 5) throw new Error('切割线需要将可见区域分为两块');
    d.putImageData(pix, 0, 0);
    results.push({ src: dest.toDataURL() });
  }
  return results;
}
export async function rectangleCrop(asset, a, b) {
  const im = await loadImage(asset.src);
  const x = Math.floor(Math.min(a[0], b[0]) * im.width),
    y = Math.floor(Math.min(a[1], b[1]) * im.height);
  const w = Math.ceil(Math.max(a[0], b[0]) * im.width) - x,
    h = Math.ceil(Math.max(a[1], b[1]) * im.height) - y;
  if (w < 4 || h < 4) throw new Error('请拖出更大的裁切范围');
  const c = makeCanvas(w, h);
  c.getContext('2d').drawImage(im, x, y, w, h, 0, 0, w, h);
  return { src: c.toDataURL(), w, h, rect: [x / im.width, y / im.height, w / im.width, h / im.height] };
}
export async function cropMask(mask, rect, w, h) {
  const im = await maskImage(mask),
    scale = Math.min(1, 1536 / Math.max(w, h)),
    c = makeCanvas(w * scale, h * scale),
    ctx = c.getContext('2d');
  ctx.drawImage(
    im,
    rect[0] * im.width,
    rect[1] * im.height,
    rect[2] * im.width,
    rect[3] * im.height,
    0,
    0,
    c.width,
    c.height,
  );
  if (!pixelsBounds(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)) return null;
  const cropped = { src: c.toDataURL() };
  if (mask.fillSrc) {
    const fill = await loadImage(mask.fillSrc);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(fill, rect[0] * fill.width, rect[1] * fill.height, rect[2] * fill.width,
      rect[3] * fill.height, 0, 0, c.width, c.height);
    if (pixelsBounds(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)) cropped.fillSrc = c.toDataURL();
  }
  return cropped;
}
export async function suggest(asset, mask) {
  const c = await raster(asset, { mask, limit: 144, trim: !!mask }),
    ctx = c.getContext('2d'),
    { data } = ctx.getImageData(0, 0, c.width, c.height);
  let samples = 0,
    colored = 0,
    edges = 0;
  for (let y = 1; y < c.height; y++)
    for (let x = 1; x < c.width; x++) {
      const i = (y * c.width + x) * 4;
      if (data[i + 3] < 40 || Math.min(data[i], data[i + 1], data[i + 2]) > 245) continue;
      samples++;
      if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 22)
        colored++;
      if (Math.abs(data[i] - data[i - 4]) + Math.abs(data[i] - data[i - c.width * 4]) > 42) edges++;
    }
  const density = edges / Math.max(1, samples),
    texture = asset.role !== 'line' && colored / Math.max(1, samples) > 0.1;
  const faces = Math.round((mask ? 6500 : 16000) + (mask ? 38000 : 115000) * Math.min(1, density * 2.5));
  return {
    faces: Math.max(1000, Math.round(faces / 1000) * 1000),
    texture,
    uv: texture,
    reason:
      (texture ? '彩色材质' : '黑白或低色差') + '，轮廓与内部边线密度 ' + Math.round(density * 100) + '%',
  };
}
export async function localRegions(asset) {
  const c = await raster(asset, { limit: 320, trim: false }),
    w = c.width,
    h = c.height;
  const rgba = c.getContext('2d').getImageData(0, 0, w, h).data;
  const corners = [0, w - 1, (h - 1) * w, w * h - 1],
    bg = [0, 1, 2].map((k) => corners.reduce((s, p) => s + rgba[p * 4 + k], 0) / 4);
  const alpha = corners.some((p) => rgba[p * 4 + 3] < 40),
    fg = new Uint8Array(w * h),
    seen = new Uint8Array(w * h);
  for (let p = 0; p < fg.length; p++) {
    const i = p * 4;
    fg[p] =
      rgba[i + 3] > 60 && (alpha || Math.max(...bg.map((v, k) => Math.abs(v - rgba[i + k]))) > 28) ? 1 : 0;
  }
  // Close narrow gaps between adjacent strokes before finding connected silhouettes.
  const joined = fg.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (fg[p - 1] || fg[p + 1] || fg[p - w] || fg[p + w]) joined[p] = 1;
    }
  const groups = [];
  for (let p = 0; p < fg.length; p++) {
    if (!joined[p] || seen[p]) continue;
    const q = [p];
    seen[p] = 1;
    for (let j = 0; j < q.length; j++) {
      const n = q[j],
        x = n % w;
      for (const m of [x > 0 ? n - 1 : -1, x < w - 1 ? n + 1 : -1, n - w, n + w])
        if (m >= 0 && m < fg.length && joined[m] && !seen[m]) {
          q.push(m);
          seen[m] = 1;
        }
    }
    if (q.length >= Math.max(18, w * h * 0.0006)) groups.push(q);
  }
  return groups
    .sort((a, b) => b.length - a.length)
    .slice(0, 20)
    .map((group) => {
      let x0 = w,
        x1 = 0,
        y0 = h,
        y1 = 0;
      for (const i of group) {
        const x = i % w,
          y = Math.floor(i / w);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      // Fill enclosed paper in a line drawing, keeping exterior paper transparent.
      const ww = x1 - x0 + 3,
        hh = y1 - y0 + 3,
        cells = new Uint8Array(ww * hh);
      for (const i of group) cells[(Math.floor(i / w) - y0 + 1) * ww + (i % w) - x0 + 1] = 1;
      const outside = [0];
      cells[0] = 2;
      for (let j = 0; j < outside.length; j++) {
        const n = outside[j],
          x = n % ww;
        for (const v of [x ? n - 1 : -1, x < ww - 1 ? n + 1 : -1, n - ww, n + ww])
          if (v >= 0 && v < cells.length && !cells[v]) {
            cells[v] = 2;
            outside.push(v);
          }
      }
      const m = makeCanvas(w, h),
        ctx = m.getContext('2d'),
        pix = ctx.createImageData(w, h);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++)
          if (cells[(y - y0 + 1) * ww + x - x0 + 1] !== 2) {
            const i = (y * w + x) * 4;
            pix.data.fill(255, i, i + 4);
          }
      ctx.putImageData(pix, 0, 0);
      return { src: m.toDataURL() };
    });
}
