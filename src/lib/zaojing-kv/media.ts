import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { uploadAsset } from '@/lib/assets/storage';
import { readStudioImage } from '@/lib/image-studio/media';
import { canReadStudioAsset } from '@/lib/image-studio/protected-assets';
import { assertCanUseReferenceImage } from '@/lib/reference-albums/permissions';
import type { JsonObject, KvImageReference } from './types';

export async function ownedKvImage(user: SessionUser, id: string) {
  const asset = await prisma.asset.findFirst({ where: { id, owner_id: user.id, type: 'image', status: 'active' } });
  if (!asset || !await canReadStudioAsset(user, asset)) throw new AuthError('图片不可用或无权读取', 403);
  return asset;
}

export async function kvUseAsset(user: SessionUser, input: { assetId: string; referenceImageId?: string }) {
  if (!input.referenceImageId) return ownedKvImage(user, input.assetId);
  const image = await assertCanUseReferenceImage(user, input.referenceImageId);
  if (!image.asset || image.asset_id !== input.assetId || image.asset.status !== 'active') {
    throw new AuthError('参考图已不可用或使用权限已变化', 403);
  }
  return image.asset;
}

function imageData(input: JsonObject) {
  const match = typeof input.dataUrl === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.dataUrl);
  if (!match || match[2].length > 48_000_000) throw new AuthError('图片格式或大小无效', 413);
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.toString('base64') !== match[2]) throw new AuthError('图片编码无效', 400);
  return bytes;
}

export async function registerKvImage(user: SessionUser, input: JsonObject) {
  if (input.referenceImageId && !input.assetId) {
    const image = await assertCanUseReferenceImage(user, input.referenceImageId);
    input = { ...input, assetId: image.asset_id };
  }
  if (input.assetId) {
    const asset = await kvUseAsset(user, input as { assetId: string; referenceImageId?: string });
    return {
      assetId: asset.id,
      referenceImageId: input.referenceImageId,
      hash: asset.hash,
      url: `/api/tools/zaojing-kv/media?id=${encodeURIComponent(asset.id)}${input.referenceImageId ? `&referenceImageId=${encodeURIComponent(input.referenceImageId)}` : ''}`,
      useOnly: asset.owner_id !== user.id,
      width: asset.width,
      height: asset.height,
    };
  }
  const bytes = imageData(input);
  const metadata = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata();
  if (!['png', 'jpeg', 'webp'].includes(metadata.format || '')) throw new AuthError('无法解码图片', 422);
  const hash = createHash('sha256').update(bytes).digest('hex');
  const mime = metadata.format === 'jpeg' ? 'image/jpeg' : `image/${metadata.format}`;
  const name = typeof input.name === 'string' ? input.name.slice(0, 180) : '造境 KV 素材.png';
  const result = await uploadAsset(bytes, name, mime, user.id, { width: metadata.width, height: metadata.height }, `zaojing-${hash}`);
  return {
    assetId: result.assetId,
    hash,
    url: `/api/tools/zaojing-kv/media?id=${encodeURIComponent(result.assetId)}`,
    width: metadata.width,
    height: metadata.height,
  };
}

export async function kvImageBytes(user: SessionUser, id: string, referenceImageId?: string) {
  const asset = await kvUseAsset(user, { assetId: id, referenceImageId });
  return { asset, bytes: await readStudioImage(asset.original_url) };
}

export async function kvImageReference(user: SessionUser, input: { assetId: string; referenceImageId?: string; src?: string }): Promise<KvImageReference> {
  const asset = await kvUseAsset(user, input);
  if (input.src) {
    const bytes = imageData({ dataUrl: input.src });
    if (!asset.hash || createHash('sha256').update(bytes).digest('hex') !== asset.hash) {
      throw new AuthError('所选原图已变化，请重新选择', 409);
    }
  }
  return { $pic: asset.id, ...(input.referenceImageId ? { $referenceImageId: input.referenceImageId } : {}) };
}
