import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { createInAppNotification } from '../notifications';
import { feedbackConfig, FEEDBACK_SITE, recipientIdentity, validFeedbackRecipient } from './notification';
import { FeedbackFlowError, feedbackRoundKey, parseFeedbackRound, readFeedbackFlow } from './flow-state';

type DB = Prisma.TransactionClient;
type Actor = { id: string; role: string; status: string; expires_at: Date | null; feishu_open_id: string | null; feishu_tenant_key: string | null };
export const cxActorSelect = { id: true, role: true, status: true, expires_at: true, feishu_open_id: true, feishu_tenant_key: true } as const;
export const CX_WORK_PREFIX = 'feedback-cx-work:v1:';
export const CX_BATCH_PREFIX = 'feedback-cx-batch:v1:';
export const CX_STARTED_NOTICE = 'feedback_cx_started_v1';
export const CX_RETEST_NOTICE = 'feedback_cx_retest_v1';
const DAY_MS = 24 * 60 * 60_000;

export type CxWorkState = 'pending' | 'sending' | 'queued' | 'delivered' | 'unknown' | 'working' | 'blocked' | 'retest';
export type CxWork = {
  id: string; runId: string; owner: string; thread: string; state: CxWorkState;
  batchId: string | null; baseRound: number; createdAt: number; startNoticeId: string | null;
  startedAt?: number; sentAt?: number; receiptId?: string; contentHash?: string; error?: string;
  completionHash?: string; round?: number; release?: string; explanation?: string;
};
export type CxBatch = {
  id: string; owner: string; thread: string; cutoff: number; cursor: { at: string; id: string } | null;
  done: boolean; accepted: string[]; skipped: number; blocked?: boolean;
};
const keyForWork = (id: string) => CX_WORK_PREFIX + id;
const keyForBatch = (id: string) => CX_BATCH_PREFIX + id;
export const feedbackTicket = (id: string) => 'FB-' + id;
export const feedbackPage = (id: string, round?: number) => '/feedback/' + encodeURIComponent(id) + (round ? '?round=' + round : '');
export const feedbackAdminPage = (id: string) => '/admin/feedback?feedbackId=' + encodeURIComponent(id);
export const feedbackBatchPage = (id: string) => '/admin/feedback?workBatch=' + encodeURIComponent(id);
export const cxHash = (data: string) => createHash('sha256').update(data).digest('hex');
export const cxBatchIdForCard = (id: string) => cxHash('feedback-cx-batch:' + id).slice(0, 32);

export async function readCxWork(db: DB, id: string) {
  const row = await db.platformSetting.findUnique({ where: { key: keyForWork(id) } });
  return row ? { row, value: JSON.parse(row.value_json) as CxWork } : null;
}
export function readCxBatch(db: DB, id: string) {
  return db.platformSetting.findUnique({ where: { key: keyForBatch(id) } });
}

export async function saveCxWork(db: DB, record: NonNullable<Awaited<ReturnType<typeof readCxWork>>>, value: CxWork) {
  const result = await db.platformSetting.updateMany({
    where: { key: record.row.key, value_json: record.row.value_json },
    data: { value_json: JSON.stringify(value), updated_by: value.owner },
  });
  if (!result.count) throw new FeedbackFlowError('工单状态已更新，请核对原工单');
}

export async function loadCxActor(db: DB, id: string) {
  return db.user.findUnique({ where: { id }, select: cxActorSelect });
}

function active(user: Actor | null): user is Actor {
  return Boolean(user && user.status === 'active' && (!user.expires_at || user.expires_at.getTime() > Date.now()));
}

export function cxAuthorIdentity(user: Actor | null) {
  const config = feedbackConfig();
  return active(user) && config.enabled && config.appId && config.appSecret && config.tenant
    && user.feishu_open_id && user.feishu_tenant_key === config.tenant
    ? recipientIdentity(user.id, user.feishu_open_id, config.appId, config.tenant) : null;
}

async function notifyWorkStarted(db: DB, work: CxWork, author: Actor | null) {
  if (!active(author)) return;
  const title = '反馈已进入修改流程', body = '工单 ' + feedbackTicket(work.id) + ' · 等待处理';
  await createInAppNotification(db, { targetUserId: author.id, type: CX_STARTED_NOTICE, title, body, metadata: { feedbackId: work.id } });
  const identity = cxAuthorIdentity(author);
  if (!identity || !work.startNoticeId) return;
  const plain = (content: string) => ({ tag: 'plain_text', content });
  const message = { msgType: 'interactive', content: JSON.stringify({
    header: { template: 'blue', title: plain(title) }, elements: [
      { tag: 'div', text: plain(body) },
      { tag: 'action', actions: [{ tag: 'button', type: 'primary', text: plain('查看原工单'), url: FEEDBACK_SITE + feedbackPage(work.id) }] },
    ],
  }) };
  await db.notification.create({ data: { id: work.startNoticeId, target_user_id: author.id, type: CX_STARTED_NOTICE,
    channel: 'feishu', status: 'pending', title, metadata_json: JSON.stringify({
      feedbackId: work.id, runId: work.runId, uuid: work.startNoticeId, identity, state: 'pending', attempts: 0,
      nextAttemptAt: Date.now(), firstSendAt: null, leaseToken: null, leaseUntil: null, receiptId: null,
      ambiguousSend: false, lastErrorCode: null, message,
    }) } });
}

