import type { Prisma, VideoTask } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getVideoTaskStatusByClientRequestId } from '@/lib/provider/jimeng';
import { enqueueVideoDeliveryJob } from '@/lib/video/delivery-queue';
import { readRetry, writeRetry } from './store';

export const VIDEO_SUBMISSION_MAX_AGE_MS = 48 * 3600_000;
export const VIDEO_EMPTY_LOOKUP_RECHECK_MS = Number(process.env.VIDEO_EMPTY_LOOKUP_RECHECK_MS || 5000);
export function isUnknownVideoSubmission(task: Pick<VideoTask, 'local_status' | 'error_code'>) {
  return task.local_status === 'submission_unknown' || task.error_code === 'IP_SUBMISSION_UNCONFIRMED';
}

export async function releaseVideoSubmissionApprovals(tx: Prisma.TransactionClient, task: VideoTask) {
  const ownerId = task.user_id || task.owner_user_id!;
  if (task.idempotency_key) await (await import('@/lib/video/multiview-1080p-approval')).restoreMultiview1080pApproval(tx, ownerId, task.idempotency_key);
  const usages = await tx.approvalUsage.findMany({ where: { task_id: task.id, creation_intent_id: null }, select: { approval_id: true } });
  if (usages.length) {
    await tx.approvalUsage.deleteMany({ where: { task_id: task.id, creation_intent_id: null } });
    for (const usage of usages) await tx.approvalRecord.updateMany({ where: { id: usage.approval_id, used_count: { gt: 0 } }, data: { used_count: { decrement: 1 } } });
  }
}

// A recovered provider identity wins over a concurrent expiry/manual decision.
export async function resolveVideoSubmission(taskId: string, input: {
  providerTaskId?: string; reason: string; operatorId?: string; expectedUpdatedAt?: Date;
}) {
  const { settleTask } = await import('@/lib/video/task-finalizer');
  return prisma.$transaction(async tx => {
    const task = await tx.videoTask.findUnique({ where: { id: taskId } });
    if (!task || !isUnknownVideoSubmission(task) || task.provider_task_id
      || task.actual_cost !== null || task.refund_amount !== null
      || input.expectedUpdatedAt && task.updated_at.getTime() !== input.expectedUpdatedAt.getTime()) return false;
    const prior = await readRetry('video', taskId, tx);
    if (prior?.value.attempts.some(attempt => attempt.providerTaskId)) return false;
    if (prior) {
      const value = structuredClone(prior.value);
      value.state = input.providerTaskId ? 'active' : 'failed';
      value.stopped = true;
      const attempt = value.attempts.at(-1)!;
      attempt.state = input.providerTaskId ? 'accepted' : 'failed';
      if (input.providerTaskId) attempt.providerTaskId = input.providerTaskId;
      await writeRetry(tx, prior, value);
    }
    await tx.videoTask.update({ where: { id: taskId }, data: input.providerTaskId
      ? { provider_task_id: input.providerTaskId, local_status: 'submitted', error_code: null, error_message: null }
      : { local_status: 'failed', error_code: input.operatorId ? 'ADMIN_SUBMISSION_FAILED' : input.reason, error_message: '原提交已核对结束，预留点数已按原来源结算。', completed_at: new Date() } });
    if (!input.providerTaskId) await releaseVideoSubmissionApprovals(tx, task);
    if (!input.providerTaskId) await settleTask(taskId, task.user_id || task.owner_user_id!, task.frozen_cost || 0, 'failed', tx);
    if (input.operatorId) await tx.operationLog.create({ data: { operator_id: input.operatorId, action: 'video_submission_resolved',
      target_type: 'video_task', target_id: taskId, detail: JSON.stringify({ reason: input.reason,
        outcome: input.providerTaskId ? 'provider_identity_recovered' : 'failed', providerTaskId: input.providerTaskId || null }) } });
    await tx.platformSetting.upsert({ where: { key: `video-submission-resolution:v1:${taskId}` },
      create: { key: `video-submission-resolution:v1:${taskId}`, value_json: JSON.stringify({ reason: input.reason, operatorId: input.operatorId || null, at: new Date().toISOString(), providerTaskId: input.providerTaskId || null }) },
      update: {} });
    return true;
  });
}

