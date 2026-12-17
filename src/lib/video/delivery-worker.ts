import { prisma } from '@/lib/prisma';
import { apiOutputFile } from '@/lib/customer-api/output';
import {
  claimNextVideoDeliveryJob,
  completeVideoDeliveryJob,
  failVideoDeliveryJob,
  renewVideoDeliveryJob,
  type VideoDeliveryJobRecord,
} from './delivery-queue';
import { ensurePublicVideoDelivery, ensurePublicVideoDeliveryFromProvider } from './public-delivery';
import { isVideoDeliveryFastPathTask } from './delivery-policy';
import { savedVideoOriginal } from './saved-original';
import { verifyDeliveryOriginal } from './original-proof';
import { getProviderTaskStatus } from '@/lib/provider/video-task-status';
import { cacheTaskVideoToLocal } from './local-cache';
import { wakeMultiviewWorkForTask } from './multiview-works';
import { VIDEO_SAVE_TOTAL_TIMEOUT_MS } from './save-lock';
import { videoDeliveryDiagnostic, type VideoDeliveryDiagnostic } from './delivery-diagnostic';

type WorkerOptions = {
  workerId?: string;
  limit?: number;
  lockTimeoutMs?: number;
};

export type VideoDeliveryWorkerResult = {
  processed: number;
  succeeded: number;
  failed: number;
  empty: boolean;
};

function defaultWorkerId() {
  return `video-delivery-${process.pid}-${Date.now()}`;
}

async function loadTaskForDelivery(taskId: string) {
  return prisma.videoTask.findUnique({
    where: { id: taskId },
    select: {
      id: true,
      provider: true,
      model: true,
      generation_mode: true,
      local_status: true,
      source_type: true,
      provider_task_id: true,
      result_video_url: true,
      result_last_frame_url: true,
      local_video_path: true,
      public_video_url: true,
      public_video_storage_provider: true,
      public_video_storage_key: true,
      public_video_file_size: true,
      public_video_cached_at: true,
    },
  });
}

function reportDeliveryFailure(job: VideoDeliveryJobRecord, diagnostic: VideoDeliveryDiagnostic) {
  console.warn('[video-delivery-worker] attempt failed', {
    taskId: job.task_id, attempt: job.attempts, ...diagnostic,
  });
}

