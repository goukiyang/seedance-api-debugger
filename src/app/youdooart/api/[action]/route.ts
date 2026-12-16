import { NextRequest, NextResponse } from 'next/server';
import { getSession, AuthError } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { readCreditSummary } from '@/lib/credits/policy';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { listStudioTasks, StudioError } from '@/lib/image-studio/tasks';
import { assertSupplementaryModelEnabled } from '@/lib/pricing/model-access.server';
import { createMuskChatCompletion, getMuskApiSettings, isMuskApiReady, type MuskChatMessage } from '@/lib/integrations/musk';
import { messages, parseReply } from '../../prompts';
import { resolveImageModel } from '../../../../../resources/youdooart/lib/models';
import { imageChannelFor, submitImage } from '../../images';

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
      if (action === 'session') return json({ id: user.id, name: user.name || user.username, credits: await credits() });
      if (action === 'status') return json({ aiConfigured: isMuskApiReady(await getMuskApiSettings()) });
      if (action === 'availability') {
        const mode = request.nextUrl.searchParams.get('mode');
        const quality = mode === 'fast' ? 'low' : mode === 'balanced' ? 'medium' : 'high';
        const channel = await imageChannelFor(resolveImageModel(mode, quality), quality, '1:1', false);
        return json({ available: Boolean(channel) });
      }
      const id = request.nextUrl.searchParams.get('id') || '';
      if (action !== 'result' || !validId.test(id)) return json({ error: '请求无效' }, 400);
      if (request.headers.get('x-owner') !== user.id) return json({ error: '账号已切换，请刷新' }, 403);
      const { tasks } = await listStudioTasks(user.id, undefined, undefined, false, undefined, id);
      const task = tasks[0];
      if (!task) return json({ error: '未查到原任务，请保留原编号核对' }, 404);
      if (task.asset) return json({ model: task.model, image: task.asset.original_url, credits: await credits(),
        cost: task.billing?.mode === 'actual' ? task.billing.chargedCredits : task.unitCredits });
      if (['queued', 'running', 'processing', 'pending'].includes(task.status)) return json({ status: task.status }, 202);
      return json({ error: task.status === 'failed' ? '生成失败，请在 SD2 查看原记录' : '结果待核对，请在 SD2 查看原任务' }, 409);
    }
    const id = request.headers.get('x-request-id') || '';
    if (!validId.test(id) || !request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '无效请求' }, 400);
    if (Number(request.headers.get('content-length')) > 24 * 1024 * 1024) return json({ error: '图片过大' }, 413);
    const body = await request.json();
    if (body?.uid !== user.id) return json({ error: '账号已切换，请重新打开工作台' }, 403);
    if (action === 'generate' || action === 'edit') return json(await submitImage(user.id, id, action === 'edit', body));
    if (!['plan', 'questions', 'arti'].includes(action)) return json({ error: '无此操作' }, 404);
    const prompt = String(body.prompt || '').trim().slice(0, 2000);
    if (!prompt) return json({ error: '请输入设计需求' }, 400);
    const settings = await getMuskApiSettings();
    if (!isMuskApiReady(settings)) return json({ error: 'SD2 文字服务未启用' }, 503);
    await assertSupplementaryModelEnabled('text', settings.default_model);
    const result = await createMuskChatCompletion({ settings, messages: messages(action, body, prompt) as MuskChatMessage[],
      jsonMode: action !== 'arti', temperature: action === 'plan' ? 0.4 : 0.6, signal: request.signal, timeoutMs: 90000 });
    return json({ ...parseReply(action, result.content), model: result.model, credits: await credits() });
  } catch (error) {
    if (error instanceof StudioError || error instanceof AuthError) return json({ error: error.message }, error.status);
    if (error instanceof Error && error.message.startsWith('点数不足')) return json({ error: '可用积分不足' }, 402);
    return json({ error: '服务未返回可用结果，请核对原记录。' }, 502);
  }
}

export { handle as GET, handle as POST };
