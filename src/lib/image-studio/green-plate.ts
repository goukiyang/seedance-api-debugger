import sharp from 'sharp';
import { brandBlack, brandPurple, restoreStudioBrandColors } from './brand-color';

type Box = { x0: number; y0: number; x1: number; y1: number };
type Point = { x: number; y: number };
type Plane = { width: number; height: number; pixels: Uint8Array };
type Plate = Box & { id: number };
const maxPixels = 40_000_000;
const whiteInk = [255, 255, 255];

function openMask(key: Uint8Array, width: number, height: number, radius: number) {
  let mask = key.map(value => Number(value > 127));
  let next = new Uint8Array(mask.length);
  for (const erode of [true, false]) {
    for (let pass = 0; pass < radius; pass++) {
      next.fill(0);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const adjacent = (x > 0 ? mask[i - 1] : 0) + (x + 1 < width ? mask[i + 1] : 0)
            + (y > 0 ? mask[i - width] : 0) + (y + 1 < height ? mask[i + width] : 0) + mask[i];
          next[i] = Number(erode ? adjacent === 5 : adjacent > 0);
        }
      }
      [mask, next] = [next, mask];
    }
  }
  return mask;
}

function findPlates(mask: Uint8Array, width: number, height: number) {
  const labels = new Int32Array(mask.length);
  const queue = new Int32Array(mask.length);
  const plates: Plate[] = [];
  let id = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || labels[start]) continue;
    id++;
    labels[start] = id;
    queue[0] = start;
    let tail = 1;
    let x0 = width, y0 = height, x1 = 0, y1 = 0;
    const add = (pixel: number) => {
      if (mask[pixel] && !labels[pixel]) {
        labels[pixel] = id;
        queue[tail++] = pixel;
      }
    };
    for (let head = 0; head < tail; head++) {
      const i = queue[head], x = i % width, y = Math.floor(i / width);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
      if (x > 0) add(i - 1);
      if (x + 1 < width) add(i + 1);
      if (y > 0) add(i - width);
      if (y + 1 < height) add(i + width);
    }
    if (tail >= mask.length * 0.0002 && x1 - x0 > 4 && y1 - y0 > 4) plates.push({ id, x0, x1, y0, y1 });
  }
  return { labels, plates };
}

function convexHull(points: Point[]) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (ordered: Point[]) => {
    const hull: Point[] = [];
    for (const p of ordered) {
      while (hull.length > 1) {
        const a = hull[hull.length - 2], b = hull[hull.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        hull.pop();
      }
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())];
}

function orientedPlate(points: Point[]) {
  const hull = convexHull(points);
  let best = { cos: 1, sin: 0, left: 0, top: 0, width: 0, height: 0, area: Infinity };
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i], q = hull[(i + 1) % hull.length];
    let angle = Math.atan2(q.y - p.y, q.x - p.x);
    const quarter = Math.PI / 2;
    angle -= Math.floor((angle + Math.PI / 4) / quarter) * quarter;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const point of hull) {
      const x = point.x * cos + point.y * sin, y = -point.x * sin + point.y * cos;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    const width = right - left, height = bottom - top, area = width * height;
    if (area < best.area) best = { cos, sin, left, top, width, height, area };
  }
  return best;
}

function distances(width: number, height: number, includes: (index: number) => boolean) {
  const far = 65535;
  const grid = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      grid[i] = includes(i) ? 0 : Math.min(far, x ? grid[i - 1] + 1 : far, y ? grid[i - width] + 1 : far);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      grid[i] = Math.min(grid[i], x + 1 < width ? grid[i + 1] + 1 : far, y + 1 < height ? grid[i + width] + 1 : far);
    }
  }
  return grid;
}

// Three separable box passes approximate the prototype's Gaussian on float channels.
function smooth(values: Float32Array, width: number, height: number, radius: number) {
  const temp = new Float32Array(values.length);
  const span = 2 * radius + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let sum = values[row] * radius;
      for (let x = 0; x <= radius; x++) sum += values[row + Math.min(x, width - 1)];
      for (let x = 0; x < width; x++) {
        temp[row + x] = sum / span;
        sum += values[row + Math.min(x + radius + 1, width - 1)] - values[row + Math.max(x - radius, 0)];
      }
    }
    for (let x = 0; x < width; x++) {
      let sum = temp[x] * radius;
      for (let y = 0; y <= radius; y++) sum += temp[Math.min(y, height - 1) * width + x];
      for (let y = 0; y < height; y++) {
        values[y * width + x] = sum / span;
        sum += temp[Math.min(y + radius + 1, height - 1) * width + x] - temp[Math.max(y - radius, 0) * width + x];
      }
    }
  }
  return values;
}

