import { apiJson, apiError, readJson } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, requireModel3DClaimRunner } from '@/lib/model3d/runner';
import { finishPreflight } from '@/lib/model3d/preflight';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    authenticateModel3DRunner(request);
    const body = await readJson(request);
    requireModel3DClaimRunner(body.runnerId);
    return apiJson(await finishPreflight(body));
  } catch (error) { return apiError(error); }
}
