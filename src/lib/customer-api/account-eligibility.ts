import type { ApiProduct } from './auth';

export const PUBLIC_IP_MODEL = 'seedance-2.5-ip';
export const PUBLIC_STANDARD_MODEL = 'seedance-2.0';
export const ALL_IMAGE_MODELS = '*';

export function memberApiModels(product: ApiProduct) {
  return product === 'model3d' ? ['tripo'] : product === 'image' ? [ALL_IMAGE_MODELS] : [PUBLIC_IP_MODEL];
}

export function isInternalApiAccount(account: { account_type: string; role: string }) {
  return account.account_type === 'internal' && (account.role === 'user' || account.role === 'admin');
}
