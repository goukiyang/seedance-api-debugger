import { prisma } from '@/lib/prisma';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { isInternalApiAccount } from './account-eligibility';
import { apiOwnerCanRead, CustomerApiError, loadApiContext, type ApiTx } from './auth';
import { assertMemberApiRenewal } from './member-api-renewal';
import { claimMemberApiKeyInTransaction } from './members';
import { ACCESS_SECONDS, PREFIX, currentAccess, deviceId, hash, issue, parseHandle, readGrant, type Grant, type Product } from './formlab-grants';

export const CLIENT = 'formlab-local';
export const CALLBACK = 'http://127.0.0.1:4386/oauth/callback';
const PRODUCTS: Product[] = ['image', 'model3d'];
const LIFE = 30 * 86400_000;
export class OAuthError extends Error {
  constructor(public code = 'invalid_request', public status = 400) { super(code); }
}
const denied = () => new OAuthError('access_denied', 403);
const invalid = () => new OAuthError('invalid_grant');

export function authorization(p: URLSearchParams) {
  if (p.has('client_secret')) throw new OAuthError('invalid_client');
  const state = p.get('state');
  const challenge = p.get('code_challenge');
  if (p.get('client_id') !== CLIENT) throw new OAuthError('invalid_client');
  if (p.get('redirect_uri') !== CALLBACK || !state || state.length > 512 || !challenge
    || !/^[\w-]{43}$/.test(challenge) || p.get('code_challenge_method') !== 'S256') throw new OAuthError();
  if (p.get('response_type') !== 'code') throw new OAuthError('unsupported_response_type');
  const requested = (p.get('scope') || '').split(' ');
  const products = PRODUCTS.filter(product => requested.includes(product));
  if (!products.length || products.length !== requested.length) throw new OAuthError('invalid_scope');
  return { state, challenge, products };
}

// 同意和换码均按本人当前有效审批计算，后续不得因新获批产品自动扩权。
export async function eligible(tx: ApiTx, owner: string, requested: Product[], bound?: string | null) {
  const user = await tx.user.findUnique({ where: { id: owner } });
  if (!user || !isInternalApiAccount(user)) throw denied();
  await assertMemberApiRenewal(tx, owner);
  const customer = await tx.apiCustomer.findUnique({ where: { user_id: owner } });
  if (!customer?.read_enabled) throw denied();
  const key = await tx.apiKey.findFirst({
    where: { customer_id: customer.id, active: true, expires_at: { gt: new Date() }, ...(bound ? { id: bound } : {}) },
    orderBy: [{ last_used_at: 'desc' }, { created_at: 'asc' }, { id: 'asc' }], select: { id: true, expires_at: true },
  });
  if (bound && !key) throw invalid();
  const products: Product[] = [];
  for (const product of requested) {
    if (product === 'image' && !canUseCompanyTemplates(user)) continue;
    if (!await apiOwnerCanRead(tx, user, product)) continue;
    if (key) {
      try {
        await loadApiContext(tx, key.id, product === 'image' ? 'image:write' : 'model3d:write', [product]);
      } catch (e) {
        if (e instanceof CustomerApiError && e.status === 403) continue;
        throw e;
      }
    }
    products.push(product);
  }
  return { products, key };
}

async function audit(tx: ApiTx, grant: Grant, action: string) {
  await tx.operationLog.create({ data: { operator_id: grant.owner, action: 'formlab_device_' + action,
    target_type: 'FormLabDevice', target_id: grant.id, detail: JSON.stringify({ scope: grant.products.join(' ') }) } });
}

export async function authorize(owner: string, request: ReturnType<typeof authorization>, accepted: string, keyId: string) {
  return prisma.$transaction(async tx => {
    const { products, key } = await eligible(tx, owner, request.products);
    if (!products.length || products.join(' ') !== accepted || (key?.id ?? '') !== keyId) throw denied();
    const id = deviceId(), code = issue('c', id), now = Date.now();
    const grant: Grant = { id, owner, keyId: key?.id ?? null, products, challenge: request.challenge,
      codeHash: hash(code), codeUntil: now + 120_000, created: now, expires: now + LIFE, spent: [] };
    await tx.platformSetting.deleteMany({ where: { updated_by: owner, key: { startsWith: PREFIX },
      created_at: { lt: new Date(now - LIFE) } } });
    await tx.platformSetting.create({ data: { key: PREFIX + id, updated_by: owner, value_json: JSON.stringify(grant) } });
    await audit(tx, grant, 'consent');
    return code;
  });
}

async function remove(tx: ApiTx, grant: Grant, reason: string) {
  await tx.platformSetting.delete({ where: { key: PREFIX + grant.id } });
  await audit(tx, grant, reason);
}

