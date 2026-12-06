const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const Module = require('node:module');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const root = process.cwd();
const fixture = mkdtempSync(join(tmpdir(), 'sd2-member-api-approval-'));
const sqlite = join(fixture, 'fixture.db');
const host = 'site.fixture.invalid';
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'file:' + sqlite,
  SITE_PUBLIC_BASE_URL: 'https://' + host,
  SESSION_SECRET: randomBytes(48).toString('hex'),
  FEISHU_FEEDBACK_ENABLED: 'false',
});
const load = Module._load;
Module._load = function (id, ...args) {
  return id === 'server-only' ? {} : load.call(this, id, ...args);
};
global.fetch = async () => assert.fail('Approval fixture must stay offline');

let prisma;
async function main() {
  const schemaSql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', resolve(root, 'prisma/schema.prisma'), '--script'], { cwd: fixture });
  execFileSync('python3', ['-c', 'import sqlite3, sys; sqlite3.connect(sys.argv[1]).executescript(sys.stdin.read())', sqlite],
    { input: schemaSql });

  prisma = require('../src/lib/prisma').prisma;
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const { createSession } = require('../src/lib/auth/session');
  const { decideApproval } = require('../src/lib/approvals');
  const { MEMBER_API_WEB_SELF_APPROVER_KEY, requestMemberApi } = require('../src/lib/customer-api/members');
  const { MEMBER_API_APPROVAL, memberApiApproval } = require('../src/lib/customer-api/auth');
  const { GET } = require('../src/app/api/approvals/route');
  const { PATCH } = require('../src/app/api/approvals/[id]/route');

  const user = (username, role) => prisma.user.create({ data: {
    username, name: username, email: username + '@fixture.invalid',
    password_hash: 'synthetic', role, status: 'active', account_type: 'internal',
  } });
  const owner = await user('owner', 'admin');
  const otherAdmin = await user('other-admin', 'admin');
  const member = await user('member', 'user');
  const createOriginal = async (account, product) => {
    await requestMemberApi(account.id, product);
    return memberApiApproval(prisma, account.id, product);
  };
  const ownerImage = await createOriginal(owner, 'image');
  const ownerVideo = await createOriginal(owner, 'video');
  const otherVideo = await createOriginal(otherAdmin, 'video');
  const memberVideo = await createOriginal(member, 'video');

  async function website(account, approval, action, options = {}) {
    const token = await createSession(account.id);
    const headers = new Headers({
      host, cookie: 'session=' + token, origin: options.origin || 'https://' + host,
      'x-app-session-user': options.pageActor || account.id, 'content-type': 'application/json',
    });
    const endpoint = 'https://' + host + '/api/approvals';
    const request = new NextRequest(endpoint + (action ? '/' : '?id=') + approval.id, {
      headers, method: action ? 'PATCH' : 'GET',
      body: action ? JSON.stringify({ action, decisionSource: 'web' }) : undefined,
    });
    const response = await requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) }, () =>
      action ? PATCH(request, { params: { id: approval.id } }) : GET(request));
    return { status: response.status, body: await response.json() };
  }

  for (const approval of [ownerImage, ownerVideo]) {
    assert.equal((await website(owner, approval)).body.approvals[0].can_manage, false);
    assert.equal((await website(owner, approval, 'approve')).status, 403);
  }
  await prisma.platformSetting.create({ data: { key: MEMBER_API_WEB_SELF_APPROVER_KEY, value_json: JSON.stringify(owner.id) } });
  assert.equal((await website(otherAdmin, otherVideo)).body.approvals[0].can_manage, false);
  assert.equal((await website(otherAdmin, otherVideo, 'approve')).status, 403);
  assert.equal((await website(member, memberVideo)).body.approvals[0].can_manage, false);
  assert.equal((await website(member, memberVideo, 'approve')).status, 403);
  assert.equal((await website(owner, ownerImage, 'approve', { origin: 'https://other.fixture.invalid' })).status, 403);
  assert.equal((await website(owner, ownerImage, 'approve', { pageActor: otherAdmin.id })).status, 403);
  assert.equal((await website(owner, ownerImage, 'reject')).status, 403);
  await assert.rejects(() => prisma.$transaction(tx => decideApproval(tx, {
    approvalId: ownerImage.id, approverUserId: owner.id, action: 'approve',
  })), { code: 'OTHER_APPROVER_REQUIRED' });

  for (const approval of [ownerImage, ownerVideo]) {
    const view = await website(owner, approval);
    assert.equal(view.body.actor_id, owner.id);
    assert.equal(view.body.approvals[0].status, 'pending');
    assert.equal(view.body.approvals[0].can_manage, true);
    const result = await website(owner, approval, 'approve');
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.deepEqual(
      [result.body.approval.id, result.body.approval.status, result.body.approval.effect_status, result.body.approval.approver_user_id],
      [approval.id, 'approved', 'applied', owner.id],
    );
    assert.equal((await website(owner, approval, 'approve')).status, 400);
    assert.equal(await prisma.operationLog.count({ where: { target_id: approval.id, action: 'approval_approve', operator_id: owner.id } }), 1);
  }
  assert.equal((await website(owner, memberVideo)).body.approvals[0].can_manage, true);
  assert.equal((await website(owner, memberVideo, 'approve')).status, 200);
  assert.equal(await prisma.approvalRecord.count({ where: { type: MEMBER_API_APPROVAL } }), 4);
  assert.equal(await prisma.apiKey.count(), 0);
  console.log('PASS signed site approval for authorized own image and video applications; normal approvals and permission boundaries intact');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await prisma?.$disconnect();
  rmSync(fixture, { recursive: true, force: true });
});
