import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { feedbackConfig, feedbackPrisma, recipientIdentity } from '@/lib/feedback/notification';
import { FEEDBACK_CARD_SOURCE } from '@/lib/feishu/feedback-relay';
import { DeliveryError, feedbackTenantToken } from '@/lib/feedback/delivery';
import { processFeishuNotifications, readFeishuNotification, type FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { API_PRODUCTS, API_PRODUCT_LABELS, MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL, MEMBER_SOUND_API_APPROVAL, memberApiApproval } from './auth';
import { isInternalApiAccount } from './account-eligibility';
import {
  applyMemberDirectoryObservation, confirmMemberApiRenewal, DIRECTORY_RECHECK_MS, MemberApiRenewalError,
  projectMemberApiRenewal, readMemberApiRenewal, RENEWAL_NOTICE_MS,
} from './member-api-renewal';

const TYPE = 'member_api_renewal_feishu_v1';
export const MEMBER_API_RENEWAL_CARD_ACTION = 'member_api_renew';
type Card = FeishuNotificationDelivery & { dueAt: number; nonce: string };
type RenewalDb = Pick<Prisma.TransactionClient, 'user' | 'apiCustomer' | 'approvalRecord'>;
type Identity = { user_id?: string; open_id?: string };

export function memberApiRenewalAudience(userId: string) {
  const mode = process.env.MEMBER_API_RENEWAL_MODE;
  return mode === 'all' || mode === 'pilot' && Boolean(userId) && userId === process.env.MEMBER_API_RENEWAL_PILOT_USER_ID;
}

async function readBoundMember(db: RenewalDb, userId: string) {
  const config = feedbackConfig();
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || !isInternalApiAccount(user) || user.status !== 'active'
    || user.expires_at && user.expires_at.getTime() <= Date.now()
    || !config.appId || !config.tenant || user.feishu_tenant_key !== config.tenant || !user.feishu_open_id) return null;
  const customer = await db.apiCustomer.findUnique({ where: { user_id: userId }, select: { read_enabled: true } });
  if (!customer?.read_enabled) return null;
  return { user, openId: user.feishu_open_id, identity: recipientIdentity(user.id, user.feishu_open_id, config.appId, config.tenant) };
}

async function approvedProducts(tx: Prisma.TransactionClient, member: NonNullable<Awaited<ReturnType<typeof readBoundMember>>>) {
  const approvals = await Promise.all(API_PRODUCTS.map(product => memberApiApproval(tx, member.user.id, product)));
  return API_PRODUCTS.filter((product, i) => approvals[i]?.status === 'approved' && approvals[i]?.effect_status === 'applied'
    && (product !== 'image' || canUseCompanyTemplates(member.user)));
}

const formatDeadline = (value: number) => new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', dateStyle: 'medium', timeStyle: 'short',
}).format(value);

function cardId(userId: string, dueAt: number) {
  return createHash('sha256').update(JSON.stringify([TYPE, userId, dueAt])).digest('hex').slice(0, 32);
}

function parseCard(raw: string | null) {
  const card = readFeishuNotification<Card>(raw);
  return card && Number.isSafeInteger(card.dueAt) && /^[a-f0-9]{48}$/.test(card.nonce) ? card : null;
}

export async function memberApiRenewalAdminStatus(db: Pick<Prisma.TransactionClient, 'notification' | 'platformSetting'>, userId: string) {
  const current = await readMemberApiRenewal(db, userId);
  if (!current) return null;
  const renewal = projectMemberApiRenewal(current)!;
  const job = await db.notification.findUnique({ where: { id: cardId(userId, current.state.dueAt) }, select: { status: true } });
  return { dueAt: renewal.dueAt, status: renewal.status, notice: job?.status ?? null };
}

