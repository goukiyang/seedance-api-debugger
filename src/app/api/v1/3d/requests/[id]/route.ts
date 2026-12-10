import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError } from '@/lib/customer-api/auth';
import { ownModel3DTask, model3dTaskView } from '@/lib/model3d/tasks';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: { id: string; format: string } }) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:read', ['model3d']);
    await requireModel3dSchema();
    return apiJson(model3dTaskView(await ownModel3DTask(context, params.id, true)));
  } catch (error) { return apiError(error); }
}
