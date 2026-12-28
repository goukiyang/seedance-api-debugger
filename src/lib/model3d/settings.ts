import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { CustomerApiError, type ApiTx } from '@/lib/customer-api/auth';
import { MODEL3D_APPROVAL, MODEL3D_SETTINGS } from './contract';

export const MODEL3D_RUNNER_SEEN = 'model3d-runner-seen:v1';
const MODEL3D_RUNNER_READINESS = 'model3d-runner-readiness:v1';
const MODEL3D_RUNNER_READINESS_MS = 3 * 60_000;
type Model3DRunnerContact = { runnerId: string; at: string; version?: string | null };

export function configuredModel3DRunnerId() {
  return process.env.MODEL3D_RUNNER_ID || null;
}

export async function model3dRunnerContact() {
  const runnerId = configuredModel3DRunnerId();
  if (!runnerId) return null;
  const row = await prisma.platformSetting.findUnique({ where: { key: MODEL3D_RUNNER_SEEN } });
  const contact = row ? JSON.parse(row.value_json) as Model3DRunnerContact : null;
  return contact?.runnerId === runnerId ? contact : null;
}

type StatusReader = Pick<ApiTx, 'platformSetting'>;
type Probe = { id: string; until: number; confirmed?: number };
type Readiness = {
  runnerId: string; readyAt: number | null; reason?: string; since?: number;
  started?: number; sampled?: number; receivedAt?: string; probes?: Probe[];
};
const reasons = ['ready', 'busy', 'checking', 'network', 'browser', 'login', 'identity', 'paused', 'unknown'];
const PROBE_WAIT = 9000;
export async function runnerState(tx: StatusReader = prisma) {
  const runnerId = configuredModel3DRunnerId();
  if (!runnerId) return null;
  const row = await tx.platformSetting.findUnique({ where: { key: MODEL3D_RUNNER_READINESS } });
  const state = row ? JSON.parse(row.value_json) as Readiness : null;
  return state?.runnerId === runnerId ? state : null;
}

export function heartbeatId(started: unknown, sampled: unknown) {
  return Number.isSafeInteger(started) && Number.isSafeInteger(sampled) ? `${started}-${sampled}` : null;
}

export function freshState(state: Readiness | null) {
  return state?.readyAt != null && Date.now() - state.readyAt < MODEL3D_RUNNER_READINESS_MS;
}

export async function model3dRunnerReady(tx: StatusReader = prisma) {
  return freshState(await runnerState(tx));
}

function saveState(tx: StatusReader, state: Readiness) {
  const key = MODEL3D_RUNNER_READINESS, value_json = JSON.stringify(state);
  return tx.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: { value_json } });
}

export async function markRunnerBusy(tx: StatusReader, state: Readiness | null) {
  if (state?.started) await saveState(tx, { ...state, readyAt: null, reason: 'busy', probes: [] });
}

// Store only short-lived random challenges. No customer or task data goes to the idle runner.
export async function requestReadiness(tx: StatusReader, state: Readiness, id: string) {
  const now = Date.now();
  const probes = state.probes?.filter(p => p.until > now) ?? [];
  probes.push({ id, until: now + PROBE_WAIT });
  await saveState(tx, { ...state, probes });
}
export async function waitForReadiness(id: string) {
  const deadline = Date.now() + PROBE_WAIT;
  while (Date.now() < deadline) {
    const state = await runnerState();
    const probe = state?.probes?.find(p => p.id === id);
    if (!probe || probe.confirmed || probe.until <= Date.now()) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}

export async function reportModel3DRunnerReadiness(runnerId: unknown, ready: unknown, report: Record<string, unknown> = {}) {
  const { started, sampled, reason, version, confirmed } = report;
  const modern = started !== undefined;
  if (typeof runnerId !== 'string' || runnerId !== configuredModel3DRunnerId() || typeof ready !== 'boolean'
    || (modern && (typeof started !== 'number' || typeof sampled !== 'number' || !Number.isSafeInteger(started)
      || !Number.isSafeInteger(sampled) || started <= 0 || sampled < started || sampled > Date.now() + 60000
      || typeof version !== 'string' || !version || version.length > 100
      || typeof reason !== 'string' || !reasons.includes(reason) || ready !== (reason === 'ready')
      || (confirmed !== undefined && (!Array.isArray(confirmed) || !confirmed.every(id => typeof id === 'string')))))) {
    throw new CustomerApiError('INVALID_RUNNER_BODY', '执行器状态无效。');
  }
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const previous = await runnerState(tx);
    const now = Date.now();
    if (previous?.started && (!modern || (started as number) < previous.started
      || ((started as number) === previous.started && (sampled as number) <= previous.sampled!))) {
      throw new CustomerApiError('STALE_RUNNER_REPORT', '执行器状态已过期。', 409);
    }
    const stamp = modern ? Math.min(now, sampled as number) : now;
    if (modern && now - stamp > 60000) throw new CustomerApiError('STALE_RUNNER_REPORT', '执行器状态已过期。', 409);
    const problem = !ready && reason !== 'busy' && reason !== 'checking';
    const state: Readiness = { runnerId, readyAt: ready ? stamp : null };
    if (modern) {
      state.started = started as number;
      state.sampled = sampled as number;
      state.receivedAt = new Date(now).toISOString();
      state.reason = reason as string;
      if (!ready) {
        const last = await tx.platformSetting.findUnique({ where: { key: MODEL3D_RUNNER_SEEN } });
        const contact = last && JSON.parse(last.value_json) as Model3DRunnerContact;
        const offlineSince = contact?.runnerId === runnerId && now - Date.parse(contact.at) > 30 * 60_000
          ? Date.parse(contact.at) : undefined;
        state.since = previous?.since ?? offlineSince ?? (problem ? now : undefined);
      }
      if (ready && previous?.started === started) {
        state.probes = previous.probes?.filter(p => p.until > now).map(p =>
          !p.confirmed && Array.isArray(confirmed) && confirmed.includes(p.id) ? { ...p, confirmed: now } : p);
      }
      const key = MODEL3D_RUNNER_SEEN;
      const value_json = JSON.stringify({ runnerId, version, at: new Date(now).toISOString() });
      await tx.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: { value_json } });
    }
    await saveState(tx, state);
    return { ok: true, sessionChecks: 1, receivedAt: state.receivedAt };
  }));
}

