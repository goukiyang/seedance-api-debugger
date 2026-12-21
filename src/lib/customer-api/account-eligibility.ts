import type { User } from '@prisma/client';
import { isExternalUser } from '@/lib/access/external-role';
import type { ApiProduct } from './auth';

export const PUBLIC_IP_MODEL = 'seedance-2.5-ip';
export const PUBLIC_STANDARD_MODEL = 'seedance-2.0';
export const PUBLIC_STANDARD_25_MODEL = 'seedance-2.5';
export const API_VIDEO_MODELS = [PUBLIC_IP_MODEL, PUBLIC_STANDARD_MODEL, PUBLIC_STANDARD_25_MODEL] as const;
export const ALL_IMAGE_MODELS = '*';

export function memberApiModels(product: ApiProduct) {
  if (product === 'sound') return [];
  return product === 'model3d' ? ['tripo'] : product === 'image' ? [ALL_IMAGE_MODELS] : [PUBLIC_IP_MODEL];
}

export function isInternalApiAccount(account: { account_type: string; role: string }) {
  return account.account_type === 'internal' && (account.role === 'user' || account.role === 'admin');
}

export function canUseSoundApi(user: User) {
  return isInternalApiAccount(user) && !isExternalUser({
    ...user, feishu: { user_id: user.feishu_user_id, open_id: user.feishu_open_id, union_id: user.feishu_union_id },
  });
}
