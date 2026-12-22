import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { isExternalUser } from '@/lib/access/external-role';
import { handleAPI } from '@/lib/tools/formlab/api.mjs';
import { handleFormLabMember3D } from '@/lib/tools/formlab/member-3d';
import { downloadTuanjieConnector } from '@/lib/tools/formlab/connector-archive.mjs';
import { handleFormLabSiteImages } from '@/lib/tools/formlab/site-images';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The site server only reaches these providers (China network); others are hidden in the studio.
const reachable = new Set(['tripo', 'hi3d', 'ark']);
const json = (data: object, status: number) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function handle(request: NextRequest, { params }: { params: { action: string } }) {
  const user = await getSession();
  if (!user) return json({ error: '请先登录' }, 401);
  if (isExternalUser(user)) return json({ error: '无权使用该工具' }, 403);
  const action = params.action;
  if (action === 'image') return handleFormLabSiteImages(request, user);
  if (action === 'view-sheet') return json({ notSubmitted: true, error: '旧个人 Key 生图入口已关闭，本次未提交，请刷新后使用站内模型与报价确认' }, 409);
  if (action === 'member-3d') return handleFormLabMember3D(request, user.id);
  const tuanjie = (process.env.FORMLAB_TUANJIE_ENABLED ?? '1') === '1';
  if (action === 'services') return json({ configured: {}, tuanjie }, 200);
  if (action === 'dcc-session' || action === 'dcc-connector') {
    if (request.method !== 'GET') return json({ error: '请求方式无效' }, 405);
    if (!tuanjie) return json({ error: '团结连接器暂未启用' }, 404);
    return action === 'dcc-session' ? json({ account: user.id }, 200) : downloadTuanjieConnector();
  }
  if (action === 'market') return json({ error: '公开评测暂时无法读取，继续使用最近一次有效数据' }, 503);
  if (request.method !== 'POST' || request.headers.get('x-formlab-request') !== '1') return json({ error: '请求方式无效' }, 405);

  const raw = await request.text();
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return json({ error: '请求内容无效' }, 400); }
  const provider = action === 'view-sheet' ? 'ark' : ['segment', 'part-image'].includes(action) ? 'gemini' : String(body.provider);
  if (action === 'view-sheet') {
    body.imageModel ??= 'seedream-55';
    if (!String(body.imageModel).startsWith('seedream')) return json({ error: '站内只支持即梦（火山方舟）生图，请在节点里换成即梦模型' }, 400);
  }
  if (!reachable.has(provider)) return json({ error: '站内服务器连不上这个服务，请改用 Tripo3D 中国站、Hi3D 或火山方舟' }, 400);
  if (provider === 'tripo') body.region = 'cn';

  // Personal keys only (sent per request from the page); site credentials are never used here.
  const headers = new Headers({ 'content-type': 'application/json', 'x-formlab-request': '1' });
  const key = request.headers.get(`x-formlab-${provider}`);
  if (key) headers.set(`x-formlab-${provider}`, key);
  const url = new URL(`/api/${action}`, request.nextUrl.origin);
  return handleAPI(new Request(url, { method: 'POST', headers, body: JSON.stringify(body), signal: request.signal }), {});
}

export { handle as GET, handle as POST };
