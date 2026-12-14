import 'server-only';
import { NextRequest } from 'next/server';
import type { AiMediaKitApiSettings } from '@/lib/integrations/aimediakit';
import type { CustomerVideoAdmission } from './admission';
import type { CustomerVideoSource } from './ordinary-create.server';

type EnhanceApiAdmission = Pick<CustomerVideoAdmission, 'context' | 'priceQuote' | 'beforeCreate' | 'bindTask'>;
type EnhanceApiCreate = { source: CustomerVideoSource; admission: EnhanceApiAdmission; settings: AiMediaKitApiSettings };
const trustedRequests = new WeakMap<NextRequest, EnhanceApiCreate>();

export function consumeEnhanceApiVideo(request: NextRequest) {
  const context = trustedRequests.get(request);
  trustedRequests.delete(request);
  return context;
}

export async function createEnhanceApiVideo(request: NextRequest, body: Record<string, unknown>, context: EnhanceApiCreate) {
  const internal = new NextRequest(request.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  trustedRequests.set(internal, context);
  try {
    const { POST } = await import('@/app/api/tasks/enhance-video/create/route');
    return await POST(internal);
  } finally {
    trustedRequests.delete(internal);
  }
}
