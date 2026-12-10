import { makeCanvas, loadImage, maskImage, pixelsBounds } from './image-tools.mjs';
import { roles } from './routing.mjs';

export const editTabs = { crop: '裁图', cut: '切图', mirror: '镜像', scale: '缩放', rotate: '旋转' };
export const ratios = {
  free: '自由',
  source: '原始比例',
  '1:1': '1:1',
  '4:3': '4:3',
  '3:4': '3:4',
  '16:9': '16:9',
  '9:16': '9:16',
};
export const editHeight = (n) => ({ crop: 441, cut: 392, mirror: 244, scale: 308, rotate: 304 })[editMode(n)];
export const editMode = (n) => (Object.hasOwn(editTabs, n.imageEdit?.tab) ? n.imageEdit.tab : 'cut');
const maxSide = 32767,
  maxPixels = 60000000;
const between = (v, min, max) => Math.min(max, Math.max(min, v));
const number = (v, fallback) => (Number.isFinite(v) ? v : fallback);
const tidy = (v) => Number(v.toFixed(7));
const positive = (v, caption) => {
  if (v === '' || !Number.isFinite(Number(v)) || Number(v) <= 0) throw Error(caption + '必须大于零');
  return Number(v);
};
export function sourceLayout(images) {
  if (!images.length) return { w: 0, h: 0, tiles: [] };
  if (images.length === 1) {
    const [asset] = images;
    return { w: asset.w, h: asset.h, tiles: [{ asset, x: 0, y: 0, w: asset.w, h: asset.h }] };
  }
  const base = Math.min(1200, Math.max(...images.map((a) => a.h)));
  const widths = images.map((a) => Math.max(1, Math.round((a.w * base) / a.h)));
  const total = widths.reduce((a, b) => a + b, 0),
    scale = Math.min(1, 4200 / total),
    h = Math.max(1, Math.round(base * scale));
  let used = 0;
  const tiles = images.map((asset, i) => {
    const x = Math.round(used * scale);
    used += widths[i];
    return { asset, x, y: 0, w: Math.max(1, Math.round(used * scale) - x), h };
  });
  return { w: tiles.at(-1).x + tiles.at(-1).w, h, tiles };
}
export function editSettings(n) {
  const raw = n.imageEdit || {};
  const dimensions = (s, link) => ({
    unit: s?.unit === 'percent' ? 'percent' : 'px',
    w: number(s?.w, null),
    h: number(s?.h, null),
    linked: s?.linked ?? link,
    ratio: number(s?.ratio, null),
  });
  const cut = raw.cut || {};
  return {
    tab: editMode(n),
    crop: {
      ...dimensions(raw.crop, false),
      preset: Object.hasOwn(ratios, raw.crop?.preset) ? raw.crop.preset : 'free',
      anchor: between(Math.trunc(number(raw.crop?.anchor, 4)), 0, 8),
    },
    scale: dimensions(raw.scale, true),
    mirror: { x: raw.mirror?.x ?? true, y: raw.mirror?.y ?? false },
    rotate: { angle: number(raw.rotate?.angle, 0) },
    cut: {
      method: cut.method === 'grid' ? 'grid' : 'manual',
      unit: cut.unit === 'px' ? 'px' : 'percent',
      x: Array.isArray(cut.x) ? cut.x.filter(Number.isFinite).slice(0, 15) : null,
      y: Array.isArray(cut.y) ? cut.y.filter(Number.isFinite).slice(0, 15) : null,
      cols: between(Math.trunc(number(cut.cols, 3)), 1, 16),
      rows: between(Math.trunc(number(cut.rows, 1)), 1, 16),
      excluded: Array.isArray(cut.excluded) ? [...cut.excluded] : [],
      roles: { ...cut.roles },
      selected: cut.selected ?? null,
    },
  };
}
export function dimensions(s, layout) {
  if (s.preset && !['free', 'source'].includes(s.preset) && s.w == null && s.h == null) {
    const [a, b] = s.preset.split(':').map(Number);
    const width = Math.min(layout.w, (layout.h * a) / b);
    return { w: Math.max(1, Math.round(width)), h: Math.max(1, Math.round((width * b) / a)) };
  }
  const axis = (k) =>
    s[k] == null ? layout[k] : s.unit === 'px' ? Math.round(s[k]) : Math.round((layout[k] * s[k]) / 100);
  return { w: Math.max(1, axis('w')), h: Math.max(1, axis('h')) };
}
const inUnit = (px, length, unit) => (unit === 'px' ? Math.round(px) : tidy((px * 100) / length));
export function dimensionValue(s, l, k) {
  if (!l[k]) return '';
  return s[k] ?? inUnit(dimensions(s, l)[k], l[k], s.unit);
}

