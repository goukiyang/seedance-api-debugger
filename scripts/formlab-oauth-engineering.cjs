const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const fixture = mkdtempSync(join(tmpdir(), 'sd2-formlab-oauth-'));
const sqlite = join(fixture, 'fixture.db');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: 'file:' + sqlite,
  SESSION_SECRET: randomBytes(48).toString('hex'), FEISHU_FEEDBACK_ENABLED: 'false' });
const load = Module._load;
Module._load = function (id, ...args) { return id === 'server-only' ? {} : load.call(this, id, ...args); };
global.fetch = async () => assert.fail('Key copy checks must stay offline');
let prisma;

async function main() {
  const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', resolve('prisma/schema.prisma'), '--script']);
  execFileSync('python3', ['-c', 'import sqlite3,sys; sqlite3.connect(sys.argv[1]).executescript(sys.stdin.read())', sqlite], { input: sql });
  prisma = require('../src/lib/prisma').prisma;
  await prisma.$queryRawUnsafe('SELECT 1');
  const { claimMemberApiKey, requestMemberApi, revokeMemberApiKey } = require('../src/lib/customer-api/members');
  const { decideApproval } = require('../src/lib/approvals');
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const { createSession } = require('../src/lib/auth/session');
  const user = name => prisma.user.create({ data: { username: name, name, email: name + '@fixture.invalid',
    role: 'admin', account_type: 'internal', password_hash: 'synthetic' } });
  const owner = await user('copy-owner'), other = await user('other-admin');
  await prisma.creditAccount.create({ data: { user_id: owner.id, balance: 100 } });
  for (const product of ['video', 'image', 'model3d']) {
    await requestMemberApi(owner.id, product);
    const approval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: owner.id, status: 'pending' } });
    await prisma.$transaction(tx => decideApproval(tx, { approvalId: approval.id, approverUserId: other.id, action: 'approve', decisionSource: 'web' }));
  }
  const issued = await claimMemberApiKey(owner.id, 'image');
  const { createHash } = require('node:crypto');
  const oauth = require('../src/app/api/oauth/formlab/[action]/route');
  const api = require('../src/app/api/v1/[...path]/route');
  const model3d = require('../src/app/api/v1/3d/models/route');
  const { authenticateCustomerApi, recheckApiContext } = require('../src/lib/customer-api/auth');
  const site = 'https://sd2.youdooart.com', base = site + '/api/oauth/formlab/';
  const client_id = 'formlab-local', redirect_uri = 'http://127.0.0.1:4386/oauth/callback';
  const session = await createSession(owner.id);
  const second = await createSession(other.id);
  const verifier = randomBytes(48).toString('base64url');
  const query = { client_id, redirect_uri, response_type: 'code', state: 'n+once&=原样', scope: 'image model3d',
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') };
  const request = (route, body, opts = {}) => {
    const headers = new Headers({ host: new URL(site).host, origin: opts.origin || site });
    if (opts.session) headers.set('cookie', 'session=' + opts.session);
    if (opts.bearer) headers.set('authorization', 'Bearer ' + opts.bearer);
    if (body) headers.set('content-type', 'application/x-www-form-urlencoded');
    const method = body ? 'POST' : 'GET', action = route.split('?')[0];
    const req = new NextRequest(base + route, { headers, method, body: body ? new URLSearchParams(body) : undefined });
    return requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) }, () => oauth[method](req, { params: { action } }));
  };
  async function consent(scope = query.scope) {
    const r = await request('authorize?' + new URLSearchParams({ ...query, scope }), null, { session });
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.ok(html.includes('同意授权'));
    return Object.fromEntries(Array.from(html.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/g),
      m => [m[1],m[2].replaceAll('&amp;', '&')]));
  }
  async function grant(scope) {
    const form = await consent(scope);
    const r = await request('authorize', { ...form, decision: 'allow' }, { session });
    assert.equal(r.status, 303);
    const callback = new URL(r.headers.get('location'));
    assert.equal(callback.origin + callback.pathname, redirect_uri);
    assert.equal(callback.searchParams.get('state'), query.state);
    return { grant_type: 'authorization_code', client_id, redirect_uri, code: callback.searchParams.get('code'), code_verifier: verifier };
  }
  async function tokens(body) {
    const r = await request('token', body);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const data = await r.json();
    assert.equal(data.token_type, 'Bearer');
    assert.equal(data.expires_in, 900);
    assert.ok(data.refresh_expires_in <= 2592000 && data.refresh_expires_in > 2591980);
    return data;
  }
  const refresh = t => ({ client_id, grant_type: 'refresh_token', refresh_token: t.refresh_token });
  const access = t => request('permissions', null, { bearer: t.access_token });
  const call = (path, token) => new NextRequest(site + '/api/v1/' + path, { headers: { authorization: 'Bearer ' + token } });
  const catalog = (p, token) => p === '3d' ? model3d.GET(call('3d/models', token))
    : api.GET(call(p + '/models', token), { params: { path: [p,'models'] } });
  const checkError = async (promise, status, code) => {
    const r = await promise;
    assert.equal(r.status, status);
    assert.equal((await r.json()).error, code);
  };
  const url = 'authorize?' + new URLSearchParams(query);
  const login = await request(url);
  assert.equal(login.status, 303);
  const nextPath = new NextRequest(login.headers.get('location')).nextUrl.searchParams.get('next');
  assert.equal((await request(nextPath.slice('/api/oauth/formlab/'.length), null, { session })).status, 200);
  for (const change of [{ redirect_uri: redirect_uri + '/bad' }, { redirect_uri: redirect_uri.replace('127.0.0.1','localhost') },
    { client_id: 'unexpected' }, { code_challenge_method: 'plain' }, { scope: 'video' }, { state: '' }]) {
    const r = await request('authorize?' + new URLSearchParams({ ...query, ...change }), null, { session });
    assert.equal(r.status, 400);
    assert.equal(r.headers.get('location'), null);
  }
  assert.equal((await request(url + '&client_id=formlab-local', null, { session })).status, 400);
  const form = await consent();
  const deny = await request('authorize', { ...form, decision: 'deny' }, { session });
  assert.equal(new URL(deny.headers.get('location')).searchParams.get('error'), 'access_denied');
  assert.equal(new URL(deny.headers.get('location')).searchParams.get('state'), query.state);
  for (const opts of [{ session: second }, { session, origin: 'https://other.invalid' }]) {
    await checkError(request('authorize', { ...form, decision: 'allow' }, opts), 403, 'access_denied');
  }
  const code = await grant();
  await checkError(request('token', { ...code, code_verifier: 'a'.repeat(60) }), 400, 'invalid_grant');
  await checkError(request('token', { ...code, redirect_uri: 'https://other.invalid' }), 400, 'invalid_grant');
  const fresh = await tokens(code);
  assert.equal(fresh.scope,'image model3d');
  assert.deepEqual((await (await access(fresh)).json()).permissions, { image: true, model3d: true });
  for (const p of ['3d','images']) {
    assert.equal((await catalog(p, fresh.access_token)).status, 200);
    assert.equal((await catalog(p, issued.token)).status, 200);
  }
  assert.equal((await catalog('3d', fresh.refresh_token)).status, 401);
  assert.equal((await api.GET(call('models',fresh.access_token),{params:{path:['models']}})).status,403);
  const ctx = await authenticateCustomerApi(call('assets/uploads', fresh.access_token), 'assets:write', ['video','image','model3d']);
  assert.equal(ctx.user.id, owner.id);
  assert.equal(ctx.key.id, issued.key.id);
  const { preflightModel3D } = require('../src/lib/model3d/preflight');
  const preview = await authenticateCustomerApi(call('3d/preflight', fresh.access_token),'model3d:write',['model3d']);
  await assert.rejects(preflightModel3D(preview,{quoteId:'fixture-absent'},{}),{code:'QUOTE_EXPIRED'});
  const next = await tokens(refresh(fresh));
  await assert.rejects(preflightModel3D(preview,{quoteId:'fixture-absent'},{}),{code:'INVALID_TOKEN'});
  await checkError(access(fresh), 401, 'invalid_token');
  await assert.rejects(prisma.$transaction(tx => recheckApiContext(tx,ctx,'assets:write')), { code: 'INVALID_TOKEN' });
  assert.equal((await access(next)).status, 200);
  await checkError(request('token',refresh(fresh)),400,'invalid_grant');
  await checkError(access(next),401,'invalid_token');
  const replay = await grant();
  const first = await tokens(replay);
  await checkError(request('token',replay),400,'invalid_grant');
  await checkError(access(first),401,'invalid_token');
  const single = await tokens(await grant('image'));
  assert.equal((await catalog('3d', single.access_token)).status,403);
  const another = await tokens(await grant('model3d'));
  assert.equal((await catalog('images', another.access_token)).status,403);
  const device = { actor: other.id, device_id: single.device_id };
  await checkError(request('devices',device,{ session: second }),403,'access_denied');
  const html = await (await request('devices',null,{ session })).text();
  assert.ok(html.includes(single.device_id) && !html.includes(single.access_token) && !html.includes(single.refresh_token));
  assert.equal((await request('devices',{ ...device, actor:owner.id },{ session })).status,303);
  await checkError(access(single),401,'invalid_token');
  assert.equal((await access(another)).status,200);
  for (let i=0;i<2;i++) assert.equal((await request('revoke',{ client_id, token: another.refresh_token })).status,200);
  await checkError(access(another),401,'invalid_token');
  const concurrent = await grant();
  const raced = await Promise.all([request('token',concurrent), request('token',concurrent)]);
  assert.deepEqual(raced.map(r=>r.status).sort(), [200,400]);
  const staleCode = await grant();
  const stale = await tokens(await grant());
  const { PREFIX } = require('../src/lib/customer-api/formlab-grants');
  async function expire(id, field) {
    const where = { key: PREFIX + id };
    const row = await prisma.platformSetting.findUniqueOrThrow({where});
    const state = JSON.parse(row.value_json);
    state[field] = Date.now()-1;
    await prisma.platformSetting.update({where,data:{value_json:JSON.stringify(state)}});
  }
  await expire(staleCode.code.split('.')[1], 'codeUntil');
  await checkError(request('token',staleCode),400,'invalid_grant');
  await expire(stale.device_id, 'accessUntil');
  await checkError(access(stale),401,'invalid_token');
  const replaced = await tokens(refresh(stale));
  await expire(replaced.device_id, 'expires');
  await checkError(request('token',refresh(replaced)),400,'invalid_grant');
  const limited = await tokens(await grant());
  await prisma.apiKey.update({where:{id:issued.key.id},data:{window_start:new Date(),window_count:30}});
  assert.equal((await catalog('images',limited.access_token)).status,429);
  assert.equal((await catalog('3d',issued.token)).status,429);
  await prisma.apiKey.update({where:{id:issued.key.id},data:{window_count:0}});
  await prisma.approvalRecord.updateMany({ where:{requester_user_id:owner.id,type:'member_3d_api_access'},data:{status:'rejected'} });
  assert.deepEqual((await (await access(limited)).json()).permissions,{image:true,model3d:false});
  assert.equal((await catalog('3d',limited.access_token)).status,403);
  assert.equal((await catalog('images',issued.token)).status,200);
  assert.equal(await prisma.apiKey.count(),1);
  await revokeMemberApiKey(owner.id, issued.key.id);
  assert.equal((await catalog('images',limited.access_token)).status,401);
  await checkError(access(limited),401,'invalid_token');
  await checkError(request('token',refresh(limited)),400,'invalid_grant');
  const unbound = await grant();
  assert.equal(await prisma.apiKey.count({where:{active:true}}),0);
  const linked = await tokens(unbound);
  assert.equal(linked.scope, 'image');
  assert.equal(await prisma.apiKey.count({where:{active:true}}),1);
  assert.equal((await catalog('images',linked.access_token)).status,200);
  for (const table of ['model3DTask','apiImageRequest','creditLedger']) assert.equal(await prisma[table].count(),0);
  console.log('PASS: PKCE, login, origin, denial, replay, rotation, device isolation, scopes, legacy keys, approval changes, first link, zero tasks and ledger');
}
main().catch(error => { console.error(error.code || error.name, error.stack?.split('\n').slice(1).join('\n')); process.exitCode = 1; })
  .finally(async () => { if (prisma) await prisma.$disconnect(); rmSync(fixture, { recursive: true, force: true }); });
