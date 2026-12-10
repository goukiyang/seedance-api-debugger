import { clearExterior, loadImage, makeCanvas, markedReference, pixelsBounds, raster } from './image-tools.mjs';

function referenceBackdrop(crop) {
  // A contrasting matte keeps light line art and near-white material distinguishable from the background.
  const sample = makeCanvas(64, 64);
  const ctx = sample.getContext('2d');
  ctx.drawImage(crop, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  const colors = [
    { hex: '#ff00ff', rgb: [255, 0, 255], proximity: 0 },
    { hex: '#00ff00', rgb: [0, 255, 0], proximity: 0 },
    { hex: '#00ffff', rgb: [0, 255, 255], proximity: 0 },
  ];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 32) continue;
    for (const color of colors) {
      const distance = Math.max(...color.rgb.map((v, k) => Math.abs(v - data[i + k])));
      color.proximity += Math.max(0, 128 - distance);
    }
  }
  return colors.sort((a, b) => a.proximity - b.proximity)[0].hex;
}

export async function partImageReference(asset, part) {
  const mask = part.masks[asset.id];
  if (!mask && asset.partId !== part.id) throw new Error('请先确认此视图的部件选区');
  const crop = await raster(asset, { mask, trim: true, limit: Math.max(asset.w, asset.h) });
  const backdrop = referenceBackdrop(crop);
  const frame = makeCanvas(1024, 1024);
  const ctx = frame.getContext('2d');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, frame.width, frame.height);
  const scale = 900 / Math.max(crop.width, crop.height);
  const w = crop.width * scale, h = crop.height * scale;
  ctx.drawImage(crop, (frame.width - w) / 2, (frame.height - h) / 2, w, h);
  return {
    crop,
    body: {
      role: asset.role,
      part: { name: part.name, position: part.position, description: part.description },
      marked: await markedReference(asset, mask),
      cutout: frame.toDataURL('image/png'),
      backdrop,
    },
  };
}

export async function alignedPartCanvas(reply, crop, backdrop) {
  const im = await loadImage(reply.src);
  const scale = Math.min(1, 1024 / Math.max(im.width, im.height));
  const generated = makeCanvas(im.width * scale, im.height * scale);
  const ctx = generated.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0, generated.width, generated.height);
  const pixels = ctx.getImageData(0, 0, generated.width, generated.height);
  clearExterior(pixels, generated.width, generated.height);
  if (backdrop) {
    const key = [1, 3, 5].map((i) => parseInt(backdrop.slice(i, i + 2), 16));
    for (let j = 0; j < pixels.data.length; j += 4) {
      if (key.every((v, c) => Math.abs(v - pixels.data[j + c]) < 45)) pixels.data[j + 3] = 0;
    }
  }
  const b = pixelsBounds(pixels.data, generated.width, generated.height);
  if (!b) throw new Error('Nano Banana 返回了空白部件图');
  const ratio = (b.w / b.h) / (crop.width / crop.height);
  if (ratio < 0.5 || ratio > 2) throw new Error('生成图的外形与所选部件不符，请检查选区');
  ctx.putImageData(pixels, 0, 0);

  const factor = Math.max(b.w, b.h) / Math.max(crop.width, crop.height);
  const out = makeCanvas(crop.width * factor, crop.height * factor);
  const draw = out.getContext('2d');
  draw.drawImage(generated, b.x, b.y, b.w, b.h, 0, 0, out.width, out.height);
  return out;
}

export async function finishPartImage(reply, crop) {
  const out = await alignedPartCanvas(reply, crop), draw = out.getContext('2d');
  // A confirmed reference defines the silhouette used by ordinary batch generation.
  draw.globalCompositeOperation = 'destination-in';
  draw.drawImage(crop, 0, 0, out.width, out.height);
  if (!pixelsBounds(draw.getImageData(0, 0, out.width, out.height).data, out.width, out.height))
    throw new Error('生成图在已确认的选区内没有可见像素');
  return { src: out.toDataURL('image/png'), w: out.width, h: out.height, ext: 'PNG', imageModel: reply.model };
}