function brightestGreen(r: number, g: number, b: number) {
  return Math.round(Math.max(0, Math.min(1, (g - Math.max(r, b) - 30) / 90)) * 255);
}

function isPurple(r: number, g: number, b: number) { return b > r + 25 && r > g + 15; }

function smoothstep(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function surfaceMatch(r: number, g: number, b: number, red: number, green: number, blue: number, border: number) {
  // Match a tinted edge in all three channels. Purple ringing still
  // belongs to the box face when its hue agrees with the sampled surface.
  const dg = 250 - green, db = 40 - blue;
  const mix = Math.max(0, Math.min(1, ((red - r) * red + (g - green) * dg + (b - blue) * db)
    / (red * red + dg * dg + db * db)));
  const mismatch = Math.max(Math.abs(r - red * (1 - mix)), Math.abs(g - green - dg * mix),
    Math.abs(b - blue - db * mix));
  const tolerance = isPurple(red, green, blue) && isPurple(r, g, b) ? 56 : 36 + 20 * border;
  return 1 - smoothstep((mismatch - tolerance) / 18);
}

function surfaceSamples(src: Buffer, indices: Int32Array, plateDistance: Uint16Array, greenDistance: Uint16Array, scale: number, cleanupRadius: number) {
  const ring: number[] = [];
  let nearPurple = 0, nearSamples = 0;
  const histogram = new Int32Array(216);
  const sampleStart = Math.max(11 * scale, cleanupRadius + 2 * scale);
  const sampleEnd = Math.max(32 * scale, sampleStart + 16 * scale);
  for (let i = 0; i < indices.length; i++) {
    if (plateDistance[i] > sampleEnd || greenDistance[i] <= 8 * scale) continue;
    const j = indices[i], r = src[j], g = src[j + 1], b = src[j + 2];
    if (plateDistance[i] <= 18 * scale) {
      nearPurple += Number(isPurple(r, g, b));
      nearSamples++;
    }
    if (plateDistance[i] > sampleStart && greenDistance[i] > 11 * scale) {
      ring.push(i);
      histogram[Math.floor(r / 48) * 36 + Math.floor(g / 48) * 6 + Math.floor(b / 48)]++;
    }
  }
  if (!ring.length) return [];
  // Prefer the nearby purple face when a more distant yellow wall dominates the ring.
  if (nearPurple >= 0.65 * nearSamples && nearPurple > 0) {
    return ring.filter(i => {
      const j = indices[i];
      return isPurple(src[j], src[j + 1], src[j + 2]);
    });
  }
  let peak = 0;
  for (let bin = 1; bin < histogram.length; bin++) {
    if (histogram[bin] > histogram[peak]) peak = bin;
  }
  const red = Math.floor(peak / 36) * 48 + 24, green = Math.floor(peak / 6) % 6 * 48 + 24, blue = peak % 6 * 48 + 24;
  return ring.filter(i => {
    const j = indices[i];
    return Math.max(Math.abs(src[j] - red), Math.abs(src[j + 1] - green), Math.abs(src[j + 2] - blue)) < 55;
  });
}

async function logoMask(bytes: Buffer, kind: 'symbol' | 'lockup'): Promise<Plane> {
  const image = sharp(bytes, { limitInputPixels: maxPixels, failOn: 'warning' });
  const { width = 0, height = 0 } = await image.metadata();
  const crop = kind === 'symbol' ? { left: 0, top: 0, width, height } : {
    left: Math.round(width * 52 / 1254), top: Math.round(height * 48 / 1254),
    width: Math.round(width * 404 / 1254), height: Math.round(height * 80 / 1254),
  };
  const pixels = await image.extract(crop).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const gray = new Uint8Array(crop.width * crop.height);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(pixels[3 * i] * 0.299 + pixels[3 * i + 1] * 0.587 + pixels[3 * i + 2] * 0.114);
  const baseline = gray.slice(0, crop.width * (kind === 'symbol' ? 5 : 4)).sort();
  const bg = baseline[Math.floor(baseline.length / 2)];
  const black = kind === 'symbol' ? 0 : 25;
  if (!Number.isFinite(bg) || bg <= black) throw new Error('green_plate_logo_background_invalid');
  const alpha = gray.map(value => Math.round(255 * Math.max(0, Math.min(1, (bg - value) / (bg - black)))));
  let x0 = crop.width, y0 = crop.height, x1 = 0, y1 = 0;
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] <= 128) continue;
    const x = i % crop.width, y = Math.floor(i / crop.width);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (x0 >= x1 || y0 >= y1) throw new Error('green_plate_logo_shape_missing');
  if (kind === 'lockup') {
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1);
    x1 = Math.min(crop.width, x1 + 1); y1 = Math.min(crop.height, y1 + 1);
  }
  const mask = new Uint8Array((x1 - x0) * (y1 - y0));
  for (let y = y0; y < y1; y++) mask.set(alpha.subarray(y * crop.width + x0, y * crop.width + x1), (y - y0) * (x1 - x0));
  return { width: x1 - x0, height: y1 - y0, pixels: mask };
}

