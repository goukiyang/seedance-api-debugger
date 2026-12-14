import { Prisma, type ApiRequest } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isTaskHiddenFromRegularUsers, USER_VISIBLE_TASK_RETENTION_STATUSES } from '@/lib/tasks/retention';
import { CustomerApiError, recheckApiContext, type ApiContext, type ApiTx } from './auth';
import { apiOutputFile } from './output';
import { apiFolderAssignmentKey, resolveApiAssetFolders } from './asset-folders';
import { enqueueVideoDeliveryJob, isVideoDeliveryJobExhausted } from '@/lib/video/delivery-queue';
import { customerApiTaskUrl, customerApiUpscaleDownloadUrl } from './api-links';

// The original acceptance charge was recorded outside this database.
export const archivedApiVideoCharge = Prisma.sql`CASE WHEN t.local_status = 'succeeded'
  AND t.source_type = 'customer_api' AND t.source_request_id = r.request_id
  AND t.user_id = (SELECT user_id FROM ApiCustomer WHERE id = r.customer_id)
  AND t.actual_cost > 0 AND t.frozen_cost IS NULL AND t.credit_freeze_snapshot IS NULL
  AND json_type(CASE WHEN json_valid(t.source_metadata_json) THEN t.source_metadata_json END,
    '$.archived_api_test_receipt') = 'true'
  THEN t.actual_cost END`;

export async function readArchivedApiVideoCharges(receiptIds: string[]) {
  if (!receiptIds.length) return new Map<string, number>();
  const rows = await prisma.$queryRaw<Array<{ id: string; points: number | null }>>(Prisma.sql`
    SELECT r.id, ${archivedApiVideoCharge} AS points
    FROM ApiRequest r JOIN VideoTask t ON t.id = r.task_id
    WHERE r.id IN (${Prisma.join(receiptIds)})`);
  const charges = new Map<string, number>();
  for (const row of rows) if (row.points !== null) charges.set(row.id, row.points);
  return charges;
}

export async function ownApiTask(context: ApiContext, id: string) {
  const receipt = await prisma.apiRequest.findFirst({ where: { id, customer_id: context.customer.id } });
  if (!receipt) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  return receipt;
}

export function videoTaskGuidance(status: 'submitted' | 'running' | 'submission_unconfirmed' | 'succeeded' | 'failed' | 'cancelled',
  deliveryStatus: 'not_ready' | 'pending' | 'ready' | 'failed', deliveryRetryable: boolean, reviewRequired: boolean) {
  if (status === 'failed' || status === 'cancelled') return { phase: status, next_action: 'stop' } as const;
  if (deliveryStatus === 'ready') return { phase: 'ready', next_action: 'download' } as const;
  if (deliveryStatus === 'failed' && deliveryRetryable) return { phase: 'delivery_failed', next_action: 'recover_delivery' } as const;
  if (reviewRequired) return { phase: 'needs_review', next_action: 'stop' } as const;
  return { phase: status === 'succeeded' ? 'delivering' : 'generating', next_action: 'poll' } as const;
}

