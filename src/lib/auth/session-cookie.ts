import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from './session';
import { PRIVATE_IDENTITY_COOKIE } from '@/lib/security/private-prompt-identity.server';

import { SESSION_COOKIE_MAX_AGE } from './session-account-binding';
export { SESSION_COOKIE_MAX_AGE } from './session-account-binding';

// One definition of the session cookie for every login path. In production it is
// HTTPS-only (browsers also treat localhost as secure, so local checks still work).
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: SESSION_COOKIE_MAX_AGE,
    path: '/',
  };
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  // New logins rely on their primary session and retire any legacy proof.
  response.cookies.set(PRIVATE_IDENTITY_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return response;
}