export async function exchange(p: URLSearchParams) {
  const refresh = p.get('grant_type') === 'refresh_token';
  if (!refresh && p.get('grant_type') !== 'authorization_code') throw new OAuthError('unsupported_grant_type');
  const handle = parseHandle(p.get(refresh ? 'refresh_token' : 'code') || '');
  if (!handle || handle.kind !== (refresh ? 'r' : 'c')) throw invalid();
  if (p.has('scope')) throw new OAuthError('invalid_scope');
  const verifier = p.get('code_verifier') || '';
  if (!refresh && (p.get('redirect_uri') !== CALLBACK || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))) throw invalid();

  // SQLite BEGIN IMMEDIATE 串行换码与刷新。重放先提交整台设备的失效，再返回错误。
  const result = await prisma.$transaction(async tx => {
    const grant = await readGrant(tx, handle.id);
    if (!grant) throw invalid();
    if (!refresh) {
      if (grant.codeHash !== handle.digest || grant.challenge !== hash(verifier)) throw invalid();
      if (grant.accessHash) { await remove(tx, grant, 'code_replay'); return null; }
      if (grant.codeUntil <= Date.now()) throw invalid();
    } else if (grant.refreshHash !== handle.digest) {
      if (grant.spent.includes(handle.digest)) await remove(tx, grant, 'refresh_replay');
      return null;
    }
    const { products, key } = await eligible(tx, grant.owner, grant.products, grant.keyId);
    if (!products.length) throw denied();
    // 仅首次同意时明确展示过的领取，复用成员原流程。绝不把长期 Key 返回给客户端。
    const member = key ?? (await claimMemberApiKeyInTransaction(tx, grant.owner, products[0])).key;
    grant.keyId = member.id;
    grant.products = products;
    grant.expires = Math.min(grant.expires, member.expires_at.getTime());
    if (grant.refreshHash) grant.spent.push(grant.refreshHash);
    if (grant.spent.length > 4096) { await remove(tx, grant, 'rotation_limit'); return null; }
    const access = issue('a', grant.id), next = issue('r', grant.id);
    grant.accessHash = hash(access);
    grant.refreshHash = hash(next);
    const remaining = Math.floor((grant.expires - Date.now()) / 1000);
    if (remaining <= 0) throw invalid();
    const expiresIn = Math.min(ACCESS_SECONDS, remaining);
    grant.accessUntil = Math.min(grant.expires, Date.now() + expiresIn * 1000);
    await tx.platformSetting.update({ where: { key: PREFIX + grant.id }, data: { value_json: JSON.stringify(grant) } });
    if (!refresh) await audit(tx, grant, 'linked');
    return { access_token: access, token_type: 'Bearer', expires_in: expiresIn, refresh_token: next,
      refresh_expires_in: remaining, scope: products.join(' '), device_id: grant.id };
  });
  if (!result) throw invalid();
  return result;
}

export async function permissions(header: string | null) {
  const handle = header?.startsWith('Bearer ') && parseHandle(header.slice(7));
  if (!handle || handle.kind !== 'a') throw new OAuthError('invalid_token', 401);
  return prisma.$transaction(async tx => {
    const grant = await currentAccess(tx, { id: handle.id, accessHash: handle.digest });
    if (!grant) throw new OAuthError('invalid_token', 401);
    const { products } = await eligible(tx, grant.owner, grant.products, grant.keyId).catch(error => {
      if (error instanceof OAuthError && error.code === 'invalid_grant') throw new OAuthError('invalid_token', 401);
      throw error;
    });
    return { device_id: grant.id, scope: products.join(' '), expires_at: new Date(grant.accessUntil!).toISOString(),
      permissions: { image: products.includes('image'), model3d: products.includes('model3d') } };
  });
}

export async function revokeToken(token: string) {
  const handle = parseHandle(token);
  if (!handle) return;
  await prisma.$transaction(async tx => {
    const grant = await readGrant(tx, handle.id);
    if (grant && (grant.accessHash === handle.digest || grant.refreshHash === handle.digest)) await remove(tx, grant, 'revoke');
  });
}

export async function revokeDevice(owner: string, id: string) {
  await prisma.$transaction(async tx => {
    const grant = await readGrant(tx, id);
    if (!grant || grant.owner !== owner) throw denied();
    await remove(tx, grant, 'revoke');
  });
}

export async function devices(owner: string) {
  const rows = await prisma.platformSetting.findMany({ where: { updated_by: owner, key: { startsWith: PREFIX } },
    orderBy: { created_at: 'desc' }, select: { value_json: true } });
  return rows.map(row => JSON.parse(row.value_json) as Grant)
    .filter(g => g.owner === owner && g.expires > Date.now() && (g.accessHash || g.codeUntil > Date.now()));
}