function validSize(w, h) {
  if (!(w > 0 && h > 0) || w > maxSide || h > maxSide || w * h > maxPixels)
    throw Error('请缩小输出尺寸，每边最多 32,767 像素，单张最多 6,000 万像素');
}
export function changeDimension(s, l, kind, key, value) {
  const { w, h } = dimensions(s, l),
    hasInput = !!(l.w && l.h);
  if (key === 'unit') {
    const unit = value === 'percent' ? 'percent' : 'px';
    if (unit === s.unit) return;
    for (const k of ['w', 'h'])
      if (s[k] != null) {
        if (!hasInput) throw Error('请先连接图片以换算尺寸');
        s[k] = inUnit(k === 'w' ? w : h, l[k], unit);
      }
    s.unit = unit;
    return;
  }
  if (key === 'linked') {
    s.linked = !s.linked;
    s.ratio = s.linked && hasInput ? w / h : null;
    if (kind === 'crop' && !s.linked) {
      if (s.preset !== 'free' && hasInput) {
        s.w ??= inUnit(w, l.w, s.unit);
        s.h ??= inUnit(h, l.h, s.unit);
      }
      s.preset = 'free';
    }
    return;
  }
  if (key === 'anchor') {
    s.anchor = between(Number(value), 0, 8);
    return;
  }
  if (key === 'preset') {
    const previous = { w, h };
    s.preset = Object.hasOwn(ratios, value) ? value : 'free';
    if (s.preset === 'free') {
      s.linked = false;
      s.ratio = null;
      if (hasInput) for (const k of ['w', 'h']) s[k] = inUnit(previous[k], l[k], s.unit);
      return;
    }
    const [a, b] = s.preset.split(':').map(Number);
    s.ratio = s.preset === 'source' ? null : a / b;
    s.linked = true;
    s.w = null;
    s.h = null;
    return;
  }
  if (key !== 'w' && key !== 'h') return;
  if (!hasInput) throw Error('请先连接有内容的图片');
  const v = positive(value, key === 'w' ? '宽度' : '高度');
  if (s.unit === 'px' && !Number.isInteger(v)) throw Error('像素尺寸请输入整数');
  const other = key === 'w' ? 'h' : 'w';
  if (s.linked) {
    const ratio = s.ratio || l.w / l.h;
    const exact = s.unit === 'px' ? v : (v * l[key]) / 100;
    const companion = key === 'w' ? exact / ratio : exact * ratio;
    s[other] = s.unit === 'px' ? Math.max(1, Math.round(companion)) : inUnit(companion, l[other], s.unit);
  }
  s[key] = v;
  const size = dimensions(s, l);
  if (kind === 'crop' && (size.w > l.w || size.h > l.h)) throw Error('裁图尺寸超出原图，请减小宽度或高度');
  validSize(size.w, size.h);
}
export function guidePixels(cut, l, axis) {
  const length = axis === 'x' ? l.w : l.h;
  if (!length) return [];
  let values = cut[axis];
  if (values === null) {
    if (axis === 'y') return [];
    if (l.tiles.length > 1) return l.tiles.slice(1, 16).map((t) => t.x);
    return l.tiles[0]?.asset.flowSheet && l.w >= 3 ? [Math.round(l.w / 3), Math.round((l.w * 2) / 3)] : [];
  }
  return [
    ...new Set(
      values
        .map((v) => Math.round(cut.unit === 'px' ? v : (v * length) / 100))
        .filter((v) => v > 0 && v < length),
    ),
  ].sort((a, b) => a - b);
}
export function setGuides(cut, l, axis, pixels) {
  cut[axis] = pixels.map((v) => inUnit(v, axis === 'x' ? l.w : l.h, cut.unit));
}
export function changeCutUnit(c, l, unit) {
  const x = guidePixels(c, l, 'x'),
    y = guidePixels(c, l, 'y');
  if (!l.w && (c.x?.length || c.y?.length)) throw Error('请先连接图片以换算切图线位置');
  c.unit = unit === 'px' ? 'px' : 'percent';
  if (c.x !== null) setGuides(c, l, 'x', x);
  if (c.y !== null) setGuides(c, l, 'y', y);
}
export function resetCells(c) {
  c.excluded = [];
  c.roles = {};
}
export function changeGuide(c, l, axis, index, pixel) {
  const all = guidePixels(c, l, axis),
    length = axis === 'x' ? l.w : l.h;
  if (index == null) {
    const at = between(Math.round(pixel), 1, length - 1);
    if (length < 2 || all.length >= 15) throw Error('每个方向最多可分为 16 段');
    if (!all.includes(at)) {
      all.push(at);
      all.sort((a, b) => a - b);
      resetCells(c);
    }
    index = all.indexOf(at);
  } else {
    if (all[index] == null) return;
    all[index] = between(Math.round(pixel), (all[index - 1] ?? 0) + 1, (all[index + 1] ?? length) - 1);
  }
  setGuides(c, l, axis, all);
  c.selected = { axis, index };
}
export function deleteGuide(c, l, all = false) {
  if (all) {
    c.x = [];
    c.y = [];
  } else {
    const s = c.selected;
    if (!s || !['x', 'y'].includes(s.axis)) return;
    const list = guidePixels(c, l, s.axis);
    list.splice(s.index, 1);
    setGuides(c, l, s.axis, list);
  }
  c.selected = null;
  resetCells(c);
}
export function splitGrid(c, l) {
  const bounds = (axis, length, count) => {
    const middle =
      c.method === 'grid'
        ? Array.from({ length: Math.min(count, length) - 1 }, (_, i) =>
            Math.round(((i + 1) * length) / Math.min(count, length)),
          )
        : guidePixels(c, l, axis);
    return [0, ...middle, length];
  };
  if (!l.w || !l.h) return { xs: [], ys: [], cells: [], cols: 0, rows: 0 };
  const xs = bounds('x', l.w, c.cols),
    ys = bounds('y', l.h, c.rows),
    cells = [];
  for (let row = 0; row < ys.length - 1; row++)
    for (let col = 0; col < xs.length - 1; col++) {
      const key = row + ',' + col;
      cells.push({
        key,
        row,
        col,
        x: xs[col],
        y: ys[row],
        w: xs[col + 1] - xs[col],
        h: ys[row + 1] - ys[row],
        enabled: !c.excluded.includes(key),
      });
    }
  return { xs, ys, cells, cols: xs.length - 1, rows: ys.length - 1 };
}
const intersects = (b, t) => !b || (t.x < b.x + b.w && t.x + t.w > b.x && t.y < b.y + b.h && t.y + t.h > b.y);
function cropPlan(box) {
  return { w: box.w, h: box.h, box, matrix: [1, 0, 0, 1, -box.x, -box.y] };
}
export function editPlans(s, l) {
  if (!l.w || !l.h) throw Error('请先连接有内容的图片');
  const full = l.tiles.length === 1 ? l.tiles[0].asset : null;
  let results;
  switch (s.tab) {
    case 'cut': {
      const grid = splitGrid(s.cut, l);
      results = grid.cells
        .filter((c) => c.enabled)
        .map((c) => {
          const tile = l.tiles.find(
            (t) => c.x >= t.x && c.x + c.w <= t.x + t.w && c.y >= t.y && c.y + c.h <= t.y + t.h,
          );
          const role =
            s.cut.roles[c.key] ||
            (full?.flowSheet && grid.cols === 3 && grid.rows === 1
              ? ['front', 'side', 'back'][c.col]
              : tile?.asset.role) ||
            'unknown';
          return {
            ...cropPlan(c),
            role: Object.hasOwn(roles, role) ? role : 'unknown',
            detail: '切图 ' + (c.row + 1) + '-' + (c.col + 1),
          };
        });
      if (!results.length) throw Error('请至少选中一个输出区域');
      break;
    }
    case 'crop': {
      const { w, h } = dimensions(s.crop, l);
      if (w > l.w || h > l.h) throw Error('裁图尺寸超出原图，请减小宽度或高度');
      results = [
        cropPlan({
          x: Math.round(((l.w - w) * (s.crop.anchor % 3)) / 2),
          y: Math.round(((l.h - h) * Math.floor(s.crop.anchor / 3)) / 2),
          w,
          h,
        }),
      ];
      break;
    }
    case 'scale': {
      const { w, h } = dimensions(s.scale, l);
      results = [{ w, h, matrix: [w / l.w, 0, 0, h / l.h, 0, 0] }];
      break;
    }
    case 'mirror': {
      const { x, y } = s.mirror;
      if (!x && !y) throw Error('请选择镜像方向');
      results = [
        {
          w: l.w,
          h: l.h,
          matrix: [x ? -1 : 1, 0, 0, y ? -1 : 1, x ? l.w : 0, y ? l.h : 0],
          detail: x && y ? '水平及垂直镜像' : x ? '水平镜像' : '垂直镜像',
        },
      ];
      break;
    }
    case 'rotate': {
      const angle = s.rotate.angle % 360,
        rad = (angle * Math.PI) / 180;
      const exact = (v) => (Math.abs(v) < 1e-12 ? 0 : Math.abs(1 - Math.abs(v)) < 1e-12 ? Math.sign(v) : v);
      const cos = exact(Math.cos(rad)),
        sin = exact(Math.sin(rad));
      const w = Math.ceil(Math.abs(l.w * cos) + Math.abs(l.h * sin)),
        h = Math.ceil(Math.abs(l.w * sin) + Math.abs(l.h * cos));
      results = [
        {
          w,
          h,
          matrix: [cos, sin, -sin, cos, (w - l.w * cos + l.h * sin) / 2, (h - l.w * sin - l.h * cos) / 2],
          detail: '旋转 ' + angle + '°',
        },
      ];
      break;
    }
    default:
      throw Error('请选择图像编辑方式');
  }
  for (const plan of results) {
    validSize(plan.w, plan.h);
    plan.tiles = l.tiles.filter((t) => intersects(plan.box, t));
    const source = plan.tiles.length === 1 ? plan.tiles[0].asset : null;
    plan.role ||= source?.role || 'unknown';
    plan.detail ||= editTabs[s.tab];
    plan.name =
      (s.tab === 'cut' && plan.role !== 'unknown' ? roles[plan.role] : source?.name || '组合图') +
      ' · ' +
      plan.detail;
  }
  return results;
}
async function renderLayers(plan, entries, limit = Infinity, mask = false) {
  const k = Math.min(1, limit / Math.max(plan.w, plan.h));
  const canvas = makeCanvas(plan.w * k, plan.h * k),
    ctx = canvas.getContext('2d', { willReadFrequently: mask });
  ctx.scale(canvas.width / plan.w, canvas.height / plan.h);
  ctx.transform(...plan.matrix);
  ctx.imageSmoothingQuality = 'high';
  for (const { tile, layer } of entries) {
    const im = mask ? await maskImage(layer) : await loadImage(layer);
    ctx.drawImage(im, tile.x, tile.y, tile.w, tile.h);
  }
  if (
    mask &&
    !pixelsBounds(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
  )
    return null;
  return canvas;
}
export async function sourcePreview(l, limit = 1500) {
  return renderLayers(
    { w: l.w, h: l.h, matrix: [1, 0, 0, 1, 0, 0] },
    l.tiles.map((tile) => ({ tile, layer: tile.asset.src })),
    limit,
  );
}
async function transformedMask(plan, entries) {
  const matte = await renderLayers(plan, entries, 1536, true);
  if (!matte) return null;
  const out = { src: matte.toDataURL() };
  matte.width = 1;
  const fills = entries.filter((v) => v.layer.fillSrc).map((v) => ({ ...v, layer: v.layer.fillSrc }));
  if (fills.length) {
    const fill = await renderLayers(plan, fills, 1536);
    out.fillSrc = fill.toDataURL();
    fill.width = 1;
  }
  return out;
}
export async function renderEdit(plan, parts) {
  const bitmap = await renderLayers(
    plan,
    plan.tiles.map((tile) => ({ tile, layer: tile.asset.src })),
  );
  const src = bitmap.toDataURL('image/png');
  bitmap.width = 1;
  if (!src.startsWith('data:image/png;base64,')) throw Error('浏览器无法创建这个尺寸的图片');
  const masks = new Map(),
    proposals = [],
    candidates = new Map();
  for (const part of parts) {
    const entries = plan.tiles
      .filter((t) => part.masks[t.asset.id])
      .map((tile) => ({ tile, layer: part.masks[tile.asset.id] }));
    if (!entries.length) continue;
    const mask = await transformedMask(plan, entries);
    if (mask) masks.set(part.id, mask);
  }
  for (const tile of plan.tiles)
    for (const candidate of tile.asset.proposals || []) {
      const key = candidate.semantic || candidate.name;
      if (!candidates.has(key)) candidates.set(key, { candidate, entries: [] });
      candidates.get(key).entries.push({ tile, layer: candidate.mask });
    }
  for (const { candidate, entries } of candidates.values()) {
    const mask = await transformedMask(plan, entries);
    if (mask) proposals.push({ ...candidate, mask });
  }
  return { src, masks, proposals };
}
