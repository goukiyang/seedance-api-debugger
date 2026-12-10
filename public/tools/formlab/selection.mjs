import { clamp, clearExterior, loadImage, makeCanvas, maskImage, raster } from './image-tools.mjs';
import {
  lassoWindow,
  fitLassoBoundary,
  constrainCandidate,
  pixelDifference as difference,
} from './lasso-boundary.mjs';

export const toolSizes = {
  lassoReach: { initial: 6, max: 32 },
  size: { initial: 4, max: 96 },
};

// The draft, the original, and candidate masks all use the same image coordinates.
export async function selectionSource(asset, limit) {
  if (limit == null) {
    const image = await loadImage(asset.src);
    // Keep more source pixels for fine seams without allocating a full camera
    // image and a full-resolution undo frame for every stroke.
    limit = Math.min(
      3072,
      Math.max(image.width, image.height) * Math.min(1, Math.sqrt(3_000_000 / (image.width * image.height))),
    );
  }
  const canvas = await raster(asset, { trim: false, limit });
  const w = canvas.width,
    h = canvas.height;
  const image = canvas.getContext('2d').getImageData(0, 0, w, h);
  const rgba = image.data;
  const allowed = new Uint8Array(w * h);
  const color = new Uint8Array(w * h * 4);
  let colorful = 0;
  let hasTransparency = false;
  for (let i = 0; i < allowed.length; i++) {
    const k = i * 4,
      alpha = rgba[k + 3] / 255;
    for (let ch = 0; ch < 3; ch++) color[k + ch] = 255 + (rgba[k + ch] - 255) * alpha;
    color[k + 3] = rgba[k + 3];
    if (rgba[k + 3] < 250) hasTransparency = true;
    if (Math.max(color[k], color[k + 1], color[k + 2]) - Math.min(color[k], color[k + 1], color[k + 2]) > 22)
      colorful++;
  }
  // An existing alpha channel describes cutouts even when all four corners
  // are opaque artwork. White interiors also belong to open line drawings.
  if (!hasTransparency && asset.role !== 'line' && colorful > allowed.length * 0.015)
    clearExterior(image, w, h);
  for (let i = 0; i < allowed.length; i++) allowed[i] = Number(rgba[i * 4 + 3] > 5);
  return { w, h, color, allowed };
}

function indexAt(s, x, y) {
  return clamp(Math.floor(y), 0, s.h - 1) * s.w + clamp(Math.floor(x), 0, s.w - 1);
}
function bounds(points, w, h, pad = 0) {
  let left = w,
    right = 0,
    top = h,
    bottom = 0;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const x = clamp(Math.floor(left - pad), 0, w - 1),
    y = clamp(Math.floor(top - pad), 0, h - 1);
  return {
    x,
    y,
    w: clamp(Math.ceil(right + pad), x + 1, w) - x,
    h: clamp(Math.ceil(bottom + pad), y + 1, h) - y,
  };
}
function polygonBits(points, box) {
  const c = makeCanvas(box.w, box.h),
    ctx = c.getContext('2d');
  ctx.beginPath();
  for (const [i, p] of points.entries())
    if (i === 0) ctx.moveTo(p[0] - box.x, p[1] - box.y);
    else ctx.lineTo(p[0] - box.x, p[1] - box.y);
  ctx.closePath();
  ctx.fill('evenodd');
  return alphaBits(c);
}
function alphaBits(c) {
  const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const bits = new Uint8Array(c.width * c.height);
  for (let i = 0; i < bits.length; i++) bits[i] = Number(data[i * 4 + 3] >= 96);
  return bits;
}
async function maskBits(mask, w, h) {
  const c = makeCanvas(w, h);
  c.getContext('2d').drawImage(await maskImage(mask), 0, 0, w, h);
  return alphaBits(c);
}
export async function loadSelectionMask(s, mask) {
  const bits = await maskBits(mask, s.w, s.h);
  for (let i = 0; i < bits.length; i++) bits[i] &= s.allowed[i];
  return bits;
}
export async function candidateSelection(s, item) {
  if (!item.mask.polygons) return loadSelectionMask(s, item.mask);
  const c = makeCanvas(s.w, s.h),
    ctx = c.getContext('2d');
  for (const polygon of item.mask.polygons) {
    if (polygon.length < 3) continue;
    const points = normalizedPixels(s, polygon),
      box = bounds(points, s.w, s.h);
    const radius = Math.round(clamp(Math.min(box.w, box.h) * 0.07, 2, 18));
    const ring = snapRing(s, points, radius);
    ctx.beginPath();
    ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill('evenodd');
  }
  const bits = alphaBits(c);
  for (let i = 0; i < bits.length; i++) bits[i] &= s.allowed[i];
  return bits;
}
const normalizedPixels = (s, path) => path.map(([x, y]) => [x * s.w, y * s.h]);
const whole = (w, h) => ({ x: 0, y: 0, w, h });

