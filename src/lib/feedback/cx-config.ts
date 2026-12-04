import { createHmac, timingSafeEqual } from 'node:crypto';

export function feedbackCxTarget() {
  const thread = process.env.FEEDBACK_CX_THREAD_ID || '';
  return /^(?:[a-zA-Z0-9_-]+:)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(thread)
    ? { thread, enabled: process.env.FEEDBACK_CX_ENABLED === 'true' } : null;
}

export function feedbackCxTransport() {
  const target = feedbackCxTarget();
  const project = process.env.FEEDBACK_CX_PROJECT_PATH || '';
  const token = process.env.FEEDBACK_CX_SEND_TOKEN || '';
  if (!target || !project.startsWith('/') || token.length < 32) return null;
  try {
    const url = new URL(process.env.FEEDBACK_CX_ORIGIN || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return { ...target, origin: url.origin, project, token };
  } catch {
    return null;
  }
}

export function feedbackCxResultConfig() {
  const target = feedbackCxTarget();
  const resultSecret = process.env.FEEDBACK_CX_RESULT_SECRET || '';
  return target && resultSecret.length >= 32 ? { ...target, resultSecret } : null;
}

export function signFeedbackCxResult(secret: string, time: string, body: string) {
  return createHmac('sha256', secret).update('sd2-feedback-cx-result-v1\n' + time + '\n' + body).digest('hex');
}

export function verifyFeedbackCxResult(body: string, headers: Headers, secret: string) {
  const time = headers.get('x-sd2-feedback-cx-time') || '';
  const signature = headers.get('x-sd2-feedback-cx-signature') || '';
  return /^\d{13}$/.test(time) && Math.abs(Date.now() - Number(time)) <= 60_000
    && /^[a-f0-9]{64}$/.test(signature)
    && timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(signFeedbackCxResult(secret, time, body), 'hex'));
}
