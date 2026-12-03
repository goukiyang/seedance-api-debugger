import crypto from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from './password';
import { SESSION_COOKIE_MAX_AGE, sessionAccountPayload, sessionAccountPayloadMatches, type SessionAccount, type VerifiedFeishuSession } from './session-account-binding';
import { authenticatePrivateIdentity, authenticateVerifiedFeishuSession, PRIVATE_IDENTITY_COOKIE } from '@/lib/security/private-prompt-identity.server';
import { sessionSecret } from '@/lib/security/session-secret';

export interface SessionUser {
  id: string;
  name: string;
  username: string;
  email: string;
  role: 'admin' | 'user';
  account_type: 'internal' | 'external';
  user_profile: string;
  feature_profile_id: string | null;
  status: 'active' | 'disabled' | 'pending' | 'expired';
  expires_at: Date | null;
  mobile?: string | null;
  avatar_url?: string | null;
  feishu?: {
    user_id: string | null;
    open_id: string | null;
    union_id: string | null;
    tenant_key: string | null;
    employee_no: string | null;
    department_ids: string[];
    last_sync_at: Date | null;
  };
}

export const SESSION_COOKIE = 'session';

export function parseSessionCookie(rawCookie: string): string | null {
  const cookieHeader = rawCookie.trim();
  const prefix = `${SESSION_COOKIE}=`;
  const match = cookieHeader
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  if (!match) return null;
  return match.slice(prefix.length);
}

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const user = await getSessionByToken(token);
  // A current OAuth session carries its own provenance. Only legacy sessions
  // use the old, independently signed cookie, with its original fixed expiry.
  if (user && !readSessionProvenance(token)) authenticatePrivateIdentity(user, cookieStore.get(PRIVATE_IDENTITY_COOKIE)?.value, token);
  return user;
}

// Session nonce, 24 bytes as 32 base64url characters: version byte 2, issue time
// in seconds (5 bytes), 18 random bytes. The issue time bounds every session's
// server-side lifetime to the cookie's maximum age.
const SESSION_NONCE_VERSION = 2;

function newSessionNonce(now = Date.now()) {
  const bytes = Buffer.alloc(24);
  bytes[0] = SESSION_NONCE_VERSION;
  bytes.writeUIntBE(Math.floor(now / 1000), 1, 5);
  crypto.randomBytes(18).copy(bytes, 6);
  return bytes.toString('base64url');
}

function sessionNonceIsFresh(nonce: string, now = Date.now()) {
  const bytes = Buffer.from(nonce, 'base64url');
  if (bytes.length !== 24 || bytes[0] !== SESSION_NONCE_VERSION) return false;
  const issuedAt = bytes.readUIntBE(1, 5) * 1000;
  return issuedAt <= now + 60_000 && now - issuedAt <= SESSION_COOKIE_MAX_AGE * 1000;
}

function signedSessionPayload(token: string): string | null {
  if (token.length > 8192) return null;
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;
  const expected = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64');
  const actualBytes = Buffer.from(sig), expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !crypto.timingSafeEqual(actualBytes, expectedBytes)) return null;
  return Buffer.from(payload, 'base64').toString('utf8');
}

function parseSessionProvenance(raw: string): VerifiedFeishuSession | null {
  try {
    const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as VerifiedFeishuSession;
    if (!value || Object.keys(value).sort().join(',') !== 'expiresAt,issuedAt,source,subject,tenant,version'
      || value.version !== 1 || value.source !== 'feishu-oauth'
      || typeof value.subject !== 'string' || !value.subject || value.subject.length > 256
      || value.tenant !== null && (typeof value.tenant !== 'string' || !value.tenant || value.tenant.length > 256)
      || !Number.isSafeInteger(value.issuedAt) || !Number.isSafeInteger(value.expiresAt)
      || value.issuedAt > Date.now() || value.expiresAt <= Date.now() || value.expiresAt <= value.issuedAt
      || value.expiresAt - value.issuedAt > SESSION_COOKIE_MAX_AGE * 1000) return null;
    return value;
  } catch { return null; }
}

function readSessionProvenance(token: string): VerifiedFeishuSession | null {
  const payload = signedSessionPayload(token);
  const raw = payload?.split('~')[2];
  return raw ? parseSessionProvenance(raw) : null;
}

// Only the successful code-exchange login path calls this. A database Feishu
// binding, password login or local CLI profile is never authentication provenance.
export function bindVerifiedFeishuSession(token: string, identity: { tenant: string | null; subject: string }): string {
  const payload = signedSessionPayload(token);
  if (!payload || payload.split('~').length !== 2) throw new Error('Invalid session for verified Feishu login');
  const now = Date.now();
  const provenance: VerifiedFeishuSession = { version: 1, source: 'feishu-oauth', tenant: identity.tenant,
    subject: identity.subject, issuedAt: now, expiresAt: now + SESSION_COOKIE_MAX_AGE * 1000 };
  const raw = Buffer.from(JSON.stringify(provenance)).toString('base64url');
  if (!parseSessionProvenance(raw)) throw new Error('Invalid verified Feishu identity');
  const body = Buffer.from(`${payload}~${raw}`).toString('base64');
  return `${body}.${crypto.createHmac('sha256', sessionSecret()).update(body).digest('base64')}`;
}