function opacity(art: Plane, x: number, y: number) {
  if (x < 0 || y < 0 || x > art.width - 1 || y > art.height - 1) return 0;
  const left = Math.floor(x), top = Math.floor(y);
  const right = Math.min(left + 1, art.width - 1), bottom = Math.min(top + 1, art.height - 1);
  const dx = x - left, dy = y - top;
  return ((art.pixels[top * art.width + left] * (1 - dx) + art.pixels[top * art.width + right] * dx) * (1 - dy)
    + (art.pixels[bottom * art.width + left] * (1 - dx) + art.pixels[bottom * art.width + right] * dx) * dy) / 255;
}

async function paintPlate(src: Buffer, result: Buffer, key: Uint8Array, labels: Int32Array, imageWidth: number, imageHeight: number,
  plate: Plate, scale: number, getLogo: (kind: 'symbol' | 'lockup') => Promise<Plane>) {
  const pad = Math.floor(Math.max(plate.x1 - plate.x0, plate.y1 - plate.y0) * 0.25 + 20 * scale);
  const x0 = Math.max(plate.x0 - pad, 0), y0 = Math.max(plate.y0 - pad, 0);
  const width = Math.min(plate.x1 + pad, imageWidth) - x0, height = Math.min(plate.y1 + pad, imageHeight) - y0;
  const indices = new Int32Array(width * height);
  const points: Point[] = [];
  for (let y = 0; y < height; y++) {
    let left = width, right = -1;
    for (let x = 0; x < width; x++) {
      const pixel = (y0 + y) * imageWidth + x0 + x;
      indices[y * width + x] = pixel * 4;
      if (labels[pixel] === plate.id) { left = Math.min(left, x); right = Math.max(right, x); }
    }
    if (right >= 0) points.push({ x: left, y }, { x: right, y });
  }
  const fitted = orientedPlate(points);
  if (!Number.isFinite(fitted.area) || fitted.width < 4 || fitted.height < 4) return false;
  const plateDistance = distances(width, height, i => labels[indices[i] / 4] === plate.id);
  const greenDistance = distances(width, height, i => key[indices[i] / 4] > 12);
  // Keep the original fixture margin at native scale. Larger model images
  // have proportionally wider shadow and resampling halos.
  const cleanupRadius = 9 + 17 * (scale - 1);
  const cleanupFeather = 5 * scale;
  const samples = surfaceSamples(src, indices, plateDistance, greenDistance, scale, cleanupRadius);
  if (!samples.length) return false;

  const radius = Math.round(25 * scale);
  const weights = new Float32Array(indices.length);
  for (const i of samples) weights[i] = 1;
  smooth(weights, width, height, radius);
  const backdrop = [0, 1, 2].map(channel => {
    const values = new Float32Array(indices.length);
    const sampleValues = Uint8Array.from(samples, i => {
      const value = src[indices[i] + channel];
      values[i] = value;
      return value;
    }).sort();
    const median = sampleValues[Math.floor(sampleValues.length / 2)];
    smooth(values, width, height, radius);
    return values.map((value, i) => {
      const weight = weights[i];
      return weight > 0 ? median + (value / weight - median) * smoothstep(weight / 0.025) : median;
    });
  });
  const kind = fitted.width / fitted.height > 2 ? 'lockup' : 'symbol';
  const isYellowSurface = samples.reduce((sum, i) => sum + src[indices[i] + 1], 0) / samples.length > 120;
  const ink = isYellowSurface ? (kind === 'lockup' ? brandBlack : brandPurple) : whiteInk;
  const art = await getLogo(kind);
  const fit = Math.min(fitted.width * 0.94 / art.width, fitted.height * 0.90 / art.height);
  const artWidth = Math.max(1, Math.round(art.width * fit * 2));
  const artHeight = Math.max(1, Math.round(art.height * fit * 2));
  const filtered = await sharp(art.pixels, { raw: { width: art.width, height: art.height, channels: 1 } })
    .resize(artWidth, artHeight, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer();
  const stamp = { width: artWidth, height: artHeight, pixels: filtered };
  const artX = fitted.left + (fitted.width - art.width * fit) / 2;
  const artY = fitted.top + (fitted.height - art.height * fit) / 2;

  for (let i = 0; i < indices.length; i++) {
    const distance = plateDistance[i];
    if (distance >= cleanupRadius) continue;
    const j = indices[i], x = i % width, y = Math.floor(i / width);
    const green = key[j / 4] / 255;
    const greenMatte = distance <= 4 * scale ? Math.min(1, green * 3) : 0;
    const u = x * fitted.cos + y * fitted.sin - fitted.left;
    const v = -x * fitted.sin + y * fitted.cos - fitted.top;
    const edgeDistance = Math.min(Math.abs(u), Math.abs(u - fitted.width), Math.abs(v), Math.abs(v - fitted.height));
    // Use a wider tolerance for dark fringes along the fitted plate
    // perimeter. Other edges, including occlusions, use the default tolerance.
    const border = 1 - smoothstep((edgeDistance - 4 * scale) / (3 * scale));
    const surfaceMatte = (1 - smoothstep((distance - cleanupRadius + cleanupFeather) / cleanupFeather))
      * surfaceMatch(src[j], src[j + 1], src[j + 2], backdrop[0][i], backdrop[1][i], backdrop[2][i], border);
    const blend = Math.max(greenMatte, surfaceMatte);
    if (blend > 0) {
      // Shadow cleanup can extend onto the surface. Ink stays in the
      // confidently green part of the plate, away from mixed foreground edges.
      const inkMatte = greenMatte * smoothstep((green - 0.73) / 0.25);
      let cover = 0;
      if (inkMatte > 0) {
        for (const dx of [-1 / 3, 0, 1 / 3]) for (const dy of [-1 / 3, 0, 1 / 3]) {
          const u = (x + dx) * fitted.cos + (y + dy) * fitted.sin;
          const v = -(x + dx) * fitted.sin + (y + dy) * fitted.cos;
          cover += opacity(stamp, (u - artX) * 2, (v - artY) * 2) * inkMatte / 9;
        }
      }
      for (let channel = 0; channel < 3; channel++) {
        result[j + channel] = Math.round(result[j + channel] * (1 - blend) + backdrop[channel][i] * (blend - cover) + ink[channel] * cover);
      }
    }
    if (green > 0 && distance <= 7 * scale) result[j + 1] = Math.min(result[j + 1], Math.max(result[j], result[j + 2]) + 4);
  }
  return true;
}

export async function replaceStudioGreenPlates(input: Buffer, loadLogos: () => Promise<{ symbol: Buffer; lockup: Buffer }>) {
  const { data: src, info } = await sharp(input, { limitInputPixels: maxPixels, failOn: 'warning' })
    .toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const scale = Math.max(1, Math.min(3, Math.min(width, height) / 1254));
  const recolored = restoreStudioBrandColors(src);
  const key = new Uint8Array(width * height);
  for (let i = 0; i < key.length; i++) key[i] = brightestGreen(src[i * 4], src[i * 4 + 1], src[i * 4 + 2]);
  const encode = (pixels: Buffer) => sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const withoutPlate = async () => ({ bytes: recolored ? await encode(src) : input, plates: 0 });
  if (!key.some(value => value > 127)) return withoutPlate();
  const { labels, plates } = findPlates(openMask(key, width, height, Math.round(2 * scale)), width, height);
  if (!plates.length) return withoutPlate();

  const result = Buffer.from(src);
  let logos: ReturnType<typeof loadLogos> | undefined;
  const art: Partial<Record<'symbol' | 'lockup', Promise<Plane>>> = {};
  const getLogo = (kind: 'symbol' | 'lockup') => art[kind] ??= (logos ??= loadLogos()).then(bytes => logoMask(bytes[kind], kind));
  let count = 0;
  for (const plate of plates) if (await paintPlate(src, result, key, labels, width, height, plate, scale, getLogo)) count++;
  if (!count) return withoutPlate();
  return { bytes: await encode(result), plates: count };
}
