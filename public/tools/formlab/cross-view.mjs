import { raster, makeCanvas, markedReference, maskBounds } from './image-tools.mjs';
import {
  selectionSource,
  loadSelectionMask,
  selectionCanvas,
  candidateSelection,
  touchedComponents,
} from './selection.mjs';

const directions = ['right', 'left', 'side', 'back'];
export function matchDirection(asset) {
  if (['concept', 'unknown'].includes(asset.role) && /侧视|侧面|\bside\b|profile/i.test(asset.name))
    return 'side';
  return asset.role;
}
export function matchTargets(p, front) {
  if (front?.role !== 'front' || front.partId || front.generatedPiece) return [];
  const family = p.assets.filter((a) => a.group === front.group && !a.partId && !a.generatedPiece);
  const batches = new Set(family.map((a) => a.jobId).filter(Boolean));
  const batch =
    front.jobId ||
    family.findLast((a) => a.jobId && (a.parent === front.id || (front.parent && a.parent === front.parent)))
      ?.jobId ||
    (batches.size === 1 ? [...batches][0] : null);
  const eligible = family.filter((a) => !a.jobId || a.jobId === batch);
  const priority = (a) =>
    front.jobId && a.jobId === front.jobId
      ? 4
      : a.parent === front.id
        ? 3
        : front.parent && a.parent === front.parent
          ? 2
          : !a.jobId
            ? 1
            : 0;
  return directions
    .map((role) =>
      eligible
        .filter((a) => matchDirection(a) === role)
        .sort((a, b) => priority(a) - priority(b))
        .at(-1),
    )
    .filter(Boolean);
}
export const matchLabels = {
  working: '匹配中',
  ready: '待确认',
  hidden: '不可见',
  uncertain: '待手选',
  skipped: '已跳过',
  confirmed: '已确认',
  retry: '待重试',
};
export function forgetMatchAsset(p, assetId) {
  for (const part of p.parts) {
    if (part.viewMatch?.sourceId === assetId) delete part.viewMatch;
    else if (part.viewMatch) delete part.viewMatch.views[assetId];
  }
}
export function interruptMatches(p) {
  for (const part of p.parts)
    for (const entry of Object.values(part.viewMatch?.views || {}))
      if (entry.state === 'working')
        Object.assign(entry, { state: 'retry', note: '匹配已中断，可重新匹配。' });
}

function knownShapes(p, asset, part) {
  return [
    ...(asset.proposals || []),
    ...p.parts
      .filter((v) => v !== part && v.group === asset.group && v.masks[asset.id])
      .map((v) => ({ name: v.name, semantic: v.semantic, mask: v.masks[asset.id] })),
  ];
}
function identity(shape) {
  const id = shape.semantic?.trim(),
    name = shape.name?.trim();
  if (id && !/^(?:region-|(?:part|component)[_-]?\d+$)/i.test(id)) return id.toLowerCase();
  return name && !/区域\s*\d+|部件\s*\d+/.test(name) ? name : null;
}
function colorBin(color, i) {
  return ((color[i * 4] >> 5) << 6) | ((color[i * 4 + 1] >> 5) << 3) | (color[i * 4 + 2] >> 5);
}
function subject(s) {
  let top = s.h,
    bottom = 0,
    count = 0;
  for (let i = 0; i < s.allowed.length; i++)
    if (s.allowed[i]) {
      const y = Math.floor(i / s.w);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      count++;
    }
  return { top, height: Math.max(1, bottom - top + 1), count: Math.max(1, count) };
}
function appearance(s, bits) {
  const fg = new Uint32Array(512),
    bg = new Uint32Array(512),
    box = subject(s);
  let n = 0,
    sumY = 0;
  for (let i = 0; i < bits.length; i++)
    if (s.allowed[i]) {
      const key = colorBin(s.color, i);
      if (bits[i]) {
        fg[key]++;
        n++;
        sumY += Math.floor(i / s.w);
      } else bg[key]++;
    }
  const unique = new Uint8Array(512);
  let distinctive = 0;
  for (let k = 0; k < 512; k++) {
    const positive = fg[k] / Math.max(n, 1),
      negative = bg[k] / Math.max(box.count - n, 1);
    if (fg[k] >= 3 && positive > 0.008 && positive > 3 * (negative + 0.0015)) {
      unique[k] = 1;
      distinctive += fg[k];
    }
  }
  return {
    unique,
    reliable: n >= 5 && distinctive > n * 0.27 && n < box.count * 0.92,
    fraction: n / box.count,
    height: (sumY / Math.max(n, 1) - box.top) / box.height,
  };
}
async function referencePictures(asset, mask) {
  const marked = await markedReference(asset, mask);
  const detail = await raster(asset, { mask, limit: 1440, trim: true, square: true, paper: true, includeFill: false });
  const size = Math.min(480, detail.width),
    crop = makeCanvas(size, size);
  crop.getContext('2d').drawImage(detail, 0, 0, size, size);
  return { marked, cutout: crop.toDataURL('image/png') };
}
export async function matchReference(p, front, part) {
  const mask = part.masks[front.id],
    s = await selectionSource(front, 320);
  const bits = await loadSelectionMask(s, mask),
    size = bits.reduce((n, v) => n + v, 0);
  let shape = null,
    complete = false,
    best = 0;
  for (const q of knownShapes(p, front, part)) {
    if (!identity(q)) continue;
    const candidate = await loadSelectionMask(s, q.mask);
    let hits = 0,
      total = 0;
    for (let i = 0; i < bits.length; i++) {
      total += candidate[i];
      hits += bits[i] & candidate[i];
    }
    const score = hits / Math.max(1, size + total - hits);
    if (hits >= size * 0.92 && hits && score > best) {
      shape = q;
      best = score;
      const touched = touchedComponents(candidate, bits, s.w).area;
      complete = hits >= total * 0.92 && total - touched <= Math.max(2, total * 0.008);
    }
  }
  let pictures;
  return {
    shape,
    complete,
    look: appearance(s, bits),
    pictures: () => (pictures ??= referencePictures(front, mask)),
  };
}

