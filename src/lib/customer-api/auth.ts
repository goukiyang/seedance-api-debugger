import { currentAccess, parseHandle, type Binding } from './formlab-grants';
import { createHash, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import type { Prisma, User } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/lib/auth/session';
import { canUseSoundApi, isInternalApiAccount, memberApiModels, PUBLIC_IP_MODEL, PUBLIC_STANDARD_MODEL } from './account-eligibility';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { assertMemberApiRenewal, MemberApiRenewalError } from './member-api-renewal';

/** Token prefixes identify issued credentials. Internal product access follows the account's approvals. */
export const API_PRODUCTS = ['video', 'image', 'model3d', 'sound'] as const;
export type ApiProduct = typeof API_PRODUCTS[number];
export const API_SCOPES = ['models:read', 'assets:write', 'video:write', 'video:read', 'content:read', 'usage:read'] as const;
export const IMAGE_API_SCOPES = ['models:read', 'assets:write', 'image:write', 'image:read', 'content:read', 'usage:read'] as const;
export const MODEL3D_API_SCOPES = ['models:read', 'assets:write', 'model3d:write', 'model3d:read', 'content:read', 'usage:read'] as const;
export type ApiScope = typeof API_SCOPES[number] | typeof IMAGE_API_SCOPES[number] | typeof MODEL3D_API_SCOPES[number];
export const API_PRODUCT_LABELS: Record<ApiProduct, string> = { video: '视频', image: '图片', model3d: '3D', sound: '音效' };
const TOKEN_PREFIX: Record<ApiProduct, string> = { video: 'sd2_live_', image: 'sd2_img_', model3d: 'sd2_3d_', sound: 'sd2_sfx_' };
export function apiProductScopes(product: ApiProduct): readonly ApiScope[] { return product === 'sound' ? ['content:read'] : product === 'model3d' ? MODEL3D_API_SCOPES : product === 'image' ? IMAGE_API_SCOPES : API_SCOPES; }
export function isApiProduct(value: unknown): value is ApiProduct { return typeof value === 'string' && (API_PRODUCTS as readonly string[]).includes(value); }
export type ApiTx = Prisma.TransactionClient;
export const MEMBER_API_APPROVAL = 'member_api_access';
export const MEMBER_SOUND_API_APPROVAL = 'member_sound_api_access';
export const MEMBER_MODEL3D_API_APPROVAL = 'member_3d_api_access';
export const CUSTOMER_API_REQUEST_PREFIX = 'customer-api:';

/** Approval scope records the product; records written before products existed are video approvals. */
export function memberApiApprovalProduct(scopeJson: string | null | undefined): ApiProduct {
  try { const value = JSON.parse(scopeJson || '{}'); return value?.product === 'sound' ? 'sound' : value?.product === 'model3d' ? 'model3d' : value?.product === 'image' ? 'image' : 'video'; }
  catch { return 'video'; }
}

export async function memberApiApproval(tx: ApiTx, userId: string, product: ApiProduct = 'video') {
  const rows = await tx.approvalRecord.findMany({
    where: { requester_user_id: userId, type: product === 'sound' ? MEMBER_SOUND_API_APPROVAL : product === 'model3d' ? MEMBER_MODEL3D_API_APPROVAL : MEMBER_API_APPROVAL },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, effect_status: true, decision_reason: true, scope_json: true },
  });
  const latest = rows.find(row => memberApiApprovalProduct(row.scope_json) === product);
  if (!latest) return null;
  const { scope_json: _scope, ...approval } = latest;
  return approval;
}

export async function apiOwnerCanRead(tx: ApiTx, owner: Pick<User, 'id' | 'status' | 'role' | 'account_type' | 'expires_at'>, product: ApiProduct = 'video') {
  if (owner.status !== 'active' || (owner.expires_at && owner.expires_at <= new Date())) return false;
  if (owner.account_type === 'external') return product !== 'sound' && product !== 'model3d' && owner.role === 'user';
  if (!isInternalApiAccount(owner)) return false;
  const approval = await memberApiApproval(tx, owner.id, product);
  return approval?.status === 'approved' && approval.effect_status === 'applied';
}

