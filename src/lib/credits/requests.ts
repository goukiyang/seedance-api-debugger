import { projectDisplayName } from '../projects/display';
import { SPECIAL_KIND, SPECIAL_LIMIT, projectLabel, validProjectAmount, type ProjectGrant } from './request-rules';
import { creditLink, creditUrl } from './request-cards';
import { randomBytes } from 'node:crypto';
import { Prisma, type User } from '@prisma/client';
import { prisma } from '../prisma';
import { addCredits, assertCreditWriteback } from './precision';
import { getCreditSummary } from './policy';
import { createInAppNotification } from '../notifications';
import { MAX_FEISHU_GRANT, canRequestCredits, CreditRequestError, MULTIVIEW_1080P_KIND, MULTIVIEW_1080P_TTL_MS, validGrantAmount } from './request-rules';
import { creditKeypadCard, creditApprovalCard, creditConfirmationCard, creditResultCard } from './request-cards';

const nonce = () => randomBytes(24).toString('hex');
export function creditRequestsConfigured() {
  return process.env.CREDIT_REQUESTS_ENABLED === 'true'
    && Boolean(process.env.CREDIT_REQUEST_APPROVER_ID && process.env.FEISHU_APP_ID
      && process.env.FEISHU_APP_SECRET && process.env.FEISHU_ALLOWED_TENANT_KEY
      && (process.env.CREDIT_CALLBACK_MODE === 'relay-v1'
        || (process.env.FEISHU_CREDIT_ENCRYPT_KEY && process.env.FEISHU_CREDIT_VERIFICATION_TOKEN)));
}

function active(user: User | null): asserts user is User {
  if (!user || user.status !== 'active' || (user.expires_at && user.expires_at <= new Date())) {
    throw new CreditRequestError('账号当前不可用', 403);
  }
}

export async function parties(tx: Prisma.TransactionClient, userId: string, approverId: string, kind = MULTIVIEW_1080P_KIND) {
  const user = await tx.user.findUnique({ where: { id: userId } });
  const approver = await tx.user.findUnique({ where: { id: approverId } });
  active(user); active(approver);
  if (approver.role !== 'admin' || approverId !== process.env.CREDIT_REQUEST_APPROVER_ID) {
    throw new CreditRequestError('审批人配置已变更，请联系管理员', 403);
  }
  const tenant = process.env.FEISHU_ALLOWED_TENANT_KEY;
  const emailApplicant = (kind === 'credits' || kind === SPECIAL_KIND) && !user.feishu_open_id && Boolean(user.email);
  if (!approver.feishu_open_id || !tenant || approver.feishu_tenant_key !== tenant
    || (!emailApplicant && (user.account_type !== 'internal' || !user.feishu_open_id || user.feishu_tenant_key !== tenant))) {
    throw new CreditRequestError('请使用已绑定公司飞书的有效账号', 403);
  }
  return { user, approver };
}

type SpecialInput = { operationId: unknown; projectId?: unknown; projectName?: unknown; requested: unknown };

async function projectName(tx: Prisma.TransactionClient, user: User, id: string) {
  const project = await tx.project.findFirst({ where: { id, status: 'active', type: { not: 'system' },
    OR: [{ owner_user_id: user.id }, { type: { in: ['team', 'public'] }, members: { some: { user_id: user.id, status: 'active' } } }] },
    select: { name: true, type: true } });
  if (!project) throw new CreditRequestError('项目已不可用或申请人已无权访问', 403);
  return projectDisplayName({ ...project, owner: user });
}

// Only project_credits_v1 encodes a structured snapshot. Ordinary purposes stay plain text.
function snapshot(row: { kind: string; purpose: string }) {
  if (row.kind !== SPECIAL_KIND) return undefined;
  return JSON.parse(row.purpose) as ProjectGrant;
}