export async function reconcileVideoSubmission(task: VideoTask) {
  if (!isUnknownVideoSubmission(task) || task.error_code === 'SAFE_RETRY_LATE_RESULT') return false;
  const retry = await readRetry('video', task.id);
  const last = retry?.value.attempts.at(-1);
  const startedAt = last ? Date.parse(last.startedAt) : task.created_at.getTime();
  if (task.provider_task_id) {
    await prisma.videoTask.updateMany({ where: { id: task.id, updated_at: task.updated_at }, data: { local_status: 'submitted', error_code: null } });
    return true;
  }
  let callback: { submission_callback_received?: boolean; provider_task_id?: string; id?: string } | null = null;
  try { callback = task.raw_status_response ? JSON.parse(task.raw_status_response) : null; }
  catch { /* Older diagnostic text does not establish a callback receipt. */ }
  const callbackId = callback?.provider_task_id || callback?.id;
  if (callbackId) {
    const { getProviderTaskStatus } = await import('@/lib/provider/video-task-status');
    const status = await getProviderTaskStatus({ ...task, provider_task_id: callbackId }, { signal: AbortSignal.timeout(30000) });
    if (status.client_request_id && status.client_request_id !== (last?.key || task.provider_client_request_id || task.id)) throw new Error('Callback original request mismatch');
    return resolveVideoSubmission(task.id, { providerTaskId: callbackId, reason: 'verified_provider_callback', expectedUpdatedAt: task.updated_at });
  }
  const expired = Date.now() - startedAt >= VIDEO_SUBMISSION_MAX_AGE_MS;
  // IP (Ark) has no lookup by original request; its tasks expire upstream after 48h, so a request with no task id and
  // no callback by then can never deliver a video.
  if (task.provider !== 'seedance') {
    if (!expired || callback?.submission_callback_received) return false;
    return resolveVideoSubmission(task.id, { reason: 'SUBMISSION_NEVER_ACKNOWLEDGED', expectedUpdatedAt: task.updated_at });
  }
  const key = last?.key || task.provider_client_request_id || task.id;
  let status;
  try { status = await getVideoTaskStatusByClientRequestId(key, AbortSignal.timeout(30000)); }
  catch { return false; }
  let lookup = status.submission_lookup;
  if (lookup === 'indeterminate' && status.empty_response && expired && !callback?.submission_callback_received) {
    // Confirm "no record" with a second query so one blank reply from a relay hiccup cannot close a task.
    await new Promise(resolve => setTimeout(resolve, VIDEO_EMPTY_LOOKUP_RECHECK_MS));
    try { status = await getVideoTaskStatusByClientRequestId(key, AbortSignal.timeout(30000)); }
    catch { return false; }
    lookup = status.submission_lookup === 'indeterminate' && status.empty_response ? 'not_found' : status.submission_lookup;
  }
  if (status.client_request_id && status.client_request_id !== key) throw new Error('Original provider request identity mismatch');
  if (lookup === 'failed' && !expired) return false;
  if (status.provider_task_id) {
    const recovered = await resolveVideoSubmission(task.id, { providerTaskId: status.provider_task_id, reason: 'original_request_lookup', expectedUpdatedAt: task.updated_at });
    if (recovered) {
      const result = await (await import('@/lib/video/task-finalizer')).finalizeVideoTaskStatus(task.id, { cacheOnSuccess: false, generateThumbnail: false });
      if (result.task?.local_status === 'succeeded') await enqueueVideoDeliveryJob(task.id, { payload: { source: 'submission_reconciliation' } });
    }
    return recovered;
  }
  if (!expired || callback?.submission_callback_received || !['not_found', 'failed'].includes(lookup)) return false;
  return resolveVideoSubmission(task.id, { reason: lookup === 'failed' ? 'SUBMISSION_LOOKUP_CONFIRMED_FAILED' : 'SUBMISSION_LOOKUP_CONFIRMED_NOT_FOUND', expectedUpdatedAt: task.updated_at });
}

export async function reconcileUnknownVideoSubmissions(shouldStop: () => boolean) {
  const rows = await prisma.videoTask.findMany({ where: { OR: [{ local_status: 'submission_unknown' },
    { error_code: 'IP_SUBMISSION_UNCONFIRMED', local_status: { notIn: ['succeeded', 'failed', 'cancelled'] } }] },
    orderBy: { updated_at: 'asc' }, take: 20 });
  for (const task of rows) {
    if (shouldStop()) break;
    try { await reconcileVideoSubmission(task); }
    catch { console.warn('[video-reconciliation] original receipt lookup or settlement deferred', { taskId: task.id }); }
    // Rotate unresolved rows so one outage cannot starve older requests.
    await prisma.videoTask.updateMany({ where: { id: task.id, updated_at: task.updated_at }, data: { updated_at: new Date() } });
  }
}
