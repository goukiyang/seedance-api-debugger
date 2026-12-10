import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { ownModel3DTask } from '@/lib/model3d/tasks';
import { model3DFileResponse } from '@/lib/model3d/storage';
import { prisma } from '@/lib/prisma';
export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: { id: string; format: string } }) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:read', ['model3d']);
    await requireModel3dSchema();
    if (params.format !== 'glb') throw new CustomerApiError('FORMAT_UNAVAILABLE', '仅支持 GLB。', 404);
    const task = await ownModel3DTask(context, params.id);
    const file = await prisma.model3DVersion.findFirst({ where: { task_id: task.id, owner_id: context.user.id, format: 'glb' } });
    if (!file) throw new CustomerApiError('CONTENT_NOT_READY', '原成品尚未就绪。', 409);
    return model3DFileResponse(request, file, true);
  } catch (error) { return apiError(error); }
}
