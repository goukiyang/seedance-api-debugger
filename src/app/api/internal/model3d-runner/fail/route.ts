import { apiJson, apiError, readJson, CustomerApiError } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, failModel3D } from '@/lib/model3d/runner';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const { kind } = await authenticateModel3DRunner(request);
    const body = await readJson(request);
    return apiJson(await failModel3D(body, kind));
  } catch (error) { return apiError(error); }
}
