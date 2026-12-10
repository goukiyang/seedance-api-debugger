import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError, readJson } from '@/lib/customer-api/auth';
import { quoteModel3D } from '@/lib/model3d/tasks';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:write', ['model3d']);
    await requireModel3dSchema();
    return apiJson(await quoteModel3D(context, await readJson(request)));
  } catch (error) { return apiError(error); }
}
