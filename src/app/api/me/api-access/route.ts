import { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { apiError, apiJson, CustomerApiError, isApiProduct, isMemberApiSessionWrite, readJson, requestId } from '@/lib/customer-api/auth';
import { claimMemberApiKey, copyMemberApiKey, memberApiStatus, requestMemberApi, revokeMemberApiKey } from '@/lib/customer-api/members';
import { prisma } from '@/lib/prisma';
import { confirmMemberApiOnSite } from '@/lib/customer-api/member-api-renewal-delivery';
import { customerApiContract } from '@/lib/customer-api/api-links';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.get('contract') === '1') return apiJson(customerApiContract());
    const user = await getSession();
    if (!user) throw new CustomerApiError('LOGIN_REQUIRED', '请先登录。', 401);
    const status = await memberApiStatus(user.id);
    return apiJson({ ...status, actor_id: user.id });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSession();
    if (!user) throw new CustomerApiError('LOGIN_REQUIRED', '请先登录。', 401);
    if (!isMemberApiSessionWrite(request, user.id)) {
      throw new CustomerApiError('ACCOUNT_CHANGED', '请在原账号下重新打开个人页。', 403);
    }
    const input = await readJson(request);
    if (input.action === 'copy-key' || input.action === 'save-original-key') {
      if (input.action === 'save-original-key' && typeof input.token !== 'string') throw new CustomerApiError('KEY_ORIGINAL_REQUIRED', '请输入原 Key。');
      const result = await copyMemberApiKey(user.id, requestId(input.key_id), input.action === 'save-original-key' ? input.token : undefined);
      return apiJson({ ...result, actor_id: user.id });
    }
    if (input.action === 'renew') {
      const dueAt = typeof input.due_at === 'string' ? Date.parse(input.due_at) : NaN;
      if (!Number.isFinite(dueAt)) throw new CustomerApiError('INVALID_RENEWAL_PERIOD', '请刷新页面核对当前续约期限。');
      await prisma.$transaction(tx => confirmMemberApiOnSite(tx, user.id, dueAt));
      return apiJson({ ...await memberApiStatus(user.id), actor_id: user.id });
    }
    if (input.product !== undefined && !isApiProduct(input.product)) throw new CustomerApiError('INVALID_PRODUCT', '无效的 API 类型。');
    const product = isApiProduct(input.product) ? input.product : 'video';
    if (input.action === 'apply') await requestMemberApi(user.id, product);
    else if (input.action === 'claim') {
      const result = await claimMemberApiKey(user.id, product);
      return apiJson({ ...result, actor_id: user.id });
    } else if (input.action === 'revoke') await revokeMemberApiKey(user.id, requestId(input.key_id));
    else throw new CustomerApiError('INVALID_ACTION', '无效的操作。');
    return apiJson({ ...await memberApiStatus(user.id), actor_id: user.id });
  } catch (error) {
    return apiError(error);
  }
}
