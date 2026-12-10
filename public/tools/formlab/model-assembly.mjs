import { parseAssemblyGlb, meshBounds, composeAssemblyGlb } from './assembly-glb.mjs';
import { clearExterior, raster, pixelsBounds } from './image-tools.mjs';
import { matchDirection } from './cross-view.mjs';

// Match the workbench's orthographic front (+Z), right (+X), and back (-Z) views.
const directions = { front: [0, 1], right: [2, -1], back: [0, -1], left: [2, 1] };
const direction = (asset) => {
  const role = matchDirection(asset);
  return role === 'side' ? 'right' : role;
};
const midpoint = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined;
const safeSize = (value) => value > 0.000001;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function viewMeasurement(subject, region, role) {
  const [axis, sign] = directions[role];
  return {
    role, axis,
    horizontal: sign * ((region.x + region.w / 2 - subject.x) / subject.w - 0.5),
    vertical: 0.5 - (region.y + region.h / 2 - subject.y) / subject.h,
    width: region.w / subject.w,
    height: region.h / subject.h,
  };
}

function preferQuarterTurn(size, target) {
  if (![size[0], size[2], target[0], target[2]].every(safeSize)) return false;
  const ratio = Math.log(size[0] / size[2]);
  const desired = Math.log(target[0] / target[2]);
  return Math.abs(-ratio - desired) + 0.24 < Math.abs(ratio - desired);
}

export function fitAssemblyPiece(bounds, frame, measurements) {
  const expected = [0, 1, 2].map((axis) => {
    const ratios = axis === 1 ? measurements.map((v) => v.height) :
      measurements.filter((v) => v.axis === axis).map((v) => v.width);
    return midpoint(ratios) * frame.size[axis];
  });
  const quarter = preferQuarterTurn(bounds.size, expected);
  const axes = quarter ? [2, 1, 0] : [0, 1, 2];
  const ratios = axes.map((axis, local) => expected[axis] / bounds.size[local]);
  const usable = ratios.filter((value) => Number.isFinite(value) && safeSize(value));
  if (!usable.length) throw Error('部件网格尺度不足，无法对齐');
  const uniform = Math.exp(midpoint(usable.map(Math.log)));
  // Keep the inferred volume plausible when the artwork or generated shape disagrees.
  const scale = ratios.map((v) => Number.isFinite(v) && safeSize(v) ? clamp(v, uniform * 0.6, uniform * 1.67) : uniform);
  const center = [0, 1, 2].map((axis) => {
    const anchors = axis === 1 ? measurements.map((v) => v.vertical) :
      measurements.filter((v) => v.axis === axis).map((v) => v.horizontal);
    return frame.center[axis] + (midpoint(anchors) ?? 0) * frame.size[axis];
  });
  const [x, y, z] = bounds.center.map((v, i) => v * scale[i]);
  const transformedCenter = quarter ? [-z, y, x] : [x, y, z];
  return {
    scale,
    translation: center.map((v, i) => v - transformedCenter[i]),
    center,
    size: center.map((_, axis) => bounds.size[axes[axis]] * scale[axes[axis]]),
    ...(quarter && { rotation: [0, -Math.SQRT1_2, 0, Math.SQRT1_2] }),
  };
}

async function subjectBounds(asset, masks) {
  const canvas = await raster(asset, { limit: 512 });
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height);
  clearExterior(image, width, height);
  const subject = pixelsBounds(image.data, width, height);
  // Use the full reference dimensions for busy backgrounds or filled framing.
  let bounds = subject || { x: 0, y: 0, w: width, h: height };
  const regions = new Map();
  for (const mask of masks) {
    const isolated = await raster(asset, { limit: 512, mask, trim: false, includeFill: false });
    const rgba = isolated.getContext('2d').getImageData(0, 0, width, height);
    const b = pixelsBounds(rgba.data, width, height);
    if (b && b.w >= 2 && b.h >= 2) {
      regions.set(mask, b);
      const x = Math.min(bounds.x, b.x), y = Math.min(bounds.y, b.y);
      bounds = {
        x, y, w: Math.max(bounds.x + bounds.w, b.x + b.w) - x,
        h: Math.max(bounds.y + bounds.h, b.y + b.h) - y,
      };
    }
  }
  return { bounds, masks: regions };
}

