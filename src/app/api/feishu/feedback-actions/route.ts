import { traceHttpRequest } from '@/lib/performance/request-trace';
import { NextRequest, NextResponse } from 'next/server';
import { verifyFeedbackRelay, FEEDBACK_CARD_SOURCE } from '@/lib/feishu/feedback-relay';
import { FEEDBACK_SITE, feedbackPrisma, type FeedbackMessage } from '@/lib/feedback/notification';
import { acknowledgeFeedback, resolveFeedbackCard } from '@/lib/feedback/lifecycle';
import { feedbackCxResultConfig } from '@/lib/feedback/cx-config';
import { cxBatchIdForCard, feedbackAdminPage, feedbackBatchPage, feedbackTicket,
  readCxBatch, readCxWork, registerFeedbackBatch, reserveFeedbackWork } from '@/lib/feedback/cx-work';
import { FeedbackFlowError } from '@/lib/feedback/flow-state';
import { feedbackRequestText } from '@/lib/feedback/action-request';
import { decideApproval } from '@/lib/approvals';
import { resolveFeishuApproval } from '@/lib/approvals/feishu-notifications';
import { CustomerApiError } from '@/lib/customer-api/auth';

export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  return traceHttpRequest('feedback.ack', request.headers, () => postFeedbackRequest(request));
}
async function postFeedbackRequest(request: NextRequest) {
  let verified;
  try { verified = verifyFeedbackRelay(await feedbackRequestText(request, 32768), request.headers); }
  catch { return NextResponse.json({ error: 'callback_verification_failed' }, { status: 401 }); }
  const value = verified.event?.action?.value;
  const approvalAction = value?.source === FEEDBACK_CARD_SOURCE && (value.action === 'approval_approve' || value.action === 'approval_reject');
  try {
    if (approvalAction) {
      const action = value.action === 'approval_approve' ? 'approve' : 'reject';
      const status = await feedbackPrisma.$transaction(async tx => {
        const { approval, approver } = await resolveFeishuApproval(tx, {
          approvalId: value.approvalId, nonce: value.nonce, openId: verified.event.operator?.open_id,
          messageId: verified.context?.open_message_id,
        });
        if (approval.status !== 'pending') return approval.status;
        const decided = await decideApproval(tx, { approvalId: approval.id, approverUserId: approver.id, action });
        await tx.operationLog.create({ data: { operator_id: approver.id, action: `approval_${action}`,
          target_type: 'approval', target_id: approval.id, detail: JSON.stringify({ type: approval.type, source: 'feishu' }) } });
        return decided.status;
      }, { maxWait: 750, timeout: 1250 });
      const content = status === 'approved' ? '申请已通过' : status === 'rejected' ? '申请未通过' : '申请已结束';
      return NextResponse.json({ toast: { type: 'success', content }, card: { type: 'raw', data: {
        header: { title: { tag: 'plain_text', content: 'SD2 · API 使用权限申请' } },
        elements: [{ tag: 'div', text: { tag: 'plain_text', content } }],
      } } });
    }
    if (!value || value.source !== FEEDBACK_CARD_SOURCE || !['ack', 'repair', 'repair_batch'].includes(value.action)) {
      throw new FeedbackFlowError('卡片操作无效', 400);
    }
    const input = {
      feedbackId: value.feedbackId, nonce: value.nonce, openId: verified.event.operator?.open_id,
      messageId: verified.context?.open_message_id,
    };
    const result = await feedbackPrisma.$transaction(async tx => {
      const resolved = await resolveFeedbackCard(tx, input);
      const { feedbackId, recipientId, ack, message } = resolved;
      const batchId = cxBatchIdForCard(ack.notificationId);
      let content = '已收到';
      let received = ack.receivedAt !== null;
      if (value.action === 'ack') {
        await acknowledgeFeedback(tx, input, resolved);
        received = true;
      } else {
        const config = feedbackCxResultConfig();
        if (!config?.enabled) throw new FeedbackFlowError('暂未开放一键处理，请在后台查看反馈', 403);
        if (!cardHasAction(message, value.action)) throw new FeedbackFlowError('此卡片不含该操作，请在后台查看反馈', 403);
        if (value.action === 'repair_batch') {
          await registerFeedbackBatch(tx, { owner: recipientId, thread: config.thread, notificationId: ack.notificationId });
          content = '已登记，去后台查看批次进度';
        } else {
          const selected = await reserveFeedbackWork(tx, { id: feedbackId, owner: recipientId, thread: config.thread });
          content = selected.work ? (selected.accepted ? '已建单 ' : '原工单 ') + feedbackTicket(feedbackId) : '此反馈已归档或已待回测';
        }
      }
      const work = await readCxWork(tx, feedbackId);
      const batch = await readCxBatch(tx, batchId);
      return { message, content, received, workPath: work ? feedbackAdminPage(feedbackId) : null, batchPath: batch ? feedbackBatchPage(batchId) : null };
    }, { maxWait: 750, timeout: 1250 });
    const card = feedbackActionCard(result);
    return NextResponse.json({ toast: { type: 'success', content: result.content }, ...(card ? { card } : {}) });
  } catch (error) {
    return NextResponse.json({ toast: { type: 'error', content: error instanceof FeedbackFlowError || error instanceof CustomerApiError
      ? error.message : approvalAction ? '暂未完成，请稍后重试或在网站查看原申请' : '暂未确认，请稍后或在后台查看反馈' } });
  }
}

type CardAction = { value?: { source?: string; action?: string }; text?: { content: string }; url?: string };
type CardElement = { tag: string; actions?: CardAction[] };

function cardHasAction(message: FeedbackMessage | undefined, name: string) {
  if (message?.msgType !== 'interactive') return false;
  const card = JSON.parse(message.content) as { elements: CardElement[] };
  return card.elements.some(element => element.actions?.some(action => action.value?.source === FEEDBACK_CARD_SOURCE && action.value.action === name));
}

function feedbackActionCard(result: { message: FeedbackMessage | undefined; received: boolean; workPath: string | null; batchPath: string | null }) {
  if (result.message?.msgType !== 'interactive') return;
  try {
    const card = JSON.parse(result.message.content) as { elements: CardElement[] };
    card.elements = card.elements.map(element => element.tag === 'action' ? {
      ...element,
      actions: element.actions?.flatMap(action => {
        if (action.value?.source !== FEEDBACK_CARD_SOURCE) return [action];
        if (result.received && action.value.action === 'ack') return [];
        const path = action.value.action === 'repair' ? result.workPath : action.value.action === 'repair_batch' ? result.batchPath : null;
        return path ? [{ ...action, value: undefined, url: FEEDBACK_SITE + path,
          text: { tag: 'plain_text', content: action.value.action === 'repair' ? '查看工单' : '查看批次' } }] : [action];
      }),
    } : element).filter(element => element.tag !== 'action' || element.actions?.length);
    return { type: 'raw', data: { ...card, elements: [...card.elements,
      ...(result.received ? [{ tag: 'note', elements: [{ tag: 'plain_text', content: '已收到' }] }] : [])] } };
  } catch {
    // The receipt is already committed.
  }
}
