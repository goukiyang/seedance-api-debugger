import { randomUUID } from 'node:crypto';
import type { Prisma, VideoTask } from '@prisma/client';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { apiOutputFile } from '@/lib/customer-api/output';
import { getProviderTaskStatus, VIDEO_TASK_PROVIDER_VOLCENGINE_MEDIAKIT } from '@/lib/provider/video-task-status';
import { isTaskOwnedLocalOriginal, savedVideoOriginal } from './saved-original';
import { verifyDeliveryOriginal } from './original-proof';
import { enqueueVideoDeliveryJob } from './delivery-queue';
import { finalizeVideoTaskStatus } from './task-finalizer';
import { VIDEO_WAITING_FOR_ORIGINAL, videoReconciliationPolicy } from './reconciliation-policy';

const sweepKey = 'video-delivery-reconcile:v1';
const mediaKitStatusKey = 'video-mediakit-status-reconcile:v1';
const mediaKitPollIntervalMs = 60_000;
const visible: Prisma.VideoTaskWhereInput = { retention_status: { in: ['active', 'retained'] }, is_draft: false };
const busyJob: Prisma.VideoDeliveryJobWhereInput = { status: { in: ['pending', 'running'] } };
const hasActiveProviderTask: Prisma.VideoTaskWhereInput = {
  ...visible,
  local_status: { in: ['submitted', 'queued', 'running', 'processing'] },
  provider_task_id: { not: null },
  OR: [{ error_code: null }, { error_code: { notIn: ['IP_SUBMISSION_UNCONFIRMED', 'IP_CANCEL_UNCONFIRMED'] } }],
};

function snapshotGuard(task: VideoTask): Prisma.VideoTaskWhereInput {
  return { id: task.id, updated_at: task.updated_at, local_status: task.local_status,
    provider_task_id: task.provider_task_id, result_video_url: task.result_video_url,
    local_video_path: task.local_video_path, public_video_url: task.public_video_url,
    video_delivery_jobs: { none: busyJob } };
}

async function recordReconciledOriginal(task: VideoTask, original: Awaited<ReturnType<typeof verifyDeliveryOriginal>>, now: Date) {
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const changed = await tx.videoTask.updateMany({ where: snapshotGuard(task), data: {
      delivery_status: 'succeeded', delivery_completed_at: now, delivery_error: null,
      ...(task.source_type !== 'customer_api' && !task.public_video_url
        ? { public_video_storage_provider: 'local-original', public_video_file_size: original.bytes } : {}),
    } });
    if (!changed.count) return false;
    const job = await tx.videoDeliveryJob.findUnique({ where: { task_id: task.id } });
    const payload = JSON.stringify({ reconciliation: 'original_verified', original, previous: job?.payload_json || null });
    await tx.videoDeliveryJob.upsert({ where: { task_id: task.id },
      create: { task_id: task.id, status: 'succeeded', completed_at: now, payload_json: payload },
      update: { status: 'succeeded', completed_at: now, last_error: null, locked_by: null, locked_at: null, payload_json: payload } });
    return true;
  }));
}

export async function reconcileDeliveryOriginal(task: VideoTask, now = new Date()) {
  const signal = AbortSignal.timeout(30_000);
  const privateOutput = task.source_type === 'customer_api';
  const receipt = privateOutput ? await apiOutputFile(task.id) : null;
  const local = !privateOutput && isTaskOwnedLocalOriginal(task) ? await savedVideoOriginal(task.local_video_path) : null;
  if (receipt || local) {
    const original = await verifyDeliveryOriginal(receipt?.file || local!.path, {
      bytes: receipt?.bytes ?? task.public_video_file_size ?? local!.bytes, sha256: receipt?.sha256,
    }).catch(() => null);
    if (original) return recordReconciledOriginal(task, original, now);
    // A corrupt or misbound original needs investigation, even if a job used to report success.
    return markDeliveryForReview(task);
  }

  const previous = await prisma.videoDeliveryJob.findUnique({ where: { task_id: task.id } });
  if (previous) {
    if (previous.status === 'pending' || previous.status === 'running') return false;
    return markDeliveryForReview(task);
  }

  let source = task.result_video_url;
  if (!source && task.provider_task_id && !task.public_video_url) {
    const status = await getProviderTaskStatus(task, { signal }).catch(() => null);
    if (status?.local_status === 'succeeded' && (!status.provider_task_id || status.provider_task_id === task.provider_task_id)) {
      source = status.result_video_url || null;
    }
  }
  if (task.public_video_url || !source || !privateOutput && task.local_video_path && !isTaskOwnedLocalOriginal(task)) return markDeliveryForReview(task);
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const unchanged = await tx.videoTask.updateMany({ where: snapshotGuard(task), data: { result_video_url: source } });
    if (!unchanged.count) return false;
    const result = await enqueueVideoDeliveryJob(task.id, { fromReconciliation: true, now, payload: { source: 'timed_reconciliation' } }, tx);
    if (!result.queued) await tx.videoTask.update({ where: { id: task.id }, data: { delivery_status: 'failed', delivery_error: VIDEO_WAITING_FOR_ORIGINAL } });
    return result.queued;
  }));
}