export class CustomerApiError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}

export function apiError(error: unknown, retry?: string) {
  const known = error instanceof CustomerApiError || error instanceof MemberApiRenewalError;
  return NextResponse.json({ error: {
    code: known ? error.code : 'SERVICE_UNAVAILABLE',
    message: known ? error.message : '服务暂不可用，请保留原请求号查询。',
    ...(retry ? { submission_status: 'rejected', retry } : {}),
  } }, { status: known ? error.status : 503, headers: {
    'Cache-Control': 'no-store', ...(known && error.status === 429 ? { 'Retry-After': '60' } : {}),
  } });
}

export function apiJson(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export function isMemberApiSessionWrite(request: Request, actorId: string) {
  const origin = request.headers.get('origin');
  if (!origin || request.headers.get('x-app-session-user') !== actorId
    || request.headers.get('sec-fetch-site') === 'cross-site') return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.host === request.headers.get('host');
  } catch {
    return false;
  }
}

export function stringList(value: string): string[] {
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) && parsed.every(v => typeof v === 'string') ? parsed : []; }
  catch { return []; }
}

export function digest(value: string) { return createHash('sha256').update(value).digest('hex'); }

export function newApiKey(product: ApiProduct = 'video') {
  const token = `${TOKEN_PREFIX[product]}${randomBytes(32).toString('base64url')}`;
  return { token, digest: digest(token), prefix: token.slice(0, 17) };
}

export async function loadApiContext(tx: ApiTx, keyId: string, scope: ApiScope, products: readonly ApiProduct[]) {
  const key = await tx.apiKey.findUnique({ where: { id: keyId }, include: { customer: { include: { user: true } } } });
  if (!key || !key.active || key.expires_at.getTime() <= Date.now() || !isApiProduct(key.product)) throw new CustomerApiError('INVALID_KEY', 'Key 无效或已失效。', 401);
  const customer = key.customer;
  const owner = customer.user;
  const issuedProduct = key.product;
  const internal = isInternalApiAccount(owner);
  if (!internal && !products.includes(issuedProduct)) throw productMismatch(products);
  if (!customer.read_enabled) throw new CustomerApiError('CUSTOMER_BLOCKED', '客户访问已停用。', 403);
  if (internal) await assertMemberApiRenewal(tx, owner.id);
  const requestedProducts = products.includes(issuedProduct)
    ? [issuedProduct, ...products.filter(product => product !== issuedProduct)] : products;
  let product: ApiProduct | undefined;
  for (const requested of requestedProducts) {
    if (requested !== issuedProduct && !internal) continue;
    if (requested === 'sound' && !canUseSoundApi(owner)) continue;
    if (requested === 'image' && (scope === 'image:write' || requested !== issuedProduct) && !canUseCompanyTemplates(owner)) continue;
    if (await apiOwnerCanRead(tx, owner, requested)) { product = requested; break; }
  }
  if (!product) {
    if (!products.includes(issuedProduct)) throw productMismatch(products);
    throw new CustomerApiError('CUSTOMER_BLOCKED', '此账号的 API 权限未开放或已停用。', 403);
  }
  const issuedScope = product !== issuedProduct && scope.startsWith(product + ':')
    ? issuedProduct + scope.slice(product.length) : scope;
  // A member whose first grant was sound can later receive separate paid grants.
  const scopes = stringList(key.scopes_json);
  const allowed = internal && issuedProduct === 'sound' && product !== issuedProduct
    ? scopes.includes('content:read') && apiProductScopes(product).includes(scope)
    : scopes.includes(issuedScope);
  if (!allowed) throw new CustomerApiError('SCOPE_DENIED', 'Key 没有此操作权限。', 403);
  const project = await tx.project.findUnique({ where: { id: customer.project_id } });
  const card = await tx.videoCard.findUnique({ where: { id: customer.video_card_id } });
  if (!project || project.owner_user_id !== owner.id || project.type !== 'personal' || project.visibility !== 'private'
    || !card || card.project_id !== project.id || card.owner_user_id !== owner.id) {
    throw new CustomerApiError('CUSTOMER_CONFIGURATION', '客户归属配置不可用。', 503);
  }
  const user: SessionUser = {
    // Bearer access stays limited to the key holder's resources, including for administrators.
    id: owner.id, name: owner.name, username: owner.username, email: owner.email, role: 'user',
    account_type: owner.account_type === 'external' ? 'external' : 'internal',
    user_profile: owner.user_profile, feature_profile_id: owner.feature_profile_id, status: 'active', expires_at: owner.expires_at,
  };
  const productKey = product === issuedProduct ? key : { ...key, models_json: JSON.stringify(memberApiModels(product)) };
  return { key: productKey, customer, user, product };
}

