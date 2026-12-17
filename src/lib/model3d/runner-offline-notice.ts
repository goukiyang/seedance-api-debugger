import { createHash } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { DeliveryError } from '@/lib/feedback/delivery';
import { feedbackConfig, validFeedbackRecipient } from '@/lib/feedback/notification';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';
import { model3dRunnerContact } from './settings';

const type = 'model3d_runner_offline_v1';
const title = '3D 接单机离线超过 30 分钟';

async function offlineEpisode() {
  const contact = await model3dRunnerContact();
  if (!contact || !(Date.now() - Date.parse(contact.at) > 30 * 60_000)) return null;
  const id = createHash('sha256').update(JSON.stringify([type, contact.runnerId, contact.at])).digest('hex').slice(0, 32);
  return { ...contact, id };
}

export async function processModel3DRunnerOfflineNotice() {
  const config = feedbackConfig();
  const offline = config.enabled ? await offlineEpisode() : null;
  if (offline && config.recipientId) {
    const recipient = await prisma.user.findUnique({ where: { id: config.recipientId } });
    if (recipient && validFeedbackRecipient(recipient, config)) {
      const lastSeen = new Date(offline.at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
      const message = { msgType: 'interactive' as const, content: JSON.stringify({
        header: { title: { tag: 'plain_text', content: title } },
        elements: [{ tag: 'div', text: { tag: 'plain_text', content: `执行器 ${offline.runnerId} 最后联系于 ${lastSeen}。` } }],
      }) };
      const metadata: FeishuNotificationDelivery = {
        uuid: offline.id, identity: config.identity, state: 'pending', attempts: 0, nextAttemptAt: Date.now(),
        firstSendAt: null, leaseToken: null, leaseUntil: null, receiptId: null, ambiguousSend: false, lastErrorCode: null, message,
      };
      await prisma.notification.upsert({ where: { id: offline.id }, update: {}, create: {
        id: offline.id, target_user_id: recipient.id, type, channel: 'feishu', status: 'pending', title,
        metadata_json: JSON.stringify(metadata),
      } });
    }
  }
  return processFeishuNotifications({
    type, errorPrefix: 'model3d_runner_offline', limit: 1, parse: readFeishuNotification,
    async recipient(job, meta) {
      const current = feedbackConfig();
      const user = await prisma.user.findUnique({ where: { id: job.target_user_id } });
      if (!user || !validFeedbackRecipient(user, current) || current.identity !== meta.identity) {
        throw new DeliveryError('model3d_runner_offline_recipient_changed', false, false);
      }
      if ((await offlineEpisode())?.id !== job.id) {
        throw new DeliveryError('model3d_runner_offline_resolved', false, false);
      }
      return user;
    },
  });
}