async function readGlb(model) {
  const response = await fetch(model.src);
  if (!response.ok) throw Error('读取模型失败');
  return parseAssemblyGlb(await response.arrayBuffer());
}

function namedError(model, error) {
  return Error((model?.name || '部件') + ' · ' + error.message, { cause: error });
}

export async function assembleModels({ models, references, assets, parts, jobs, baseline }) {
  const linked = new Map(references.map((a) => [a.id, a]));
  const partList = models.map((model) => {
    const part = parts.find((part) => part.id === model.partId);
    if (!part) throw namedError(model, Error('请先在原画上保留对应的部件选区'));
    const job = jobs.find((v) => v.id === model.jobId);
    const used = new Set([...(job?.refIds || []), job?.sourceId].filter(Boolean));
    for (const a of assets) if (used.has(a.id) && a.parent) used.add(a.parent);
    const best = new Map();
    for (const a of assets) {
      if (a.partId || a.generatedPiece || a.flowSheet || !part.masks[a.id]) continue;
      const role = direction(a);
      if (!Object.hasOwn(directions, role)) continue;
      const score = (used.has(a.id) ? 2 : 0) + (linked.has(a.id) ? 1 : 0);
      if (score >= (best.get(role)?.score ?? -1)) best.set(role, { a, role, mask: part.masks[a.id], score });
    }
    if (!best.size) throw namedError(model, Error('原画缺少已确认的正、侧或背视图选区'));
    return { model, part, views: [...best.values()] };
  });
  const requests = new Map();
  for (const a of references)
    if (!a.partId && !a.generatedPiece && !a.flowSheet && Object.hasOwn(directions, direction(a)))
      requests.set(a.id, { a, masks: new Set() });
  for (const { views } of partList) {
    for (const { a, mask } of views) {
      if (!requests.has(a.id)) requests.set(a.id, { a, masks: new Set() });
      requests.get(a.id).masks.add(mask);
    }
  }
  // A side view can still establish the assembly width even if no part was visible in it.
  for (const role of Object.keys(directions)) {
    if ([...requests.values()].some(({ a }) => direction(a) === role)) continue;
    const a = assets.findLast((a) => !a.partId && !a.generatedPiece && !a.flowSheet && direction(a) === role);
    if (a) requests.set(a.id, { a, masks: new Set() });
  }
  const measured = new Map();
  for (const [id, { a, masks }] of requests) measured.set(id, await subjectBounds(a, [...masks]));
  const widthRatios = [[], [], []];
  for (const [id, { bounds }] of measured) {
    const [axis] = directions[direction(requests.get(id).a)];
    widthRatios[axis].push(bounds.w / bounds.h);
  }
  const artworkSize = [midpoint(widthRatios[0]), 1, midpoint(widthRatios[2])];
  let frame = {
    center: [0, 0.5, 0],
    size: [artworkSize[0] || 0.65, 1, artworkSize[2] || 0.42],
  };
  if (baseline) {
    try {
      const b = meshBounds(await readGlb(baseline));
      if (b.size.every(safeSize)) {
        const quarter = preferQuarterTurn(b.size, artworkSize);
        frame = quarter ? {
          center: [-b.center[2], b.center[1], b.center[0]], size: [b.size[2], b.size[1], b.size[0]],
        } : b;
      } else baseline = null;
    } catch {
      baseline = null;
    }
  }
  const pieces = [];
  const components = [];
  for (const { model, part, views } of partList) {
    try {
      const matches = views.flatMap(({ a, role, mask }) => {
        const view = measured.get(a.id), region = view.masks.get(mask);
        return region ? [viewMeasurement(view.bounds, region, role)] : [];
      });
      if (!matches.length) throw Error('已确认选区里没有足够的可见像素');
      const glb = await readGlb(model);
      const placement = fitAssemblyPiece(meshBounds(glb), frame, matches);
      pieces.push({ glb, ...placement });
      components.push({
        modelId: model.id, partId: part.id, name: part.name || model.name,
        views: matches.map(({ role }) => role),
        center: placement.center, size: placement.size,
      });
    } catch (error) {
      throw namedError(model, error);
    }
  }
  return { blob: composeAssemblyGlb(pieces), components, reference: baseline?.name || null };
}
