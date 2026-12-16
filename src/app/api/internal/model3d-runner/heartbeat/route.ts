import { apiJson, apiError, readJson, CustomerApiError } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, heartbeatModel3D, reportDedicatedReadiness } from '@/lib/model3d/runner';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const { kind } = await authenticateModel3DRunner(request);
    const body = await readJson(request);
    if (typeof body.ready === 'boolean') return apiJson(await reportDedicatedReadiness(body.ready, kind));
    return apiJson(await heartbeatModel3D(body, kind));
  } catch (error) { return apiError(error); }
}
