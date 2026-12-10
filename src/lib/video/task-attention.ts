import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { feedbackConfig, FEEDBACK_SITE, validFeedbackRecipient } from '@/lib/feedback/notification';
import { DeliveryError } from '@/lib/feedback/delivery';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';
import { enqueueVideoDeliveryJob } from './delivery-queue';

export const VIDEO_DELIVERY_ATTENTION_TYPE = 'video_delivery_exhausted_v1';
type ExhaustedDelivery = { id: string; task_id: string; attempts: number; max_attempts: number };
type AttentionDelivery = FeishuNotificationDelivery & { jobId: string; taskId: string; exhaustedAttempts: number; maxAttempts: number };
const alertId = (job: ExhaustedDelivery) => createHash('sha256').update(JSON.stringify([VIDEO_DELIVERY_ATTENTION_TYPE, job.id, job.attempts, job.max_attempts])).digest('hex').slice(0, 32);

export async function enqueueExhaustedVideoDeliveryAlerts(shouldStop: () => boolean = () => false) {
  const config = feedbackConfig();
  const recipient = config.recipientId ? await prisma.user.findUnique({ where: { id: config.recipientId } }) : null;
  if (!config.enabled || !validFeedbackRecipient(recipient, config)) return 0;
  const jobs = await prisma.$queryRaw<ExhaustedDelivery[]>(Prisma.sql`
    SELECT j.id, j.task_id, CAST(j.attempts AS REAL) AS attempts, CAST(j.max_attempts AS REAL) AS max_attempts FROM VideoDeliveryJob j
    WHERE j.status = 'failed' AND j.attempts >= j.max_attempts
      AND NOT EXISTS (SELECT 1 FROM Notification n WHERE n.type = ${VIDEO_DELIVERY_ATTENTION_TYPE}
        AND json_extract(n.metadata_json, '$.jobId') = j.id
        AND json_extract(n.metadata_json, '$.exhaustedAttempts') = j.attempts
        AND json_extract(n.metadata_json, '$.maxAttempts') = j.max_attempts)
    ORDER BY j.updated_at ASC LIMIT 20`);
  let queued = 0;
  for (const job of jobs) {
    if (shouldStop()) break;
    const id = alertId(job);
    const message = { msgType: 'interactive' as const, content: JSON.stringify({
      header: { title: { tag: 'plain_text', content: '视频交付需要处理' } },
      elements: [{ tag: 'div', text: { tag: 'plain_text', content: `任务 ${job.task_id}\n原视频已生成，交付已用完 ${job.attempts} 次尝试。请核对原任务并重新交付。` } },
        { tag: 'action', actions: [{ tag: 'button', type: 'primary', text: { tag: 'plain_text', content: '打开待处理列表' }, url: `${FEEDBACK_SITE}/admin/video-attention` }] }],
    }) };
    const metadata: AttentionDelivery = { jobId: job.id, taskId: job.task_id, exhaustedAttempts: job.attempts, maxAttempts: job.max_attempts,
      uuid: id, identity: config.identity, state: 'pending', attempts: 0, nextAttemptAt: Date.now(), firstSendAt: null,
      leaseToken: null, leaseUntil: null, receiptId: null, ambiguousSend: false, lastErrorCode: null, message };
    await prisma.notification.upsert({ where: { id }, update: {}, create: { id, type: VIDEO_DELIVERY_ATTENTION_TYPE,
      channel: 'feishu', status: 'pending', target_user_id: recipient!.id, title: '视频交付需要处理', metadata_json: JSON.stringify(metadata) } });
    queued++;
  }
  return queued;
}

export function processVideoDeliveryAttentionAlerts() {
  return processFeishuNotifications<AttentionDelivery>({ type: VIDEO_DELIVERY_ATTENTION_TYPE, errorPrefix: 'video_delivery_attention', limit: 3,
    parse: raw => readFeishuNotification<AttentionDelivery>(raw),
    async recipient(job, meta) {
      const config = feedbackConfig();
      const user = await prisma.user.findUnique({ where: { id: job.target_user_id } });
      if (!validFeedbackRecipient(user, config) || meta.identity !== config.identity) throw new DeliveryError('video_delivery_attention_recipient_changed', false, false);
      const delivery = await prisma.videoDeliveryJob.findUnique({ where: { id: meta.jobId } });
      if (!delivery || delivery.status !== 'failed' || delivery.attempts !== meta.exhaustedAttempts || delivery.max_attempts !== meta.maxAttempts) throw new DeliveryError('video_delivery_attention_resolved', false, false);
      return user!;
    },
  });
}

export async function retryExhaustedVideoDelivery(taskId: string, adminId: string, expectedAttempts: number, expectedMaxAttempts: number) {
  return prisma.$transaction(async tx => {
    const job = await tx.videoDeliveryJob.findUnique({ where: { task_id: taskId } });
    if (!job) return { queued: false };
    if (['pending', 'running'].includes(job.status)) return { queued: true, alreadyQueued: true };
    if (job.status !== 'failed' || job.attempts < job.max_attempts || job.attempts !== expectedAttempts || job.max_attempts !== expectedMaxAttempts) return { queued: false };
    const result = await enqueueVideoDeliveryJob(taskId, { force: true, payload: { source: 'admin_exhausted_delivery_retry' } }, tx);
    if (result.queued) await tx.operationLog.create({ data: { operator_id: adminId, action: 'video_delivery_requeued', target_type: 'video_task', target_id: taskId,
      detail: JSON.stringify({ jobId: job.id, previousAttempts: job.attempts, previousMaxAttempts: job.max_attempts }) } });
    return { queued: result.queued };
  });
}
