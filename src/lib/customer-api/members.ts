import { prisma } from '@/lib/prisma';
import { readCreditSummary } from '@/lib/credits/policy';
import { queueMemberApiApproval, queueMemberApiSubmissionReceipt } from '@/lib/approvals/feishu-notifications';
import { canUseSoundApi, isInternalApiAccount, memberApiModels } from './account-eligibility';
import { apiProductScopes, CustomerApiError, digest, MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL, MEMBER_SOUND_API_APPROVAL, memberApiApproval, newApiKey, type ApiProduct, type ApiTx } from './auth';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { assertMemberApiRenewal, projectMemberApiRenewal, readMemberApiRenewal } from './member-api-renewal';
import { memberKeySecretSetting, readMemberKeySecret, saveMemberKeySecret } from './member-key-secret';

const boundKeyFields = { id: true, prefix: true, expires_at: true } as const;
type BoundKey = { id: string; prefix: string; expires_at: Date };

async function activeMember(tx: ApiTx, userId: string) {
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!user || !isInternalApiAccount(user) || user.status !== 'active'
    || (user.expires_at && user.expires_at <= new Date())) {
    throw new CustomerApiError('MEMBER_REQUIRED', '请使用有效的站内成员账号。', 403);
  }
  return user;
}

/** The image API never widens who can generate images: it follows the web's own image permission. */
function assertProductAllowed(user: Awaited<ReturnType<typeof activeMember>>, product: ApiProduct) {
  if (product === 'sound' && !canUseSoundApi(user)) throw new CustomerApiError('MEMBER_REQUIRED', '仅限站内成员使用。', 403);
  if (product === 'image' && !canUseCompanyTemplates(user)) {
    throw new CustomerApiError('IMAGE_ACCESS_REQUIRED', '当前账号没有站内生图权限，不能申请图片 API。', 403);
  }
}

async function requireMemberApiAccount(tx: ApiTx, userId: string) {
  const customer = await tx.apiCustomer.findUnique({ where: { user_id: userId } });
  if (!customer?.read_enabled) throw new CustomerApiError('MEMBER_API_UNAVAILABLE', '此账号的 API 接入暂不可用。', 409);
  return customer;
}

async function productStatus(userId: string, product: ApiProduct, eligible: boolean, readEnabled: boolean, key: BoundKey | null) {
  const approval = await memberApiApproval(prisma, userId, product);
  const approved = approval?.status === 'approved' && approval.effect_status === 'applied';
  return {
    eligible,
    status: approval?.status || 'unrequested',
    decisionReason: approval?.decision_reason || null,
    key: approved ? key : null,
    canCreate: eligible && approved && readEnabled,
  };
}

/** Top-level fields stay the video status for existing clients; `products` carries both. */
export async function memberApiStatus(userId: string) {
  const user = await activeMember(prisma, userId);
  const [credits, customer, currentRenewal] = await Promise.all([
    readCreditSummary(prisma, userId),
    prisma.apiCustomer.findUnique({ where: { user_id: userId }, include: { keys: {
      where: { active: true }, select: boundKeyFields, orderBy: [{ last_used_at: 'desc' }, { created_at: 'asc' }, { id: 'asc' }],
    } } }),
    readMemberApiRenewal(prisma, userId),
  ]);
  const now = new Date();
  const boundKey = customer?.keys.find(key => key.expires_at > now) ?? customer?.keys[0] ?? null;
  const saved = boundKey && await prisma.platformSetting.findUnique({ where: { key: memberKeySecretSetting(boundKey.id) }, select: { key: true } });
  const accountKey = boundKey ? { ...boundKey, copyable: Boolean(saved) } : null;
  const readEnabled = customer?.read_enabled ?? false;
  const [video, image, model3d, sound] = await Promise.all([
    productStatus(userId, 'video', true, readEnabled, accountKey),
    productStatus(userId, 'image', canUseCompanyTemplates(user), readEnabled, accountKey),
    productStatus(userId, 'model3d', true, readEnabled, accountKey),
    productStatus(userId, 'sound', canUseSoundApi(user), readEnabled, accountKey),
  ]);
  const renewal = projectMemberApiRenewal(currentRenewal);
  if (renewal && renewal.status !== 'active') {
    video.canCreate = false;
    image.canCreate = false;
    model3d.canCreate = false;
    sound.canCreate = false;
  }
  return { ...video, accountKey, available: credits.available, products: { video, image, model3d, sound }, ...(renewal ? { renewal } : {}) };
}

