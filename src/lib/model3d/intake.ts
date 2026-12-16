import { CustomerApiError, type ApiTx } from '@/lib/customer-api/auth';
import { prisma } from '@/lib/prisma';

export const DEDICATED_RUNNER_ID = 'banzhuan-dedicated';
export const dedicatedIntakeRecoveryBuild = false;
export const LEGACY_RUNNER_SEEN = 'model3d-runner-seen:v1';
const DEDICATED_RUNNER_READY = 'model3d-dedicated-ready:v1';
export const MODEL3D_INTAKE = 'model3d-intake:v1';
const readinessLifetime = 3 * 60_000;

export type Model3dIntake = 'legacy' | 'draining' | 'dedicated' | 'dedicated-paused' | 'unavailable';
export type Model3dRunnerKind = 'legacy' | 'dedicated';

type SettingsReader = Pick<ApiTx, 'platformSetting'>;

export async function model3dIntake(tx: SettingsReader): Promise<Model3dIntake> {
  const setting = await tx.platformSetting.findUnique({ where: { key: MODEL3D_INTAKE } });
  if (!setting) return 'legacy';
  switch (setting.value_json) {
    case '"draining"': return 'draining';
    case '"dedicated"': return dedicatedIntakeRecoveryBuild ? 'dedicated-paused' : 'dedicated';
    case '"dedicated-paused"': return 'dedicated-paused';
    default: return 'unavailable';
  }
}

export async function model3dRunnerStatus(tx: SettingsReader = prisma, intake?: Model3dIntake) {
  const mode = intake ?? await model3dIntake(tx);
  if (mode === 'draining' || mode === 'dedicated-paused' || mode === 'unavailable') {
    return { online: false, lastSeenAt: null };
  }
  return runnerReadiness(tx, mode === 'dedicated' ? DEDICATED_RUNNER_READY : LEGACY_RUNNER_SEEN);
}

export function dedicatedReadiness(tx: SettingsReader) {
  return runnerReadiness(tx, DEDICATED_RUNNER_READY);
}

async function runnerReadiness(tx: SettingsReader, key: string) {
  const row = await tx.platformSetting.findUnique({ where: { key } });
  const seen = row ? JSON.parse(row.value_json) : null;
  const lastSeenAt = typeof seen?.at === 'string' ? seen.at : null;
  const age = lastSeenAt ? Date.now() - Date.parse(lastSeenAt) : NaN;
  return { online: (key === LEGACY_RUNNER_SEEN || seen?.ready === true) && age >= 0 && age < readinessLifetime, lastSeenAt };
}

export async function noteDedicatedReadiness(tx: SettingsReader, ready: boolean) {
  const key = DEDICATED_RUNNER_READY;
  const value_json = JSON.stringify({ ready, at: new Date().toISOString() });
  await tx.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: { value_json } });
}

export async function requireModel3dIntake(tx: SettingsReader) {
  const mode = await model3dIntake(tx);
  if (mode !== 'legacy' && !(await model3dRunnerStatus(tx, mode)).online) {
    throw new CustomerApiError('RUNNER_OFFLINE', '搬砖 执行端暂不可接单，请稍后再试。', 503);
  }
}

export function requireRunnerCredential(mode: Model3dIntake, kind: Model3dRunnerKind) {
  if (kind === 'legacy' && mode !== 'legacy' && mode !== 'draining') {
    throw new CustomerApiError('INVALID_RUNNER', '需要当前执行端凭证。', 401);
  }
}
