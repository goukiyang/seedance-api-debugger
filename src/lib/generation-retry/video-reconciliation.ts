import type { Prisma, VideoTask } from '@prisma/client';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { isSeedanceArkModel } from '@/lib/provider/seedance-models';
import { getVideoTaskStatusByClientRequestId } from '@/lib/provider/jimeng';
import { enqueueVideoDeliveryJob } from '@/lib/video/delivery-queue';
import { VIDEO_SUBMISSION_ENDED, VIDEO_SUBMISSION_NEEDS_REVIEW, videoReconciliationPolicy } from '@/lib/video/reconciliation-policy';
import { readRetry, writeRetry } from './store';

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
  providerTaskId?: string; providerConfirmedNotAccepted?: boolean; reason: string; operatorId?: string; expectedUpdatedAt?: Date;
}) {
  if (!input.providerTaskId && (!input.providerConfirmedNotAccepted || !input.operatorId)) return false;
  const { settleTask } = await import('@/lib/video/task-finalizer');
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const task = await tx.videoTask.findUnique({ where: { id: taskId } });
    if (!task || !isUnknownVideoSubmission(task) || task.provider_task_id
      || task.actual_cost !== null || task.refund_amount !== null
      || input.expectedUpdatedAt && task.updated_at.getTime() !== input.expectedUpdatedAt.getTime()) return false;
    if (input.providerTaskId && await tx.videoTask.findFirst({ where: { provider: task.provider,
      id: { not: task.id }, provider_task_id: input.providerTaskId }, select: { id: true } })) return false;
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
      : { local_status: 'failed', error_code: VIDEO_SUBMISSION_ENDED, error_message: '原提交已核对结束，预留点数已按原来源结算。', completed_at: new Date() } });
    if (!input.providerTaskId) await releaseVideoSubmissionApprovals(tx, task);
    if (!input.providerTaskId) await settleTask(taskId, task.user_id || task.owner_user_id!, task.frozen_cost || 0, 'failed', tx);
    if (input.operatorId) await tx.operationLog.create({ data: { operator_id: input.operatorId, action: 'video_submission_resolved',
      target_type: 'video_task', target_id: taskId, detail: JSON.stringify({ reason: input.reason,
        outcome: input.providerTaskId ? 'provider_identity_recovered' : 'failed', providerTaskId: input.providerTaskId || null }) } });
    await tx.platformSetting.upsert({ where: { key: `video-submission-resolution:v1:${taskId}` },
      create: { key: `video-submission-resolution:v1:${taskId}`, value_json: JSON.stringify({ reason: input.reason, operatorId: input.operatorId || null, at: new Date().toISOString(), providerTaskId: input.providerTaskId || null }) },
      update: {} });
    return true;
  }));
}

export async function reconcileVideoSubmission(task: VideoTask, now = new Date()) {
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
  const key = last?.key || task.provider_client_request_id || task.id;
  const elapsed = now.getTime() - startedAt;
  const policy = videoReconciliationPolicy();
  let waitingReason = '服务商暂无可确认的原提交回执';
  try {
    const signal = AbortSignal.timeout(30_000);
    const status = callbackId
      ? await (await import('@/lib/provider/video-task-status')).getProviderTaskStatus({ ...task, provider_task_id: callbackId }, { signal })
      : task.provider === 'seedance' && !isSeedanceArkModel(task.model) ? await getVideoTaskStatusByClientRequestId(key, signal) : null;
    if (!status) waitingReason = '该线路无法按原请求号查单，尚未收到服务商回执';
    else if (status.client_request_id && status.client_request_id !== key) waitingReason = '服务商回执与原请求号不匹配';
    else if (callbackId && status.provider_task_id !== callbackId && status.client_request_id !== key) {
      waitingReason = '已收到回调，服务商尚未返回可核实的原号';
    } else if (status.provider_task_id || callbackId) {
      const recovered = await resolveVideoSubmission(task.id, {
        providerTaskId: status.provider_task_id || callbackId,
        reason: callbackId ? 'verified_provider_callback' : 'original_request_lookup',
        expectedUpdatedAt: task.updated_at,
      });
      if (recovered) {
        const result = await (await import('@/lib/video/task-finalizer')).finalizeVideoTaskStatus(task.id, { cacheOnSuccess: false, generateThumbnail: false });
        if (result.task?.local_status === 'succeeded') await enqueueVideoDeliveryJob(task.id, { payload: { source: 'submission_reconciliation' } });
      }
      return recovered;
    }
  } catch {
    waitingReason = '服务商查单暂不可用，尚未确认是否受理';
  }
  if (elapsed < policy.submissionTimeoutMs || task.error_code === VIDEO_SUBMISSION_NEEDS_REVIEW) return false;
  // Time and an empty lookup cannot authorize either closing or resending an original request.
  const escalated = elapsed >= policy.submissionEscalationMs;
  await prisma.videoTask.updateMany({
    where: { id: task.id, local_status: task.local_status, provider_task_id: null, updated_at: task.updated_at },
    data: { ...(escalated ? { local_status: 'submission_unknown', error_code: VIDEO_SUBMISSION_NEEDS_REVIEW } : {}),
      error_message: waitingReason },
  });
  return false;
}

export async function reconcileUnknownVideoSubmissions(shouldStop: () => boolean) {
  if (shouldStop()) return;
  const due = new Date(Date.now() - videoReconciliationPolicy().intervalMs);
  const rows = await prisma.videoTask.findMany({ where: { updated_at: { lte: due }, OR: [{ local_status: 'submission_unknown',
    OR: [{ error_code: null }, { error_code: { notIn: [VIDEO_SUBMISSION_NEEDS_REVIEW, 'SAFE_RETRY_LATE_RESULT'] } }] },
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