export async function requestMemberApi(userId: string, product: ApiProduct = 'video') {
  return prisma.$transaction(async tx => {
    const user = await activeMember(tx, userId);
    assertProductAllowed(user, product);
    const prior = await memberApiApproval(tx, userId, product);
    if (prior?.status === 'pending' || prior?.status === 'approved') return;
    let customer = await tx.apiCustomer.findUnique({ where: { user_id: userId } });
    if (!customer) {
      const project = await tx.project.create({ data: {
        name: 'API 视频', type: 'personal', visibility: 'private', work_audience: 'private',
        owner_user_id: userId, created_by: userId,
      } });
      const card = await tx.videoCard.create({ data: {
        project_id: project.id, title: 'API 视频', owner_user_id: userId, created_by: userId,
      } });
      customer = await tx.apiCustomer.create({ data: {
        name: user.name || user.username, user_id: userId, project_id: project.id, video_card_id: card.id, timezone: 'Asia/Shanghai',
      } });
    }
    if (product === 'sound') {
      if (!customer.read_enabled) throw new CustomerApiError('CUSTOMER_BLOCKED', '此账号的 API 接入已停用。', 403);
      await tx.approvalRecord.create({ data: {
        type: MEMBER_SOUND_API_APPROVAL, requester_user_id: userId,
        status: 'approved', effect_status: 'applied', approved_at: new Date(),
        decision_reason: '免费音效库自动通过', scope_json: JSON.stringify({ customer_id: customer.id, product }),
      } });
      return;
    }
    const approval = await tx.approvalRecord.create({ data: {
      type: product === 'model3d' ? MEMBER_MODEL3D_API_APPROVAL : MEMBER_API_APPROVAL, requester_user_id: userId, scope_json: JSON.stringify({ customer_id: customer.id, product }),
    } });
    await queueMemberApiApproval(tx, approval.id, user);
    await queueMemberApiSubmissionReceipt(tx, approval.id, user.id);
  });
}

export const MEMBER_API_WEB_SELF_APPROVER_KEY = 'member-api-web-self-approver:v1';

export async function canApproveOwnMemberApiOnWeb(tx: Pick<ApiTx, 'platformSetting'>, userId: string) {
  const grant = await tx.platformSetting.findUnique({
    where: { key: MEMBER_API_WEB_SELF_APPROVER_KEY },
    select: { value_json: true },
  });
  return grant?.value_json === JSON.stringify(userId);
}

export async function assertMemberApiApprovalReady(
  tx: ApiTx, approverId: string, memberId: string, decisionSource?: 'web',
) {
  const administrator = await tx.user.findUnique({ where: { id: approverId }, select: { role: true, status: true, expires_at: true } });
  if (administrator?.role !== 'admin' || administrator.status !== 'active'
    || (administrator.expires_at && administrator.expires_at <= new Date())) {
    throw new CustomerApiError('ADMIN_REQUIRED', '只有管理员可以审批 API 使用权限。', 403);
  }
  if (approverId === memberId && (decisionSource !== 'web' || !await canApproveOwnMemberApiOnWeb(tx, approverId))) {
    throw new CustomerApiError('OTHER_APPROVER_REQUIRED', '请由其他管理员审批这笔 API 申请。', 403);
  }
  await activeMember(tx, memberId);
  await requireMemberApiAccount(tx, memberId);
}

export function claimMemberApiKey(userId: string, product: ApiProduct = 'video') {
  return prisma.$transaction(tx => claimMemberApiKeyInTransaction(tx, userId, product));
}

