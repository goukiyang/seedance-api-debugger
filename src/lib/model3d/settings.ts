import { prisma } from '@/lib/prisma';
import { CustomerApiError, type ApiTx } from '@/lib/customer-api/auth';
import { MODEL3D_SETTINGS } from './contract';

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
