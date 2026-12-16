// Portable, data-only document. Never serialize application state, credentials,
// chat, or external URLs. Imported pages and groups receive fresh local IDs.
import { uid, makeLayer, probeSize, stamp } from './layers';

const MAX_FILE = 48 * 1024 * 1024;
const TYPE = 'design-canvas';
const raster = /^data:image\/(?:png|jpeg|webp);base64,[0-9a-z+/]+=*$/i;
const invalid = () => { throw new Error('无法读取此画布文件，请使用本平台导出的 .canvas.json 文件'); };

function normalize(doc) {
  if (doc?.type !== TYPE || doc.version !== 1 || !Array.isArray(doc.pages) || !doc.pages.length) invalid();
  if (doc.pages.length > 32) throw new Error('一个画布文件最多支持 32 页');
  let count = 0;
  return doc.pages.map((page) => {
    if (!Array.isArray(page?.layers)) invalid();
    count += page.layers.length;
    if (count > 128) throw new Error('画布超过 128 个图层，请分批导出');
    const { w, h } = page.board || {};
    if (![w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 8192) || w * h > 24000000) invalid();
    const layers = page.layers.map((layer) => {
      if (typeof layer?.image !== 'string' || !raster.test(layer.image)) {
        throw new Error('仅支持内嵌的 PNG、JPEG 和 WebP 图片，请先下载外部图片再导入。');
      }
      const { x, y, w, h } = layer.rect || {};
      if (![x, y, w, h].every((n) => Number.isFinite(n) && Math.abs(n) <= 16) || w <= 0 || h <= 0) invalid();
      return {
        name: String(layer.name || '图层').slice(0, 160), image: layer.image, rect: { x, y, w, h },
        flipH: !!layer.flipH, flipV: !!layer.flipV, visible: layer.visible !== false, locked: !!layer.locked,
        group: layer.group ? String(layer.group).slice(0, 90) : null,
        groupName: layer.groupName ? String(layer.groupName).slice(0, 80) : null,
      };
    });
    return { board: { w, h }, layers };
  });
}

export async function downloadDocument(pages) {
  const doc = { type: TYPE, version: 1, pages: pages.map((p) => ({ board: p.board || { w: 1024, h: 1536 }, layers: p.layers })) };
  doc.pages = normalize(doc);
  const file = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  if (file.size > MAX_FILE) throw new Error('画布文件超过 48 MB，请减少图片或图层后重试');
  await checkImages(doc.pages);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = `design-${stamp()}.canvas.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function importDocument(file) {
  if (file.size > MAX_FILE) throw new Error('画布文件不能超过 48 MB');
  let doc;
  try { doc = JSON.parse(await file.text()); } catch { invalid(); }
  const pages = normalize(doc);
  const sizes = await checkImages(pages);
  for (const page of pages) {
    page.id = uid('p');
    page.fixedBoard = true;
    const groups = new Map();
    page.layers = page.layers.map((layer) => {
      const size = sizes.get(layer.image);
      if (layer.group && !groups.has(layer.group)) groups.set(layer.group, uid('g'));
      return makeLayer(layer.image, { ...layer, naturalW: size.w, naturalH: size.h, group: groups.get(layer.group) });
    });
  }
  return pages;
}

async function checkImages(pages) {
  let pixels = 0;
  const sizes = new Map();
  for (const page of pages) {
    for (const { image } of page.layers) {
      const size = sizes.get(image) || await probeSize(image);
      if (!size || size.w * size.h > 24000000) invalid();
      sizes.set(image, size);
      pixels += size.w * size.h;
      if (pixels > 96000000) throw new Error('图片总像素过大，请分批处理');
    }
  }
  return sizes;
}