export async function claimMemberApiKeyInTransaction(tx: ApiTx, userId: string, product: ApiProduct) {
  const user = await activeMember(tx, userId);
  await assertMemberApiRenewal(tx, userId);
  assertProductAllowed(user, product);
  const approval = await memberApiApproval(tx, userId, product);
  if (approval?.status !== 'approved' || approval.effect_status !== 'applied') {
    throw new CustomerApiError('APPROVAL_REQUIRED', 'API 使用权限尚未批准。', 403);
  }
  const customer = await requireMemberApiAccount(tx, userId);
  // An expired key can no longer call anything; claiming a new one retires it instead of asking for a revoke first.
  await tx.apiKey.updateMany({ where: { customer_id: customer.id, active: true, expires_at: { lte: new Date() } }, data: { active: false } });
  if (await tx.apiKey.findFirst({ where: { customer_id: customer.id, active: true }, select: { id: true } })) {
    throw new CustomerApiError('KEY_ALREADY_BOUND', '账号已绑定 Key，请在个人页核对。', 409);
  }
  const secret = newApiKey(product);
  const expiresAt = new Date(Math.min(user.expires_at?.getTime() ?? Infinity, Date.now() + 365 * 86_400_000));
  const key = await tx.apiKey.create({ data: {
    customer_id: customer.id, name: '成员 API Key', product,
    agent_id: product === 'image' ? 'member-image-api' : 'member-api', digest: secret.digest, prefix: secret.prefix,
    expires_at: expiresAt, scopes_json: JSON.stringify(apiProductScopes(product)),
    models_json: JSON.stringify(memberApiModels(product)), requests_per_minute: 30,
  }, select: boundKeyFields });
  await saveMemberKeySecret(tx, userId, key.id, secret.token);
  await tx.operationLog.create({ data: {
    operator_id: userId, action: 'customer_api_member_issue_key', target_type: 'ApiKey', target_id: key.id,
    detail: JSON.stringify({ product }),
  } });
  return { token: secret.token, key };
}

/** The signed-in owner can copy or restore the same key, never issue a replacement here. */
export function copyMemberApiKey(userId: string, keyId: string, original?: unknown) {
  return prisma.$transaction(async tx => {
    await activeMember(tx, userId);
    await assertMemberApiRenewal(tx, userId);
    const customer = await requireMemberApiAccount(tx, userId);
    const key = await tx.apiKey.findFirst({ where: { id: keyId, customer_id: customer.id, active: true, expires_at: { gt: new Date() } } });
    if (!key) throw new CustomerApiError('INVALID_KEY', 'Key 无效或已失效，请刷新个人页核对。', 409);
    if (original !== undefined) {
      if (typeof original !== 'string' || original.length > 200 || digest(original.trim()) !== key.digest) {
        throw new CustomerApiError('KEY_ORIGINAL_MISMATCH', '原 Key 与当前账号绑定的 Key 不一致。');
      }
      await saveMemberKeySecret(tx, userId, key.id, original.trim());
    }
    const token = await readMemberKeySecret(tx, userId, key.id);
    if (digest(token) !== key.digest) throw new CustomerApiError('KEY_COPY_UNAVAILABLE', '原 Key 核对失败，请重新补录原 Key。', 409);
    return { token, key: { id: key.id, prefix: key.prefix, expires_at: key.expires_at, copyable: true } };
  });
}

export function revokeMemberApiKey(userId: string, keyId: string) {
  return prisma.$transaction(async tx => {
    await activeMember(tx, userId);
    const changed = await tx.apiKey.updateMany({
      where: { id: keyId, active: true, customer: { user_id: userId } }, data: { active: false },
    });
    if (changed.count) {
      await tx.platformSetting.deleteMany({ where: { key: memberKeySecretSetting(keyId) } });
      await tx.operationLog.create({ data: {
        operator_id: userId, action: 'customer_api_member_revoke_key', target_type: 'ApiKey', target_id: keyId,
      } });
    }
  });
}
