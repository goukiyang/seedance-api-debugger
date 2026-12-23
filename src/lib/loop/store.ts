import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { feedbackConfig, feedbackPrisma as db, validFeedbackRecipient } from '@/lib/feedback/notification';
import { FeedbackFlowError } from '@/lib/feedback/flow-state';
import type { FeishuNotificationDelivery } from '@/lib/feishu/notification-delivery';

export type Tx = Prisma.TransactionClient;
export type Reply = { option: string | null; text: string; circles: never[]; time: string };
export type LoopRequest = {
  id: string; project: string; kind: 'decision' | 'hands' | 'fyi'; title: string; body: string;
  options: { id: string; label: string }[]; recommended?: string;
  feedbackRun?: { id: string; run: string }; images: string[]; video?: { durationMs: number; fps: number }; reply?: Reply;
};
export const CARD = 'loop_card_v1', VIDEO = 'loop_video_v1', REQUEST = 'loop_request_v1';
export const HEARTBEAT = 'loop_heartbeat_v1';
export const ACTION = 'loop_reply';
export const done = {id: 'done', label: '好了'};
export const uid = () => randomUUID().replaceAll('-', '');
export const key = (name: string) => createHash('sha256').update('sd2-loop:' + name).digest('hex').slice(0, 32);
export type Job = FeishuNotificationDelivery & {
  requestId: string; nonce: string; purpose: 'initial' | 'remind' | 'video' | 'recovery' | 'digest';
  prepared?: boolean;
};

export async function owner(tx: Tx) {
  const config = feedbackConfig();
  const user = await tx.user.findUnique({
    where: {id: config.recipientId},
    select: {id:true, status:true, role:true, account_type:true, expires_at:true, feishu_open_id:true, feishu_tenant_key:true},
  });
  if (!user || !validFeedbackRecipient(user, config) || user.account_type !== 'internal')
    throw new FeedbackFlowError('循环收件人绑定不可用', 403);
  return user;
}

export function loopScope() {
  return {channel: 'loop', target_user_id: feedbackConfig().recipientId};
}

export async function loadRequest(tx: Tx, id: string): Promise<LoopRequest> {
  const row = await tx.notification.findFirst({where: {...loopScope(), type: REQUEST, id}});
  if (!row?.metadata_json) throw new FeedbackFlowError('请求不存在', 404);
  return JSON.parse(row.metadata_json);
}

export async function enqueue(tx: Tx, req: LoopRequest, purpose: Job['purpose']) {
  const config = feedbackConfig();
  const meta: Job = {
    requestId: req.id, purpose, nonce: randomBytes(24).toString('hex'), uuid: key(req.id + ':' + purpose),
    identity: config.identity, state: 'pending', attempts: 0, nextAttemptAt: 0, firstSendAt: null,
    leaseToken: null, leaseUntil: null, receiptId: null, ambiguousSend: false, lastErrorCode: null,
    message: {msgType: purpose === 'video' ? 'media' : 'interactive', content: '{}'},
  };
  await tx.notification.create({data: {
    id: meta.uuid, target_user_id: config.recipientId, title: req.title, type: purpose === 'video' ? VIDEO : CARD,
    channel: 'feishu', metadata_json: JSON.stringify(meta),
  }});
}

export async function saveRequest(tx: Tx, req: LoopRequest, purpose: Job['purpose'] = 'initial') {
  const digest = req.kind === 'fyi' && purpose === 'initial';
  await tx.notification.create({data: {
    ...loopScope(), type: REQUEST, id: req.id, title: req.title, metadata_json: JSON.stringify(req),
    status: digest ? 'digest' : req.kind === 'decision' ? 'awaiting' : 'stored',
  }});
  if (!digest) await enqueue(tx, req, purpose);
  if (req.video && !digest) await enqueue(tx, req, 'video');
}

async function replyToLoop(tx: Tx, id: string, option: string | null, text: string) {
  const req = await loadRequest(tx, id);
  if (req.reply) return req.reply;
  if ((option !== null && !req.options.some(item => item.id === option)) || (!option && !text.trim()) || text.length > 4000)
    throw new FeedbackFlowError('请选择选项或写下回复', 400);
  const now = new Date();
  req.reply = {option, text, circles: [], time: now.toISOString()};
  const saved = await tx.notification.updateMany({where: {...loopScope(), id, type: REQUEST, read_at: null},
    data: {read_at: now, status: 'answered', metadata_json: JSON.stringify(req)}});
  if (!saved.count) return (await loadRequest(tx, id)).reply!;
  if (req.feedbackRun) {
    const { applyDecision } = await import('@/lib/feedback/cx-work');
    await applyDecision(tx,req);
  }
  return req.reply;
}

export async function fromCard(value: Record<string, unknown>, openId: unknown, messageId: unknown, input: unknown) {
  return db.$transaction(async tx => {
    const user = await owner(tx);
    const row = typeof value.jobId === 'string' && await tx.notification.findFirst({where: {
      id: value.jobId, type: CARD, channel: 'feishu', target_user_id: user.id, status: 'sent',
    }});
    const meta: Job | null = row && row.metadata_json ? JSON.parse(row.metadata_json) : null;
    if (!meta || !messageId || meta.receiptId !== messageId || meta.identity !== feedbackConfig().identity
      || !openId || user.feishu_open_id !== openId || meta.nonce !== value.nonce)
      throw new FeedbackFlowError('仅本人可在原卡片上答复', 403);
    if (value.mode === 'text' && typeof input === 'string')
      return replyToLoop(tx, meta.requestId, null, input);
    if (typeof value.option !== 'string') throw new FeedbackFlowError('请填写回复', 400);
    return replyToLoop(tx, meta.requestId, value.option, '');
  }, {maxWait: 750, timeout: 1250});
}
