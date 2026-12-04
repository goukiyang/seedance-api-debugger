import { createHmac, timingSafeEqual } from 'node:crypto';

export function feedbackCxConfig() {
  const thread = process.env.FEEDBACK_CX_THREAD_ID || '';
  const project = process.env.FEEDBACK_CX_PROJECT_PATH || '';
  const token = process.env.FEEDBACK_CX_SEND_TOKEN || '';
  const resultSecret = process.env.FEEDBACK_CX_RESULT_SECRET || '';
  if (!/^(?:[a-zA-Z0-9_-]+:)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(thread)
    || !project.startsWith('/') || token.length < 32 || resultSecret.length < 32 || token === resultSecret) return null;
  try {
    const url = new URL(process.env.FEEDBACK_CX_ORIGIN || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return { origin: url.origin, thread, project, token, resultSecret, enabled: process.env.FEEDBACK_CX_ENABLED === 'true' };
  } catch {
    return null;
  }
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
