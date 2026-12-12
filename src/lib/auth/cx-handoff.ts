import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from './session';

const HANDOFF_PREFIX = 'cx-handoff:';
const HANDOFF_TTL_MS = 60_000;

export type CxHandoffIdentity = {
  open_id: string;
  union_id: string | null;
  tenant_key: string | null;
  name: string;
  avatar_url: string | null;
};

/** 回调仅允许 CX 的 HTTPS 正式域名，保留调用方已有的 state。 */
export function cxHandoffReturn(value: string | null): URL | null {
  if (!value?.startsWith('https://cx.youdooart.com/')) return null;
  try {
    const url = new URL(value);
    if (url.origin !== 'https://cx.youdooart.com' || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** 服务端共享密钥恒定时间比较；未配置时由路由明确报不可用。 */
export function cxHandoffSecretMatches(provided: string | null): boolean {
  const expected = process.env.CX_HANDOFF_SECRET;
  if (!expected || !provided) return false;
  const actualBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length
    && crypto.timingSafeEqual(actualBytes, expectedBytes);
}

/** 仅给现有飞书会话签发随机一次性码，数据库不保存原码。 */
export async function createCxHandoff(user: SessionUser): Promise<string | null> {
  if (!user.feishu?.open_id) return null;
  const identity: CxHandoffIdentity = {
    open_id: user.feishu.open_id,
    union_id: user.feishu.union_id,
    tenant_key: user.feishu.tenant_key,
    name: user.name,
    avatar_url: user.avatar_url || null,
  };
  const code = crypto.randomBytes(32).toString('base64url');
  const key = HANDOFF_PREFIX + crypto.createHash('sha256').update(code).digest('hex');
  const now = new Date();
  // 清理仅限本接口的过期临时记录，不触碰其他设置或用户资料。
  await prisma.platformSetting.deleteMany({
    where: { key: { startsWith: HANDOFF_PREFIX }, created_at: { lte: new Date(now.getTime() - HANDOFF_TTL_MS) } },
  });
  await prisma.platformSetting.create({ data: { key, value_json: JSON.stringify(identity), created_at: now } });
  return code;
}

/** 删除成功的一次请求才能拿到身份，跨进程并发兑换也只能成功一次。 */
export async function redeemCxHandoff(code: unknown): Promise<CxHandoffIdentity | null> {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
  const key = HANDOFF_PREFIX + crypto.createHash('sha256').update(code).digest('hex');
  const row = await prisma.platformSetting.findUnique({ where: { key } });
  if (!row) return null;
  const consumed = await prisma.platformSetting.deleteMany({
    where: { key, created_at: { gt: new Date(Date.now() - HANDOFF_TTL_MS) } },
  });
  if (consumed.count !== 1) return null;
  return JSON.parse(row.value_json) as CxHandoffIdentity;
}
