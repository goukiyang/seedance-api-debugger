import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { PRIVATE_IDENTITY_COOKIE } from '@/lib/security/private-prompt-identity.server';
import { SESSION_COOKIE } from '@/lib/auth/session';

export async function POST() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  cookieStore.delete(PRIVATE_IDENTITY_COOKIE);
  return NextResponse.json({ ok: true });
}