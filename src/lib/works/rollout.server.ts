import 'server-only';
import { WorkError } from './types';

export function requireCanonicalWorksAudienceWriter() {
  // The old web may still serve existing connections without the new visibility rules.
  if (process.env.SD2_SEAMLESS_RUN_ID) {
    throw new WorkError('作品分享设置正在切换，请稍后重试', 409, 'WORKS_AUDIENCE_SWITCHING');
  }
}

type WorksIdentity = {
  id: string;
  account_type?: string | null;
  feishu?: {
    tenant_key?: string | null;
    user_id?: string | null;
    open_id?: string | null;
    union_id?: string | null;
  } | null;
};

function canUseOriginalWorksPreview(user: WorksIdentity | null | undefined) {
  const allowedUserId = process.env.WORKS_PREVIEW_USER_ID?.trim();
  return Boolean(allowedUserId && user?.id === allowedUserId && user.account_type === 'internal');
}

/** Product entry is open to internal Feishu users; individual work permissions remain separate. */
export function canUseWorksPreview(user: WorksIdentity | null | undefined) {
  if (canUseOriginalWorksPreview(user)) return true;
  if (user?.account_type !== 'internal') return false;
  const feishu = user.feishu;
  const allowedTenant = process.env.FEISHU_ALLOWED_TENANT_KEY?.trim();
  return Boolean(feishu?.tenant_key
    && (!allowedTenant || feishu.tenant_key === allowedTenant)
    && (feishu.user_id || feishu.open_id || feishu.union_id));
}
