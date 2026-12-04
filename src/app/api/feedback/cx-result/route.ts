import { readFile } from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { feedbackRequestText } from '@/lib/feedback/action-request';
import { feedbackCxResultConfig, verifyFeedbackCxResult } from '@/lib/feedback/cx-config';
import { CX_RETEST_NOTICE, cxHash, feedbackTicket, readCxWork, saveCxWork, loadCxActor } from '@/lib/feedback/cx-work';
import { FeedbackFlowError, readFeedbackFlow, validFeedbackId } from '@/lib/feedback/flow-state';
import { markFeedbackFixed } from '@/lib/feedback/lifecycle';
import { feedbackPrisma, hasSensitiveFeedbackContent, validFeedbackRecipient } from '@/lib/feedback/notification';
import { createInAppNotification } from '@/lib/notifications';
import { release } from '@/lib/release';

type Result = {
  feedbackId: string; runId: string; thread: string;
  state: 'working' | 'blocked' | 'published'; summary?: string; source?: string; build?: string;
};
const headers = { 'Cache-Control': 'private, no-store' };
export const runtime = 'nodejs';

function parseResult(raw: string): Result {
  const x = JSON.parse(raw) as Partial<Result> | null;
  if (!x || !validFeedbackId(x.feedbackId) || !validFeedbackId(x.runId) || typeof x.thread !== 'string'
    || (x.state !== 'working' && x.state !== 'blocked' && x.state !== 'published')) {
    throw new FeedbackFlowError('工单结果无效', 400);
  }
  const summary = typeof x.summary === 'string' ? x.summary.trim() : '';
  if (x.state !== 'working' && (!summary || summary.length > 270 || hasSensitiveFeedbackContent(summary))) {
    throw new FeedbackFlowError('请提供简短且可公开的结果说明', 400);
  }
  if (x.state === 'published' && (!/^[a-f0-9]{40}$/.test(x.source || '') || !/^[\w-]{1,100}$/.test(x.build || ''))) {
    throw new FeedbackFlowError('缺少实际发布产物', 400);
  }
  return { feedbackId: x.feedbackId, runId: x.runId, thread: x.thread, state: x.state, summary, source: x.source, build: x.build };
}

async function currentReleaseMatches(source: string, build: string) {
  try {
    const [localSource, localBuild] = await Promise.all([
      readFile('.deployed-commit', 'utf8'), readFile('.next-prod/BUILD_ID', 'utf8'),
    ]);
    return localSource.trim() === source && localBuild.trim() === build;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const config = feedbackCxResultConfig();
  if (!config) return NextResponse.json({ error: 'feedback_cx_unavailable' }, { status: 503, headers });
  try {
    const raw = await feedbackRequestText(request, 8_192);
    if (!verifyFeedbackCxResult(raw, request.headers, config.resultSecret)) {
      return NextResponse.json({ error: '反馈工单回执验签失败' }, { status: 401, headers });
    }
    const input = parseResult(raw);
    if (input.thread !== config.thread) throw new FeedbackFlowError('回执不属于指定会话', 403);
    const resultHash = cxHash(JSON.stringify(input));
    const publication = input.state === 'published' ? await currentReleaseMatches(input.source!, input.build!) : false;
    const result = await feedbackPrisma.$transaction(async tx => {
      const current = await readCxWork(tx, input.feedbackId);
      if (!current || current.value.runId !== input.runId || current.value.thread !== input.thread) {
        throw new FeedbackFlowError('回执不属于本次原工单');
      }
      const work = current.value;
      if (work.completionHash) {
        if (work.completionHash !== resultHash) throw new FeedbackFlowError('本次工单已有结果，请核对原回执');
        return { ticket: feedbackTicket(work.id), state: work.state, round: work.round ?? null, replayed: true };
      }
      if (!['sending', 'queued', 'delivered', 'unknown', 'working'].includes(work.state)) {
        throw new FeedbackFlowError('工单尚未交给指定会话');
      }
      if (!validFeedbackRecipient(await loadCxActor(tx, work.owner))) throw new FeedbackFlowError('原处理授权已变化', 403);

      if (input.state === 'working') {
        if (work.state !== 'working') await saveCxWork(tx, current, { ...work, state: 'working', startedAt: Date.now(), error: undefined });
        return { ticket: feedbackTicket(work.id), state: 'working', round: null };
      }
      if (input.state === 'blocked') {
        await saveCxWork(tx, current, { ...work, state: 'blocked', explanation: input.summary, completionHash: resultHash });
        return { ticket: feedbackTicket(work.id), state: 'blocked', round: null };
      }
      if (!publication) throw new FeedbackFlowError('提交与构建号未对应当前正式产物，尚未通知验收');
      const feedback = await tx.feedback.findUnique({ where: { id: work.id }, select: { status: true, user_id: true } });
      const { flow } = await readFeedbackFlow(tx, work.id);
      if (!feedback || feedback.status === 'archived' || flow.currentRound !== work.baseRound) {
        throw new FeedbackFlowError('原反馈或回测轮次已变化，请核对原工单');
      }

      const ticket = feedbackTicket(work.id);
      const version = 'v' + release.version;
      const { round } = await markFeedbackFixed(tx, work.owner, work.id, {
        operationId: work.runId, revision: flow.revision, summary: ticket + ' · ' + version + ' · ' + input.summary,
      });
      const author = feedback.user_id ? await loadCxActor(tx, feedback.user_id) : null;
      if (author?.status === 'active' && (!author.expires_at || author.expires_at.getTime() > Date.now())) {
        await createInAppNotification(tx, { targetUserId: author.id, type: CX_RETEST_NOTICE, title: '反馈修复已上线，请验收',
          body: ticket + ' · ' + version, metadata: { feedbackId: work.id, round: round.round } });
      }
      await saveCxWork(tx, current, { ...work, state: 'retest', completionHash: resultHash,
        round: round.round, release: version, error: undefined, explanation: undefined });
      return { ticket, state: 'retest', round: round.round };
    }, { maxWait: 1000, timeout: 3000 });
    return NextResponse.json(result, { headers });
  } catch (error) {
    const status = error instanceof FeedbackFlowError ? error.status : error instanceof SyntaxError ? 400 : 503;
    const message = error instanceof FeedbackFlowError ? error.message : '回执结果暂未确认，请保留原工单及执行编号';
    return NextResponse.json({ error: message }, { status, headers });
  }
}
