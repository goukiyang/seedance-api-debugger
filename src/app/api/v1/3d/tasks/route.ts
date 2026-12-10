import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError, readJson } from '@/lib/customer-api/auth';
import { createModel3DTask } from '@/lib/model3d/tasks';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:write', ['model3d']);
    await requireModel3dSchema();
    return apiJson(await createModel3DTask(context, await readJson(request), request.headers.get('Idempotency-Key')), 202);
  } catch (error) { return apiError(error); }
}
