export const brandPurple = [117, 2, 253];
export const brandBlack = [26, 25, 23];
const brandYellow = [253, 241, 3];
const saturationBins = 65536;
const degrees = 180 / Math.PI;

function clamp(value: number) {
  return Math.max(0, Math.min(1, value));
}

function bandWeight(hue: number, low: number, high: number) {
  return clamp(Math.min(hue - low, high - hue) / 3 + 1);
}

function colorWeight(red: number, green: number, blue: number, maximum: number, saturation: number) {
  if (maximum <= 60 || saturation <= 0.35) return 0;
  const angle = Math.atan2(Math.sqrt(3) * (green - blue), 2 * red - green - blue) * degrees;
  const hue = angle < 0 ? angle + 360 : angle;
  const brightnessWeight = clamp((maximum - 60) / 60);
  // Keep the yellow transition above the orange yellows of the raincoat.
  const yellow = bandWeight(hue, 47, 66) * clamp((saturation - 0.35) / 0.2);
  const purple = bandWeight(hue, 250, 285) * clamp((saturation - 0.4) / 0.2);
  return (yellow - purple) * brightnessWeight;
}

function histogramMedian(bins: Uint32Array, count: number) {
  let cumulative = 0, lower = -1;
  for (let i = 0; i < bins.length; i++) {
    cumulative += bins[i];
    if (lower < 0 && cumulative > Math.floor((count - 1) / 2)) lower = i;
    if (cumulative > Math.floor(count / 2)) return (lower + i) / 2;
  }
  return 0;
}

export function restoreStudioBrandColors(pixels: Buffer) {
  const bands = [brandYellow, brandPurple].map(color => ({
    color, count: 0, channels: color.map(() => new Uint32Array(256)),
    saturations: new Uint32Array(saturationBins),
  }));
  for (let i = 0; i < pixels.length; i += 4) {
    const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2];
    const maximum = Math.max(red, green, blue);
    const saturation = (maximum - Math.min(red, green, blue)) / Math.max(maximum, 1);
    const weight = colorWeight(red, green, blue, maximum, saturation);
    if (Math.abs(weight) <= 0.9) continue;
    const band = bands[weight > 0 ? 0 : 1];
    band.count++;
    for (let channel = 0; channel < 3; channel++) band.channels[channel][pixels[i + channel]]++;
    band.saturations[Math.round(saturation * (saturationBins - 1))]++;
  }
  const references = bands.map(({ color, count, channels, saturations }) => count ? {
    color,
    brightness: Math.max(...channels.map(channel => histogramMedian(channel, count))),
    saturation: histogramMedian(saturations, count) / (saturationBins - 1),
  } : null);
  if (!references.some(Boolean)) return false;

  let changed = false;
  for (let i = 0; i < pixels.length; i += 4) {
    const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2];
    const maximum = Math.max(red, green, blue);
    const saturation = (maximum - Math.min(red, green, blue)) / Math.max(maximum, 1);
    const weight = colorWeight(red, green, blue, maximum, saturation);
    if (!weight) continue;
    const reference = references[weight > 0 ? 0 : 1];
    if (!reference) continue;
    const shade = maximum / reference.brightness;
    const white = clamp((reference.saturation - saturation) / reference.saturation);
    for (let channel = 0; channel < 3; channel++) {
      const before = pixels[i + channel];
      const color = Math.min(255, reference.color[channel] * shade);
      const highlight = color + (maximum - color) * white;
      const after = Math.round(before + Math.abs(weight) * (highlight - before));
      changed = changed || after !== before;
      pixels[i + channel] = after;
    }
  }
  return changed;
}
