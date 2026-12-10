import { apiJson, apiError, readJson, CustomerApiError } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, claimModel3D, heartbeatModel3D, failModel3D, completeModel3D } from '@/lib/model3d/runner';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const secret = authenticateModel3DRunner(request);
    const body = await readJson(request);
    return apiJson(await heartbeatModel3D(body));
  } catch (error) { return apiError(error); }
}
