import { getSession } from '@/lib/auth/session';
import { isExternalUser } from '@/lib/access/external-role';
import { authenticateCustomerApi, CustomerApiError } from '@/lib/customer-api/auth';

export async function requireSoundAccess(request: Request) {
  if (request.headers.has('authorization')) {
    await authenticateCustomerApi(request, 'content:read', ['sound']);
  } else {
    const user = await getSession();
    if (!user) throw new CustomerApiError('LOGIN_REQUIRED', '请登录后访问音效库。', 401);
    if (isExternalUser(user)) throw new CustomerApiError('MEMBER_REQUIRED', '仅限站内成员使用。', 403);
  }
}
