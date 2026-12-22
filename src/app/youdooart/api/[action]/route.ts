import { NextRequest, NextResponse } from 'next/server';
import { getSession, AuthError } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { readCreditSummary } from '@/lib/credits/policy';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { listStudioTasks, StudioError } from '@/lib/image-studio/tasks';
import { CustomerApiError } from '@/lib/customer-api/auth';
import { imageModels, listWorks, ownedImages, submitImage } from '../../images';
import { reconcileText, requestText, textOffer } from '../../text';

export const dynamic = 'force-dynamic';
const json = (data: object, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const validId = /^[a-f0-9-]{36}$/;

async function handle(request: NextRequest, { params: { action } }: { params: { action: string } }) {
  const user = await getSession();
  if (!user) return json({ error: '请先登录 SD2' }, 401);
  if (!canUseCompanyTemplates(user)) return json({ error: '当前账号没有使用权限' }, 403);
  const credits = async () => (await readCreditSummary(prisma, user.id)).available;
  try {
    if (request.method === 'GET') {
      if (action === 'session') return json({ id: user.id, name: user.name || user.username, credits: await credits(),
        models: await imageModels(user), works: await listWorks(user.id) });
      if (action === 'status') return json({ aiConfigured: true });
      if (action === 'text-offer') return json({ offer: await textOffer(true) });
      if (request.headers.get('x-owner') !== user.id) return json({ error: '账号已切换，请刷新' }, 403);
      if (action === 'assets') {
        const assets = await ownedImages(user, request.nextUrl.searchParams.getAll('id'));
        return json({ assets: assets.map(({ id, src, name }) => ({ id, src, name })) });
      }
      const id = request.nextUrl.searchParams.get('id') || '';
      if (!validId.test(id)) return json({ error: '请求无效' }, 400);
      if (action === 'text-result') return json({ cost: await reconcileText(user.id, id), credits: await credits() });
      if (action !== 'result') return json({ error: '请求无效' }, 400);
      const { tasks } = await listStudioTasks(user.id, undefined, undefined, false, undefined, id);
      const task = tasks[0];
      if (!task) return json({ requestId: id, pending: true, error: '未查到原任务，请保留原编号核对，请勿重复提交' }, 404);
      if (task.asset) return json({ requestId: id, pending: false, status: 'succeeded', taskId: task.id, assetId: task.asset.id, model: task.model, image: task.asset.original_url, credits: await credits(),
        cost: task.billing?.mode === 'actual' ? task.billing.chargedCredits : task.unitCredits });
      if (['queued', 'running', 'processing', 'pending'].includes(task.status)) return json({ requestId: id, pending: true, status: task.status }, 202);
      return json({ requestId: id, status: task.status, pending: !['failed', 'cancelled'].includes(task.status),
        error: task.error || (task.status === 'succeeded' ? '原任务已生成，图片尚未交付，请核对原号，勿重新生成' : '结果待核对，请勿重复提交') }, 409);
    }
    const id = request.headers.get('x-request-id') || '';
    if (!validId.test(id) || !request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '无效请求' }, 400);
    if (Number(request.headers.get('content-length')) > 64 * 1024) return json({ error: '请求过大，请通过素材库添加图片' }, 413);
    const body = await request.json();
    if (body?.uid !== user.id) return json({ error: '账号已切换，请重新打开工作台' }, 403);
    if (action === 'generate' || action === 'edit') return json(await submitImage(user, id, action === 'edit', body));
    if (!['plan', 'questions', 'arti'].includes(action)) return json({ error: '无此操作' }, 404);
    return json({ ...await requestText(user, id, action, body), credits: await credits() });
  } catch (error) {
    if (error instanceof CustomerApiError || error instanceof StudioError || error instanceof AuthError) return json({ error: error.message }, error.status);
    if (error instanceof Error && error.message.startsWith('点数不足')) return json({ error: '可用积分不足' }, 402);
    return json({ error: '服务未返回可用结果，请核对原记录。' }, 502);
  }
}

export { handle as GET, handle as POST };
