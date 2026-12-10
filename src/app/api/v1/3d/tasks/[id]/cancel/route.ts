import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError } from '@/lib/customer-api/auth';
import { cancelModel3DTask } from '@/lib/model3d/tasks';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: { id: string; format: string } }) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:write', ['model3d']);
    await requireModel3dSchema();
    return apiJson(await cancelModel3DTask(context, params.id));
  } catch (error) { return apiError(error); }
}
