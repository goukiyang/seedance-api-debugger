import { MAX_REFERENCE_IMAGES } from './limits';

export const SEEDREAM_55_MODEL = 'doubao-seedream-5-5-261028';

export function seedream55Credits(outputSize: string, referenceCount: number): number | null {
  const dimensions = /^(\d+)x(\d+)$/.exec(outputSize);
  if (!dimensions || !Number.isInteger(referenceCount) || referenceCount < 0 || referenceCount > MAX_REFERENCE_IMAGES) return null;
  const pixels = Number(dimensions[1]) * Number(dimensions[2]);
  if (pixels < 921_600 || pixels > 8_294_400) return null;

  const outputTenths = pixels <= 2_610_000 ? 13 : pixels <= 4_630_000 ? 23 : 52;
  return (outputTenths + 5 * referenceCount) / 10;
}