export async function projectApiTask(context: ApiContext, receipt: ApiRequest) {
  if (receipt.customer_id !== context.customer.id) throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  const task = await prisma.videoTask.findUnique({ where: { id: receipt.task_id },
    include: { video_delivery_jobs: { select: { status: true, attempts: true, max_attempts: true }, take: 1 } } });
  if (!task || task.user_id !== context.user.id || task.source_type !== 'customer_api'
    || (context.user.account_type === 'internal' && isTaskHiddenFromRegularUsers(task))) {
    throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
  }
  const settlement = await prisma.creditLedger.findFirst({ where: { related_task_id: task.id, user_id: context.user.id,
    type: { in: ['task_success_deduct', 'task_failed_refund'] } }, select: { type: true, amount: true } });
  const archivedCharge = !settlement && task.local_status === 'succeeded'
    ? (await readArchivedApiVideoCharges([receipt.id])).get(receipt.id) : undefined;
  const ready = task.local_status === 'succeeded' ? await apiOutputFile(task.id).catch(() => null) : null;
  const localStatus = task.local_status;
  const status = localStatus === 'cancelled' || localStatus === 'canceled' ? 'cancelled'
    : localStatus === 'succeeded' || localStatus === 'failed' ? localStatus
      : !task.provider_task_id ? 'submission_unconfirmed' : localStatus === 'running' ? 'running' : 'submitted';
  const submissionNeedsReview = status === 'submission_unconfirmed' &&
    (task.error_code === 'IP_SUBMISSION_UNCONFIRMED' || task.local_status === 'submission_unknown' || Date.now() - task.created_at.getTime() >= 5 * 60_000);
  const deliveryFailed = status === 'succeeded' && !ready &&
    isVideoDeliveryJobExhausted(task.video_delivery_jobs[0]);
  const missingPublishedOutput = status === 'succeeded' && !ready && task.video_delivery_jobs[0]?.status === 'succeeded';
  const deliveryStatus = ready ? 'ready' : deliveryFailed ? 'failed' : status === 'succeeded' ? 'pending' : 'not_ready';
  const deliveryRetryable = deliveryFailed && !receipt.delivery_recovery_used && Boolean(task.result_video_url);
  const reviewRequired = submissionNeedsReview || deliveryFailed || missingPublishedOutput;
  const guidance = videoTaskGuidance(status, deliveryStatus, deliveryRetryable, reviewRequired);
  const self = customerApiTaskUrl('video', receipt.id);
  const enhance = task.generation_mode === 'enhance_video';
  const content = !ready ? null : enhance ? customerApiUpscaleDownloadUrl(task.id) : `${self}/content`;
  const folderRef = { ownerId: context.user.id, product: 'video' as const, id: task.id };
  const folder = (await resolveApiAssetFolders([folderRef])).get(apiFolderAssignmentKey(folderRef));
  return { id: receipt.id, request_id: receipt.request_id, agent_id: receipt.agent_id, status,
    ...(enhance ? { task_id: task.id } : {}),
    ...(folder ? { folder_id: folder.id } : {}),
    ...guidance,
    delivery_status: deliveryStatus, delivery_retryable: deliveryRetryable,
    fee_status: settlement ? settlement.type === 'task_success_deduct' ? 'charged' : 'refunded' : archivedCharge !== undefined ? 'charged' : 'reserved',
    reserved_points: receipt.reserved_points,
    charged_points: settlement ? settlement.type === 'task_success_deduct' ? Math.abs(settlement.amount) : 0 : archivedCharge ?? null,
    ...(archivedCharge !== undefined ? { settlement_source: 'archived_test_receipt' } : {}),
    links: { self, content, recover_delivery: deliveryRetryable ? `${self}/recover-delivery` : null },
    content_url: content,
    content_bytes: ready?.bytes ?? null, content_sha256: ready?.sha256 ?? null,
    retry_after_seconds: guidance.next_action === 'poll' ? 10 : null,
    review_required: reviewRequired, resubmit_allowed: false,
    created_at: receipt.created_at.toISOString(), completed_at: task.completed_at?.toISOString() ?? null };
}

export async function recoverApiDelivery(context: ApiContext, receipt: ApiRequest) {
  const task = await projectApiTask(context, receipt);
  if (task.delivery_status === 'ready' || task.delivery_status === 'pending') return task;
  if (!task.delivery_retryable) throw new CustomerApiError('DELIVERY_RECOVERY_UNAVAILABLE', '保存需要管理员核对原任务。', 409);
  await queueApiDeliveryRecovery(receipt, tx => recheckApiContext(tx, context, 'content:read'), context.user.account_type === 'internal');
  return projectApiTask(context, { ...receipt, delivery_recovery_used: true });
}

export async function queueApiDeliveryRecovery(receipt: Pick<ApiRequest, 'id' | 'task_id' | 'customer_id'>, authorize: (tx: ApiTx) => Promise<unknown>, enforceMemberRetention = false) {
  return prisma.$transaction(async tx => {
    await authorize(tx);
    const claimed = await tx.apiRequest.updateMany({
      where: { id: receipt.id, customer_id: receipt.customer_id, delivery_recovery_used: false },
      data: { delivery_recovery_used: true },
    });
    if (!claimed.count) return false;
    const target = await tx.videoTask.findFirst({ where: { id: receipt.task_id, source_type: 'customer_api',
      local_status: 'succeeded', result_video_url: { not: null },
      ...(enforceMemberRetention ? { retention_status: { in: [...USER_VISIBLE_TASK_RETENTION_STATUSES] } } : {}) },
      select: { id: true, video_delivery_jobs: { select: { status: true, attempts: true, max_attempts: true }, take: 1 } } });
    if (!target || !isVideoDeliveryJobExhausted(target.video_delivery_jobs[0]))
      throw new CustomerApiError('DELIVERY_CHANGED', '原任务保存状态已变化，请重新查询。', 409);
    const queued = await enqueueVideoDeliveryJob(target.id, { force: true, payload: { source: 'customer_api_recovery' } }, tx);
    if (!queued.queued) throw new CustomerApiError('DELIVERY_CHANGED', '原任务保存状态已变化，请重新查询。', 409);
    return true;
  });
}