function productMismatch(products: readonly ApiProduct[]) {
  return new CustomerApiError('KEY_PRODUCT_MISMATCH', `此账号尚未开通${products.map(p => API_PRODUCT_LABELS[p]).join('或')} API。`, 403);
}

export type ApiContext = Awaited<ReturnType<typeof loadApiContext>> & { device?: Binding };

function invalidDevice() {
  return new CustomerApiError('INVALID_TOKEN', '设备授权失效，请刷新或重新授权。', 401);
}

export async function recheckApiContext(tx: ApiTx, context: ApiContext, scope: ApiScope) {
  if (context.device) {
    const grant = await currentAccess(tx, context.device);
    if (!grant || grant.owner !== context.user.id || grant.keyId !== context.key.id
      || !grant.products.some(product => product === context.product)) throw invalidDevice();
  }
  const fresh = await loadApiContext(tx, context.key.id, scope, [context.product]);
  if (fresh.customer.id !== context.customer.id || fresh.user.id !== context.user.id) throw new CustomerApiError('INVALID_KEY', 'Key 归属已变化。', 401);
  return context.device ? { ...fresh, device: context.device } : fresh;
}

/** `products` lists the endpoint's accepted grants; shared endpoints accept either grant. */
export async function authenticateCustomerApi(request: Request, scope: ApiScope, products: readonly ApiProduct[] = ['video']) {
  const url = new URL(request.url);
  if (['key', 'api_key', 'token', 'access_token'].some(k => url.searchParams.has(k))) throw new CustomerApiError('HEADER_REQUIRED', 'Key 仅允许放在 Authorization 请求头。', 400);
  const bearer = request.headers.get('authorization') || '';
  const handle = bearer.startsWith('Bearer fl_a.') ? parseHandle(bearer.slice(7)) : null;
  if (handle) {
    const device = { id: handle.id, accessHash: handle.digest };
    return prisma.$transaction(async tx => {
      const grant = await currentAccess(tx, device);
      if (!grant?.keyId) throw invalidDevice();
      const permitted = grant.products.filter(product => products.includes(product));
      const path = url.pathname;
      const permittedPath = (path.startsWith('/api/v1/images/') && permitted.includes('image'))
        || (path.startsWith('/api/v1/3d/') && permitted.includes('model3d'))
        || (scope === 'assets:write' && /^\/api\/v1\/assets\/uploads(?:\/|$)/.test(path));
      if (!permitted.length || !permittedPath) throw new CustomerApiError('SCOPE_DENIED', '设备未获此权限。', 403);
      const context = await rateLimitedContext(tx, grant.keyId, scope, permitted);
      if (context.user.id !== grant.owner || context.user.account_type !== 'internal') throw invalidDevice();
      return { ...context, device };
    });
  }
  const presented = API_PRODUCTS.find(product => new RegExp(`^Bearer ${TOKEN_PREFIX[product]}[A-Za-z0-9_-]{43}$`).test(bearer));
  if (!presented) throw new CustomerApiError('INVALID_KEY', '需要有效的 Bearer Key。', 401);
  const key = await prisma.apiKey.findUnique({ where: { digest: digest(bearer.slice(7)) }, select: { id: true } });
  if (!key) {
    if (!products.includes(presented)) throw productMismatch(products);
    throw new CustomerApiError('INVALID_KEY', 'Key 无效或已失效。', 401);
  }
  return prisma.$transaction(tx => rateLimitedContext(tx, key.id, scope, products));
}

