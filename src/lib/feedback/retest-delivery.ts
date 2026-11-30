import { feedbackPrisma as prisma } from './notification';
import { DeliveryError } from './delivery';
import { feedbackAuthorBinding, feedbackRetestNotificationId, FEEDBACK_RETEST_TYPE } from './lifecycle';
import { feedbackRoundKey, parseFeedbackRound, readFeedbackFlow, validFeedbackId } from './flow-state';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';

type RetestDelivery = FeishuNotificationDelivery & { version: 1; feedbackId: string; round: number };

function parse(raw: string | null): RetestDelivery | null {
  const m = readFeishuNotification<RetestDelivery>(raw);
  return m?.version === 1 && validFeedbackId(m.feedbackId) && Number.isSafeInteger(m.round) && m.round >= 1
    && m.uuid === feedbackRetestNotificationId(m.feedbackId, m.round) ? m : null;
}

export function processFeedbackRetestDeliveries(limit = 3) {
  return processFeishuNotifications({
    type: FEEDBACK_RETEST_TYPE, errorPrefix: 'feedback_retest', limit, parse,
    async recipient(job, meta) {
    const feedback = await prisma.feedback.findUnique({ where: { id: meta.feedbackId }, select: { user_id: true } });
    const roundRow = await prisma.platformSetting.findUnique({ where: { key: feedbackRoundKey(meta.feedbackId, meta.round) } });
    const round = roundRow && parseFeedbackRound(roundRow.value_json, meta.feedbackId, meta.round);
    const user = await prisma.user.findUnique({ where: { id: job.target_user_id! }, select: {
      id: true, status: true, expires_at: true, feishu_open_id: true, feishu_tenant_key: true,
    } });
    if (!user || feedback?.user_id !== job.target_user_id || !round || round.notificationId !== job.id
      || feedbackAuthorBinding(user) !== meta.identity) throw new DeliveryError('feedback_retest_recipient_changed', false, false);
    if (round.review) throw new DeliveryError('feedback_retest_already_reviewed', false, false);
    const { flow } = await readFeedbackFlow(prisma, meta.feedbackId);
    if (flow.currentRound !== meta.round) throw new DeliveryError('feedback_retest_superseded', false, false);
    return user;
    },
  });
}
