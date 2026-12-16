import {createHash, timingSafeEqual} from 'node:crypto';
import {NextResponse} from 'next/server';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';

export function machine(request: Request) {
  const expected = process.env.SD2_LOOP_TOKEN_SHA256;
  const token = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('authorization') || '')?.[1];
  if (!token || !expected || !/^[a-f0-9]{64}$/.test(expected)
    || !timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(expected, 'hex')))
    throw new FeedbackFlowError('令牌无效', 401);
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
