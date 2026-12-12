import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { createCxHandoff, cxHandoffReturn } from '@/lib/auth/cx-handoff';

export const dynamic = 'force-dynamic';

/** 沿现有飞书登录获取 SD2 会话，再将短时码带回 CX。 */
export async function GET(request: NextRequest) {
  const returnUrl = cxHandoffReturn(request.nextUrl.searchParams.get('return'));
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (!returnUrl) return NextResponse.json({ error: 'invalid_return' }, { status: 400, headers });
  if (!process.env.CX_HANDOFF_SECRET) {
    return NextResponse.json({ error: 'handoff_unavailable' }, { status: 503, headers });
  }
  const user = await getSession();
  if (!user?.feishu?.open_id) {
    const loginUrl = new URL('/api/auth/feishu/authorize', 'https://sd2.youdooart.com');
    loginUrl.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl, { status: 302, headers });
  }
  const code = await createCxHandoff(user);
  if (!code) return NextResponse.json({ error: 'feishu_identity_required' }, { status: 403, headers });
  returnUrl.searchParams.set('code', code);
  return NextResponse.redirect(returnUrl, { status: 302, headers });
}