async function queueCard(tx: Prisma.TransactionClient, member: NonNullable<Awaited<ReturnType<typeof readBoundMember>>>, now: number) {
  const { user } = member;
  const current = await readMemberApiRenewal(tx, user.id);
  if (!current || current.state.offboardedAt !== null || current.state.binding !== member.identity
    || current.state.directory !== 'active' || now - current.state.checkedAt >= DIRECTORY_RECHECK_MS
    || current.state.dueAt <= now || current.state.dueAt - now > RENEWAL_NOTICE_MS) return;
  const products = await approvedProducts(tx, member);
  if (products.length === 0) return;
  const { dueAt } = current.state;
  const id = cardId(user.id, dueAt);
  const nonce = randomBytes(24).toString('hex');
  const content = JSON.stringify({
    header: { title: { tag: 'plain_text', content: 'SD2 · API 使用权限续约' } },
    elements: [
      { tag: 'div', text: { tag: 'plain_text',
        content: products.map(product => API_PRODUCT_LABELS[product] + ' API').join('、') + '将在 ' + formatDeadline(dueAt) + ' 到期。' } },
      { tag: 'action', actions: [{ tag: 'button', type: 'primary', text: { tag: 'plain_text', content: '确认续约' },
        value: { source: FEEDBACK_CARD_SOURCE, action: MEMBER_API_RENEWAL_CARD_ACTION, renewalId: id, nonce } }] },
    ],
  });
  const meta: Card = {
    uuid: id, identity: member.identity, dueAt, nonce, state: 'pending', attempts: 0,
    nextAttemptAt: now, firstSendAt: null, leaseToken: null, leaseUntil: null, receiptId: null,
    ambiguousSend: false, lastErrorCode: null, message: { msgType: 'interactive', content },
  };
  await tx.notification.upsert({
    where: { id }, update: {}, create: {
      id, type: TYPE, channel: 'feishu', status: 'pending', target_user_id: user.id,
      title: 'API 使用权限续约', metadata_json: JSON.stringify(meta),
    },
  });
}

