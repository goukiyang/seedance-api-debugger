import type { CreateVideoInput } from '@/types';
import { siteUploadPathFromUrl } from '@/lib/assets/site-url';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildSeedanceVideoPayload, SEEDANCE_INLINE_REQUEST_MAX_BYTES } from './jimeng';

export type AuthorizedImage = { url: string; asset?: {
  original_url: string; type: string; status: string; mime_type: string; file_size: number;
} | null };
export type PrivateInlineReferenceImage = { mimeType: 'image/png'; bytes: Buffer };
const MAX_SINGLE_IMAGE_BYTES = 30_000_000;
// Client request ID and callback URL are added later by the existing task route.
const TASK_METADATA_RESERVE_BYTES = 8192;

type LocalReferenceTransportPolicy = {
  buildPayload: (input: CreateVideoInput) => unknown;
  mimeTypes: Readonly<Record<string, string>>;
  maxRequestBytes: number;
  metadataReserveBytes?: number;
  requestSizeMessage: string;
};

async function readLocalOriginal(url: string): Promise<Buffer> {
  const local = siteUploadPathFromUrl(url);
  if (!local) throw Error('原图不是已授权的本地素材，尚未提交视频生成');
  const root = await fs.realpath(path.join(process.cwd(), 'public/uploads'));
  const file = await fs.realpath(path.resolve(process.cwd(), 'public', local.replace(/^\/+/, '')));
  if (!file.startsWith(`${root}${path.sep}`)) throw Error('原图路径无效，尚未提交视频生成');
  const handle = await fs.open(file, 'r');
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size <= 0 || before.size >= MAX_SINGLE_IMAGE_BYTES) throw Error('单张原图必须小于30MB，尚未提交视频生成');
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const part = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!part.bytesRead) throw Error('原图读取不完整，尚未提交视频生成');
      offset += part.bytesRead;
    }
    const after = await handle.stat();
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw Error('原图读取期间发生变化，尚未提交视频生成');
    return bytes;
  } finally { await handle.close(); }
}

function authorizedSources(authorized: AuthorizedImage[]) {
  const sources = new Map<string, NonNullable<AuthorizedImage['asset']>>();
  for (const image of authorized) {
    const asset = image.asset;
    if (!asset || asset.type !== 'image' || asset.status !== 'active') continue;
    const local = siteUploadPathFromUrl(asset.original_url);
    if (local && !local.startsWith('/uploads/thumbs/')) sources.set(local, asset);
  }
  return sources;
}

function assertOriginalSize(asset: NonNullable<AuthorizedImage['asset']>) {
  if (!Number.isSafeInteger(asset.file_size) || asset.file_size <= 0 || asset.file_size >= MAX_SINGLE_IMAGE_BYTES) {
    throw Error('单张原图必须小于30MB，尚未提交视频生成');
  }
}

async function readCheckedOriginal(asset: NonNullable<AuthorizedImage['asset']>, read: (url: string) => Promise<Buffer>) {
  assertOriginalSize(asset);
  const bytes = await read(asset.original_url);
  if (!bytes.length || bytes.length !== asset.file_size) throw Error('原图大小与记录不一致，尚未提交视频生成；请保留原件并联系管理员');
  return bytes;
}

export async function readAuthorizedLocalReferenceOriginal(url: string, authorized: AuthorizedImage[], read = readLocalOriginal) {
  const local = siteUploadPathFromUrl(url);
  const asset = local ? authorizedSources(authorized).get(local) : null;
  if (!asset) throw Error('本地原图未获本次使用授权，尚未提交视频生成');
  return readCheckedOriginal(asset, read);
}

// Call only after the source records have passed the existing use-permission check.
export async function authorizedLocalReferenceTransport(input: CreateVideoInput,
  authorized: AuthorizedImage[], policy: LocalReferenceTransportPolicy, read = readLocalOriginal,
  privateReferences: PrivateInlineReferenceImage[] = []): Promise<Partial<CreateVideoInput>> {
  const { uploadPublicAsset } = await import('@/lib/assets/public-storage');
  const sources = authorizedSources(authorized);
  const uploaded = new Map<string, string>();
  const upload = async (bytes: Buffer, mimeType: string) => {
    const result = await uploadPublicAsset(bytes, 'reference', mimeType, { providerReference: true });
    return result.publicUrl;
  };
  const convert = async (url: string) => {
    const local = siteUploadPathFromUrl(url);
    if (!local) return url;
    if (uploaded.has(local)) return uploaded.get(local)!;
    const asset = sources.get(local);
    if (!asset) throw new Error('参考原图未获授权，尚未提交生成');
    const mimeType = policy.mimeTypes[asset.mime_type];
    if (!mimeType) throw new Error('此原图格式暂不支持视频服务');
    const result = await upload(await readCheckedOriginal(asset, read), mimeType);
    uploaded.set(local, result);
    return result;
  };
  const patch: Partial<CreateVideoInput> = { reference_image_base64_data: undefined, first_frame_base64_data: undefined, last_frame_base64_data: undefined, frame_image_base64_data: undefined };
  if (input.generation_mode === 'first_last_frame') {
    if (input.first_frame_url) patch.first_frame_url = await convert(input.first_frame_url);
    if (input.last_frame_url) patch.last_frame_url = await convert(input.last_frame_url);
  } else if (input.generation_mode === 'smart_multi_frame') {
    patch.frame_image_urls = [];
    for (const url of input.frame_image_urls || []) patch.frame_image_urls.push(await convert(url));
  } else {
    patch.reference_image_urls = [];
    for (const url of input.reference_image_urls || []) patch.reference_image_urls.push(await convert(url));
    for (const image of privateReferences) {
      if (image.mimeType !== 'image/png' || !Buffer.isBuffer(image.bytes) || image.bytes.length < 24 || image.bytes.length >= MAX_SINGLE_IMAGE_BYTES
        || !image.bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('系统参考图无法安全读取，尚未提交视频生成');
      patch.reference_image_urls.push(await upload(image.bytes, image.mimeType));
    }
  }
  if (Buffer.byteLength(JSON.stringify(policy.buildPayload({ ...input, ...patch }))) + (policy.metadataReserveBytes || 0) > policy.maxRequestBytes) throw new Error(policy.requestSizeMessage);
  return patch;
}

export async function seedanceLocalReferenceTransport(input: CreateVideoInput,
  authorized: AuthorizedImage[], read = readLocalOriginal,
  privateReferences: PrivateInlineReferenceImage[] = []): Promise<Partial<CreateVideoInput>> {
  return authorizedLocalReferenceTransport(input, authorized, {
    buildPayload: buildSeedanceVideoPayload,
    mimeTypes: { 'image/png': 'image/png', 'image/jpeg': 'image/jpeg', 'image/webp': 'image/webp' },
    maxRequestBytes: SEEDANCE_INLINE_REQUEST_MAX_BYTES,
    metadataReserveBytes: TASK_METADATA_RESERVE_BYTES,
    requestSizeMessage: '参考图地址请求超过64MB，尚未提交视频生成',
  }, read, privateReferences);
}
