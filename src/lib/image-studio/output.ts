import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { Prisma } from '@prisma/client';
import { readStudioReferenceImage, StudioImageDeliveryError } from './media';
import { MAX_STUDIO_GENERATED_BYTES } from './limits';
import type { StudioGreenPlateRecipe } from './green-plate-settings';
import { studioOutputFormat } from './dimension-mismatch';

async function publishFile(file: string, bytes: Buffer, mode = 0o644) {
  await fs.mkdir(path.dirname(file), { recursive: true, ...(mode === 0o600 ? { mode: 0o700 } : {}) });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await fs.open(temporary, 'wx', 0o600);
    try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
    await fs.chmod(temporary, mode);
    await fs.rename(temporary, file);
    const folder = await fs.open(path.dirname(file), 'r');
    try { await folder.sync(); } finally { await folder.close(); }
    const saved = await fs.readFile(file);
    if (!saved.equals(bytes)) throw new Error('Published image mismatch');
  } finally { await fs.unlink(temporary).catch(() => {}); }
}

// Prepare complete files using the existing asset paths. The asset row and settlement
// are committed together by finishStudioTask, never by an independent upload transaction.
export async function prepareStudioOutput(bytes: Buffer, task: { id: string; owner_id: string },
  validation: { width: number; height: number }, assertLease: () => Promise<void>, originalFormat = 'png'): Promise<Prisma.AssetUncheckedCreateInput> {
  const format = studioOutputFormat(originalFormat);
  if (!format) throw new StudioImageDeliveryError('generated_output_format_unavailable', bytes.length);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const thumb = await sharp(bytes, { failOn: 'warning', limitInputPixels: 40_000_000 })
    .timeout({ seconds: 45 }).resize(640, 640, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  if (!thumb.length) throw new StudioImageDeliveryError('generated_thumbnail_failed', bytes.length);
  const thumbHash = createHash('sha256').update(thumb).digest('hex');
  const originalUrl = `/uploads/assets/${hash}.${format.extension}`;
  const thumbnailUrl = `/uploads/thumbs/${thumbHash}_thumb.webp`;
  await assertLease();
  await publishFile(path.join(process.cwd(), 'public', originalUrl), bytes);
  await assertLease();
  await publishFile(path.join(process.cwd(), 'public', thumbnailUrl), thumb);
  await assertLease();
  return { id: `studio-${task.id}`, owner_id: task.owner_id, type: 'image', hash,
    original_url: originalUrl, thumbnail_url: thumbnailUrl, file_name: `image-${task.id}.${format.extension}`, mime_type: format.mimeType,
    width: validation.width, height: validation.height, file_size: bytes.length, status: 'active',
    metadata_json: JSON.stringify({ studioTaskId: task.id, validation }) };
}

export async function prepareStudioTaskDelivery(original: Buffer, png: Buffer,
  task: { id: string; owner_id: string; snapshot_json: string | null },
  validation: { width: number; height: number; originalFormat: string; storedFormat: string },
  assertLease: () => Promise<void>, signal?: AbortSignal) {
  // The accepted snapshot is authoritative for resumed deliveries as well.
  const recipe = (JSON.parse(task.snapshot_json || '{}') as { greenPlate?: StudioGreenPlateRecipe } | null)?.greenPlate;
  if (!recipe) return prepareStudioOutput(png, task, validation, assertLease);
  const format = studioOutputFormat(validation.originalFormat);
  if (!format || recipe.version !== 1 || !/^[a-zA-Z0-9-]{1,120}$/.test(task.id)) {
    throw new StudioImageDeliveryError('green_plate_snapshot_invalid', original.length);
  }
  const archiveOriginal = async () => {
    await assertLease();
    const digest = createHash('sha256').update(original).digest('hex');
    const file = path.join(process.cwd(), 'storage', 'studio-billing', task.id, `green-plate-original-${digest}.${format.extension}`);
    await publishFile(file, original, 0o600);
  };
  const { replaceStudioGreenPlates } = await import('./green-plate');
  const edited = await replaceStudioGreenPlates(png, async () => {
    await archiveOriginal();
    await assertLease();
    const [symbol, lockup] = await Promise.all([recipe.symbol, recipe.lockup].map(async asset => {
      if (!asset.original_url.startsWith('/uploads/assets/')) throw new StudioImageDeliveryError('green_plate_logo_unavailable', 0);
      const bytes = await readStudioReferenceImage(asset, signal);
      if (bytes.length !== asset.file_size || createHash('sha256').update(bytes).digest('hex') !== asset.hash) {
        throw new StudioImageDeliveryError('green_plate_logo_changed', bytes.length);
      }
      return bytes;
    }));
    return { symbol, lockup };
  });
  if (edited.bytes === png) {
    const originalValidation = { ...validation, storedFormat: validation.originalFormat };
    return prepareStudioOutput(original, task, originalValidation, assertLease, validation.originalFormat);
  }
  if (edited.bytes.length > MAX_STUDIO_GENERATED_BYTES) throw new StudioImageDeliveryError('green_plate_output_size_limit', edited.bytes.length);
  if (!edited.plates) await archiveOriginal();
  return prepareStudioOutput(edited.bytes, task, validation, assertLease);
}
