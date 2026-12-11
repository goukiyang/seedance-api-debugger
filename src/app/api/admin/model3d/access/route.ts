import { getSession } from '@/lib/auth/session';
import { apiError, apiJson, CustomerApiError, isMemberApiSessionWrite, readJson } from '@/lib/customer-api/auth';
import { model3dAccessList, revokeModel3DAccess } from '@/lib/model3d/settings';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const user = await getSession();
    if (!user) throw new CustomerApiError('ADMIN_REQUIRED', '需要管理员权限。', 403);
    return apiJson({ members: await model3dAccessList(user.id) });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request) {
  try {
    const user = await getSession();
    if (!user || !isMemberApiSessionWrite(request, user.id)) throw new CustomerApiError('ACCOUNT_CHANGED', '请在原管理员账号下操作。', 403);
    return apiJson(await revokeModel3DAccess(user.id, await readJson(request)));
  } catch (error) { return apiError(error); }
}