// Score only connected pieces touched by the lasso. A pair of separated antennas
// can share one proposed mask, while the artist can still select just one.
export function touchedComponents(bits, rough, w) {
  const seen = new Uint8Array(bits.length),
    kept = new Uint8Array(bits.length);
  const queue = new Int32Array(bits.length);
  let area = 0,
    overlap = 0;
  for (let start = 0; start < bits.length; start++) {
    if (!rough[start] || !bits[start] || seen[start]) continue;
    let tail = 1,
      hits = 0;
    queue[0] = start;
    seen[start] = 1;
    const visit = (i) => {
      if (bits[i] && !seen[i]) {
        seen[i] = 1;
        queue[tail++] = i;
      }
    };
    for (let head = 0; head < tail; head++) {
      const i = queue[head],
        x = i % w;
      hits += rough[i];
      if (x) visit(i - 1);
      if (x + 1 < w) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i + w < bits.length) visit(i + w);
    }
    if (hits < tail * 0.44) continue;
    for (let j = 0; j < tail; j++) kept[queue[j]] = 1;
    area += tail;
    overlap += hits;
  }
  return { kept, area, overlap };
}
const smallMasks = new WeakMap();
async function lassoCandidates(s, path, candidates, win) {
  if (!candidates.length) return {};
  const scale = Math.min(1, 320 / Math.max(s.w, s.h));
  const w = Math.max(1, Math.round(s.w * scale)),
    h = Math.max(1, Math.round(s.h * scale));
  const rough = polygonBits(normalizedPixels({ w, h }, path), whole(w, h));
  const size = rough.reduce((sum, v) => sum + v, 0);
  const matches = [];
  let enclosing = null,
    enclosingScore = 0.52;
  for (const candidate of candidates) {
    let item = smallMasks.get(candidate.mask);
    if (!item || item.w !== w || item.h !== h) {
      item = { w, h, bits: maskBits(candidate.mask, w, h).catch(() => null) };
      smallMasks.set(candidate.mask, item);
    }
    const bits = await item.bits;
    if (!bits) continue;
    if (candidate.mask.src || candidate.mask.map) {
      let hits = 0,
        total = 0;
      for (let i = 0; i < bits.length; i++) {
        total += bits[i];
        hits += bits[i] & rough[i];
      }
      const containment = hits / Math.max(1, size) - 0.12 * (1 - hits / Math.max(1, total));
      if (containment > enclosingScore) {
        enclosing = candidate.mask;
        enclosingScore = containment;
      }
    }
    const { area, overlap } = touchedComponents(bits, rough, w);
    const score = overlap / Math.max(1, area + size - overlap);
    if (score > 0.46 && overlap >= area * 0.56) matches.push({ candidate, score });
  }
  if (!matches.length) return { enclosing };
  const fullRough = new Uint8Array(s.w * s.h);
  for (let y = 0; y < win.h; y++)
    fullRough.set(win.rough.subarray(y * win.w, (y + 1) * win.w), (win.y + y) * s.w + win.x);
  for (const { candidate } of matches.sort((a, b) => b.score - a.score)) {
    const bits = await candidateSelection(s, candidate);
    const { kept, area, overlap } = touchedComponents(bits, fullRough, s.w);
    const bounded = constrainCandidate(s, win, kept, area, overlap);
    if (bounded?.some(Boolean)) return { frame: { bits: bounded, candidate } };
  }
  return { enclosing };
}
export async function matchingCandidate(s, path, candidates, outwardLimit = Infinity) {
  if (!candidates.length) return null;
  const { frame } = await lassoCandidates(s, path, candidates, strokeWindow(s, path, outwardLimit));
  return frame || null;
}

