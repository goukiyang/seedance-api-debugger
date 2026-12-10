import { createHash } from 'node:crypto';
import type { Prisma, VideoTask } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { feedbackConfig, FEEDBACK_SITE, recipientIdentity } from '@/lib/feedback/notification';
import { DeliveryError } from '@/lib/feedback/delivery';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';

export const VIDEO_REFUND_NOTICE_TYPE = 'video_refund_notice_v1';
type RefundNotice = FeishuNotificationDelivery & { taskId: string; amount: number };

const reasonText = (code: string | null) => {
  if (code === 'ADMIN_SUBMISSION_FAILED') return '管理员核对后判定这单没有生成';
  if (code === 'SUBMISSION_LOOKUP_CONFIRMED_NOT_FOUND') return '48 小时内服务商那边查无此单';
  if (code === 'RESULT_FILE_UNAVAILABLE') return '视频文件在服务商那边已过期，没能取回';
  if (code === 'SUBMISSION_NEVER_ACKNOWLEDGED') return '服务商 48 小时内没有接收这单';
  if (code === 'SUBMISSION_LOOKUP_CONFIRMED_FAILED') return '服务商确认这单生成失败';
  if (code === 'PROVIDER_CREATE_REJECTED' || code?.startsWith('PROVIDER_REJECT')) return '服务商没有接这单';
  return '视频生成失败';
};

// Runs inside the refund transaction: one refund, one notice (id is derived from the task).
export async function recordVideoRefundNotice(tx: Prisma.TransactionClient, task: VideoTask, userId: string, amount: number, balanceAfter: number) {
  if (!(amount > 0)) return;
  const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, status: true, feishu_open_id: true, feishu_tenant_key: true } });
  if (!user) return;
  const config = feedbackConfig();
  const identity = config.enabled && config.appId && config.appSecret && config.tenant && user.status === 'active'
    && user.feishu_tenant_key === config.tenant && /^ou_[A-Za-z0-9_-]{1,180}$/.test(user.feishu_open_id || '')
    ? recipientIdentity(user.id, user.feishu_open_id!, config.appId, config.tenant) : null;
  const id = createHash('sha256').update(JSON.stringify([VIDEO_REFUND_NOTICE_TYPE, task.id])).digest('hex').slice(0, 32);
  const when = new Date(task.created_at.getTime() + 8 * 3600_000).toISOString().slice(5, 16).replace('T', ' ');
  const spec = [task.model, task.duration ? `${task.duration} 秒` : '', task.resolution || ''].filter(Boolean).join(' · ');
  const prompt = task.prompt.replace(/\s+/g, ' ').trim();
  const lines = [`任务：${when} ${spec}`, prompt ? `内容：${prompt.length > 24 ? `${prompt.slice(0, 24)}…` : prompt}` : '',
    `原因：${reasonText(task.error_code)}`, `已退回 ${amount} 点，当前余额 ${balanceAfter} 点`].filter(Boolean).join('\n');
  const title = `视频未生成，已退回 ${amount} 点`;
  const message = { msgType: 'interactive' as const, content: JSON.stringify({
    header: { title: { tag: 'plain_text', content: title } },
    elements: [{ tag: 'div', text: { tag: 'plain_text', content: lines } },
      { tag: 'action', actions: [{ tag: 'button', type: 'primary', text: { tag: 'plain_text', content: '查看原任务' }, url: `${FEEDBACK_SITE}/tasks/${encodeURIComponent(task.id)}` }] }],
  }) };
  const metadata: RefundNotice | { taskId: string; amount: number } = identity
    ? { taskId: task.id, amount, uuid: id, identity, state: 'pending', attempts: 0, nextAttemptAt: Date.now(), firstSendAt: null,
      leaseToken: null, leaseUntil: null, receiptId: null, ambiguousSend: false, lastErrorCode: null, message }
    : { taskId: task.id, amount };
  await tx.notification.upsert({ where: { id }, update: {}, create: { id, type: VIDEO_REFUND_NOTICE_TYPE,
    channel: identity ? 'feishu' : 'in_app', status: identity ? 'pending' : 'sent', target_user_id: user.id,
    title, body: lines, metadata_json: JSON.stringify(metadata), ...(identity ? {} : { sent_at: new Date() }) } });
}

export function processVideoRefundNotices() {
  return processFeishuNotifications<RefundNotice>({ type: VIDEO_REFUND_NOTICE_TYPE, errorPrefix: 'video_refund_notice', limit: 5,
    parse: raw => readFeishuNotification<RefundNotice>(raw),
    async recipient(job, meta) {
      const config = feedbackConfig();
      const user = await prisma.user.findUnique({ where: { id: job.target_user_id } });
      if (!user || user.status !== 'active' || !user.feishu_open_id || user.feishu_tenant_key !== config.tenant
        || recipientIdentity(user.id, user.feishu_open_id, config.appId, config.tenant) !== meta.identity) throw new DeliveryError('video_refund_notice_recipient_changed', false, false);
      return user;
    },
  });
}
