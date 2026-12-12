import { NextRequest, NextResponse } from 'next/server';
import { cxHandoffSecretMatches, redeemCxHandoff } from '@/lib/auth/cx-handoff';

export const dynamic = 'force-dynamic';

/** 只允许掌握共享密钥的 CX 服务端消费一次性码。 */
export async function POST(request: NextRequest) {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (!process.env.CX_HANDOFF_SECRET) {
    return NextResponse.json({ error: 'handoff_unavailable' }, { status: 503, headers });
  }
  if (!cxHandoffSecretMatches(request.headers.get('X-CX-Handoff-Secret'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers });
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400, headers });
  }
  const code = payload && typeof payload === 'object' && 'code' in payload ? payload.code : null;
  const identity = await redeemCxHandoff(code);
  if (!identity) return NextResponse.json({ error: 'invalid_or_expired_code' }, { status: 400, headers });
  return NextResponse.json(identity, { headers });
}