export type Model3DSettings = { pointsPerCredit: number | null; dailyCredits: number; memberDailyCredits: Record<string, number>; revision: number };
export async function model3dSettings(tx: Pick<ApiTx, 'platformSetting'> = prisma): Promise<Model3DSettings> {
  const row = await tx.platformSetting.findUnique({ where: { key: MODEL3D_SETTINGS } });
  return row ? JSON.parse(row.value_json) : { pointsPerCredit: null, dailyCredits: 300, memberDailyCredits: {}, revision: 0 };
}
export async function saveModel3DSettings(userId: string, body: Record<string, unknown>) {
  const rate = body.pointsPerCredit, daily = body.dailyCredits;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0 || rate > 10000
    || typeof daily !== 'number' || !Number.isSafeInteger(daily) || daily <= 0 || daily > 100000) throw new CustomerApiError('INVALID_3D_PRICING', '请输入有效的换算率和每日上限。');
  const overrides = body.memberDailyCredits;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)
    || Object.entries(overrides).some(([id, cap]) => !/^[A-Za-z0-9_-]{1,180}$/.test(id) || typeof cap !== 'number' || !Number.isSafeInteger(cap) || cap < 0 || cap > 100000)) throw new CustomerApiError('INVALID_3D_QUOTA', '成员每日上限无效。');
  return prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (user?.role !== 'admin' || user.status !== 'active' || user.account_type !== 'internal') throw new CustomerApiError('ADMIN_REQUIRED', '需要管理员权限。', 403);
    const old = await model3dSettings(tx);
    if (body.revision !== old.revision) throw new CustomerApiError('PRICING_CHANGED', '价格已更新，请刷新后保存。', 409);
    const next: Model3DSettings = { pointsPerCredit: rate, dailyCredits: daily, memberDailyCredits: overrides as Record<string, number>, revision: old.revision + 1 };
    await tx.platformSetting.upsert({ where: { key: MODEL3D_SETTINGS }, create: { key: MODEL3D_SETTINGS, value_json: JSON.stringify(next) }, update: { value_json: JSON.stringify(next) } });
    await tx.operationLog.create({ data: { operator_id: userId, action: 'model3d_pricing_saved', target_type: 'PlatformSetting', target_id: MODEL3D_SETTINGS, detail: JSON.stringify(next) } });
    return next;
  });
}

async function requireAdmin(tx: Pick<ApiTx, 'user'>, userId: string) {
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (user?.role !== 'admin' || user.status !== 'active' || user.account_type !== 'internal') throw new CustomerApiError('ADMIN_REQUIRED', '需要管理员权限。', 403);
}
/** Members whose latest 3D approval is in force. Video and image approvals are separate records and stay untouched. */
export async function model3dAccessList(adminId: string) {
  await requireAdmin(prisma, adminId);
  const rows = await prisma.approvalRecord.findMany({ where: { type: MODEL3D_APPROVAL }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true, status: true, effect_status: true, approved_at: true, requester: { select: { id: true, name: true, username: true, email: true, avatar_url: true } } } });
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!latest.has(row.requester.id)) latest.set(row.requester.id, row);
  return Array.from(latest.values()).filter(r => r.status === 'approved' && r.effect_status === 'applied')
    .map(r => ({ approvalId: r.id, name: r.requester.name || r.requester.username, user: r.requester, approvedAt: r.approved_at }));
}
/** Withdraws one member's 3D access only; the shared account key keeps working for video and image. Accepted tasks finish as usual. */
export async function revokeModel3DAccess(adminId: string, body: Record<string, unknown>) {
  if (typeof body.approvalId !== 'string' || !body.approvalId) throw new CustomerApiError('INVALID_APPROVAL', '请选择要撤销的 3D 权限。');
  const approvalId = body.approvalId;
  return prisma.$transaction(async tx => {
    await requireAdmin(tx, adminId);
    const row = await tx.approvalRecord.findUnique({ where: { id: approvalId } });
    if (!row || row.type !== MODEL3D_APPROVAL) throw new CustomerApiError('APPROVAL_NOT_FOUND', '找不到这条 3D 权限。', 404);
    const latest = await tx.approvalRecord.findFirst({ where: { requester_user_id: row.requester_user_id, type: MODEL3D_APPROVAL }, orderBy: [{ created_at: 'desc' }, { id: 'desc' }], select: { id: true } });
    if (latest?.id !== row.id || row.status !== 'approved' || row.effect_status !== 'applied') throw new CustomerApiError('ACCESS_CHANGED', '这条 3D 权限已变化，请刷新后再操作。', 409);
    await tx.approvalRecord.update({ where: { id: row.id }, data: { status: 'cancelled', decision_reason: '管理员已撤销 3D 权限，需要时可重新申请。' } });
    await tx.operationLog.create({ data: { operator_id: adminId, action: 'model3d_access_revoked', target_type: 'ApprovalRecord', target_id: row.id, detail: JSON.stringify({ userId: row.requester_user_id }) } });
    return { ok: true };
  });
}