export async function reserveFeedbackWork(db: DB, input: { id: string; owner: string; thread: string; batchId?: string; continueWork?: boolean }) {
  const actor = await loadCxActor(db, input.owner);
  if (!validFeedbackRecipient(actor)) throw new FeedbackFlowError('当前接收人已无权限处理反馈', 403);
  const feedback = await db.feedback.findUnique({ where: { id: input.id }, select: { id: true, user_id: true, status: true } });
  if (!feedback) throw new FeedbackFlowError('原反馈不存在', 404);
  const before = await readCxWork(db, feedback.id);
  const { flow } = await readFeedbackFlow(db, feedback.id);
  const roundRow = flow.currentRound ? await db.platformSetting.findUnique({ where: { key: feedbackRoundKey(feedback.id, flow.currentRound) } }) : null;
  if (flow.currentRound && !roundRow) throw new FeedbackFlowError('反馈的原修复轮次待核对');
  const lastRound = roundRow ? parseFeedbackRound(roundRow.value_json, feedback.id, flow.currentRound) : null;
  const needsWork = lastRound?.review?.result === 'needs_work';
  const canContinue = before && (before.value.state === 'blocked' && input.continueWork
    || before.value.state === 'retest' && needsWork && (input.continueWork || input.batchId));
  if (feedback.status === 'archived' || lastRound && !needsWork || before && !canContinue) {
    return { accepted: false, work: before?.value || null };
  }

  const author = feedback.user_id ? await loadCxActor(db, feedback.user_id) : null;
  const runId = randomUUID();
  const work: CxWork = { id: feedback.id, runId, owner: actor!.id, thread: input.thread, state: 'pending',
    batchId: input.batchId || null, baseRound: flow.currentRound, createdAt: Date.now(),
    startNoticeId: cxAuthorIdentity(author) ? cxHash(CX_STARTED_NOTICE + ':' + runId).slice(0, 32) : null };
  if (before) {
    await db.platformSetting.create({ data: { key: 'feedback-cx-history:v1:' + before.value.runId,
      value_json: before.row.value_json, updated_by: actor!.id } });
    await saveCxWork(db, before, work);
  } else {
    await db.platformSetting.create({ data: { key: keyForWork(work.id), value_json: JSON.stringify(work), updated_by: actor!.id } });
  }
  await notifyWorkStarted(db, work, author);
  return { accepted: true, work };
}

export async function registerFeedbackBatch(db: DB, input: { owner: string; thread: string; notificationId: string }) {
  const id = cxBatchIdForCard(input.notificationId);
  const prior = await readCxBatch(db, id);
  if (prior) return JSON.parse(prior.value_json) as CxBatch;
  const batch: CxBatch = { id, owner: input.owner, thread: input.thread, cutoff: Date.now(), cursor: null, done: false, accepted: [], skipped: 0 };
  await db.platformSetting.create({ data: { key: keyForBatch(id), updated_by: batch.owner, value_json: JSON.stringify(batch) } });
  return batch;
}

export async function advanceCxBatch(db: DB, key: string, thread: string) {
  const row = await db.platformSetting.findUnique({ where: { key } });
  if (!row) return;
  const batch = JSON.parse(row.value_json) as CxBatch;
  if (batch.done || batch.thread !== thread) return;
  if (!validFeedbackRecipient(await loadCxActor(db, batch.owner))) {
    batch.blocked = true;
    batch.done = true;
  } else {
    const cursor = batch.cursor;
    const next = await db.feedback.findMany({
      where: {
        created_at: { gte: new Date(batch.cutoff - DAY_MS), lte: new Date(batch.cutoff) },
        ...(cursor ? { OR: [{ created_at: { gt: new Date(cursor.at) } }, { created_at: new Date(cursor.at), id: { gt: cursor.id } }] } : {}),
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }], take: 6, select: { id: true, created_at: true },
    });
    for (const item of next) {
      const result = await reserveFeedbackWork(db, { id: item.id, owner: batch.owner, thread, batchId: batch.id });
      if (result.accepted) batch.accepted.push(item.id);
      else batch.skipped++;
      batch.cursor = { at: item.created_at.toISOString(), id: item.id };
    }
    batch.done = next.length < 6;
  }
  const saved = await db.platformSetting.updateMany({ where: { key, value_json: row.value_json }, data: { value_json: JSON.stringify(batch) } });
  if (!saved.count) throw new FeedbackFlowError('批次状态已更新，请核对原批次');
}

export async function feedbackCxView(db: DB, feedbackId: string, admin: boolean) {
  const work = (await readCxWork(db, feedbackId))?.value;
  if (!work) return null;
  const state = work.state === 'sending' && work.sentAt && Date.now() - work.sentAt > 60_000 ? 'unknown' : work.state;
  return {
    ticket: feedbackTicket(feedbackId), state, round: work.round ?? null, release: work.release ?? null,
    explanation: work.explanation ?? null,
    ...(admin ? { runId: work.runId, batchId: work.batchId, error: work.error ?? null } : {}),
  };
}
