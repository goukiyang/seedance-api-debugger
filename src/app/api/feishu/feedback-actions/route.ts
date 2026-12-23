import { adminLink, labels } from '@/lib/feedback/cx-work';
import { ACTION as LOOP_ACTION, fromCard } from '@/lib/loop/store';
import { traceHttpRequest } from '@/lib/performance/request-trace';
import { NextRequest, NextResponse } from 'next/server';
import { verifyFeedbackRelay, FEEDBACK_CARD_SOURCE } from '@/lib/feishu/feedback-relay';
import { feedbackPrisma } from '@/lib/feedback/notification';
import { acknowledgeFeedback } from '@/lib/feedback/lifecycle';
import { FeedbackFlowError } from '@/lib/feedback/flow-state';
import { feedbackRequestText } from '@/lib/feedback/action-request';
import { decideApproval } from '@/lib/approvals';
import { resolveFeishuApproval } from '@/lib/approvals/feishu-notifications';
import { CustomerApiError } from '@/lib/customer-api/auth';
import { confirmMemberApiFromCard, MEMBER_API_RENEWAL_CARD_ACTION } from '@/lib/customer-api/member-api-renewal-delivery';
import { MemberApiRenewalError } from '@/lib/customer-api/member-api-renewal';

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
  const renewalAction = value?.source === FEEDBACK_CARD_SOURCE && value.action === MEMBER_API_RENEWAL_CARD_ACTION;
  try {
    if (value?.source === FEEDBACK_CARD_SOURCE && value.action === LOOP_ACTION) {
      const reply = await fromCard(value, verified.event.operator?.open_id, verified.context?.open_message_id,
        verified.event.action.form_value?.reply ?? verified.event.action.input_value);
      const same = value.mode === 'text' ? reply.text === (verified.event.action.form_value?.reply ?? verified.event.action.input_value)
        : reply.option === value.option;
      return NextResponse.json({toast: {type: 'success', content: same ? '已记录回复' : '已保留第一次回复'}});
    }
    if (renewalAction) {
      const dueAt = await feedbackPrisma.$transaction(tx => confirmMemberApiFromCard(tx, {
        renewalId: value.renewalId, nonce: value.nonce, openId: verified.event.operator?.open_id,
        messageId: verified.context?.open_message_id,
      }), { maxWait: 750, timeout: 1250 });
      const content = '已续约，有效期至 ' + dueAt;
      return NextResponse.json({ toast: { type: 'success', content }, card: { type: 'raw', data: {
        header: { title: { tag: 'plain_text', content: 'SD2 · API 使用权限续约' } },
        elements: [{ tag: 'div', text: { tag: 'plain_text', content } }],
      } } });
    }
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
    if (!value || value.source !== FEEDBACK_CARD_SOURCE || !['ack', 'fixed', 'cx'].includes(value.action)) throw new FeedbackFlowError('卡片操作无效', 400);
    const result = await feedbackPrisma.$transaction(tx => acknowledgeFeedback(tx, {
      feedbackId: value.feedbackId, nonce: value.nonce, openId: verified.event.operator?.open_id,
      messageId: verified.context?.open_message_id, fixed: value.action === 'fixed', transfer:value.action === 'cx',
    }), { maxWait: 750, timeout: 1250 });
    // The durable receipt is authoritative even if Feishu cannot refresh the card.
    let card;
    try { if (result.message?.msgType === 'interactive') {
      const saved = JSON.parse(result.message.content);
      saved.elements = saved.elements.map((element: { tag: string; actions?: Array<{ value?: { source?: string; action?: string } }> }) => element.tag === 'action'
        ? { ...element, actions: element.actions?.map(action => {
          if (action.value?.source !== FEEDBACK_CARD_SOURCE) return action;
          if (action.value.action === 'ack' && !result.receivedAt) return action;
          if (action.value.action === 'fixed' && !result.fixed) return action;
          if (action.value.action === 'cx' && result.work) return {tag:'button',type:'primary',
            text:{tag:'plain_text',content:'查看处理进度'},url:adminLink(result.work.feedbackId)};
          if (action.value.action === 'cx' && !result.fixed) return action;
          return null;
        }).filter(Boolean) } : element)
        .filter((element: { tag: string; actions?: unknown[] }) => element.tag !== 'action' || element.actions?.length);
      const notes = [result.receivedAt ? '已收到' : '',result.work ? labels[result.work.state] : result.fixed ? '请反馈人回测' : ''].filter(Boolean);
      saved.elements.push({tag:'note',elements:[{tag:'plain_text',content:notes.join(' · ')}]});
      card = { type: 'raw', data: saved };
    } } catch { /* Receipt is committed; a card-render failure cannot undo it. */ }
    return NextResponse.json({ toast: { type: 'success', content: value.action === 'cx' && result.work ? labels[result.work.state] : result.fixed ? '已记录修复' : '已收到' }, ...(card ? { card } : {}) });
  } catch (error) {
    return NextResponse.json({ toast: { type: 'error', content:
      error instanceof FeedbackFlowError || error instanceof CustomerApiError || error instanceof MemberApiRenewalError
        ? error.message : renewalAction ? '暂未续约，请稍后重试或到个人页核对'
          : approvalAction ? '暂未完成，请稍后重试或在网站查看原申请' : '暂未确认，请稍后或在后台查看反馈' } });
  }
}
