import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth/api-helpers';
import { AuthError } from '@/lib/auth/session';
import { CreditRequestError } from '@/lib/credits/request-rules';
import { handleCreditDecision, listCreditRequests, submitCreditRequest } from '@/lib/credits/requests';

function failure(error: unknown) {
  const known = error instanceof CreditRequestError || error instanceof AuthError;
  return NextResponse.json({ error: known ? error.message : '操作未完成，请稍后刷新重试' }, { status: known ? error.status : 503 });
}

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request);
    const params = request.nextUrl.searchParams;
    const cursor = params.get('cursor') || undefined;
    const focus = params.get('creditRequest') || undefined;
    if (request.headers.has('x-app-session-user') && request.headers.get('x-app-session-user') !== user.id) throw new CreditRequestError('账号已切换', 409);
    if (cursor && cursor.length > 200) throw new CreditRequestError('分页参数无效');
    return NextResponse.json(await listCreditRequests(user.id, cursor, focus, params.get('filter') || '', params.get('project')?.trim().slice(0, 80)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get('origin');
    if (!origin || new URL(origin).host !== (request.headers.get('x-forwarded-host') || request.headers.get('host'))) return NextResponse.json({ error: '请求来源无效' }, { status: 403 });
    if (Number(request.headers.get('content-length') || 0) > 4096) throw new CreditRequestError('请求过大', 413);
    const user = await getSessionUser(request);
    if (request.headers.has('x-app-session-user') && request.headers.get('x-app-session-user') !== user.id) throw new CreditRequestError('账号已切换', 409);
    const body = await request.json();
    if (body.action === 'submitProject') {
      const result = await submitCreditRequest(user.id, body.purpose, body);
      return NextResponse.json({ id: result.id, status: result.status, message: result.status === 'pending' ? '特殊项目申请已保存，等待审批' : '该申请已处理，请查看记录' });
    }
    if (body.action === 'submit') {
      const result = await submitCreditRequest(user.id, body.purpose);
      return NextResponse.json({ id: result.id, status: result.status });
    }
    if (typeof body.requestId !== 'string' || !['prepare', 'confirm', 'reject', 'withdraw', 'approve_1080p'].includes(body.action)) throw new CreditRequestError('操作无效');
    const result = await handleCreditDecision({ requestId: body.requestId, actorId: user.id, action: body.action, nonce: body.revision,
      amount: body.amount, confirmationNonce: body.confirmationNonce, reason: body.reason });
    return NextResponse.json(result);
  } catch (error) { return failure(error); }
}