function strokeWindow(s, path, outwardLimit) {
  const points = normalizedPixels(s, path),
    shape = bounds(points, s.w, s.h);
  if (points.length < 3 || shape.w < 2 || shape.h < 2) throw Error('请沿想提取的部件大致圈一圈');
  const side = Math.min(shape.w, shape.h),
    outer = Math.min(outwardLimit, clamp(side * 0.12, 3, 32));
  const box = bounds(points, s.w, s.h, Math.ceil(outer) + 4);
  const win = lassoWindow(box, polygonBits(points, box), outer, clamp(side * 0.26, 4, 65));
  if (!win.area) throw Error('请圈出有面积的区域');
  return win;
}
export async function smartLasso(s, path, candidates = [], outwardLimit = Infinity) {
  const win = strokeWindow(s, path, outwardLimit);
  const { frame, enclosing } = await lassoCandidates(s, path, candidates, win);
  if (frame) return frame;
  const points = normalizedPixels(s, path);
  const radius = Math.max(1, Math.round(Math.min(outwardLimit, clamp(win.outer * 1.35, 3, 42))));
  const guide = polygonBits(snapRing(s, points, radius), win);
  let edges = 0,
    samples = 0;
  for (let y = 1; y < win.h - 1; y += 2)
    for (let x = 1; x < win.w - 1; x += 2) {
      const i = y * win.w + x;
      if (!win.rough[i]) continue;
      const j = (win.y + y) * s.w + win.x + x;
      if (Math.max(difference(s.color, j - 1, j + 1), difference(s.color, j - s.w, j + s.w)) > 22) edges++;
      samples++;
    }
  const support = enclosing ? await loadSelectionMask(s, enclosing) : null;
  const bits = fitLassoBoundary(s, win, guide, edges / Math.max(1, samples), support);
  if (!bits.some(Boolean)) throw Error('选区内没有可见结构，请缩小范围或重新圈选');
  return { bits, candidate: null };
}

// Keep both inputs immutable: undo and a late AI refinement use the pre-stroke frame.
export function combineLasso(base, region, operation) {
  if (operation === 'replace') return region;
  const add = operation === 'add';
  if (!base || !base.bits.some(Boolean)) return add ? region : base;
  const bits = base.bits.slice();
  let changed = false;
  for (let i = 0; i < bits.length; i++) {
    if (region.bits[i] && bits[i] !== Number(add)) {
      bits[i] = Number(add);
      changed = true;
    }
  }
  return changed ? { ...base, bits } : base;
}

function resample(points, spacing) {
  const out = [points[0]];
  let remaining = spacing;
  for (let i = 1; i < points.length; i++) {
    let [x, y] = points[i - 1];
    const [bx, by] = points[i],
      length = Math.hypot(bx - x, by - y);
    if (!length) continue;
    const dx = (bx - x) / length,
      dy = (by - y) / length;
    let left = length;
    while (left >= remaining) {
      x += dx * remaining;
      y += dy * remaining;
      out.push([x, y]);
      left -= remaining;
      remaining = spacing;
    }
    remaining -= left;
  }
  if (Math.hypot(out.at(-1)[0] - points.at(-1)[0], out.at(-1)[1] - points.at(-1)[1]) > 0.1)
    out.push(points.at(-1));
  return out;
}
export function brushSelection(s, old, path, diameter, add) {
  const bits = old.slice(),
    r = Math.max(0.5, diameter / 2);
  const strokes = resample(normalizedPixels(s, path), Math.max(0.5, r / 3));
  for (const [cx, cy] of strokes) {
    const center = indexAt(s, cx, cy);
    if (r === 0.5) {
      if (!add || s.allowed[center]) bits[center] = Number(add);
      continue;
    }
    const box = bounds([[cx, cy]], s.w, s.h, r);
    for (let y = box.y; y < box.y + box.h; y++)
      for (let x = box.x; x < box.x + box.w; x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cy,
          d = dx * dx + dy * dy;
        if (d > r * r) continue;
        const i = y * s.w + x;
        if (add && !s.allowed[i]) continue;
        if (d > (r * 0.38) ** 2) {
          const mid = indexAt(s, cx + dx * 0.5, cy + dy * 0.5);
          if (
            difference(s.color, center, mid) > 32 ||
            difference(s.color, mid, i) > 32 ||
            difference(s.color, center, i) > 45
          )
            continue;
        }
        bits[i] = add ? 1 : 0;
      }
  }
  return bits;
}

