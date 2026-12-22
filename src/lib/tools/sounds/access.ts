import { usesSoundPilot } from './pilot';
import { getSession } from '@/lib/auth/session';
import { isExternalUser } from '@/lib/access/external-role';
import { apiJson, authenticateCustomerApi, CustomerApiError } from '@/lib/customer-api/auth';

export async function requireSoundAccess(request: Request) {
  if (request.headers.has('authorization')) {
    const context = await authenticateCustomerApi(request, 'content:read', ['sound']);
    return usesSoundPilot(context.user.id);
  } else {
    const user = await getSession();
    if (!user) throw new CustomerApiError('LOGIN_REQUIRED', '请登录后访问音效库。', 401);
    if (isExternalUser(user)) throw new CustomerApiError('MEMBER_REQUIRED', '仅限站内成员使用。', 403);
    return usesSoundPilot(user.id);
  }
}

export function similarResult(data: ArrayBuffer) {
  const page = JSON.parse(new TextDecoder().decode(data));
  if (page.error === 'session') {
    throw new CustomerApiError('SOUND_AI_SESSION', '请在音效库电脑上重新开启 YouDoo Sound 只读连接。', 503);
  }
  if (page.error === 'silent' || page.error === 'reference') {
    throw new CustomerApiError('INVALID_REFERENCE', '请检查音频是否静音、可解码，或选区是否超过音频时长。', 400);
  }
  if (page.mode !== 'similar') {
    throw new CustomerApiError('SOUND_REFERENCE_UNAVAILABLE', '声音编码器或索引暂不可用，请稍后重试。', 503);
  }
  return apiJson(page);
}