async function readDirectoryStatus(openId: string, token: string) {
  try {
    const response = await fetch('https://open.feishu.cn/open-apis/contact/v3/users/' + encodeURIComponent(openId)
      + '?user_id_type=open_id', { headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
      cache: 'no-store', signal: AbortSignal.timeout(3000) });
    const result = await response.json();
    const user = result?.data?.user;
    const status = user?.status;
    if (!response.ok || result?.code !== 0 || user?.open_id !== openId || typeof status?.is_resigned !== 'boolean') return 'unknown';
    if (status.is_resigned === true || status.is_exited === true) return 'departed';
    return status.is_activated === true && status.is_frozen === false && status.is_unjoin === false ? 'active' : 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function processMemberApiRenewalDeliveries() {
  const config = feedbackConfig();
  const mode = process.env.MEMBER_API_RENEWAL_MODE;
  const pilot = process.env.MEMBER_API_RENEWAL_PILOT_USER_ID;
  if (!config.enabled || !config.appId || !config.appSecret || !config.tenant
    || mode !== 'all' && (mode !== 'pilot' || !pilot)) return { enabled: false };

  const users = await feedbackPrisma.user.findMany({
    where: { ...(mode === 'pilot' ? { id: pilot! } : {}), account_type: 'internal', status: 'active',
      approval_requests: { some: { type: { in: [MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL, MEMBER_SOUND_API_APPROVAL] }, status: 'approved', effect_status: 'applied' } } },
    select: { id: true },
  });
  let token: string | undefined;
  let unavailable = 0;
  for (const { id } of users) {
    const member = await readBoundMember(feedbackPrisma, id);
    if (!member) { unavailable++; continue; }
    const before = await readMemberApiRenewal(feedbackPrisma, id);
    const now = Date.now();
    if (before?.state.offboardedAt != null) continue;
    if (!before || now - before.state.checkedAt >= DIRECTORY_RECHECK_MS) {
      token ??= await feedbackTenantToken();
      const status = await readDirectoryStatus(member.openId, token);
      if (status === 'unknown') unavailable++;
      await feedbackPrisma.$transaction(async tx => {
        const latest = await readBoundMember(tx, id);
        if (!latest || latest.identity !== member.identity || (await approvedProducts(tx, latest)).length === 0) return;
        await applyMemberDirectoryObservation(tx, {
          userId: id, binding: member.identity, observation: status, observedAt: now, source: 'directory', enroll: true,
        });
        // The monthly snapshot and its initial delivery are committed together when a notice is due.
        await queueCard(tx, latest, Date.now());
      });
    } else await feedbackPrisma.$transaction(tx => queueCard(tx, member, now));
  }
  const deliveries = await processFeishuNotifications({
    type: TYPE, errorPrefix: 'member_api_renewal', limit: 4, parse: parseCard,
    recipient: async (job, meta) => {
      const userId = job.target_user_id!;
      if (!memberApiRenewalAudience(userId)) throw new DeliveryError('member_api_renewal_recipient_paused', false, false);
      const [member, current] = await Promise.all([
        readBoundMember(feedbackPrisma, userId), readMemberApiRenewal(feedbackPrisma, userId),
      ]);
      if (!member || member.identity !== meta.identity || !current || current.state.binding !== member.identity
        || current.state.offboardedAt !== null || current.state.dueAt !== meta.dueAt || meta.dueAt <= Date.now()) {
        throw new DeliveryError('member_api_renewal_recipient_changed', false, false);
      }
      return { feishu_open_id: member.openId };
    },
  });
  return { ...deliveries, unavailable };
}

const denied = () => new MemberApiRenewalError('MEMBER_API_RENEWAL_DENIED', '无法确认这张卡片对应的账号，请到个人页核对。');
export async function confirmMemberApiOnSite(tx: Prisma.TransactionClient, userId: string, dueAt: number) {
  const member = await readBoundMember(tx, userId);
  if (!member || (await approvedProducts(tx, member)).length === 0) throw denied();
  return confirmMemberApiRenewal(tx, { userId, dueAt, source: 'web', binding: member.identity });
}

export async function confirmMemberApiFromCard(tx: Prisma.TransactionClient, input: {
  renewalId: unknown; nonce: unknown; openId: unknown; messageId: unknown;
}) {
  if (typeof input.renewalId !== 'string' || !/^[a-f0-9]{32}$/.test(input.renewalId)
    || typeof input.nonce !== 'string' || !/^[a-f0-9]{48}$/.test(input.nonce)
    || typeof input.messageId !== 'string' || !input.messageId || typeof input.openId !== 'string' || !input.openId) throw denied();
  const job = await tx.notification.findUnique({ where: { id: input.renewalId } });
  const meta = parseCard(job?.metadata_json ?? null);
  const userId = job?.target_user_id;
  if (!job || job.type !== TYPE || job.channel !== 'feishu' || job.status !== 'sent' || !userId
    || !meta || meta.state !== 'sent' || meta.uuid !== cardId(userId, meta.dueAt) || meta.uuid !== job.id
    || meta.receiptId !== input.messageId || !timingSafeEqual(Buffer.from(input.nonce, 'hex'), Buffer.from(meta.nonce, 'hex'))) throw denied();
  const member = await readBoundMember(tx, userId);
  if (!member || member.openId !== input.openId || member.identity !== meta.identity || (await approvedProducts(tx, member)).length === 0) throw denied();
  const dueAt = await confirmMemberApiRenewal(tx, { userId, dueAt: meta.dueAt, source: 'feishu', binding: member.identity });
  return formatDeadline(dueAt);
}

export async function recordMemberApiDeparture(tx: Prisma.TransactionClient, user: Identity, eventId: string) {
  const config = feedbackConfig();
  if (!user.open_id && !user.user_id) return;
  const matched = await tx.user.findMany({ where: { account_type: 'internal', feishu_tenant_key: config.tenant,
    ...(user.open_id ? { feishu_open_id: user.open_id } : { feishu_user_id: user.user_id }),
  }, select: { id: true, feishu_open_id: true, feishu_user_id: true }, take: 2 });
  if (matched.length !== 1 || !matched[0].feishu_open_id
    || user.user_id && matched[0].feishu_user_id && matched[0].feishu_user_id !== user.user_id) return;
  const target = matched[0];
  const existing = await readMemberApiRenewal(tx, target.id);
  const enroll = memberApiRenewalAudience(target.id) && Boolean(await tx.approvalRecord.findFirst({
    where: { requester_user_id: target.id, type: { in: [MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL, MEMBER_SOUND_API_APPROVAL] }, status: 'approved', effect_status: 'applied' }, select: { id: true },
  }));
  if (!existing && !enroll) return;
  const binding = recipientIdentity(target.id, target.feishu_open_id!, config.appId, config.tenant);
  await applyMemberDirectoryObservation(tx, {
    userId: target.id, binding, observation: 'departed', observedAt: Date.now(), source: 'event:' + eventId, enroll,
  });
}
