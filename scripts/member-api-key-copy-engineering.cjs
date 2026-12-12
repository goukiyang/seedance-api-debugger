const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const fixture = mkdtempSync(join(tmpdir(), 'sd2-member-key-copy-'));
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
  const { claimMemberApiKey, copyMemberApiKey, memberApiStatus, requestMemberApi, revokeMemberApiKey } = require('../src/lib/customer-api/members');
  const { memberKeySecretSetting, readMemberKeySecret } = require('../src/lib/customer-api/member-key-secret');
  const { decideApproval } = require('../src/lib/approvals');
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const { createSession } = require('../src/lib/auth/session');
  const route = require('../src/app/api/me/api-access/route');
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
  const id = issued.key.id, setting = memberKeySecretSetting(id);
  const before = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
  assert.equal((await copyMemberApiKey(owner.id, id)).token, issued.token);
  assert.equal((await memberApiStatus(owner.id)).accountKey.copyable, true);
  assert.equal(await prisma.apiKey.count({ where: { customer: { user_id: owner.id } } }), 1);
  for (const product of ['video', 'image', 'model3d']) {
    await assert.rejects(() => claimMemberApiKey(owner.id, product), { code: 'KEY_ALREADY_BOUND' });
    assert.equal((await memberApiStatus(owner.id)).products[product].key.id, id);
  }
  const sealed = await prisma.platformSetting.findUniqueOrThrow({ where: { key: setting } });
  assert(!sealed.value_json.includes(issued.token));
  await assert.rejects(() => copyMemberApiKey(other.id, id));
  await assert.rejects(() => readMemberKeySecret(prisma, other.id, id), { code: 'KEY_COPY_UNAVAILABLE' });
  assert(!JSON.stringify(await memberApiStatus(owner.id)).includes(issued.token));

  const session = await createSession(owner.id), host = 'site.fixture.invalid';
  async function web(action, keyId = id, options = {}) {
    const headers = new Headers({ host, origin: options.origin || 'https://' + host,
      'content-type': 'application/json', 'x-app-session-user': options.actor || owner.id, cookie: 'session=' + session });
    const req = new NextRequest('https://' + host + '/api/me/api-access', { method: action ? 'POST' : 'GET', headers,
      ...(action ? { body: JSON.stringify({ action, key_id: keyId, ...(options.token === undefined ? {} : { token: options.token }) }) } : {}) });
    const response = await requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) }, () => action ? route.POST(req) : route.GET(req));
    return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
  }
  const copied = await web('copy-key');
  assert.equal(copied.status, 200); assert.equal(copied.body.token, issued.token); assert.equal(copied.cache, 'no-store');
  assert.equal((await web('copy-key', id, { actor: other.id })).status, 403);
  assert.equal((await web('copy-key', id, { origin: 'https://other.fixture.invalid' })).status, 403);
  const status = await web(); assert.equal(status.status, 200); assert(!JSON.stringify(status.body).includes(issued.token));

  await prisma.platformSetting.delete({ where: { key: setting } });
  assert.equal((await memberApiStatus(owner.id)).accountKey.copyable, false);
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'KEY_ORIGINAL_REQUIRED' });
  assert.equal((await web('save-original-key', id, { token: 'wrong-original' })).status, 400);
  assert.equal(await prisma.platformSetting.count({ where: { key: setting } }), 0);
  const restored = await web('save-original-key', id, { token: issued.token });
  assert.equal(restored.status, 200); assert.equal(restored.body.token, issued.token);
  assert.deepEqual(await prisma.apiKey.findUniqueOrThrow({ where: { id } }), before);
  assert.equal(await prisma.apiKey.count({ where: { customer: { user_id: owner.id } } }), 1);
  const account = await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: owner.id } });
  assert.equal(account.balance, 100); assert.equal(account.frozen_credits, 0);

  const renewalKey = 'member-api-renewal:v1:' + owner.id;
  const renewal = { dueAt: Date.now() - 1, checkedAt: Date.now(), binding: 'a'.repeat(64), directory: 'active',
    confirmedFor: null, offboardedAt: null, offboardSource: null };
  await prisma.platformSetting.create({ data: { key: renewalKey, value_json: JSON.stringify(renewal) } });
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'MEMBER_API_RENEWAL_REQUIRED' });
  await prisma.platformSetting.update({ where: { key: renewalKey }, data: { value_json: JSON.stringify({ ...renewal, dueAt: Date.now() + 86400000, offboardedAt: Date.now(), offboardSource: 'fixture' }) } });
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'MEMBER_API_OFFBOARDED' });
  await prisma.platformSetting.delete({ where: { key: renewalKey } });

  await prisma.apiKey.update({ where: { id }, data: { expires_at: new Date(Date.now() - 1) } });
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'INVALID_KEY' });
  await prisma.apiKey.update({ where: { id }, data: { expires_at: before.expires_at } });
  await prisma.user.update({ where: { id: owner.id }, data: { status: 'inactive' } });
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'MEMBER_REQUIRED' });
  await prisma.user.update({ where: { id: owner.id }, data: { status: 'active' } });
  await revokeMemberApiKey(owner.id, id);
  assert.equal(await prisma.platformSetting.count({ where: { key: setting } }), 0);
  await assert.rejects(() => copyMemberApiKey(owner.id, id), { code: 'INVALID_KEY' });
  console.log(JSON.stringify({ ownerCopy: 'PASS', crossOwnerAndAdminDenied: 'PASS', ciphertextBinding: 'PASS',
    metadataNoPlaintext: 'PASS', originAndActor: 'PASS', legacySameKeyImport: 'PASS', expiredDisabledRevoked: 'PASS', renewalAndOffboarding: 'PASS',
    allProductsOneKey: 'PASS', creditAndOriginalKeyUnchanged: 'PASS', providerCalls: 0 }));
}
main().catch(error => { console.error(error.code || error.name, error.stack?.split('\n').slice(1).join('\n')); process.exitCode = 1; })
  .finally(async () => { if (prisma) await prisma.$disconnect(); rmSync(fixture, { recursive: true, force: true }); });
