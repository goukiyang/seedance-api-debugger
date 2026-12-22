import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError, readJson } from '@/lib/customer-api/auth';
import { model3dRunnerStatus } from '@/lib/model3d/runner';
import { preflightModel3D } from '@/lib/model3d/preflight';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:write', ['model3d']);
    await requireModel3dSchema();
    const report = await preflightModel3D(context, await readJson(request), await model3dRunnerStatus());
    return apiJson(report, report.status === 'pending' ? 202 : 200);
  } catch (error) { return apiError(error); }
}
