import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Notification, Prisma } from '@prisma/client';
import { CustomerApiError, MEMBER_API_APPROVAL } from '@/lib/customer-api/auth';
import { DeliveryError } from '@/lib/feedback/delivery';
import { FEEDBACK_SITE, feedbackConfig, feedbackPrisma, recipientIdentity, validFeedbackRecipient } from '@/lib/feedback/notification';
import { FEEDBACK_CARD_SOURCE } from '@/lib/feishu/feedback-relay';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';

const APPROVAL_CARD_TYPE = 'approval_request_feishu_v1';
type Delivery = FeishuNotificationDelivery & { version: 1; approvalId: string; nonce: string };
const recipientFields = {
  id: true, status: true, role: true, account_type: true, expires_at: true, feishu_open_id: true, feishu_tenant_key: true,
} as const;

function deliveryId(approvalId: string) {
  return createHash('sha256').update(`${APPROVAL_CARD_TYPE}:${approvalId}`).digest('hex').slice(0, 32);
}

function parse(raw: string | null): Delivery | null {
  const m = readFeishuNotification<Delivery>(raw);
  return m?.version === 1 && typeof m.approvalId === 'string' && m.approvalId.length <= 80 && /^[a-f0-9]{48}$/.test(m.nonce)
    && m.uuid === deliveryId(m.approvalId) ? m : null;
}

async function boundApprover(tx: Pick<Prisma.TransactionClient, 'user'>, userId: string, config: ReturnType<typeof feedbackConfig>) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: recipientFields });
  if (!user?.feishu_open_id || user.feishu_tenant_key !== config.tenant || user.role !== 'admin' || user.account_type !== 'internal'
    || user.status !== 'active' || (user.expires_at && user.expires_at <= new Date())) return null;
  const identity = recipientIdentity(user.id, user.feishu_open_id, config.appId, config.tenant);
  return { user, identity };
}

export async function queueMemberApiApproval(tx: Prisma.TransactionClient, approvalId: string, requester: { id: string; name: string }) {
  const config = feedbackConfig();
  if (!config.enabled || !config.recipientId || !config.appId || !config.appSecret || !config.tenant) return;
  const requesterId = requester.id;
  const primary = config.recipientId !== requesterId
    ? await boundApprover(tx, config.recipientId, config) : null;
  const delegate = config.recipientId === requesterId ? await tx.user.findFirst({
    where: { id: { notIn: [requesterId, config.recipientId] }, role: 'admin', account_type: 'internal', status: 'active',
      feishu_tenant_key: config.tenant, feishu_open_id: { notIn: [''] }, OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }] },
    orderBy: { id: 'asc' }, select: { id: true },
  }) : null;
  const target = delegate ? await boundApprover(tx, delegate.id, config) : primary && validFeedbackRecipient(primary.user, config) ? primary : null;
  if (!target) return;

  const id = deliveryId(approvalId);
  const nonce = randomBytes(24).toString('hex');
  const content = JSON.stringify({
    config: { wide_screen_mode: true },
    header: { title: { tag: 'plain_text', content: 'SD2 · API 使用权限申请' }, template: 'blue' },
    elements: [
      { tag: 'div', text: { tag: 'plain_text', content: `${requester.name.trim().slice(0, 80) || '站内成员'}申请开通 API。可先到站内查看原单和配置。` } },
      { tag: 'action', actions: [
        { tag: 'button', text: { tag: 'plain_text', content: '查看原申请' }, url: `${FEEDBACK_SITE}/approvals?api=pending&id=${encodeURIComponent(approvalId)}` },
        ...(['approve', 'reject'] as const).map(action => ({
          tag: 'button', type: action === 'approve' ? 'primary' : 'default',
          text: { tag: 'plain_text', content: action === 'approve' ? '通过' : '拒绝' },
          value: { source: FEEDBACK_CARD_SOURCE, action: `approval_${action}`, approvalId, nonce },
        })),
      ] },
    ],
  });
  const state: Delivery = { version: 1, approvalId, nonce, uuid: id, identity: target.identity,
    state: 'pending', attempts: 0, nextAttemptAt: 0, firstSendAt: null, leaseToken: null, leaseUntil: null,
    receiptId: null, ambiguousSend: false, lastErrorCode: null, message: { msgType: 'interactive', content } };
  await tx.notification.create({ data: { id, channel: 'feishu', type: APPROVAL_CARD_TYPE, target_user_id: target.user.id,
    actor_user_id: requesterId, approval_id: approvalId, title: 'API 使用权限申请', metadata_json: JSON.stringify(state) } });
}

async function verifyBinding(tx: Prisma.TransactionClient, job: Notification, meta: Delivery) {
  const config = feedbackConfig();
  const approval = await tx.approvalRecord.findUnique({ where: { id: meta.approvalId } });
  const binding = await boundApprover(tx, job.target_user_id, config);
  if (!config.enabled || !binding || binding.identity !== meta.identity
    || (binding.user.id === config.recipientId && !validFeedbackRecipient(binding.user, config))
    || job.approval_id !== meta.approvalId || approval?.type !== MEMBER_API_APPROVAL
    || job.actor_user_id !== approval.requester_user_id || approval.requester_user_id === binding.user.id) return null;
  return { approval, approver: binding.user };
}

export function processApprovalDeliveries(limit = 3) {
  return processFeishuNotifications({
    type: APPROVAL_CARD_TYPE, errorPrefix: 'approval_feishu', limit, parse,
    async recipient(job, meta) {
      const binding = await verifyBinding(feedbackPrisma, job, meta);
      if (!binding || binding.approval.status !== 'pending') throw new DeliveryError('approval_feishu_request_unavailable', false, false);
      return binding.approver;
    },
  });
}

export async function resolveFeishuApproval(tx: Prisma.TransactionClient, input: {
  approvalId: unknown; nonce: unknown; openId: unknown; messageId: unknown;
}) {
  const denied = () => new CustomerApiError('APPROVAL_CARD_FORBIDDEN', '此卡片无法处理，请在站内核对原申请。', 403);
  if (typeof input.approvalId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(input.approvalId)
    || typeof input.nonce !== 'string' || !/^[a-f0-9]{48}$/.test(input.nonce)
    || typeof input.messageId !== 'string' || !input.messageId || typeof input.openId !== 'string' || !input.openId) throw denied();
  const job = await tx.notification.findUnique({ where: { id: deliveryId(input.approvalId) } });
  const meta = parse(job?.metadata_json ?? null);
  if (!job || job.type !== APPROVAL_CARD_TYPE || job.channel !== 'feishu' || job.status !== 'sent' || meta?.state !== 'sent'
    || meta.approvalId !== input.approvalId || meta.receiptId !== input.messageId
    || !timingSafeEqual(Buffer.from(input.nonce, 'hex'), Buffer.from(meta.nonce, 'hex'))) throw denied();
  const binding = await verifyBinding(tx, job, meta);
  if (!binding || binding.approver.feishu_open_id !== input.openId) throw denied();
  return binding;
}