export async function processVideoDeliveryJob(job: VideoDeliveryJobRecord) {
  let task = await loadTaskForDelivery(job.task_id);
  if (!task) {
    throw new Error(`视频交付任务 ${job.id} 对应的 VideoTask 不存在`);
  }
  if (task.local_status !== 'succeeded') {
    throw new Error(`视频任务尚未成功，当前状态：${task.local_status || 'unknown'}`);
  }

  const controller = new AbortController();
  let renewal: Promise<void> | null = null;
  const timer = setInterval(() => {
    if (!renewal) renewal = renewVideoDeliveryJob(job).then(held => { if (!held) controller.abort(); })
      .catch(() => { controller.abort(); }).finally(() => { renewal = null; });
  }, 20_000);
  const privateOutput = task.source_type === 'customer_api';
  const saveOptions = { saveFence: { jobId: job.id, workerId: job.locked_by!, attempt: job.attempts },
    signal: controller.signal };
  let details: Parameters<typeof completeVideoDeliveryJob>[1];
  try {
    if (!task.result_video_url && !task.local_video_path && !task.public_video_url && task.provider_task_id) {
      const status = await getProviderTaskStatus(task, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]) });
      if (status.local_status !== 'succeeded' || !status.result_video_url
        || status.provider_task_id && status.provider_task_id !== task.provider_task_id) throw new Error('服务商尚未提供可核对的原片回执');
      const saved = await prisma.videoTask.updateMany({ where: { id: task.id, local_status: 'succeeded', result_video_url: null,
        provider_task_id: task.provider_task_id, video_delivery_jobs: { some: {
          id: job.id, status: 'running', attempts: job.attempts, locked_by: job.locked_by,
        } } }, data: { result_video_url: status.result_video_url } });
      if (!saved.count) throw new Error('VIDEO_SAVE_SOURCE_CHANGED');
      task = { ...task, result_video_url: status.result_video_url };
    }
    if (privateOutput) {
      const saveStartedAt = Date.now();
      const result = await cacheTaskVideoToLocal(task, { ...saveOptions, timeoutMs: VIDEO_SAVE_TOTAL_TIMEOUT_MS });
      const ready = result.success && await apiOutputFile(task.id);
      if (!ready || ready.url !== result.local_video_path) {
        const error = new Error(result.error || '客户 API 原片保存未完成');
        reportDeliveryFailure(job, videoDeliveryDiagnostic('local-original', error, saveStartedAt));
        throw error;
      }
      details = { privateVideoPath: ready.url,
        source: { provider_task_id: task.provider_task_id, result_video_url: result.result_video_url || task.result_video_url } };
    } else {
      const save = isVideoDeliveryFastPathTask(task) ? ensurePublicVideoDeliveryFromProvider : ensurePublicVideoDelivery;
      const result = await save(task, { ...saveOptions, cacheTimeoutMs: VIDEO_SAVE_TOTAL_TIMEOUT_MS });
      const canDeliverLocal = result.fallback === true;
      if ((!result.success || !result.public_video_url) && !canDeliverLocal) {
        if (result.diagnostic) reportDeliveryFailure(job, result.diagnostic);
        throw new Error(result.message || result.error || '稳定视频交付未完成');
      }
      const localPath = result.cacheResult?.local_video_path || task.local_video_path;
      const local = !result.original && await savedVideoOriginal(localPath);
      const original = result.original || (local && await verifyDeliveryOriginal(local.path, { bytes: result.file_size ?? local.bytes }, controller.signal));
      if (!original) throw new Error('公开原片缺少可核验证据');
      details = { publicVideoUrl: result.public_video_url || null, original,
        ...(canDeliverLocal && localPath ? { localOriginalPath: localPath } : {}),
        storageProvider: canDeliverLocal ? 'local-original' : result.storage_provider ?? null,
        storageKey: canDeliverLocal ? null : result.storage_key ?? null, fileSize: original.bytes,
        source: { provider_task_id: task.provider_task_id, result_video_url: result.cacheResult?.result_video_url || task.result_video_url } };
    }
  } finally { clearInterval(timer); if (renewal) await renewal; }
  if (controller.signal.aborted) throw new Error('VIDEO_SAVE_LEASE_LOST');

  const recordStartedAt = Date.now();
  const completed = await completeVideoDeliveryJob(job, details).catch((error: unknown) => {
    reportDeliveryFailure(job, videoDeliveryDiagnostic('record-delivery', error, recordStartedAt));
    throw error;
  });
  if (privateOutput) return completed;
  // This only wakes an existing intent. A work failure must never reverse successful video delivery.
  try { await wakeMultiviewWorkForTask(task.id); }
  catch { console.warn('[video-delivery-worker] multiview work wake deferred to its persistent consumer'); }
  try { await (await import('./feishu-notification')).wakeVideoFeishuAfterOriginalReady(task.id); }
  catch { console.warn('[video-delivery-worker] notification wake deferred to its existing consumer'); }
  return completed;
}

export async function processVideoDeliveryQueueBatch(options: WorkerOptions = {}): Promise<VideoDeliveryWorkerResult> {
  const workerId = options.workerId || defaultWorkerId();
  const limit = Math.max(1, Math.min(options.limit ?? 5, 50));
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  for (let index = 0; index < limit;) {
    const jobs: VideoDeliveryJobRecord[] = [];
    // Claim in order so these consumers cannot race for the same queue head.
    while (jobs.length < 2 && index < limit) {
      const job = await claimNextVideoDeliveryJob({ workerId, lockTimeoutMs: options.lockTimeoutMs });
      if (!job) break;
      jobs.push(job);
      index += 1;
    }
    if (!jobs.length) break;
    processed += jobs.length;
    await Promise.all(jobs.map(async job => {
      try {
        await processVideoDeliveryJob(job);
        succeeded += 1;
      } catch (error) {
        failed += 1;
        await failVideoDeliveryJob(job, error);
      }
    }));
  }

  return {
    processed,
    succeeded,
    failed,
    empty: processed === 0,
  };
}
