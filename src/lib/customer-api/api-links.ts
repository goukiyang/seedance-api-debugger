import contract from '../../../api-contracts/customer-api/openapi.json';
import { resolveSitePublicBaseUrl } from '@/lib/assets/site-url';

function customerApiBaseUrl() {
  const configured = resolveSitePublicBaseUrl();
  const url = configured ? new URL(configured) : null;
  return url?.protocol === 'https:' ? `${url.origin}/api/v1` : contract.servers[0].url;
}

export function customerApiContract() {
  return { ...contract, servers: [{ url: customerApiBaseUrl() }] };
}

export function customerApiTaskUrl(product: 'video' | 'images', id: string) {
  return `${customerApiBaseUrl()}/${product}/tasks/${encodeURIComponent(id)}`;
}
