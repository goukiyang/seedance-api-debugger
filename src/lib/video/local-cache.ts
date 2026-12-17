import { createWriteStream } from 'fs';
import { mkdir, link, stat, unlink, chmod, open, readFile, writeFile, lstat, realpath } from 'fs/promises';
import { constants } from 'fs';
import path from 'path';
import { once } from 'events';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { prisma } from '@/lib/prisma';
import { refreshProviderTaskResultUrl } from '@/lib/provider/video-task-status';
import { downloadH3JobOutput, parseH3InternalOutputUrl } from '@/lib/provider/h3';
import { assertVideoSaveOwnership, commitVideoSavePublication, commitVideoSaveTask, updateVideoSaveSource, videoSaveSignal, videoSaveSource, isVideoSaveProcess, withVideoSaveProcess,
  VIDEO_SAVE_HEADER_TIMEOUT_MS, VIDEO_SAVE_IDLE_TIMEOUT_MS, VIDEO_SAVE_TOTAL_TIMEOUT_MS, type VideoSaveOptions } from './save-lock';
import { preparePrivateApiOutput, finishPrivateApiOutput } from '@/lib/customer-api/output';

const DOWNLOAD_TIMEOUT_MS = VIDEO_SAVE_TOTAL_TIMEOUT_MS;
const PUBLIC_VIDEO_DIR = path.join(process.cwd(), 'public', 'videos');
const activeCacheTasks = new Map<string, Promise<LocalVideoCacheResult>>();

export type CacheableVideoTask = {
  id: string;
  model: string | null;
  provider?: string | null;
  local_status: string | null;
  provider_task_id: string | null;
  result_video_url: string | null;
  result_last_frame_url: string | null;
  local_video_path: string | null;
};

export type LocalVideoCacheResult = {
  success: boolean;
  local_video_path?: string;
  file_size?: number;
  already_exists?: boolean;
  refreshed_url?: boolean;
  result_video_url?: string;
  result_last_frame_url?: string | null;
  error?: string;
  message?: string;
  status?: number;
  in_progress?: boolean;
};

async function fileSizeIfExists(filePath: string) {
  try {
    const info = await stat(filePath);
    if (info.isFile() && info.size > 0) return info.size;
  } catch {
    return null;
  }
  return null;
}

function publicVideoPath(taskId: string) {
  return `/videos/${taskId}.mp4`;
}

function localVideoPath(taskId: string) {
  return path.join(PUBLIC_VIDEO_DIR, `${taskId}.mp4`);
}

async function fetchVideo(url: string, signal: AbortSignal, range?: { offset: number; etag: string }) {
  return fetch(url, {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'Accept': 'video/mp4,*/*',
      'Accept-Encoding': 'identity',
      ...(range ? { Range: `bytes=${range.offset}-`, 'If-Range': range.etag } : {}),
    },
    signal,
  });
}

async function fetchVideoWithTimeout(url: string, timeoutMs: number, range?: { offset: number; etag: string }) {
  const controller = new AbortController();
  const external = videoSaveSignal();
  const stop = () => controller.abort();
  external?.addEventListener('abort', stop, { once: true });
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (external?.aborted) controller.abort();
    return await fetchVideo(url, controller.signal, range);
  } finally {
    clearTimeout(timeoutId);
    external?.removeEventListener('abort', stop);
  }
}

function createDownloadTimeoutError(timeoutMs: number) {
  return new Error(`下载超时（超过${timeoutMs / 1000}秒），请重试或检查网络`);
}

function isDownloadTimeoutError(error: unknown) {
  return error instanceof Error && error.message.startsWith('下载超时');
}

function downloadTimeoutResult(timeoutMs: number): LocalVideoCacheResult {
  return {
    success: false,
    error: 'Download timeout',
    message: createDownloadTimeoutError(timeoutMs).message,
    status: 408,
  };
}

