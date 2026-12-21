import { getSession } from '@/lib/auth/session';
import { isExternalUser } from '@/lib/access/external-role';
import { apiError, authenticateCustomerApi, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/queue';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    if (request.headers.has('authorization')) {
      await authenticateCustomerApi(request, 'content:read', ['sound']);
    } else {
      const user = await getSession();
      if (!user) throw new CustomerApiError('LOGIN_REQUIRED', '请登录后访问音效库。', 401);
      if (isExternalUser(user)) throw new CustomerApiError('MEMBER_REQUIRED', '仅限站内成员使用。', 403);
    }
    const params = new URL(request.url).searchParams;
    const id = params.get('preview');
    const q = params.get('q')?.trim() ?? '';
    const folder = params.get('folder') ?? '';
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    if ((id !== null && !/^[a-f0-9]{32}$/.test(id)) || q.length > 128 || folder.length > 2048
        || !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new CustomerApiError('INVALID_QUERY', '请检查搜索条件、分页参数或音效编号。');
    }
    const data = await requestSound(id ? { kind: 'preview', id } : { kind: 'search', q, folder, offset, limit });
    return new Response(data, { headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': id ? 'audio/mpeg' : 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    return apiError(error);
  }
}
