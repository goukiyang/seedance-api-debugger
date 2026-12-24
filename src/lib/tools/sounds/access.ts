import { usesSoundPilot, usesSoundWorkbench } from './pilot';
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
    return usesSoundWorkbench(user.id);
  }
}

export function similarResult(data: ArrayBuffer) {
  const page = JSON.parse(new TextDecoder().decode(data));
  if (page.error === 'forbidden') {
    throw new CustomerApiError('SOUND_LIBRARY_FORBIDDEN', '当前授权不允许检索这个音效库，请联系管理员。', 403);
  }
  if (page.error === 'session') {
    throw new CustomerApiError('SOUND_AI_SESSION', '平台检索服务的只读连接未就绪，请联系管理员恢复。', 503);
  }
  if (page.error === 'unavailable') {
    throw new CustomerApiError('SOUND_AI_OFFLINE', '相似检索服务暂时离线，请稍后重试。', 503);
  }
  if (page.error === 'silent' || page.error === 'reference') {
    throw new CustomerApiError('INVALID_REFERENCE', '请检查音频是否静音、可解码，或选区是否超过音频时长。', 400);
  }
  if (page.error || page.mode !== 'similar' || !Array.isArray(page.items)) {
    throw new CustomerApiError('SOUND_REFERENCE_UNAVAILABLE', '声音编码器或索引暂不可用，请稍后重试。', 503);
  }
  return apiJson(page);
}
