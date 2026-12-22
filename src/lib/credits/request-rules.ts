export const CREDIT_REQUEST_THRESHOLD = 500;
export const CREDIT_GRANT_AMOUNTS = [2000, 5000, 10000] as const;

export const MAX_FEISHU_GRANT = 10000;

export function validGrantAmount(amount: unknown, feishu = false): amount is number {
  if (typeof amount !== 'number') return false;
  return feishu ? Number.isInteger(amount) && amount > 0 && amount <= MAX_FEISHU_GRANT
    : CREDIT_GRANT_AMOUNTS.some((value) => value === amount);
}

export function canRequestCredits(available: number) {
  return Number.isFinite(available) && available >= 0 && available < CREDIT_REQUEST_THRESHOLD;
}

export class CreditRequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

// 3D multiview 1080p: every use needs the configured approver's Feishu approval; the approver is exempt.
export const MULTIVIEW_1080P_KIND = 'multiview_1080p';
export const MULTIVIEW_1080P_TTL_MS = 24 * 3600_000; // pending and approved-but-unused both lapse after 24h

export const SPECIAL_KIND = 'project_credits_v1';
export const SPECIAL_LIMIT = 100000;
export type ProjectGrant = { projectId: string | null; projectName: string; requested: number; purpose: string };
export const projectLabel = (p: ProjectGrant) => (p.projectId ? '' : '临时 · ') + p.projectName;
export function validProjectAmount(value: unknown, limit = SPECIAL_LIMIT): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= limit;
}
