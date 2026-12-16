import {timingSafeEqual} from 'node:crypto';
import {NextResponse} from 'next/server';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {getSession} from '@/lib/auth/session';
import {owner} from './store';

export function machine(request: Request) {
  const token = process.env.SD2_LOOP_TOKEN;
  const received = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + token);
  if (!token || received.length !== expected.length || !timingSafeEqual(received, expected))
    throw new FeedbackFlowError('令牌无效', 401);
}

export async function viewer() {
  const session = await getSession();
  if (!session) throw new FeedbackFlowError('请登录', 401);
  if (session.id !== (await owner(db)).id) throw new FeedbackFlowError('仅收件人可查看', 403);
  return session.id;
}

export function field(input: unknown, limit: number, name: string) {
  if (typeof input !== 'string' || !input.trim() || input.length > limit)
    throw new FeedbackFlowError(name + ' 无效', 400);
  return input.trim();
}

export async function respond(action: () => Promise<unknown>) {
  const headers = {'Cache-Control':'private, no-store'};
  try { return NextResponse.json(await action(), {headers}); }
  catch (error) {
    const known = error instanceof FeedbackFlowError;
    return NextResponse.json({error: known ? error.message : '暂时无法处理请求'}, {status: known ? error.status : 503, headers});
  }
}
