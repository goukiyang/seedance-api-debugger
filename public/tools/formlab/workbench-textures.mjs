export function transformTexture(source, mode, strength) {
  const canvas = document.createElement("canvas");
  const width = source.width || source.naturalWidth, height = source.height || source.naturalHeight;
  const scale = Math.min(1, 2048 / Math.max(width, height));
  const w = canvas.width = Math.max(1, Math.round(width * scale));
  const h = canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const raw = ctx.getImageData(0, 0, w, h);
  const result = ctx.createImageData(w, h);
  const from = raw.data, to = result.data;
  const idx = (x, y) => 4 * ((y + h) % h * w + (x + w) % w);
  const luma = (p) => (from[p] * 0.2126 + from[p + 1] * 0.7152 + from[p + 2] * 0.0722) / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = idx(x, y);
    const value = luma(p);
    if (mode === "normal") {
      const dx = (luma(idx(x + 1, y)) - luma(idx(x - 1, y))) * strength * 8;
      const dy = (luma(idx(x, y + 1)) - luma(idx(x, y - 1))) * strength * 8;
      const norm = Math.hypot(dx, dy, 1);
      to[p] = (1 - dx / norm) * 127.5;
      to[p + 1] = (1 + dy / norm) * 127.5;
      to[p + 2] = (1 + 1 / norm) * 127.5;
    } else if (mode === "height") {
      to[p] = to[p + 1] = to[p + 2] = (0.5 + (value - 0.5) * (0.5 + strength * 2)) * 255;
    } else if (mode === "tile") {
      const sx = Math.floor(w / 2), sy = Math.floor(h / 2);
      const midX = Math.max(1, w * (0.08 + strength * 0.35));
      const midY = Math.max(1, h * (0.08 + strength * 0.35));
      const blendX = Math.min(1, Math.abs(x - (w - sx)) / midX);
      const blendY = Math.min(1, Math.abs(y - (h - sy)) / midY);
      const xx = idx(x + sx, y), yy = idx(x, y + sy), xy = idx(x + sx, y + sy);
      for (let c = 0; c < 4; c++) {
        const a = from[p + c] * (1 - blendX) + from[xx + c] * blendX;
        const b = from[yy + c] * (1 - blendX) + from[xy + c] * blendX;
        to[p + c] = a * (1 - blendY) + b * blendY;
      }
      continue;
    } else {
      const neighbors = (luma(idx(x - 1, y)) + luma(idx(x + 1, y)) + luma(idx(x, y - 1)) + luma(idx(x, y + 1))) / 4;
      const detail = (value - neighbors) * strength * 240;
      const hash = Math.imul(x + 1, 1103515245) ^ Math.imul(y + 1, 2058214223);
      const grit = ((hash & 255) / 255 - 0.72) * strength * 36;
      for (let c = 0; c < 3; c++) {
        const original = from[p + c];
        to[p + c] = mode === "age" ? original + (value * [245, 203, 154][c] - original) * strength * 0.42 + grit :
          original + detail;
      }
    }
    to[p + 3] = from[p + 3];
  }
  ctx.putImageData(result, 0, 0);
  return canvas;
}