export async function submitCreditRequest(userId: string, purpose: unknown, special?: SpecialInput) {
  if (!creditRequestsConfigured()) throw new CreditRequestError('积分申请暂未开放，请联系管理员', 503);
  if (typeof purpose !== 'string' || !purpose.trim() || purpose.trim().length > 300) {
    throw new CreditRequestError('请填写 1 至 300 字的用途');
  }
  const reason = purpose.trim();
  let proposal: ProjectGrant | undefined;
  let id: string | undefined;
  let key = userId;
  if (special) {
    if (typeof special.operationId !== 'string' || !/^[0-9a-f-]{36}$/.test(special.operationId)) throw new CreditRequestError('申请编号无效');
    if (!validProjectAmount(special.requested)) throw new CreditRequestError(`请输入 1 至 ${SPECIAL_LIMIT} 的整数`);
    const projectId = typeof special.projectId === 'string' ? special.projectId.trim() : null;
    const name = typeof special.projectName === 'string' ? special.projectName.trim() : '';
    if (special.projectId != null ? !projectId || !!name : !name || name.length > 80 || /[\r\n]/.test(name)) {
      throw new CreditRequestError('请选择已有项目或填写 1 至 80 字的临时项目名称');
    }
    proposal = { projectId, projectName: name, requested: special.requested, purpose: reason };
    id = 'special:' + userId + ':' + special.operationId;
    key = JSON.stringify([SPECIAL_KIND, userId, projectId, name]);
  }
  const kind = proposal ? SPECIAL_KIND : 'credits';
  const project = proposal;
  const existingRequest = async (tx: Prisma.TransactionClient) => {
    if (id && project) {
      const prior = await tx.creditRequest.findUnique({ where: { id } });
      if (prior) {
        const p = snapshot(prior)!;
        if (p.projectId !== project.projectId || (!p.projectId && p.projectName !== project.projectName)
          || p.requested !== project.requested || p.purpose !== reason) throw new CreditRequestError('同一编号的申请内容不一致，请查看原单', 409);
        return prior;
      }
    }
    const pending = await tx.creditRequest.findUnique({ where: { pending_key: key } });
    if (pending && project) {
      const p = snapshot(pending)!;
      throw new CreditRequestError(`该项目已有待审批申请（${p.requested} 点，${p.purpose}），本次未提交`, 409);
    }
    return pending;
  };
  try {
    return await prisma.$transaction(async (tx) => {
      const { user, approver } = await parties(tx, userId, process.env.CREDIT_REQUEST_APPROVER_ID!, kind);
      if (project && user.id === approver.id) throw new CreditRequestError('特殊项目需由其他管理员审批，当前没有独立审批人', 403);
      const existing = await existingRequest(tx);
      if (existing) return existing;
      if (project?.projectId) project.projectName = await projectName(tx, user, project.projectId);
      const summary = await getCreditSummary(tx, user);
      if (!project) {
        if (!canRequestCredits(summary.available)) throw new CreditRequestError('可用积分少于 500 点时才可申请', 409);
        const recent = await tx.creditRequest.findFirst({ where: { user_id: userId, kind: { not: SPECIAL_KIND }, created_at: { gte: new Date(Date.now() - 60_000) } } });
        if (recent) throw new CreditRequestError('提交过于频繁，请一分钟后重试', 429);
      }
      const request = await tx.creditRequest.create({ data: {
        user_id: userId, approver_id: approver.id, id, kind, pending_key: key, purpose: project ? JSON.stringify(project) : reason,
        // Empty applicant ID is a site-only credits request, never a fabricated Feishu identity.
        available_at_submit: summary.available, nonce: nonce(), applicant_open_id: user.feishu_open_id || '',
        approver_open_id: approver.feishu_open_id!, tenant_key: approver.feishu_tenant_key!, app_id: process.env.FEISHU_APP_ID!,
      } });
      const card = creditApprovalCard({ id: request.id, nonce: request.nonce, name: user.name, purpose: reason, project, available: summary.available });
      await tx.creditRequestDelivery.create({ data: {
        request_id: request.id, kind: 'approval',
        payload_json: JSON.stringify({ receive_id: request.approver_open_id, msg_type: 'interactive', content: JSON.stringify(card) }),
      } });
      await createInAppNotification(tx, { targetUserId: approver.id, actorUserId: userId, type: 'credit_request',
        title: project ? '特殊项目积分申请' : '收到积分申请', body: project ? `${projectLabel(project)} · ${project.requested} 点 · ${reason}` : reason, metadata: { request_id: request.id, href: project ? creditLink(request.id) : '/points' } });
      await tx.operationLog.create({ data: { operator_id: userId, action: 'credit_request_submit', target_type: 'CreditRequest', target_id: request.id } });
      return request;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const existing = await existingRequest(prisma);
      if (existing) return existing;
    }
    throw error;
  }
}

export async function handleCreditDecision(input: {
  requestId: string; actorId?: string; openId?: string; nonce?: string;
  digits?: unknown;
  action: 'keypad' | 'choices' | 'prepare' | 'confirm' | 'back' | 'reject' | 'withdraw' | 'approve_1080p';
  amount?: unknown; confirmationNonce?: string; reason?: string;
}) {
  if (input.action !== 'withdraw' && !creditRequestsConfigured()) throw new CreditRequestError('积分审批暂不可用', 503);
  return prisma.$transaction(async (tx) => {
    const request = await tx.creditRequest.findUnique({ where: { id: input.requestId } });
    if (!request) throw new CreditRequestError('申请不存在', 404);
    const project = snapshot(request);
    if (!project && request.kind !== 'credits' && request.kind !== MULTIVIEW_1080P_KIND) throw new CreditRequestError('申请类型无效');
    const withdrawing = input.action === 'withdraw';
    if (withdrawing) {
      if (input.actorId !== request.user_id) throw new CreditRequestError('无权撤回这条申请', 403);
    } else {
      if (input.actorId ? input.actorId !== request.approver_id : !input.openId || input.openId !== request.approver_open_id || (!project && input.nonce !== request.nonce)) {
        throw new CreditRequestError('无权审批这条申请', 403);
      }
    }
    if (project && !withdrawing && request.user_id === request.approver_id) throw new CreditRequestError('不能审批本人申请', 403);
    if (project && request.status !== 'pending') {
      const message = projectLabel(project) + ' · ' + (request.status === 'approved' ? `已到账 ${request.amount} 点` : request.status === 'withdrawn' ? '已撤回' : '已驳回');
      return { message, card: creditResultCard(message) };
    }
    if (project && !withdrawing && input.nonce !== request.nonce) throw new CreditRequestError('审批内容已更新，请打开站内原单重新核对', 409);
    if (request.status !== 'pending') return { message: '申请已经处理，无需重复操作', card: creditResultCard('申请已经处理，无需重复操作') };
    if (withdrawing) {
      const user = await tx.user.findUnique({ where: { id: input.actorId } });
      active(user);
      const claimed = await tx.creditRequest.updateMany({ where: { id: request.id, status: 'pending' }, data: {
        status: 'withdrawn', pending_key: null, decided_at: new Date(), confirmation_nonce: null, confirmation_until: null,
      } });
      if (claimed.count !== 1) throw new CreditRequestError('申请已经处理，请刷新', 409);
      await tx.creditRequestDelivery.updateMany({ where: { request_id: request.id, kind: 'approval', status: { in: ['pending', 'retry'] } },
        data: { status: 'cancelled', lease_until: null, lease_token: null } });
      await tx.operationLog.create({ data: { operator_id: user.id, action: 'credit_request_withdrawn', target_type: 'CreditRequest', target_id: request.id } });
      return { message: '申请已撤回', card: creditResultCard('申请已撤回') };
    }
    const { user, approver } = await parties(tx, request.user_id, request.approver_id, request.kind);
    const applicantChanged = request.applicant_open_id
      ? user.feishu_open_id !== request.applicant_open_id || user.feishu_tenant_key !== request.tenant_key
      : request.kind !== 'credits' && !project;
    if (request.app_id !== process.env.FEISHU_APP_ID || applicantChanged
      || approver.feishu_open_id !== request.approver_open_id || approver.feishu_tenant_key !== request.tenant_key) {
      throw new CreditRequestError('飞书身份发生变更，请联系管理员', 409);
    }
    if (request.kind === MULTIVIEW_1080P_KIND) return decideMultiview1080p(tx, request, user, approver, input.action, input.reason);
    if (input.action === 'approve_1080p') throw new CreditRequestError('不支持此操作');
    if (project?.projectId && (input.action === 'prepare' || input.action === 'confirm')) await projectName(tx, user, project.projectId);
    const valid = (amount: unknown): amount is number => project ? validProjectAmount(amount, project.requested) : validGrantAmount(amount);
    if (input.action === 'keypad' || input.action === 'choices') {
      const display = { id: request.id, nonce: request.nonce, project, purpose: project?.purpose ?? request.purpose,
        name: user.name, available: request.available_at_submit };
      if (input.action === 'choices') return { message: '请选择发放额度', card: creditApprovalCard(display) };
      const digits = input.digits;
      if (typeof digits !== 'string' || (digits !== '' && (!/^[1-9]\d{0,5}$/.test(digits) || !valid(Number(digits))))) {
        throw new CreditRequestError(`请输入 1 至 ${project?.requested ?? MAX_FEISHU_GRANT} 的整数`);
      }
      return { message: '请输入积分', card: creditKeypadCard(display, digits) };
    }
    const summary = await getCreditSummary(tx, user);
    if (input.action === 'prepare') {
      if (!valid(input.amount)) throw new CreditRequestError(project ? `请输入 1 至 ${project.requested} 的整数` : '请选择有效的发放额度');
      const nextNonce = project ? nonce() : request.nonce;
      const confirmationNonce = nonce();
      await tx.creditRequest.update({ where: { id: request.id, status: 'pending', nonce: request.nonce }, data: {
        nonce: nextNonce, proposed_amount: input.amount, confirmation_nonce: confirmationNonce, confirmation_until: new Date(Date.now() + 300_000),
      } });
      return { message: '请确认发放额度', applicant: user.name, project, revision: project ? nextNonce : undefined, confirmationNonce, amount: input.amount, available: summary.available,
        card: creditConfirmationCard({ id: request.id, nonce: nextNonce, project, confirmationNonce, amount: input.amount, name: user.name, available: summary.available }) };
    }
    if (input.action === 'back') {
      if (project && (!request.confirmation_nonce || input.confirmationNonce !== request.confirmation_nonce)) throw new CreditRequestError('确认已失效', 409);
      const nextNonce = project ? nonce() : request.nonce;
      await tx.creditRequest.update({ where: { id: request.id, status: 'pending', nonce: request.nonce }, data: { nonce: nextNonce, confirmation_nonce: null, confirmation_until: null, proposed_amount: null } });
      return { message: '请选择发放额度', card: creditApprovalCard({ id: request.id, nonce: nextNonce, project, purpose: project?.purpose ?? request.purpose, name: user.name, available: request.available_at_submit }) };
    }
    if (!['confirm', 'reject', 'withdraw'].includes(input.action)) throw new CreditRequestError('不支持此操作');
    if (input.action === 'confirm' && (!valid(request.proposed_amount)
      || !input.confirmationNonce || request.confirmation_nonce !== input.confirmationNonce
      || !request.confirmation_until || request.confirmation_until <= new Date())) {
      throw new CreditRequestError('确认已过期，请重新选择额度', 409);
    }
    const status = withdrawing ? 'withdrawn' : input.action === 'reject' ? 'rejected' : 'approved';
    const amount = status === 'approved' ? request.proposed_amount! : null;
    const reason = (typeof input.reason === 'string' && input.reason.trim() ? input.reason : '暂不发放，请联系管理员了解详情').trim().slice(0, 300);
    // A single conditional transition owns the grant. The balance, ledger and outbox commit together.
    const claimed = await tx.creditRequest.updateMany({ where: { id: request.id, status: 'pending', nonce: request.nonce,
      ...(status === 'approved' ? { confirmation_nonce: input.confirmationNonce, confirmation_until: { gt: new Date() } } : {}) }, data: {
      status, amount, pending_key: null, decided_at: new Date(), confirmation_nonce: null, confirmation_until: null,
      decision_reason: status === 'rejected' ? reason : null,
    } });
    if (claimed.count !== 1) throw new CreditRequestError('申请已经处理，请刷新', 409);
    if (project) await tx.creditRequestDelivery.updateMany({ where: { request_id: request.id, kind: 'approval', status: { in: ['pending', 'retry'] } }, data: { status: 'cancelled', lease_token: null, lease_until: null } });
    if (amount !== null) {
      const previous = await tx.creditAccount.findUniqueOrThrow({ where: { user_id: user.id } });
      const balance = addCredits(previous.balance, amount);
      const account = await tx.creditAccount.update({ where: { user_id: user.id }, data: { balance } });
      assertCreditWriteback(account, { balance });
      await tx.creditLedger.create({ data: {
        user_id: user.id, type: 'admin_grant', amount, balance_before: previous.balance, balance_after: account.balance,
        frozen_before: account.frozen_credits, frozen_after: account.frozen_credits, operator_id: approver.id,
        reason: project ? `特殊项目：${projectLabel(project)} · ${project.purpose}` : `积分申请：${request.purpose}`, idempotency_key: `credit_request:${request.id}`,
        metadata_json: JSON.stringify({ request_id: request.id, scope: 'long_term_balance', project }),
      } });
    }
    const message = (project ? `${projectLabel(project)} · 申请 ${project.requested} 点 · ` : '') + (status === 'approved' ? `已到账 ${amount} 点；到账时可用 ${addCredits(summary.available, amount!)} 点`
      : status === 'rejected' ? `申请未通过：${reason}` : '申请已撤回');
    await tx.operationLog.create({ data: { operator_id: withdrawing ? user.id : approver.id,
      action: `credit_request_${status}`, target_type: 'CreditRequest', target_id: request.id,
      detail: JSON.stringify({ amount, reason: status === 'rejected' ? reason : null }) } });
    await createInAppNotification(tx, { targetUserId: user.id, actorUserId: withdrawing ? user.id : approver.id,
      type: 'credit_request_result', title: '积分申请结果', body: message, metadata: { request_id: request.id, ...(project ? { href: creditLink(request.id) } : {}) } });
    if (request.applicant_open_id) await tx.creditRequestDelivery.create({ data: { request_id: request.id, kind: 'result',
      payload_json: JSON.stringify({ receive_id: request.applicant_open_id, msg_type: 'text', content: JSON.stringify({ text: `SD2 积分申请\n${message}${project ? '\n' + creditUrl(request.id) : ''}` }) }) } });
    return { message, card: creditResultCard(message) };
  }, { timeout: 2500 });
}

async function decideMultiview1080p(tx: Prisma.TransactionClient, request: { id: string; created_at: Date; applicant_open_id: string },
  user: User, approver: User, action: string, inputReason?: string) {
  if (!['approve_1080p', 'reject'].includes(action)) throw new CreditRequestError('不支持此操作');
  const now = new Date();
  const lapsed = request.created_at.getTime() + MULTIVIEW_1080P_TTL_MS <= now.getTime();
  const status = lapsed ? 'expired' : action === 'approve_1080p' ? 'approved' : 'rejected';
  const reason = (typeof inputReason === 'string' && inputReason.trim() ? inputReason : '暂不同意，请联系管理员了解详情').trim().slice(0, 300);
  const claimed = await tx.creditRequest.updateMany({ where: { id: request.id, status: 'pending' }, data: {
    status, pending_key: null, decided_at: now, decision_reason: status === 'rejected' ? reason : null,
    ...(status === 'approved' ? { expires_at: new Date(now.getTime() + MULTIVIEW_1080P_TTL_MS) } : {}),
  } });
  if (claimed.count !== 1) throw new CreditRequestError('申请已经处理，请刷新', 409);
  const message = status === 'approved' ? '1080p 申请已同意：可生成 1 次 3D多视图 1080p，24 小时内有效。'
    : status === 'rejected' ? `1080p 申请未通过：${reason}` : '1080p 申请已超过 24 小时，已作废，请重新申请。';
  await tx.operationLog.create({ data: { operator_id: approver.id, action: `multiview_1080p_request_${status}`,
    target_type: 'CreditRequest', target_id: request.id } });
  await createInAppNotification(tx, { targetUserId: user.id, actorUserId: approver.id, type: 'credit_request_result',
    title: '1080p 申请结果', body: message, metadata: { request_id: request.id, href: '/multiview' } });
  await tx.creditRequestDelivery.create({ data: { request_id: request.id, kind: 'result',
    payload_json: JSON.stringify({ receive_id: request.applicant_open_id, msg_type: 'text', content: JSON.stringify({ text: `SD2 3D多视图\n${message}` }) }) } });
  return { message, card: creditResultCard(message) };
}

export async function listCreditRequests(userId: string, cursor?: string, focus?: string, filter = '', search = '') {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  active(user);
  const canApprove = user.role === 'admin' && user.id === process.env.CREDIT_REQUEST_APPROVER_ID;
  const select = { id: true, kind: true, nonce: true, user_id: true, approver_id: true, status: true, purpose: true, available_at_submit: true,
    amount: true, decision_reason: true, created_at: true, decided_at: true,
    requester: { select: { name: true, avatar_url: true } },
    deliveries: { select: { kind: true, status: true, error_code: true } } } satisfies Prisma.CreditRequestSelect;
  const access: Prisma.CreditRequestWhereInput = {
    kind: { in: ['credits', SPECIAL_KIND] },
    ...(canApprove ? { OR: [{ user_id: userId }, { approver_id: userId }] } : { user_id: userId }),
  };
  const where: Prisma.CreditRequestWhereInput = { ...access };
  if (filter === 'pending') {
    where.status = 'pending';
    if (canApprove) where.approver_id = userId;
  } else if (filter === 'special') {
    where.kind = SPECIAL_KIND;
    if (search) where.purpose = { contains: '"projectName":' + JSON.stringify(search).slice(0,-1) };
  } else if (filter === 'normal') where.kind = 'credits';
  const requests = await prisma.creditRequest.findMany({
    where,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 31,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select,
  });
  const pendingRequest = await prisma.creditRequest.findUnique({ where: { pending_key: userId }, select });
  const pendingCount = await prisma.creditRequest.count({ where: { kind: access.kind, status: 'pending',
    ...(canApprove ? { approver_id: userId } : { user_id: userId }) } });
  const page = requests.slice(0, 30);
  const present = ({ nonce, ...row }: typeof requests[number]) => {
    const project = snapshot(row);
    return { ...row, purpose: project?.purpose ?? row.purpose, project,
      revision: project && canApprove && row.approver_id === userId ? nonce : undefined };
  };
  const selected = focus ? await prisma.creditRequest.findFirst({ where: { ...access, id: focus }, select }) : null;
  const totals = filter === 'special' ? await prisma.creditRequest.aggregate({ where: { ...where, status: 'approved' }, _sum: { amount: true } }) : null;
  const applicant = canApprove && selected?.kind === SPECIAL_KIND ? { user_id: selected.user_id, approver_id: userId, kind: SPECIAL_KIND } : null;
  const history = applicant ? {
    otherPending: await prisma.creditRequest.count({ where: { ...applicant, status: 'pending', id: { not: selected!.id } } }),
    recent: (await prisma.creditRequest.aggregate({ where: { ...applicant, status: 'approved', decided_at: { gte: new Date(Date.now() - 30 * 86400000) } }, _sum: { amount: true } }))._sum.amount ?? 0,
  } : null;
  return { enabled: creditRequestsConfigured(), canApprove, history, requests: page.map(present),
    pendingRequest: pendingRequest ? present(pendingRequest) : null, pendingCount,
    selected: selected ? present(selected) : null, grantedTotal: totals ? totals._sum.amount ?? 0 : null,
    nextCursor: requests.length > 30 ? page[page.length - 1].id : null };
}
