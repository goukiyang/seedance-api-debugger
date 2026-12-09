import 'server-only';
import { NextRequest } from 'next/server';
import type { GenerationRequestSource } from '@/lib/integrations/codex';
import { PAID_GENERATION_INTENT_HEADER, PAID_GENERATION_REASON_HEADER } from '@/lib/tasks/paid-generation-guard';
import type { CustomerVideoAdmission } from './admission';

export type CustomerVideoSource = Omit<GenerationRequestSource, 'source_type'> & { source_type: 'customer_api' };
type OrdinaryApiVideo = { source: CustomerVideoSource; admission: CustomerVideoAdmission };
const trustedRequests = new WeakMap<NextRequest, OrdinaryApiVideo>();

export function consumeOrdinaryApiVideo(request: NextRequest) {
  const context = trustedRequests.get(request);
  trustedRequests.delete(request);
  return context;
}

export async function createOrdinaryApiVideo(request: NextRequest, body: Record<string, unknown>,
  source: CustomerVideoSource, admission: CustomerVideoAdmission) {
  const headers = new Headers({ 'content-type': 'application/json' });
  for (const name of [PAID_GENERATION_INTENT_HEADER, PAID_GENERATION_REASON_HEADER]) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const internal = new NextRequest(request.url, { method: 'POST', headers, body: JSON.stringify(body) });
  trustedRequests.set(internal, { source, admission });
  try {
    const { POST } = await import('@/app/api/tasks/create/route');
    return await POST(internal);
  } finally {
    trustedRequests.delete(internal);
  }
}
