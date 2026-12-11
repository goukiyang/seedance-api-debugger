import { stat } from 'fs/promises';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { prisma } from '@/lib/prisma';
import type { VideoTask } from '@prisma/client';
import { uploadPublicVideoFile, type PublicUploadResult } from '@/lib/assets/public-storage';
import { cacheTaskVideoToLocal, type CacheableVideoTask, type LocalVideoCacheResult } from './local-cache';
import { isSafeTaskId, localPublicVideoPath } from './thumbnail';
import { isVideoDeliveryFastPathTask } from './delivery-policy';
import { ingestTaskMediaFromProvider } from './media-ingest';
import { videoFeishuRemoteLocation } from './feishu-source';
import { assertVideoSaveOwnership, commitVideoSaveTask, withVideoSaveProcess, videoSaveSignal, type VideoSaveOptions } from './save-lock';
import { verifyDeliveryOriginal } from './original-proof';
import type { VideoDeliveryDiagnostic } from './delivery-diagnostic';

const VIDEO_MIME_TYPE = 'video/mp4';
const LOCAL_FALLBACK_PROVIDER = 'not_configured';

/** Call only after authorizing the completed task. The browser downloads directly from R2. */
export async function signPublicVideoDownload(task: Parameters<typeof videoFeishuRemoteLocation>[0], contentDisposition: string) {
  if (task.public_video_storage_provider !== 'r2' || task.local_status !== 'succeeded' || !isSafeTaskId(task.id)) return null;
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: bucket } = process.env;
  if (!account || !/^[a-f0-9]{32}$/.test(account) || !accessKeyId || !secretAccessKey || !bucket) return null;
  const { key } = videoFeishuRemoteLocation(task);
  const client = new S3Client({ region: 'auto', endpoint: `https://${account}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey } });
  try {
    const command = new GetObjectCommand({ Bucket: bucket, Key: key, ResponseContentDisposition: contentDisposition });
    return await getSignedUrl(client, command, { expiresIn: 300 });
  } finally {
    client.destroy();
  }
}

type PublicVideoDeliveryTask = CacheableVideoTask & {
  generation_mode?: string | null;
  public_video_url?: string | null;
  public_video_storage_provider?: string | null;
  public_video_storage_key?: string | null;
  public_video_file_size?: number | null;
  public_video_cached_at?: Date | null;
};

type ProviderVideoDeliveryTask = PublicVideoDeliveryTask & {
  generation_mode?: string | null;
};

export type PublicVideoDeliveryResult = {
  success: boolean;
  public_video_url?: string | null;
  storage_provider?: string | null;
  storage_key?: string | null;
  file_size?: number | null;
  cached_at?: Date | null;
  already_exists?: boolean;
  skipped?: boolean;
  fallback?: boolean;
  cacheResult?: LocalVideoCacheResult;
  warning?: string;
  error?: string;
  message?: string;
  diagnostic?: VideoDeliveryDiagnostic;
  original?: Awaited<ReturnType<typeof verifyDeliveryOriginal>>;
};

function hasR2Config() {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET,
  );
}

function hasTosConfig() {
  return Boolean(
    process.env.TOS_REGION &&
    process.env.TOS_BUCKET &&
    process.env.TOS_ACCESS_KEY &&
    process.env.TOS_SECRET_KEY,
  );
}

function envAllowsLocalPublicDelivery() {
  return process.env.VIDEO_PUBLIC_DELIVERY_ALLOW_LOCAL_PUBLIC === 'true';
}

export function isAcceleratedVideoDeliveryProvider(
  provider: string | null | undefined,
  options: { allowLocalPublic?: boolean } = {},
) {
  if (provider === 'r2' || provider === 'tos') return true;
  return provider === 'local-public' && options.allowLocalPublic === true;
}

function canAttemptPublicUpload(options: { allowLocalPublic?: boolean } = {}) {
  return hasR2Config() || hasTosConfig() || options.allowLocalPublic === true || envAllowsLocalPublicDelivery();
}

async function existingLocalVideo(task: Pick<PublicVideoDeliveryTask, 'local_video_path'>) {
  const absolutePath = localPublicVideoPath(task.local_video_path);
  if (!absolutePath) return null;
  try {
    const info = await stat(absolutePath);
    if (info.isFile() && info.size > 0) return { absolutePath, size: info.size };
  } catch {
    return null;
  }
  return null;
}

async function markLocalFallback(task: PublicVideoDeliveryTask, fileSize: number | null, message: string): Promise<PublicVideoDeliveryResult> {
  const cachedAt = new Date();
  await assertVideoSaveOwnership(task);
  await commitVideoSaveTask(task, {
      public_video_storage_provider: LOCAL_FALLBACK_PROVIDER,
      public_video_storage_key: null,
      public_video_file_size: fileSize,
      public_video_cached_at: cachedAt,
  });
  return {
    success: false,
    skipped: true,
    fallback: true,
    storage_provider: LOCAL_FALLBACK_PROVIDER,
    file_size: fileSize,
    cached_at: cachedAt,
    warning: message,
    message,
  };
}

function uploadResultIsUsableForVideo(result: PublicUploadResult, allowLocalPublic: boolean) {
  return result.isPubliclyReachable && isAcceleratedVideoDeliveryProvider(result.storageProvider, { allowLocalPublic });
}

export async function ensurePublicVideoDeliveryFromProvider(
  task: ProviderVideoDeliveryTask | VideoTask,
  options: VideoSaveOptions = {},
) {
  return ingestTaskMediaFromProvider(task, options);
}

export async function ensurePublicVideoDelivery(
  task: PublicVideoDeliveryTask | VideoTask,
  options: VideoSaveOptions = {},
): Promise<PublicVideoDeliveryResult> {
  const source = await prisma.videoTask.findUnique({ where: { id: task.id }, select: { source_type: true } });
  if (source?.source_type === 'customer_api') return { success: false, skipped: true, error: 'PRIVATE_API_MEDIA', message: '客户 API 媒体仅通过授权下载。' };
  if (task.public_video_url) return { success: true, public_video_url: task.public_video_url,
    storage_provider: task.public_video_storage_provider, storage_key: task.public_video_storage_key,
    file_size: task.public_video_file_size, cached_at: task.public_video_cached_at, already_exists: true };
  return withVideoSaveProcess('public', task, options, () => ensurePublicVideoDeliveryInner(task, options));
}

async function ensurePublicVideoDeliveryInner(task: PublicVideoDeliveryTask | VideoTask, options: VideoSaveOptions): Promise<PublicVideoDeliveryResult> {
  if (task.public_video_url) {
    return {
      success: true,
      public_video_url: task.public_video_url,
      storage_provider: task.public_video_storage_provider ?? null,
      storage_key: task.public_video_storage_key ?? null,
      file_size: task.public_video_file_size ?? null,
      cached_at: task.public_video_cached_at ?? null,
      already_exists: true,
    };
  }

  let localVideo = await existingLocalVideo(task);
  let cacheResult: LocalVideoCacheResult | undefined;
  if (!localVideo) {
    cacheResult = await cacheTaskVideoToLocal(task);
    if (!cacheResult.success || !cacheResult.local_video_path) {
      return {
        success: false,
        cacheResult,
        error: cacheResult.error || 'local_cache_failed',
        message: cacheResult.message || '视频本地缓存失败，无法转存到对象存储',
      };
    }
    localVideo = await existingLocalVideo({ local_video_path: cacheResult.local_video_path });
    task = { ...task, result_video_url: cacheResult.result_video_url || task.result_video_url };
  }

  if (!localVideo) {
    return {
      success: false,
      cacheResult,
      error: 'local_video_not_found',
      message: '本地视频文件不可读，无法转存到对象存储',
    };
  }

  const allowLocalPublic = options.allowLocalPublic === true || envAllowsLocalPublicDelivery();
  if (!canAttemptPublicUpload({ allowLocalPublic })) {
    return markLocalFallback(task, localVideo.size, '未配置 R2/TOS 视频分发，当前使用本站慢速备用播放。');
  }

  await assertVideoSaveOwnership(task);
  const original = options.saveFence
    ? await verifyDeliveryOriginal(localVideo.absolutePath, { bytes: localVideo.size }, videoSaveSignal())
    : undefined;
  const uploadResult = await uploadPublicVideoFile({
    filePath: localVideo.absolutePath,
    fileName: `seedance-video-${task.id}.mp4`,
    mimeType: VIDEO_MIME_TYPE,
    size: localVideo.size,
  });
  const cachedAt = new Date();
  const usableForVideo = uploadResultIsUsableForVideo(uploadResult, allowLocalPublic);

  await assertVideoSaveOwnership(task);
  await commitVideoSaveTask(task, {
      public_video_url: usableForVideo ? uploadResult.publicUrl : null,
      public_video_storage_provider: uploadResult.storageProvider,
      public_video_storage_key: uploadResult.storageKey || null,
      public_video_file_size: uploadResult.size,
      public_video_cached_at: cachedAt,
  });


  if (!usableForVideo) {
    const message = uploadResult.warning || '视频已落到本地公开目录，但该地址仍不是对象存储/CDN，继续使用慢速备用播放。';
    return {
      success: false,
      fallback: true,
      cacheResult,
      storage_provider: uploadResult.storageProvider,
      storage_key: uploadResult.storageKey || null,
      file_size: uploadResult.size,
      cached_at: cachedAt,
      warning: message,
      message,
    };
  }

  return {
    success: true,
    public_video_url: uploadResult.publicUrl,
    original,
    storage_provider: uploadResult.storageProvider,
    storage_key: uploadResult.storageKey || null,
    file_size: uploadResult.size,
    cached_at: cachedAt,
    cacheResult,
    warning: uploadResult.warning,
  };
}