async function readWithTimeout<T>(readPromise: Promise<T>, timeoutMs: number, startedAt: number,
  idleTimeoutMs: number, signal?: AbortSignal) {
  const remainingMs = timeoutMs - (Date.now() - startedAt);
  if (remainingMs <= 0) {
    throw createDownloadTimeoutError(timeoutMs);
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let abort: (() => void) | undefined;
  try {
    if (signal?.aborted) throw new Error('VIDEO_SAVE_LEASE_LOST');
    return await Promise.race([
      readPromise,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(remainingMs <= idleTimeoutMs ? createDownloadTimeoutError(timeoutMs)
          : new Error(`视频下载停滞（连续${idleTimeoutMs / 1000}秒未取得数据）`)), Math.min(remainingMs, idleTimeoutMs));
        abort = () => reject(new Error('VIDEO_SAVE_LEASE_LOST'));
        signal?.addEventListener('abort', abort, { once: true });
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (abort) signal?.removeEventListener('abort', abort);
  }
}

export async function writeResponseToFile(
  response: Response,
  targetPath: string,
  expectedBytes: number,
  timeoutMs = DOWNLOAD_TIMEOUT_MS,
  options: { maxBytes?: number; idleTimeoutMs?: number; signal?: AbortSignal; beforePublish?: () => Promise<void>; validateMp4?: boolean;
    publish?: (temporary: string, target: string) => Promise<void>;
    resume?: { path: string; fetchRange: (offset: number, etag: string) => Promise<Response> } } = {},
) {
  // A partial stays private and is reusable only for the same strong entity and full length.
  const etag = response.headers.get('etag') || '';
  let resumable = Boolean(options.resume && expectedBytes > 0 && /^"[^"]*"$/.test(etag)
    && !response.headers.get('content-encoding') && response.headers.get('accept-ranges') === 'bytes');
  const tempPath = resumable ? options.resume!.path : `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  const metadataPath = `${tempPath}.json`;
  let offset = 0;
  if (resumable) {
    let previous: { etag?: string; bytes?: number } | null = null;
    try { previous = JSON.parse(await readFile(metadataPath, 'utf8')); } catch { /* An incomplete checkpoint cannot prove reuse. */ }
    const partial = await stat(tempPath).catch(() => null);
    if (previous?.etag === etag && previous.bytes === expectedBytes && partial?.isFile() && partial.size <= expectedBytes) offset = partial.size;
    if (offset > 0) {
      await response.body?.cancel();
      response = offset === expectedBytes ? new Response(new Uint8Array()) : await options.resume!.fetchRange(offset, etag);
      if (offset < expectedBytes) {
        const length = response.headers.get('content-length');
        const sameEntity = response.headers.get('etag') === etag && !response.headers.get('content-encoding');
        if (response.status === 200 && sameEntity && Number(length) === expectedBytes) {
          // A server may ignore Range. Use its complete body without appending to the old prefix.
          offset = 0; resumable = false;
        } else if (response.status !== 206 || !sameEntity
          || response.headers.get('content-range') !== `bytes ${offset}-${expectedBytes - 1}/${expectedBytes}`
          || length !== null && Number(length) !== expectedBytes - offset) {
          await response.body?.cancel();
          await unlink(tempPath).catch(() => undefined);
          await unlink(metadataPath).catch(() => undefined);
          throw new Error('VIDEO_RESUME_ENTITY_CHANGED');
        }
      }
    }
    if (offset === 0) await unlink(tempPath).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await writeFile(metadataPath, JSON.stringify({ etag, bytes: expectedBytes }), {
      flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, mode: 0o600,
    });
  }
  const body = response.body;
  if (!body) throw new Error('VIDEO_RESPONSE_BODY_MISSING');
  const stream = options.resume && tempPath === options.resume.path
    ? (await open(tempPath, constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW
      | (offset > 0 ? constants.O_APPEND : constants.O_TRUNC), 0o600)).createWriteStream()
    : createWriteStream(tempPath, { flags: 'wx', mode: 0o600 });
  const reader = body.getReader();
  let receivedBytes = offset;
  const startedAt = Date.now();
  const idleTimeoutMs = options.idleTimeoutMs ?? VIDEO_SAVE_IDLE_TIMEOUT_MS;
  const read = <T,>(promise: Promise<T>) => readWithTimeout(promise, timeoutMs, startedAt, idleTimeoutMs, options.signal);
  let cleanupDestroy = false;
  let streamError: Error | null = null;

  stream.on('error', (error) => {
    if (!cleanupDestroy) streamError = error;
  });

  const throwIfStreamErrored = () => {
    if (streamError) throw streamError;
  };

  try {
    while (true) {
      const { done, value } = await read(reader.read());
      if (done) break;
      if (!value) continue;
      receivedBytes += value.length;
      if (options.maxBytes && receivedBytes > options.maxBytes) throw new Error('API output exceeds storage reservation');
      if (!stream.write(Buffer.from(value))) {
        await read(once(stream, 'drain'));
        throwIfStreamErrored();
      }
      throwIfStreamErrored();
    }

    stream.end();
    await read(once(stream, 'finish'));
    throwIfStreamErrored();

    const info = await stat(tempPath);
    if (!info.isFile() || info.size <= 0) {
      throw new Error('下载后的视频文件为空');
    }
    if (expectedBytes > 0 && info.size !== expectedBytes) {
      throw new Error(`下载后的视频文件不完整: expected ${expectedBytes}, got ${info.size}`);
    }
    if (receivedBytes > 0 && info.size !== receivedBytes) {
      throw new Error(`视频文件写入不完整: received ${receivedBytes}, got ${info.size}`);
    }
    const durable = await open(tempPath, constants.O_RDWR | constants.O_NOFOLLOW);
    try { await durable.sync(); } finally { await durable.close(); }

    if (options.validateMp4) await validateLocalMp4(tempPath);
    await options.beforePublish?.();
    if (options.signal?.aborted) throw new Error('VIDEO_SAVE_LEASE_LOST');
    if (!options.maxBytes) await chmod(tempPath, 0o644);
    // A content target is immutable. Never overwrite another save or an existing original.
    if (options.publish) await options.publish(tempPath, targetPath);
    else await link(tempPath, targetPath);
    await unlink(tempPath);
    if (options.resume && tempPath === options.resume.path) await unlink(metadataPath).catch(() => undefined);
    return info.size;
  } catch (error) {
    cleanupDestroy = true;
    await reader.cancel().catch(() => undefined);
    if (!stream.closed) {
      const closed = new Promise<void>(resolve => stream.once('close', () => resolve()));
      stream.destroy(); await closed;
    }
    const partial = resumable ? await stat(tempPath).catch(() => null) : null;
    if (!partial || partial.size <= 0 || partial.size >= expectedBytes) {
      await unlink(tempPath).catch(() => undefined);
      if (options.resume && tempPath === options.resume.path) await unlink(metadataPath).catch(() => undefined);
    }
    throw error;
  }
}

export async function validateLocalMp4(file: string) {
  const { stdout } = await promisify(execFile)(process.env.FFPROBE_PATH || 'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file], { timeout: 20_000, maxBuffer: 1024 * 1024, signal: videoSaveSignal() });
  const value = JSON.parse(stdout) as { format?: { format_name?: string; duration?: string }; streams?: Array<{ codec_type?: string; width?: number; height?: number }> };
  const video = value.streams?.find(item => item.codec_type === 'video');
  const duration = Number(value.format?.duration);
  if (!value.format?.format_name?.split(',').some(item => item === 'mp4' || item === 'mov')
    || !video?.width || !video.height || !Number.isFinite(duration) || duration <= 0) throw new Error('MP4 文件不可读或缺少有效视频流');
}

async function updateTaskLocalPath(task: CacheableVideoTask, publicPath: string) {
  await commitVideoSavePublication(task, publicPath);
}

async function refreshResultUrl(task: CacheableVideoTask) {
  const refreshed = await refreshProviderTaskResultUrl(task);
  if (!refreshed) return null;

  const updateData: {
    result_video_url: string;
    result_last_frame_url: string | null;
    raw_status_response?: string;
  } = {
    result_video_url: refreshed.result_video_url,
    result_last_frame_url: refreshed.result_last_frame_url,
  };
  if (refreshed.raw !== undefined) {
    updateData.raw_status_response = JSON.stringify(refreshed.raw);
  }

  await assertVideoSaveOwnership(task);
  const updated = await prisma.videoTask.updateMany({ where: { id: task.id, provider_task_id: task.provider_task_id,
    result_video_url: task.result_video_url, local_status: 'succeeded' }, data: updateData });
  if (updated.count !== 1) throw new Error('VIDEO_SAVE_SOURCE_CHANGED');
  await updateVideoSaveSource({ ...task, ...updateData });

  return {
    result_video_url: refreshed.result_video_url,
    result_last_frame_url: refreshed.result_last_frame_url,
  };
}

export async function cacheTaskVideoToLocal(
  task: CacheableVideoTask,
  options: VideoSaveOptions = {},
): Promise<LocalVideoCacheResult> {
  // Reading an already published original never starts a new save process.
  if (!isVideoSaveProcess(task.id) && task.local_video_path?.startsWith('/videos/') && !task.local_video_path.includes('..')) {
    const current = await prisma.videoTask.findUnique({ where: { id: task.id } });
    const size = await fileSizeIfExists(path.join(process.cwd(), 'public', task.local_video_path.slice(1)));
    if (current && current.source_type !== 'customer_api' && current.delivery_status !== 'failed' && videoSaveSource(current) === videoSaveSource(task)
      && current.local_video_path === task.local_video_path && size) {
      return { success: true, local_video_path: task.local_video_path, file_size: size, already_exists: true,
        result_video_url: task.result_video_url || undefined, result_last_frame_url: task.result_last_frame_url };
    }
  }
  const activeCacheTask = activeCacheTasks.get(task.id);
  if (activeCacheTask) return activeCacheTask;

  const cachePromise = withVideoSaveProcess('cache', task, options, () => cacheTaskVideoToLocalInner(task, options))
    .finally(() => {
      activeCacheTasks.delete(task.id);
    });
  activeCacheTasks.set(task.id, cachePromise);
  return cachePromise;
}

async function cacheTaskVideoToLocalInner(
  task: CacheableVideoTask,
  options: VideoSaveOptions = {},
): Promise<LocalVideoCacheResult> {
  const timeoutMs = options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS;
  const startedAt = Date.now();
  const remaining = () => Math.max(1, timeoutMs - (Date.now() - startedAt));
  const refreshOnForbidden = options.refreshOnForbidden !== false;
  const privateOutput = await preparePrivateApiOutput(task.id);
  if (privateOutput?.existing) return { success: true, local_video_path: privateOutput.existing.url, file_size: privateOutput.existing.bytes, already_exists: true };
  // A new complete save gets its own immutable file; previous originals are retained.
  const generation = Date.now().toString(36) + '-' + process.pid;
  const publicPath = publicVideoPath(task.id).replace(/\.mp4$/, `-${generation}.mp4`);
  const targetPath = privateOutput?.target || localVideoPath(task.id).replace(/\.mp4$/, `-${generation}.mp4`);

  const existingPath = task.local_video_path?.startsWith('/videos/') && !task.local_video_path.includes('..')
    ? path.join(process.cwd(), 'public', task.local_video_path.slice(1)) : localVideoPath(task.id);
  const existingSize = privateOutput ? 0 : await fileSizeIfExists(existingPath);
  if (existingSize) {
    let valid = true;
    try { await validateLocalMp4(existingPath); } catch { valid = false; }
    if (valid) {
    const existingPublicPath = task.local_video_path || publicVideoPath(task.id);
    if (!task.local_video_path) {
      await updateTaskLocalPath(task, existingPublicPath);
    }
    return {
      success: true,
      local_video_path: existingPublicPath,
      file_size: existingSize,
      already_exists: true,
      result_video_url: task.result_video_url || undefined,
      result_last_frame_url: task.result_last_frame_url,
    };
    }
    // Keep the bad legacy bytes for recovery, but never adopt them as the new completed original.
    await commitVideoSaveTask(task, { local_video_path: null });
  }

  if (task.local_status !== 'succeeded') {
    return {
      success: false,
      error: 'Task not completed',
      message: `Task status is ${task.local_status || 'unknown'}`,
      status: 400,
    };
  }

  if (!task.result_video_url) {
    return {
      success: false,
      error: 'No video URL',
      message: 'Task has no result_video_url',
      status: 400,
    };
  }

  if (!privateOutput) await mkdir(PUBLIC_VIDEO_DIR, { recursive: true });

  let sourceUrl = task.result_video_url;
  let lastFrameUrl = task.result_last_frame_url;
  let refreshedUrl = false;
  let response: Response;
  const h3InternalOutput = parseH3InternalOutputUrl(sourceUrl);

  if (h3InternalOutput) {
    try {
      const output = await downloadH3JobOutput(h3InternalOutput.jobId, h3InternalOutput.index);
      const bytes = Buffer.from(output.data);
      response = new Response(bytes, {
        status: 200,
        headers: {
          'content-type': output.contentType,
          'content-length': String(bytes.byteLength),
        },
      });
    } catch (error) {
      return {
        success: false,
        error: 'H3 output download failed',
        message: error instanceof Error ? error.message : 'H3 输出下载失败',
        status: 502,
      };
    }
  } else {
    try {
      response = await fetchVideoWithTimeout(sourceUrl, Math.min(remaining(), VIDEO_SAVE_HEADER_TIMEOUT_MS));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        if (videoSaveSignal()?.aborted) throw new Error('VIDEO_SAVE_LEASE_LOST');
        return downloadTimeoutResult(Math.min(timeoutMs, VIDEO_SAVE_HEADER_TIMEOUT_MS));
      }
      throw error;
    }
  }

  if (!h3InternalOutput && response.status === 403 && refreshOnForbidden) {
    const refreshed = await refreshResultUrl(task);
    if (refreshed?.result_video_url && refreshed.result_video_url !== sourceUrl) {
      sourceUrl = refreshed.result_video_url;
      lastFrameUrl = refreshed.result_last_frame_url;
      refreshedUrl = true;
      try {
        response = await fetchVideoWithTimeout(sourceUrl, Math.min(remaining(), VIDEO_SAVE_HEADER_TIMEOUT_MS));
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') {
          if (videoSaveSignal()?.aborted) throw new Error('VIDEO_SAVE_LEASE_LOST');
          return {
            ...downloadTimeoutResult(Math.min(timeoutMs, VIDEO_SAVE_HEADER_TIMEOUT_MS)),
            refreshed_url: refreshedUrl,
          };
        }
        throw error;
      }
    }
  }

  if (response.status === 403) {
    return {
      success: false,
      error: 'Signed URL expired',
      message: 'Provider 外链已过期或拒绝访问，且没有返回新的可用链接。',
      status: 410,
      refreshed_url: refreshedUrl,
    };
  }

  if (!response.ok) {
    return {
      success: false,
      error: 'Download failed',
      message: `下载失败: HTTP ${response.status}`,
      status: 502,
      refreshed_url: refreshedUrl,
    };
  }

  const contentLength = response.headers.get('content-length');
  const expectedBytes = contentLength ? Number.parseInt(contentLength, 10) : 0;
  if (privateOutput && (response.status !== 200 || expectedBytes > privateOutput.maxBytes)) {
    await response.body?.cancel();
    throw new Error('API output response cannot be safely stored');
  }
  const contentRange = response.headers.get('content-range');
  if (contentRange) {
    const range = /^bytes 0-(\d+)\/(\d+)$/.exec(contentRange);
    if (!range || Number(range[1]) + 1 !== Number(range[2])) {
      await response.body?.cancel().catch(() => undefined);
      return { success: false, error: 'INCOMPLETE_VIDEO_RESPONSE', message: '原片只返回了部分文件，尚未发布。', status: 502 };
    }
  }
  const currentSource = { ...task, result_video_url: sourceUrl, result_last_frame_url: lastFrameUrl };
  const partialRoot = process.env.NODE_ENV === 'production' ? '/data/video-api-debugger/var-lib/storage/video-save-partials'
    : path.join(process.cwd(), '.cache/video-save-partials');
  await mkdir(partialRoot, { recursive: true, mode: 0o700 });
  const partialDirectory = await lstat(partialRoot);
  if (!partialDirectory.isDirectory() || partialDirectory.isSymbolicLink() || await realpath(partialRoot) !== partialRoot
    || partialDirectory.mode & 0o077 || partialDirectory.uid !== process.getuid?.()) throw new Error('VIDEO_PARTIAL_DIRECTORY_INVALID');
  let fileSize: number;
  let privatePath: string | undefined;
  try {
    fileSize = await writeResponseToFile(
      response,
      targetPath,
      Number.isFinite(expectedBytes) ? expectedBytes : 0,
      remaining(),
      { idleTimeoutMs: VIDEO_SAVE_IDLE_TIMEOUT_MS, signal: videoSaveSignal(), validateMp4: true, maxBytes: privateOutput?.maxBytes,
        resume: { path: path.join(partialRoot, videoSaveSource(currentSource) + '.part'),
          fetchRange: (offset, etag) => fetchVideoWithTimeout(sourceUrl, Math.min(remaining(), VIDEO_SAVE_HEADER_TIMEOUT_MS), { offset, etag }) },
        beforePublish: () => assertVideoSaveOwnership(currentSource), publish: async (temporary, target) => {
          if (privateOutput) {
            privatePath = await finishPrivateApiOutput(currentSource, privateOutput.ownerId, temporary, (await stat(temporary)).size);
            return;
          }
          let linked = false;
          try { await commitVideoSavePublication(currentSource, publicPath, async () => {
            await link(temporary, target); linked = true;
            const directory = await open(path.dirname(target), constants.O_RDONLY | constants.O_DIRECTORY);
            try { await directory.sync(); } finally { await directory.close(); }
          }); }
          catch (error) { if (linked) await unlink(target).catch(() => undefined); throw error; }
        } },
    );
  } catch (error) {
    if (isDownloadTimeoutError(error)) {
      return {
        ...downloadTimeoutResult(timeoutMs),
        refreshed_url: refreshedUrl,
      };
    }
    throw error;
  }

  if (!privateOutput) {
    // Only this task's pre-existing selected event may continue. Notification failure cannot undo the original.
    try { await (await import('./feishu-notification')).wakeVideoFeishuAfterOriginalReady(task.id); }
    catch { console.warn('[video-save] Original is ready; notification wake deferred to its existing consumer.'); }
  }

  return {
    success: true,
    local_video_path: privatePath || publicPath,
    file_size: fileSize,
    refreshed_url: refreshedUrl,
    result_video_url: sourceUrl,
    result_last_frame_url: lastFrameUrl,
  };
}
