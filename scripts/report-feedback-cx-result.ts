import { signFeedbackCxResult } from '../src/lib/feedback/cx-config';

async function main() {
  const [state, feedbackId, runId, ...details] = process.argv.slice(2);
  const secret = process.env.FEEDBACK_CX_RESULT_SECRET || '';
  const thread = process.env.FEEDBACK_CX_THREAD_ID || '';
  if (!feedbackId || !runId || !thread || secret.length < 32
    || (state !== 'working' && state !== 'blocked' && state !== 'published')) {
    throw new Error('用法：report-feedback-cx-result.ts working|blocked|published 反馈ID 执行ID [源码 构建号] [公开说明]');
  }
  const result = state === 'published'
    ? { state, feedbackId, runId, thread, source: details[0], build: details[1], summary: details.slice(2).join(' ') }
    : { state, feedbackId, runId, thread, summary: details.join(' ') };
  const body = JSON.stringify(result), time = String(Date.now());
  const response = await fetch('https://sd2.youdooart.com/api/feedback/cx-result', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', 'x-sd2-feedback-cx-time': time,
      'x-sd2-feedback-cx-signature': signFeedbackCxResult(secret, time, body) }, body,
  });
  if (!response.ok) throw new Error('回写未确认（HTTP ' + response.status + '），请核对同一原工单');
  const reply = await response.json();
  if (reply.ticket !== 'FB-' + feedbackId || !reply.state) throw new Error('未取得原工单回执');
  console.log(JSON.stringify({ ticket: reply.ticket, state: reply.state, round: reply.round ?? null }));
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : '原工单回执待核对');
  process.exitCode = 1;
});
