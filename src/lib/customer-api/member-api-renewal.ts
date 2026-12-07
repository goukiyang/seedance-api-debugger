import type { Prisma } from '@prisma/client';

const STATE_PREFIX = 'member-api-renewal:v1:';
export const DIRECTORY_RECHECK_MS = 15 * 60_000;
export const RENEWAL_NOTICE_MS = 7 * 86_400_000;

type RenewalDb = Pick<Prisma.TransactionClient, 'platformSetting'>;
type DirectoryObservation = 'active' | 'departed' | 'unknown';
type RenewalState = {
  dueAt: number;
  binding: string;
  checkedAt: number;
  directory: 'active' | 'unknown';
  confirmedFor: number | null;
  offboardedAt: number | null;
  offboardSource: string | null;
};

export class MemberApiRenewalError extends Error {
  constructor(public code: string, message: string, public status = 403) {
    super(message);
  }
}

export function nextMemberApiMonth(value: number) {
  const date = new Date(value);
  const originalDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(originalDay, lastDay));
  return date.getTime();
}

export async function readMemberApiRenewal(db: RenewalDb, userId: string) {
  const row = await db.platformSetting.findUnique({ where: { key: STATE_PREFIX + userId } });
  if (!row) return null;
  let state: RenewalState;
  try {
    state = JSON.parse(row.value_json) as RenewalState;
    if (!Number.isSafeInteger(state.dueAt) || !Number.isSafeInteger(state.checkedAt) || !/^[a-f0-9]{64}$/.test(state.binding)
      || !['active', 'unknown'].includes(state.directory) || (state.offboardedAt !== null && !Number.isSafeInteger(state.offboardedAt))
      || (state.confirmedFor !== null && !Number.isSafeInteger(state.confirmedFor))) throw new Error();
  } catch {
    throw new MemberApiRenewalError('MEMBER_API_RENEWAL_UNAVAILABLE', '暂时无法核对 API 使用期限。', 503);
  }
  return { row, state };
}

function usableDirectory(state: RenewalState, now: number) {
  return state.directory === 'active' && state.checkedAt <= now && now - state.checkedAt < DIRECTORY_RECHECK_MS;
}

export function projectMemberApiRenewal(current: Awaited<ReturnType<typeof readMemberApiRenewal>>, now = Date.now()) {
  if (!current) return null;
  const { state } = current;
  return {
    dueAt: new Date(state.dueAt).toISOString(),
    status: state.offboardedAt !== null ? 'offboarded' : now >= state.dueAt ? 'expired' : 'active',
    canRenew: state.offboardedAt === null && usableDirectory(state, now) && state.dueAt - now <= RENEWAL_NOTICE_MS,
  };
}

export async function assertMemberApiRenewal(db: RenewalDb, userId: string, now = Date.now()) {
  const current = await readMemberApiRenewal(db, userId);
  if (current?.state.offboardedAt != null) {
    throw new MemberApiRenewalError('MEMBER_API_OFFBOARDED', '该账号的 API 使用权限已停用。');
  }
  if (current && current.state.dueAt <= now) {
    throw new MemberApiRenewalError('MEMBER_API_RENEWAL_REQUIRED', 'API 使用期限已到，请在个人页确认续约。');
  }
}

async function saveExistingState(db: RenewalDb, current: NonNullable<Awaited<ReturnType<typeof readMemberApiRenewal>>>, state: RenewalState) {
  const changed = await db.platformSetting.updateMany({
    where: { key: current.row.key, value_json: current.row.value_json },
    data: { value_json: JSON.stringify(state) },
  });
  if (changed.count !== 1) throw new MemberApiRenewalError('MEMBER_API_RENEWAL_CHANGED', '续约状态已变化，请刷新后重试。', 409);
}

export async function applyMemberDirectoryObservation(tx: Prisma.TransactionClient, input: {
  userId: string; binding: string; observation: DirectoryObservation; observedAt: number; source: string; enroll: boolean;
}) {
  const current = await readMemberApiRenewal(tx, input.userId);
  if (!current && (!input.enroll || input.observation === 'unknown')) return null;
  if (current?.state.offboardedAt != null
    || (current && (current.state.binding !== input.binding || current.state.checkedAt > input.observedAt))) return current?.state ?? null;

  const previous: RenewalState = current?.state ?? {
    dueAt: nextMemberApiMonth(input.observedAt), binding: input.binding, checkedAt: 0,
    directory: 'unknown', confirmedFor: null, offboardedAt: null, offboardSource: null,
  };
  const departed = input.observation === 'departed';
  const state: RenewalState = {
    ...previous, checkedAt: input.observedAt, directory: input.observation === 'active' ? 'active' : 'unknown',
    offboardedAt: departed ? input.observedAt : null, offboardSource: departed ? input.source : null,
  };
  if (current) await saveExistingState(tx, current, state);
  else await tx.platformSetting.create({ data: { key: STATE_PREFIX + input.userId, value_json: JSON.stringify(state) } });
  if (departed) {
    await tx.apiKey.updateMany({
      where: { active: true, customer: { user_id: input.userId } }, data: { active: false },
    });
  }
  return state;
}

export async function confirmMemberApiRenewal(tx: Prisma.TransactionClient, input: {
  userId: string; dueAt: number; source: 'web' | 'feishu'; binding: string;
}, now = Date.now()) {
  const current = await readMemberApiRenewal(tx, input.userId);
  if (!current || current.state.offboardedAt !== null || current.state.binding !== input.binding) {
    throw new MemberApiRenewalError('MEMBER_API_RENEWAL_DENIED', '当前账号无法续约。');
  }
  const { state } = current;
  if (state.confirmedFor === input.dueAt) return state.dueAt;
  if (state.dueAt !== input.dueAt || state.dueAt - now > RENEWAL_NOTICE_MS
    || input.source === 'feishu' && state.dueAt <= now) {
    throw new MemberApiRenewalError('MEMBER_API_RENEWAL_PERIOD_CHANGED', '这期续约已结束，请到个人页核对当前期限。', 409);
  }
  if (!usableDirectory(state, now)) {
    throw new MemberApiRenewalError('MEMBER_API_EMPLOYMENT_UNVERIFIED', '暂时无法核对在职状态，请稍后再试。', 409);
  }

  const dueAt = nextMemberApiMonth(Math.max(state.dueAt, now));
  await saveExistingState(tx, current, { ...state, dueAt, confirmedFor: state.dueAt });
  await tx.operationLog.create({
    data: {
      operator_id: input.userId, action: 'member_api_renewed', target_type: 'User', target_id: input.userId,
      detail: JSON.stringify({ source: input.source, previousDueAt: state.dueAt, dueAt }),
    },
  });
  return dueAt;
}