// Match distinctive source colors on the actual target. Only offer a region
// when one connected component is a convincing match; symmetric ties need review.
async function byAppearance(target, look, restriction) {
  if (!look.reliable) return null;
  const s = await selectionSource(target, 320),
    box = subject(s);
  const allowed = restriction ? await loadSelectionMask(s, restriction) : s.allowed;
  const cells = allowed.map((v, i) => (v && look.unique[colorBin(s.color, i)] ? 1 : 0));
  const queue = new Int32Array(cells.length),
    matches = [];
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    let tail = 1,
      sumY = 0;
    queue[0] = i;
    cells[i] = 0;
    const visit = (j) => {
      if (cells[j]) {
        cells[j] = 0;
        queue[tail++] = j;
      }
    };
    for (let head = 0; head < tail; head++) {
      const j = queue[head],
        x = j % s.w,
        y = Math.floor(j / s.w);
      sumY += y;
      if (x) visit(j - 1);
      if (x + 1 < s.w) visit(j + 1);
      if (y) visit(j - s.w);
      if (y + 1 < s.h) visit(j + s.w);
    }
    if (tail < 5) continue;
    const ratio = tail / box.count / Math.max(0.00001, look.fraction);
    const offset = Math.abs((sumY / tail - box.top) / box.height - look.height);
    if (ratio < 0.07 || ratio > 3.2 || offset > 0.29) continue;
    const score = 1 - Math.min(1, offset / 0.35) * 0.5 - Math.min(1, Math.abs(Math.log(ratio)) / 3) * 0.35;
    if (score >= 0.56) matches.push({ pixels: queue.slice(0, tail), score });
  }
  matches.sort((a, b) => b.score - a.score);
  if (!matches.length || (matches[1] && matches[0].score - matches[1].score < 0.13)) return null;
  const bits = new Uint8Array(cells.length);
  for (const i of matches[0].pixels) bits[i] = 1;
  return { src: selectionCanvas(s, bits).toDataURL() };
}
const state = (value, note, mask) => ({ state: value, note, ...(mask ? { mask } : {}) });
export async function predictView(p, target, part, ref, ask, signal) {
  signal.throwIfAborted();
  const shapes = knownShapes(p, target, part),
    key = ref.shape && identity(ref.shape);
  const labelled = key ? shapes.filter((q) => identity(q) === key) : [];
  let knownMask = labelled.length === 1 ? labelled[0].mask : null;
  const referenceBundle = ref.shape?.mask.map?.match(
    /^(\.\/assets\/demo\/(?:character\/)?)masks\/front\.png$/,
  )?.[1];
  if (
    referenceBundle &&
    ['right', 'back'].includes(target.role) &&
    target.src === referenceBundle + target.role + '.png'
  ) {
    // Built-in examples carry a separate visibility map for each actual view.
    knownMask = { map: referenceBundle + 'masks/' + target.role + '.png', code: ref.shape.mask.code };
    if (!(await maskBounds(knownMask))) return state('hidden', '这个视角没有该部件的可见区域。');
  }
  if (knownMask && ref.complete)
    return state('ready', '按同一部件的视图标注匹配，请核对绿色选区。', knownMask);
  let error = '';
  if (ask)
    try {
      const images = await ref.pictures();
      const full = await raster(target, { limit: 1050, trim: false, paper: true });
      signal.throwIfAborted();
      const reply = await ask({
        image: full.toDataURL(),
        crossView: { ...images, sourceRole: 'front', targetRole: matchDirection(target), name: part.name },
      });
      signal.throwIfAborted();
      if (reply.visibility === 'hidden') return state('hidden', 'AI 判断该部件在此视角被遮挡。');
      if (['visible', 'partial'].includes(reply.visibility) && reply.parts?.[0]?.polygons?.length) {
        const item = {
          mask: {
            polygons: reply.parts[0].polygons.map((ring) => ring.map(([x, y]) => [x / 1000, y / 1000])),
          },
        };
        const s = await selectionSource(target),
          bits = await candidateSelection(s, item);
        if (bits.some(Boolean))
          return state(
            'ready',
            reply.visibility === 'partial'
              ? 'AI 匹配到部分可见区域，请核对。'
              : 'AI 已匹配，请核对绿色选区。',
            { src: selectionCanvas(s, bits).toDataURL() },
          );
      }
      return state('uncertain', 'AI 未能确定同一部件，可在原图上手动圈选。');
    } catch (e) {
      signal.throwIfAborted();
      error = 'AI 匹配失败。' + e.message + '。';
    }
  const mask = await byAppearance(target, ref.look, knownMask);
  if (mask) return state('ready', error + '按原画外观匹配，请核对绿色选区。', mask);
  return state(error ? 'retry' : 'uncertain', error + '未找到可靠选区，可手动圈选或连接 Gemini 后重新匹配。');
}