async function markDeliveryForReview(task: VideoTask) {
  const result = await prisma.videoTask.updateMany({ where: snapshotGuard(task),
    data: { delivery_status: 'failed', delivery_error: VIDEO_WAITING_FOR_ORIGINAL } });
  return result.count > 0;
}

type Spec = Pick<VideoTask, 'provider' | 'model' | 'generation_mode' | 'duration' | 'resolution' | 'ratio'>;

export function generationReviewThreshold(samplesMs: number[], configuredSeconds: number | null) {
  const times = samplesMs.filter(ms => ms > 0).sort((a, b) => a - b);
  if (times.length < 100) return (configuredSeconds ?? 172_800) * 1000;
  return Math.ceil(times[Math.ceil(times.length * 0.99) - 1] * 1.5);
}

async function generationHistory(spec: Spec, now: Date) {
  const history = await prisma.videoTask.findMany({
    where: { ...spec, local_status: 'succeeded', completed_at: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
    select: { created_at: true, completed_at: true }, orderBy: { completed_at: 'desc' }, take: 500,
  });
  return history.map(sample => sample.completed_at!.getTime() - sample.created_at.getTime());
}

async function reconcileMediaKitStatus(now: Date, shouldStop: () => boolean) {
  const policy = videoReconciliationPolicy();
  const setting = await prisma.platformSetting.upsert({ where: { key: mediaKitStatusKey },
    create: { key: mediaKitStatusKey, value_json: '{}' }, update: {} });
  const previous: { nextAt?: number; leaseUntil?: number } = JSON.parse(setting.value_json);
  if (Math.max(previous.nextAt ?? 0, previous.leaseUntil ?? 0) > now.getTime()) return;

  const claim = JSON.stringify({ leaseUntil: now.getTime() + 2 * mediaKitPollIntervalMs, token: randomUUID() });
  const leased = await prisma.platformSetting.updateMany({ where: { key: mediaKitStatusKey, value_json: setting.value_json },
    data: { value_json: claim } });
  if (!leased.count) return;

  try {
    const due = new Date(now.getTime() - mediaKitPollIntervalMs);
    const tasks = await prisma.videoTask.findMany({
      where: { ...hasActiveProviderTask, provider: VIDEO_TASK_PROVIDER_VOLCENGINE_MEDIAKIT, updated_at: { lte: due } },
      orderBy: [{ updated_at: 'asc' }, { id: 'asc' }],
      select: { id: true, updated_at: true, local_status: true, provider_task_id: true },
      take: policy.limit,
    });
    const deadline = Date.now() + 15_000;
    for (let i = 0; i < tasks.length && !shouldStop() && Date.now() < deadline; i += policy.concurrency) {
      const results = await Promise.allSettled(tasks.slice(i, i + policy.concurrency).map(async task => {
        await finalizeVideoTaskStatus(task.id, { cacheOnSuccess: false, generateThumbnail: false,
          providerSignal: AbortSignal.timeout(10_000) });
        // Rotate unchanged tasks so a pending response does not monopolize each round.
        await prisma.videoTask.updateMany({ where: task, data: { updated_at: now } });
      }));
      if (results.some(result => result.status === 'rejected')) console.warn('[video-mediakit-status] original checks deferred');
    }
  } finally {
    await prisma.platformSetting.updateMany({ where: { key: mediaKitStatusKey, value_json: claim },
      data: { value_json: JSON.stringify({ nextAt: now.getTime() + mediaKitPollIntervalMs }) } });
  }
}

export async function reconcileVideoDeliveryBatch(now = new Date(), shouldStop: () => boolean = () => false) {
  if (shouldStop()) return;
  await reconcileMediaKitStatus(now, shouldStop).catch(() => console.warn('[video-mediakit-status] scan deferred'));
  if (shouldStop()) return;
  const policy = videoReconciliationPolicy();
  const lease = await prisma.platformSetting.upsert({ where: { key: sweepKey }, create: { key: sweepKey, value_json: '{}' }, update: {} });
  const previous: { nextAt?: number; stalledSince?: number | null } = JSON.parse(lease.value_json);
  if ((previous.nextAt || 0) > now.getTime()) return;
  const runningSweep = { nextAt: now.getTime() + policy.intervalMs, token: randomUUID(),
    stalledSince: previous.stalledSince ?? now.getTime(), observedAt: now.getTime(), intervalMs: policy.intervalMs,
    deliveryTimeoutMs: policy.deliveryTimeoutMs };
  const claimed = JSON.stringify(runningSweep);
  const changed = await prisma.platformSetting.updateMany({ where: { key: sweepKey, value_json: lease.value_json }, data: { value_json: claimed } });
  if (!changed.count) return;
  const cutoff = new Date(now.getTime() - policy.deliveryTimeoutMs);
  const pending = await prisma.videoTask.findMany({
    where: { ...visible, local_status: 'succeeded', video_delivery_jobs: { none: busyJob },
      AND: [
        { OR: [{ completed_at: { lte: cutoff } }, { completed_at: null, updated_at: { lte: cutoff } }] },
        { OR: [{ delivery_status: null, public_video_url: null }, { delivery_status: { in: ['pending', 'running'] } },
          { delivery_status: 'failed', OR: [{ delivery_error: null }, { delivery_error: { not: VIDEO_WAITING_FOR_ORIGINAL } }] }] },
      ],
    },
    orderBy: [{ completed_at: 'asc' }, { updated_at: 'asc' }, { id: 'asc' }], take: policy.limit,
  });

  // Known running tasks use a separate clock and can only be refreshed by original provider ID.
  const capacity = policy.limit - pending.length;
  const running = capacity ? await prisma.videoTask.findMany({
    where: { ...hasActiveProviderTask, provider: { not: VIDEO_TASK_PROVIDER_VOLCENGINE_MEDIAKIT },
      created_at: { lte: new Date(now.getTime() - policy.intervalMs) }, updated_at: { lte: new Date(now.getTime() - policy.intervalMs) } },
    orderBy: [{ updated_at: 'asc' }, { id: 'asc' }], take: capacity,
  }) : [];
  const histories = new Map<string, Promise<number[]>>();
  const work = [...pending.map(task => () => reconcileDeliveryOriginal(task, now)),
    ...running.map(task => async () => {
      const { provider, model, generation_mode, duration, resolution, ratio } = task;
      const spec = { provider, model, generation_mode, duration, resolution, ratio };
      const key = JSON.stringify(spec);
      if (!histories.has(key)) histories.set(key, generationHistory(spec, now));
      const threshold = generationReviewThreshold(await histories.get(key)!, task.execution_expires_after);
      const overdue = now.getTime() - task.created_at.getTime() >= threshold;
      const result = overdue ? await finalizeVideoTaskStatus(task.id, { cacheOnSuccess: false, generateThumbnail: false,
        providerSignal: AbortSignal.timeout(30_000) }) : null;
      if (!result || result.task?.local_status === task.local_status) await prisma.videoTask.updateMany({
        where: { id: task.id, updated_at: task.updated_at, local_status: task.local_status }, data: { updated_at: now },
      });
      return result?.terminal ?? false;
    })];
  const deadline = Date.now() + Math.max(1, policy.intervalMs - 100_000);
  let visited = 0;
  let completed = 0;
  let deliveryProgress = 0;
  for (let index = 0; index < work.length; index += policy.concurrency) {
    if (shouldStop() || (index && Date.now() >= deadline)) break;
    const batch = work.slice(index, index + policy.concurrency);
    const results = await Promise.allSettled(batch.map(run => run()));
    visited += results.length;
    completed += results.filter(item => item.status === 'fulfilled' && item.value).length;
    deliveryProgress += results.filter((item, offset) => index + offset < pending.length && item.status === 'fulfilled' && item.value).length;
    if (results.some(item => item.status === 'rejected')) console.warn('[video-delivery-reconcile] original checks deferred', { index });
  }
  await prisma.platformSetting.updateMany({ where: { key: sweepKey, value_json: claimed }, data: {
    value_json: JSON.stringify({ ...runningSweep, stalledSince: !pending.length || deliveryProgress ? null : runningSweep.stalledSince }),
  } });
  return { visited, completed, due: pending.length };
}
