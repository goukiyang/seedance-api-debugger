const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { execFileSync } = require('node:child_process');
const { createHash, createHmac, randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const fixture = mkdtempSync(join(tmpdir(), 'sd2-api-renewal-'));
const sqlite = join(fixture, 'isolated.db');
const host = 'site.fixture.invalid';
const appId = 'cli_fixture_renewal';
const tenant = 'tenant-renewal-fixture';
const appSecret = randomBytes(32).toString('hex');
const encryptKey = randomBytes(32).toString('hex');
const verificationToken = randomBytes(32).toString('hex');
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'file:' + sqlite, SITE_PUBLIC_BASE_URL: 'https://' + host,
  SESSION_SECRET: randomBytes(48).toString('hex'), FEISHU_FEEDBACK_ENABLED: 'true',
  FEISHU_APP_ID: appId, FEISHU_APP_SECRET: appSecret, FEISHU_ALLOWED_TENANT_KEY: tenant,
  FEISHU_MEMBER_API_EVENT_ENCRYPT_KEY: encryptKey, FEISHU_MEMBER_API_EVENT_VERIFICATION_TOKEN: verificationToken,
  MEMBER_API_RENEWAL_MODE: 'off',
});
const load = Module._load;
Module._load = function (id, ...args) { return id === 'server-only' ? {} : load.call(this, id, ...args); };

let prisma;
let feedbackPrisma;
const outgoing = [];
let directoryKnown = true;
global.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.origin, 'https://open.feishu.cn', 'Unplanned upstream request');
  if (url.pathname === '/open-apis/auth/v3/tenant_access_token/internal') {
    return Response.json({ code: 0, tenant_access_token: 'synthetic-by-design' });
  }
  if (url.pathname.startsWith('/open-apis/contact/v3/users/')) {
    const id = url.pathname.split('/').at(-1);
    return Response.json(directoryKnown ? { code: 0, data: { user: { open_id: id,
      status: { is_resigned: false, is_activated: true, is_exited: false, is_frozen: false, is_unjoin: false } } } } : { code: 41050 });
  }
  assert.equal(url.pathname, '/open-apis/im/v1/messages');
  const payload = JSON.parse(init.body);
  assert.equal(payload.receive_id, 'ou_owner_fixture');
  outgoing.push(payload);
  return Response.json({ code: 0, data: { message_id: 'om_renewal_fixture_' + outgoing.length } });
};