async function rateLimitedContext(tx: ApiTx, keyId: string, scope: ApiScope, products: readonly ApiProduct[]) {
  // Acquire the SQLite writer before reading the window; all processes share this limit.
  await tx.apiKey.update({ where: { id: keyId }, data: { window_count: { increment: 0 } } });
  const context = await loadApiContext(tx, keyId, scope, products);
  const now = new Date();
  const sameWindow = context.key.window_start && now.getTime() - context.key.window_start.getTime() < 60_000;
  const count = sameWindow ? context.key.window_count : 0;
  if (context.key.requests_per_minute <= 0 || count >= context.key.requests_per_minute) throw new CustomerApiError('RATE_LIMIT', '请求过于频繁，请稍后继续查询原请求。', 429);
  await tx.apiKey.update({ where: { id: keyId }, data: { window_start: sameWindow ? context.key.window_start : now, window_count: count + 1, last_used_at: now } });
  return context;
}

export function apiModelAllowed(context: ApiContext, model: string) {
  const models = stringList(context.key.models_json);
  if (model === PUBLIC_STANDARD_MODEL && context.user.account_type === 'internal') {
    // The same approved member video Key can use ordinary generation without reissuing older keys.
    return context.product === 'video' && (models.includes(PUBLIC_STANDARD_MODEL) || models.includes(PUBLIC_IP_MODEL));
  }
  return models.includes(model)
    && (context.user.account_type !== 'external' || stringList(context.customer.models_json).includes(model));
}

export function assertModel(context: ApiContext, model: string) {
  if (!apiModelAllowed(context, model)) {
    throw new CustomerApiError('MODEL_DENIED', '该型号未开放给此 Key。', 403);
  }
}

export async function assertNewAdmission(tx: ApiTx, context: ApiContext) {
  if (context.user.account_type === 'internal') return null;
  const global = await tx.apiConfiguration.findUnique({ where: { id: 'global' } });
  const c = context.customer;
  if (!global?.enabled || !global.license_confirmed || !c.create_enabled || !c.license_confirmed) throw new CustomerApiError('CREATION_DISABLED', '新请求暂未开放；已有任务仍可查询。', 403);
  if (![c.points_per_cny, c.max_task_points, c.daily_points, c.monthly_points, c.concurrency_limit, global.concurrency_limit]
    .every(v => typeof v === 'number' && Number.isFinite(v) && v > 0)
    || !c.storage_limit_bytes || c.storage_limit_bytes <= BigInt(0) || !c.upload_limit_bytes || c.upload_limit_bytes <= BigInt(0)
    || !global.storage_limit_bytes || global.storage_limit_bytes <= BigInt(0) || !global.max_output_bytes || global.max_output_bytes <= BigInt(0)
    || !c.retention_policy?.trim()) throw new CustomerApiError('CONFIGURATION_REQUIRED', '价格、额度或媒体保留规则尚未配置完整。', 503);
  return global;
}

export async function readJson(request: Request, maxBytes = 64 * 1024): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new CustomerApiError('INVALID_BODY', '需要 JSON 请求正文。');
  const reader = request.body?.getReader();
  if (!reader) throw new CustomerApiError('INVALID_BODY', '请求正文为空。');
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new CustomerApiError('BODY_TOO_LARGE', '请求正文过大。', 413); } chunks.push(part.value); }
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape');
    return parsed as Record<string, unknown>;
  } catch (error) { if (error instanceof CustomerApiError) throw error; throw new CustomerApiError('INVALID_BODY', 'JSON 请求正文无效。'); }
  finally { reader.releaseLock(); }
}

export function requestId(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(value)) throw new CustomerApiError('REQUEST_ID_REQUIRED', '原请求号需为 8–128 位字母、数字或 . _ : -。');
  return value;
}