export async function getSessionByToken(token?: string | null): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const decodedPayload = signedSessionPayload(token);
    if (!decodedPayload) return null;
    const [accountPayload, nonce, rawProvenance, extra] = decodedPayload.split('~');
    // Every session carries a nonce; the old nonce-less format was the same string
    // forever for a user, so it is no longer accepted.
    if (extra !== undefined || nonce === undefined || !/^[A-Za-z0-9_-]{32}$/.test(nonce)) return null;
    const provenance = rawProvenance === undefined ? null : parseSessionProvenance(rawProvenance);
    if (rawProvenance !== undefined && !provenance) return null;
    // Feishu OAuth sessions expire through their provenance; all others through the nonce's issue time.
    if (!provenance && !sessionNonceIsFresh(nonce)) return null;
    const userId = accountPayload.split(':')[0];
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        password_hash: true,
        name: true,
        username: true,
        email: true,
        role: true,
        account_type: true,
        user_profile: true,
        feature_profile_id: true,
        status: true,
        expires_at: true,
        mobile: true,
        avatar_url: true,
        feishu_user_id: true,
        feishu_open_id: true,
        feishu_union_id: true,
        feishu_tenant_key: true,
        feishu_employee_no: true,
        feishu_department_ids: true,
        last_feishu_sync_at: true,
      },
    });
    if (!user || user.status !== 'active') return null;
    if (user.expires_at && user.expires_at.getTime() <= Date.now()) return null;

    if (user.role !== 'admin' && user.role !== 'user') return null;
    if (user.account_type !== 'internal' && user.account_type !== 'external') return null;
    if (!sessionAccountPayloadMatches(accountPayload, user, sessionSecret())) return null;
    const sessionUser: SessionUser = {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      account_type: user.account_type,
      user_profile: user.user_profile,
      feature_profile_id: user.feature_profile_id,
      status: user.status,
      expires_at: user.expires_at,
      mobile: user.mobile,
      avatar_url: user.avatar_url,
      feishu: {
        user_id: user.feishu_user_id,
        open_id: user.feishu_open_id,
        union_id: user.feishu_union_id,
        tenant_key: user.feishu_tenant_key,
        employee_no: user.feishu_employee_no,
        department_ids: parseJsonArray(user.feishu_department_ids),
        last_sync_at: user.last_feishu_sync_at,
      },
    };
    if (provenance) authenticateVerifiedFeishuSession(sessionUser, provenance);
    return sessionUser;
  } catch {
    return null;
  }
}

export async function createSession(userId: string, authenticatedAccount?: SessionAccount): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, account_type: true, feature_profile_id: true, password_hash: true,
      user_profile: true, status: true, expires_at: true },
  });
  if (!user || user.status !== 'active' || (user.expires_at && user.expires_at.getTime() <= Date.now())) {
    throw new Error('Cannot create a session for an unavailable account');
  }
  if (authenticatedAccount && sessionAccountPayload(user, sessionSecret()) !== sessionAccountPayload(authenticatedAccount, sessionSecret())) {
    throw new Error('Account changed during authentication');
  }
  const payload = Buffer.from(`${sessionAccountPayload(user, sessionSecret())}~${newSessionNonce()}`).toString('base64');
  const sig = crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64');
  return `${payload}.${sig}`;
}

export async function login(
  identifier: string,
  password: string
): Promise<{ user: SessionUser; token: string } | { error: string; status: number }> {
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
    },
  });
  if (!user) return { error: '账号或密码错误', status: 401 };
  if (user.status === 'disabled') return { error: '账号已被禁用', status: 403 };
  if (user.status === 'deleted') return { error: '账号或密码错误', status: 401 };
  if (user.status === 'pending') return { error: '账号待开通，请联系管理员', status: 403 };
  if (user.status === 'expired') return { error: '账号已过期，请联系管理员', status: 403 };
  if (user.status !== 'active') return { error: '账号当前不可用', status: 403 };
  if (user.expires_at && user.expires_at.getTime() <= Date.now()) {
    return { error: '账号已过期，请联系管理员', status: 403 };
  }

  if (!verifyPassword(password, user.password_hash)) {
    return { error: '账号或密码错误', status: 401 };
  }

  let token: string;
  try {
    // Do not mint a new bound cookie from a password verified before a reset.
    const changed = await prisma.user.updateMany({
      where: { id: user.id, password_hash: user.password_hash, status: 'active' },
      data: { last_login_at: new Date() },
    });
    if (changed.count !== 1) return { error: '账号状态已变化，请重新登录', status: 401 };
    token = await createSession(user.id, user);
  } catch {
    return { error: '账号状态已变化，请重新登录', status: 401 };
  }
  const role = user.role === 'admin' ? 'admin' : 'user';
  const accountType = user.account_type === 'external' ? 'external' : 'internal';
  return {
    user: {
      id: user.id, name: user.name, username: user.username,
      email: user.email, role, account_type: accountType,
      user_profile: user.user_profile || 'other',
      feature_profile_id: user.feature_profile_id,
      status: 'active',
      expires_at: user.expires_at,
      avatar_url: user.avatar_url,
    },
    token,
  };
}

export async function logout(): Promise<void> {
  // 服务端无状态，cookie 清除由前端处理
}

export function requireAuth(user: SessionUser | null): asserts user is SessionUser {
  if (!user) throw new AuthError('未登录', 401);
}

export function requireAdmin(user: SessionUser | null): asserts user is SessionUser {
  if (!user) throw new AuthError('未登录', 401);
  if (user.role !== 'admin') throw new AuthError('权限不足', 403);
}

export class AuthError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}