async function main() {
  const schema = join(process.cwd(), 'prisma/schema.prisma');
  const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', schema, '--script'], { cwd: fixture });
  execFileSync('python3', ['-c', 'import sqlite3,sys; sqlite3.connect(sys.argv[1]).executescript(sys.stdin.read())', sqlite], { input: sql });
  prisma = require('../src/lib/prisma').prisma;
  ({ feedbackPrisma } = require('../src/lib/feedback/notification'));
  const { requestMemberApi, claimMemberApiKey } = require('../src/lib/customer-api/members');
  const { decideApproval } = require('../src/lib/approvals');
  const { memberApiApproval, authenticateCustomerApi } = require('../src/lib/customer-api/auth');
  const { processMemberApiRenewalDeliveries } = require('../src/lib/customer-api/member-api-renewal-delivery');
  const { readMemberApiRenewal, nextMemberApiMonth } = require('../src/lib/customer-api/member-api-renewal');
  const feishu = require('../src/app/api/feishu/feedback-actions/route');
  const departures = require('../src/app/api/feishu/member-api-events/route');
  const memberWeb = require('../src/app/api/me/api-access/route');
  const api = require('../src/app/api/v1/[...path]/route');
  const { createSession } = require('../src/lib/auth/session');
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const user = (name, role = 'user') => prisma.user.create({ data: { username: name, name, email: name + '@fixture.invalid',
    role, password_hash: 'synthetic', account_type: 'internal', status: 'active',
    feishu_open_id: 'ou_' + name + '_fixture', feishu_user_id: 'staff_' + name, feishu_tenant_key: tenant } });
  const [owner, peer, approver] = await Promise.all([user('owner', 'admin'), user('peer'), user('approver', 'admin')]);
  async function grant(account, product) {
    await requestMemberApi(account.id, product);
    const request = await memberApiApproval(prisma, account.id, product);
    await prisma.$transaction(tx => decideApproval(tx, { approvalId: request.id, approverUserId: approver.id, action: 'approve' }));
    return (await claimMemberApiKey(account.id, product)).token;
  }
  const picture = await grant(owner, 'image');
  const video = await grant(owner, 'video');
  const other = await grant(peer, 'video');

  async function site(account, body) {
    const headers = new Headers({ host, cookie: 'session=' + await createSession(account.id), origin: 'https://' + host,
      'x-app-session-user': account.id, 'content-type': 'application/json' });
    const request = new NextRequest('https://' + host + '/api/me/api-access', {
      headers, method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    });
    const response = await requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) },
      () => body ? memberWeb.POST(request) : memberWeb.GET(request));
    return { status: response.status, body: await response.json() };
  }
  async function agent(method, route, token, body, operation) {
    const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
    if (operation) headers['Idempotency-Key'] = operation;
    const request = new NextRequest('https://' + host + '/api/v1/' + route, {
      method, headers, body: body && JSON.stringify(body),
    });
    const response = await api[method](request, { params: { path: route.split('/') } });
    return { status: response.status, body: await response.json() };
  }
  async function card(ownerId, value, messageId = 'om_renewal_fixture_1') {
    const raw = JSON.stringify({ header: { app_id: appId, tenant_key: tenant, event_type: 'card.action.trigger' },
      context: { open_message_id: messageId }, event: { operator: { open_id: ownerId }, action: { value } } });
    const timestamp = Date.now().toString();
    const signature = createHmac('sha256', appSecret).update('sd2-feedback-relay-v1\n' + timestamp + '\n' + raw).digest('hex');
    const request = new NextRequest('https://' + host + '/api/feishu/feedback-actions', { method: 'POST', body: raw,
      headers: { 'x-sd2-feedback-time': timestamp, 'x-sd2-feedback-signature': signature } });
    return (await feishu.POST(request)).json();
  }
  async function depart(account, valid = true) {
    const raw = JSON.stringify({ header: { app_id: appId, tenant_key: tenant, event_type: 'contact.user.deleted_v3',
      event_id: 'directory-fixture-' + account.username, token: verificationToken },
      event: { object: { open_id: account.feishu_open_id, user_id: account.feishu_user_id } } });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = 'fixture-event-nonce';
    const signature = createHash('sha256').update(timestamp + nonce + encryptKey + raw).digest('hex');
    return departures.POST(new NextRequest('https://' + host + '/api/feishu/member-api-events', {
      method: 'POST', body: raw, headers: { 'x-lark-request-timestamp': timestamp, 'x-lark-request-nonce': nonce,
        'x-lark-signature': valid ? signature : 'invalid' },
    }));
  }

  assert.deepEqual(await processMemberApiRenewalDeliveries(), { enabled: false });
  Object.assign(process.env, { MEMBER_API_RENEWAL_MODE: 'pilot', MEMBER_API_RENEWAL_PILOT_USER_ID: owner.id });
  await processMemberApiRenewalDeliveries();
  assert.equal(await readMemberApiRenewal(prisma, peer.id), null);
  assert.equal(outgoing.length, 0);

  async function setDeadline(dueAt, checkedAt = Date.now()) {
    const row = await readMemberApiRenewal(prisma, owner.id);
    await prisma.platformSetting.update({ where: { id: row.row.id }, data: { value_json: JSON.stringify({
      ...row.state, dueAt, checkedAt,
    }) } });
  }

  const due = Date.now() + 86400_000;
  await setDeadline(due);
  assert.equal((await processMemberApiRenewalDeliveries()).sent, 1);
  assert.equal((await processMemberApiRenewalDeliveries()).sent, 0);
  assert.equal(outgoing.length, 1);
  const body = JSON.parse(outgoing[0].content);
  const value = body.elements.find(element => element.tag === 'action').actions[0].value;
  assert.equal((await card(peer.feishu_open_id, value)).toast.type, 'error');
  assert.equal((await card(owner.feishu_open_id, value, 'wrong-message')).toast.type, 'error');
  assert.equal((await card(owner.feishu_open_id, value)).toast.type, 'success');
  assert.equal((await card(owner.feishu_open_id, value)).toast.type, 'success');
  assert.equal((await site(owner)).body.renewal.dueAt, new Date(nextMemberApiMonth(due)).toISOString());
  assert.equal(await prisma.operationLog.count({ where: { action: 'member_api_renewed' } }), 1);

  const original = await agent('POST','assets/folders',picture,{name:'First folder'},'folder-operation-01');
  assert.equal(original.status, 201, JSON.stringify(original.body));
  const folderPath = 'assets/folders/' + original.body.id;
  assert.equal((await agent('PATCH',folderPath,other,{name:'Wrong owner'})).status, 404);
  assert.deepEqual((await agent('GET','assets/folders',other)).body.folders, []);
  assert.equal((await agent('PATCH',folderPath,video,{name:'Renamed folder'})).body.name, 'Renamed folder');
  assert.deepEqual((await agent('GET','assets/folders',picture)).body.folders, [{ id: original.body.id, name: 'Renamed folder' }]);
  assert.equal((await agent('POST','assets/folders',picture,{name:'First folder'},'folder-operation-01')).body.name,'Renamed folder');
  assert.equal((await agent('POST','assets/folders',picture,{name:'Different'},'folder-operation-01')).status,409);

  const expired = Date.now() - 1;
  await setDeadline(expired);
  for (const token of [video, picture]) {
    const result = await agent('GET','assets/folders',token);
    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, 'MEMBER_API_RENEWAL_REQUIRED');
  }
  assert.equal((await site(owner, { action: 'claim', product: 'video' })).body.error.code, 'MEMBER_API_RENEWAL_REQUIRED');
  await setDeadline(expired, Date.now() - 16 * 60_000);
  directoryKnown = false;
  assert.equal((await processMemberApiRenewalDeliveries()).unavailable, 1);
  assert.equal((await site(owner, { action: 'renew', due_at: new Date(expired).toISOString() })).body.error.code, 'MEMBER_API_EMPLOYMENT_UNVERIFIED');
  assert.equal(await prisma.apiKey.count({ where: { active: true, customer: { user_id: owner.id } } }), 2);
  directoryKnown = true;
  await setDeadline(expired, Date.now() - 16 * 60_000);
  await processMemberApiRenewalDeliveries();
  assert.equal((await site(owner, { action: 'renew', due_at: new Date(expired).toISOString() })).body.renewal.status, 'active');
  assert.equal((await agent('GET','assets/folders',picture)).status, 200);

  assert.equal((await depart(owner, false)).status, 401);
  assert.equal((await depart(peer)).status, 200);
  assert.equal(await readMemberApiRenewal(prisma, peer.id), null);
  assert.equal((await depart(owner)).status, 200);
  assert.equal((await depart(owner)).status, 200);
  assert.equal(await prisma.apiKey.count({ where: { active: true, customer: { user_id: owner.id } } }), 0);
  assert.equal((await site(owner)).body.renewal.status, 'offboarded');
  assert.equal((await card(owner.feishu_open_id,value)).toast.type, 'error');
  assert.equal((await agent('GET','assets/folders',picture)).status, 401);
  assert.equal((await site(owner,{ action: 'claim', product: 'image' })).body.error.code, 'MEMBER_API_OFFBOARDED');
  assert.equal((await agent('GET','assets/folders',other)).status, 200);
  assert.equal(await prisma.creditLedger.count(), 0);
  assert.equal(await prisma.apiImageRequest.count(), 0);
  assert.equal(await prisma.apiRequest.count(), 0);
  assert.equal(outgoing.length, 1);
  console.log('PASS isolated Feishu transport/callback, monthly expiry, original-key recovery, signed departure, and owned folders; no provider calls');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await Promise.all([prisma?.$disconnect(), feedbackPrisma?.$disconnect()]);
  rmSync(fixture, { recursive: true, force: true });
});