function snapRing(s, points, radius) {
  const guide = [...points, points[0]];
  let length = 0;
  for (let i = 1; i < guide.length; i++)
    length += Math.hypot(guide[i][0] - guide[i - 1][0], guide[i][1] - guide[i - 1][1]);
  const samples = resample(guide, Math.max(2.5, length / 1800));
  samples.pop();
  const wrap = Math.min(samples.length, Math.ceil(radius / 2) + 6);
  const path = wrap ? [...samples.slice(-wrap), ...samples, ...samples.slice(0, wrap)] : samples;
  const count = radius * 2 + 1;
  const previous = new Int16Array(path.length * count);
  let costs = new Float32Array(count).fill(Infinity);
  costs[radius] = 0;
  const normals = path.map((_, i) => {
    const a = path[Math.max(0, i - 2)],
      b = path[Math.min(path.length - 1, i + 2)];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy) || 1;
    return [-dy / length, dx / length];
  });
  for (let i = 1; i < path.length; i++) {
    const next = new Float32Array(count).fill(Infinity),
      [nx, ny] = normals[i];
    for (let k = 0; k < count; k++) {
      const offset = k - radius,
        x = path[i][0] + nx * offset,
        y = path[i][1] + ny * offset;
      const strength = difference(
        s.color,
        indexAt(s, x - nx * 1.4, y - ny * 1.4),
        indexAt(s, x + nx * 1.4, y + ny * 1.4),
      );
      const energy = (30 * Math.abs(offset)) / radius - 9 * Math.log1p(strength / 8);
      for (let j = Math.max(0, k - 4); j <= Math.min(count - 1, k + 4); j++) {
        const score = costs[j] + energy + Math.abs(k - j) * 1.8;
        if (score < next[k]) {
          next[k] = score;
          previous[i * count + k] = j;
        }
      }
    }
    costs = next;
  }
  let k = radius;
  for (let i = path.length - 1; i > 0; i--) {
    const [nx, ny] = normals[i];
    path[i] = [path[i][0] + nx * (k - radius), path[i][1] + ny * (k - radius)];
    k = previous[i * count + k];
  }
  return wrap ? path.slice(wrap, wrap + samples.length) : path;
}
export function selectionCanvas(s, bits, preview = false, box = { x: 0, y: 0, w: s.w, h: s.h }) {
  const c = makeCanvas(box.w, box.h),
    ctx = c.getContext('2d'),
    data = ctx.createImageData(box.w, box.h);
  for (let y = 0; y < box.h; y++) {
    const row = (box.y + y) * s.w + box.x;
    for (let col = 0; col < box.w; col++) {
      const i = row + col;
      if (!bits[i]) continue;
      const k = (y * box.w + col) * 4, x = box.x + col;
      const left = x ? i - 1 : i,
        right = x + 1 < s.w ? i + 1 : i;
      const up = i >= s.w ? -s.w : 0,
        down = i + s.w < bits.length ? s.w : 0;
      const sides = bits[left] + bits[right] + bits[i + up] + bits[i + down],
        rim = sides < 4;
      let coverage = 255;
      // Estimate coverage on the selected side of a diagonal. Do not put a
      // translucent fringe onto the adjacent material or attenuate source alpha twice.
      if (rim && s.color[i * 4 + 3] === 255) {
        const tips = bits[left + up] + bits[right + up] + bits[left + down] + bits[right + down];
        const thin = (!bits[left] && !bits[right]) || (!bits[i + up] && !bits[i + down]);
        if (!thin) coverage = clamp((2 * sides + tips + 1) * 29, 150, 255);
      }
      data.data[k] = preview ? 0 : 255;
      data.data[k + 1] = preview ? (rim ? 93 : 173) : 255;
      data.data[k + 2] = preview ? (rim ? 79 : 153) : 255;
      data.data[k + 3] = preview && !rim ? 85 : coverage;
    }
  }
  ctx.putImageData(data, 0, 0);
  return c;
}
