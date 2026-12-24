import { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { CustomerApiError } from '@/lib/customer-api/auth';
import { MemberApiRenewalError } from '@/lib/customer-api/member-api-renewal';
import { authorization, authorize, CALLBACK, CLIENT, devices, eligible, exchange, OAuthError,
  permissions, revokeDevice, revokeToken } from '@/lib/customer-api/formlab-oauth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const SITE = 'https://sd2.youdooart.com';
const BASE = '/api/oauth/formlab/';
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const descriptions: Record<string, string> = {
  invalid_client: '应用未注册。', invalid_request: '请检查授权参数。', invalid_scope: '请求的权限范围无效。',
  unsupported_response_type: '只支持授权码。', unsupported_grant_type: '不支持此换码方式。',
  invalid_grant: '授权无效、已过期或已使用，请重新授权。', invalid_token: '访问凭据无效或已过期。',
  access_denied: '授权未通过，请核对账号、权限及续期状态。', temporarily_unavailable: '服务暂不可用。',
};
const json = (body: unknown) => Response.json(body, { headers });
const redirect = (location: string) => new Response(null, { status: 303, headers: { ...headers, Location: location } });
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hidden = (name: string, value: string) => '<input type="hidden" name="' + name + '" value="' + escapeHtml(value) + '">';
const labels = (products: string[]) => products.map(p => p === 'image' ? '2D 图片' : '3D Tripo').join('、');

function page(title: string, body: string) {
  return new Response(`<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · YoudooArt</title>
    <style>body{font:16px/1.7 system-ui;color:#242d27;background:#f6f7f4;margin:8vh auto;padding:20px;max-width:540px}
    main{background:white;border:1px solid #dde3dc;border-radius:18px;padding:28px}h1{font-size:23px}
    button,a{color:#25513c}button{font:inherit;background:#edf1ed;border:0;border-radius:9px;padding:8px 16px;cursor:pointer}
    button[value=allow]{background:#244836;color:white}form{margin:16px 0}small{color:#59645c}</style>
    <main><small>YoudooArt · 个人账号</small><h1>${title}</h1>${body}</main></html>`, { headers: {
    ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' http://127.0.0.1:4386",
  } });
}

function validate(p: URLSearchParams) {
  p.forEach((_, k) => { if (p.getAll(k).length !== 1) throw new OAuthError(); });
  return p;
}

async function form(req: NextRequest) {
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded'
    || Number(req.headers.get('content-length')) > 8192) throw new OAuthError();
  const raw = await req.text();
  if (raw.length > 8192) throw new OAuthError();
  return validate(new URLSearchParams(raw));
}

async function browser(req: NextRequest, action: string) {
  // NextURL 也会把查询串中的 127.0.0.1 改成 localhost。保留标准 Request 原值，严格比对回调。
  const query = req.method === 'GET' ? validate(new URL(new Request(req).url).searchParams) : req.nextUrl.searchParams;
  const user = await getSession();
  const post = req.method === 'POST';
  const p = post ? await form(req) : query;
  const request = action === 'authorize' ? authorization(p) : null;
  if (!user && !post) {
    const next = BASE + action + (request ? '?' + query.toString().replace(/127[.]0[.]0[.]1/g, '127%2E0%2E0%2E1') : '');
    return redirect(SITE + '/login?next=' + encodeURIComponent(next));
  }
  if (!user || (post && (req.headers.get('origin') !== SITE || req.headers.get('host') !== new URL(SITE).host
    || req.headers.get('sec-fetch-site') === 'cross-site' || p.get('actor') !== user.id))) throw new OAuthError('access_denied', 403);
  const actor = hidden('actor', user.id);
  if (!request) {
    if (post) {
      await revokeDevice(user.id, p.get('device_id') || '');
      return redirect(SITE + BASE + 'devices');
    }
    const grants = await devices(user.id);
    return page('FormLab 设备授权', '<p>撤销后，该设备不能再通过本次授权访问 API。已受理的任务继续处理。</p>' +
      (grants.map(g => `<form method="post" action="${BASE}devices">${actor}${hidden('device_id', g.id)}
        <strong>${labels(g.products)}</strong> · 设备 ${escapeHtml(g.id.slice(0, 8))}<br>
        <small>授权于 ${new Date(g.created).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}</small>
        <button type="submit">撤销授权</button></form>`).join('') || '<p>暂无授权设备。</p>') + '<a href="/account">返回个人中心</a>');
  }
  if (post) {
    const callback = new URL(CALLBACK);
    callback.searchParams.set('state', request.state);
    if (p.get('decision') === 'deny') callback.searchParams.set('error', 'access_denied');
    else if (p.get('decision') === 'allow') {
      const code = await authorize(user.id, request, p.get('accepted') || '', p.get('binding') || '');
      callback.searchParams.set('code', code);
    } else throw new OAuthError();
    return redirect(callback.href);
  }
  const { products, key } = await prisma.$transaction(tx => eligible(tx, user.id, request.products));
  const params = ['response_type','client_id','redirect_uri','state','scope','code_challenge','code_challenge_method']
    .map(k => hidden(k, p.get(k)!)).join('');
  return page('授权本机 FormLab', `<p>当前账号 <strong>${escapeHtml(user.name || user.username)}</strong></p>
    ${products.length ? `<p>允许使用 <strong>${labels(products)}</strong>，包括上传素材、报价、提交生成、查询及下载本人作品。生成沿用本人额度及计费规则。</p>
    ${key ? '' : '<p>首次连接会同时领取本人已获批的成员 Key。长期 Key 不会交给 FormLab。</p>'}
    <p>最长 30 天，可在个人中心单独撤销。仅在你刚从本机 FormLab 发起连接时同意。</p>`
    : '<p>暂无可授权的能力。请先在个人中心申请或续期。</p>'}
    <form method="post" action="${BASE}authorize">${actor}${params}${hidden('accepted', products.join(' '))}${hidden('binding', key?.id || '')}
    ${products.length ? '<button name="decision" value="allow">同意授权</button>' : ''}
    <button name="decision" value="deny">拒绝并返回</button></form><a href="/account">查看本人权限</a>`);
}

async function handle(req: NextRequest, { params: { action } }: { params: { action: string } }) {
  try {
    if (action === 'authorize' || action === 'devices') return await browser(req, action);
    if (req.nextUrl.search) throw new OAuthError();
    if (action === 'permissions' && req.method === 'GET') return json(await permissions(req.headers.get('authorization')));
    if ((action === 'token' || action === 'revoke') && req.method === 'POST') {
      const p = await form(req);
      if (p.get('client_id') !== CLIENT || p.has('client_secret') || req.headers.has('authorization')) throw new OAuthError('invalid_client');
      if (action === 'token') return json(await exchange(p));
      const token = p.get('token');
      if (!token) throw new OAuthError();
      await revokeToken(token);
      return new Response(null, { status: 200, headers });
    }
    throw new OAuthError('invalid_request', 405);
  } catch (error) {
    const e = error instanceof OAuthError ? error
      : (error instanceof CustomerApiError || error instanceof MemberApiRenewalError) && error.status < 500
        ? new OAuthError('access_denied', 403) : new OAuthError('temporarily_unavailable', 503);
    return Response.json({ error: e.code, error_description: descriptions[e.code] }, {
      status: e.status, headers: e.status === 401 ? { ...headers, 'WWW-Authenticate': 'Bearer' } : headers,
    });
  }
}
export const GET = handle;
export const POST = handle;
