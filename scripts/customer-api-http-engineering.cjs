const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { execFileSync } = require('node:child_process');
const { createHash, createHmac, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const root = process.cwd();
const fixture = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'sd2-customer-api-'));
const policyFile = path.join(fixture, 'policy.json');
const write = (file, value) => fs.writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value), { mode: 0o600 });
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'file:' + path.join(fixture, 'fixture.db'),
  SITE_PUBLIC_BASE_URL: 'https://site.fixture.invalid', SESSION_SECRET: randomBytes(48).toString('hex'),
  SEEDANCE_API_KEY: 'synthetic-standard-key', SEEDANCE_BASE_URL: 'https://seedance.fixture.invalid',
  VOLCENGINE_IP_API_KEY: 'synthetic-upstream-key', VOLCENGINE_IP_BASE_URL: 'https://ark.fixture.invalid/api/v3',
  VOLCENGINE_IP_MODEL: 'doubao-seedance-2-5-260628', PRIVATE_PROMPTS_POLICY_FILE: policyFile,
  PRIVATE_PROMPTS_FIXTURE_ROOT: fixture, PRIVATE_PROMPTS_READ_ONLY: '0',
  PRIVATE_PROMPTS_MIN_STATE: 'compatible-read', PRIVATE_PROMPTS_CONSUMER_ID: 'fixture',
  PRIVATE_PROMPTS_RUNTIME_REVISION: 'a'.repeat(40),
});
const policy = { schema: 'private-prompt-policy.v1', revision: 'fixture-policy', state: 'compatible-read', minimumReader: 1,
  identities: [], origins: [], authorKinds: [], destinations: [], consumers: ['fixture'],
  keys: Object.fromEntries(['body', 'index', 'backup'].map(domain => {
    const file = path.join(fixture, domain + '.key');
    write(file, randomBytes(32));
    return [domain, { active: domain, files: { [domain]: file } }];
  })) };
write(policyFile, policy);
const load = Module._load;
Module._load = function (id, ...args) {
  if (id === 'server-only') return {};
  const loaded = load.call(this, id, ...args);
  if (id !== '@/lib/customer-api/auth') return loaded;
  return { ...loaded, apiError(error, ...rest) {
    if (!(error instanceof loaded.CustomerApiError)) console.error('Isolated API handler error:', error);
    return loaded.apiError(error, ...rest);
  } };
};

let prisma;
let phase = 'isolated database and media';
let creates = 0;
let loseSubmissionResponse = false;
let acceptedInput;
let standardCreates = 0;
let standardPayload;
let overseasCreates = 0;
let overseasPayload;
let enhanceCreates = 0;
let enhanceUploads = 0;
let enhanceStatusChecks = 0;
let enhanceStatus = 'completed';
let enhancePayload;
let loseEnhanceResponse = false;
let providerStatus = 'succeeded';
const feishuMessages = [];
let storageFixture;
async function main() {
  const baseline = process.env.CUSTOMER_API_BASELINE_SCHEMA;
  const sqlite = path.join(fixture, 'fixture.db');
  const schemaSql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', baseline || path.join(root, 'prisma/schema.prisma'), '--script'], { cwd: fixture });
  const migration = baseline ? path.join(root, 'prisma/migrations/20261127200000_customer_api/migration.sql') : '';
  execFileSync('python3', ['-c', [
    'import sqlite3, sys, pathlib',
    'db = sqlite3.connect(sys.argv[1])',
    'db.executescript("BEGIN;\\n" + sys.stdin.read() + "\\nCOMMIT;")',
    'if sys.argv[2]: db.executescript(pathlib.Path(sys.argv[2]).read_text())',
  ].join('\n'), sqlite, migration], { input: schemaSql });
  const mp4Path = path.join(fixture, 'original.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=64x64:d=1', '-pix_fmt', 'yuv420p', mp4Path]);
  const mp4 = fs.readFileSync(mp4Path);
  global.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === 'mediakit.fixture.invalid') {
      if (url.pathname === '/api/v1/tools-sync/request-media-upload-url') {
        assert.equal(JSON.parse(init.body).content_length, mp4.length);
        return Response.json({ file_id: 'mediakit://fixture-original', method: 'PUT', upload_headers: {},
          upload_url: 'https://mediakit.fixture.invalid/source-upload' });
      }
      if (url.pathname === '/source-upload') {
        assert.equal(init.method, 'PUT');
        assert.deepEqual(Buffer.from(await init.body.arrayBuffer()), mp4);
        enhanceUploads++;
        return new Response('');
      }
      if (url.pathname === '/api/v1/tools/enhance-video') {
        enhanceCreates++;
        enhancePayload = JSON.parse(init.body);
        if (loseEnhanceResponse) throw new Error('Fixture lost the MediaKit response after acceptance');
        return Response.json({ task_id: 'fixture-enhance-' + enhanceCreates });
      }
      assert.match(url.pathname, /^\/api\/v1\/tasks\/fixture-enhance-/);
      assert.equal(init.method, 'GET');
      enhanceStatusChecks++;
      return Response.json({ task_id: url.pathname.split('/').pop(), status: enhanceStatus,
        ...(enhanceStatus === 'completed' ? { result: { video_url: 'https://media.fixture.invalid/original.mp4', duration: 1, frames_per_second: 25 } } : {}) });
    }
    if (url.origin === 'https://open.feishu.cn') {
      if (url.pathname === '/open-apis/auth/v3/tenant_access_token/internal') return Response.json({ code: 0, tenant_access_token: 'fixture-feishu-token' });
      assert.equal(url.pathname, '/open-apis/im/v1/messages');
      feishuMessages.push(JSON.parse(init.body));
      return Response.json({ code: 0, data: { message_id: `om_fixture_api_approval_${feishuMessages.length}` } });
    }
    if (url.hostname === 'media.fixture.invalid') {
      return new Response(mp4, { headers: { 'content-type': 'video/mp4', 'content-length': String(mp4.length) } });
    }
    if (url.hostname === 'seedance.fixture.invalid') {
      assert.equal(init.method, 'POST');
      assert.equal(url.pathname, '/call');
      overseasPayload = JSON.parse(init.body);
      return Response.json({ id: 'fixture-overseas-' + ++overseasCreates });
    }
    if (url.hostname === 'ark.cn-beijing.volces.com') {
      if (url.pathname === '/api/v3/contents/generations/tasks' && init.method === 'POST') {
        standardCreates++;
        standardPayload = JSON.parse(init.body);
        return Response.json({ id: 'fixture-standard-' + standardCreates });
      }
      assert.match(url.pathname, /^\/api\/v3\/contents\/generations\/tasks\/fixture-standard-/);
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer synthetic-standard-key');
      return Response.json({ id: url.pathname.split('/').pop(), status: 'succeeded',
        content: { video_url: 'https://media.fixture.invalid/original.mp4' } });
    }
    assert.equal(url.hostname, 'ark.fixture.invalid', 'External transport is forbidden');
    if (init.method === 'POST') {
      creates++;
      acceptedInput = JSON.parse(init.body);
      if (loseSubmissionResponse) throw new Error('fixture lost the response after acceptance');
      return Response.json({ id: 'fixture-provider-' + creates });
    }
    return Response.json({ id: url.pathname.split('/').pop(), client_request_id: acceptedInput.client_request_id,
      status: providerStatus, content: { video_url: 'https://media.fixture.invalid/original.mp4' },
      ...(providerStatus === 'failed' ? { error: { code: 'fixture_failure', message: 'Synthetic rejection' } } : {}),
    });
  };

  prisma = require('../src/lib/prisma').prisma;
  const { API_SCOPES, authenticateCustomerApi } = require('../src/lib/customer-api/auth');
  const { publicVideoCreateError } = require('../src/lib/customer-api/video-create-errors');
  const { apiAdminSnapshot, mutateApiAdmin } = require('../src/lib/customer-api/admin');
  const { requestMemberApi, claimMemberApiKey, revokeMemberApiKey } = require('../src/lib/customer-api/members');
  const { decideApproval } = require('../src/lib/approvals');
  const { processApprovalDeliveries } = require('../src/lib/approvals/feishu-notifications');
  const { feedbackPrisma, recipientIdentity } = require('../src/lib/feedback/notification');
  const feedbackActions = require('../src/app/api/feishu/feedback-actions/route');
  const { allocateTaskCredits } = require('../src/lib/credits/policy');
  const { getAdminPricingSnapshot, previewAdminPricing, saveAdminPricing } = require('../src/lib/pricing/policy');
  const { quoteVideoPricing } = require('../src/lib/pricing/video');
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const { createSession } = require('../src/lib/auth/session');
  const approvalsList = require('../src/app/api/approvals/route');
  const approvalDecision = require('../src/app/api/approvals/[id]/route');
  const api = require('../src/app/api/v1/[...path]/route');
  const memberApiAccess = require('../src/app/api/me/api-access/route');
  const upscaleDownload = require('../src/app/api/v1/video/download/[id]/route');
  const recentVideos = require('../src/app/api/video/list/route');
  const { apiOutputFile } = require('../src/lib/customer-api/output');
  const callback = require('../src/app/api/internal/customer-video/[id]/route');
  const providerMedia = require('../src/app/api/internal/customer-media/[id]/route');
  const { finalizeVideoTaskStatus } = require('../src/lib/video/task-finalizer');
  const { processVideoDeliveryQueueBatch } = require('../src/lib/video/delivery-worker');
  const { failVideoDeliveryJob } = require('../src/lib/video/delivery-queue');
  const { processVideoRetries } = require('../src/lib/generation-retry/video');
  const { acceptRetry, beginRetry, readRetry } = require('../src/lib/generation-retry/store');
  const { applyMemberDirectoryObservation, readMemberApiRenewal } = require('../src/lib/customer-api/member-api-renewal');
  const runtime = path.join(fixture, 'runtime');
  fs.mkdirSync(runtime, { mode: 0o700 });
  for (const entry of ['node_modules', 'src', 'tsconfig.json']) fs.symlinkSync(path.join(root, entry), path.join(runtime, entry));
  fs.mkdirSync(path.join(runtime, 'scripts'), { mode: 0o700 });
  fs.symlinkSync(path.join(root, 'scripts/save-video-media.ts'), path.join(runtime, 'scripts/save-video-media.ts'));
  fs.writeFileSync(path.join(runtime, 'scripts/server-runtime.cjs'), [
    'require(' + JSON.stringify(path.join(root, 'scripts/server-runtime.cjs')) + ');',
    'const mp4 = require("node:fs").readFileSync(' + JSON.stringify(mp4Path) + ');',
    'global.fetch = async url => {',
    '  if (String(url) !== "https://media.fixture.invalid/original.mp4") throw new Error("Unplanned fixture transport");',
    '  return new Response(mp4, { headers: { "content-type": "video/mp4", "content-length": String(mp4.length) } });',
    '};',
  ].join('\n'), { mode: 0o600 });
  const storageRoot = process.env.CUSTOMER_API_TEST_STORAGE_ROOT;
  if (storageRoot) {
    const root = fs.realpathSync(storageRoot);
    assert(root.startsWith('/data/video-api-debugger/'), 'Use an isolated Linux data mount for the test');
    storageFixture = fs.mkdtempSync(path.join(root, 'customer-api-storage-'));
    fs.mkdirSync(path.join(storageFixture, 'verified-uploads'), { mode: 0o700 });
    fs.symlinkSync(storageFixture, path.join(runtime, 'storage'));
  } else fs.mkdirSync(path.join(runtime, 'storage'), { mode: 0o700 });
  process.chdir(runtime);

  async function provision(name, balance) {
    const user = await prisma.user.create({ data: { name, username: name, email: name + '@fixture.invalid',
      password_hash: 'synthetic', role: 'user', account_type: 'external', status: 'active', feature_profile_id: 'external_limited' } });
    const project = await prisma.project.create({ data: { name, type: 'personal', visibility: 'private',
      owner_user_id: user.id, created_by: user.id } });
    const card = await prisma.videoCard.create({ data: { project_id: project.id, title: name, owner_user_id: user.id, created_by: user.id } });
    await prisma.creditAccount.create({ data: { user_id: user.id, balance } });
    const customer = await prisma.apiCustomer.create({ data: { name, user_id: user.id, project_id: project.id,
      video_card_id: card.id, timezone: 'Asia/Shanghai', create_enabled: true, license_confirmed: true,
      models_json: '["seedance-2.5-ip"]', points_per_cny: 1, max_task_points: 50, daily_points: 50, monthly_points: 50,
      concurrency_limit: 5, storage_limit_bytes: 20_000_000n, upload_limit_bytes: 5_000_000n, retention_policy: 'fixture' } });
    await prisma.apiRate.create({ data: { customer_id: customer.id, model: 'seedance-2.5-ip',
      resolution: '720p', cny_per_second: 0.2, enabled: true } });
    return { user, customer };
  }
  const admin = await prisma.user.create({ data: { name: 'Fixture administrator', username: 'fixture-admin',
    email: 'admin@fixture.invalid', password_hash: 'synthetic', role: 'admin', account_type: 'internal', status: 'active',
    feishu_open_id: 'ou_fixture_admin', feishu_tenant_key: 'fixture-tenant' } });
  async function issue(customer, agent_id) {
    const key = await mutateApiAdmin(admin.id, { action: 'issue_key', operation_id: 'fixture-key-' + agent_id,
      customer_id: customer.id, revision: customer.revision, name: agent_id, agent_id,
      expires_at: new Date(Date.now() + 600_000).toISOString(), scopes: API_SCOPES,
      models: ['seedance-2.5-ip'], requests_per_minute: 100 });
    return { token: key.token, id: key.key_id };
  }
  async function call(method, route, key, body, id, additionalHeaders = {}) {
    const headers = { authorization: 'Bearer ' + key.token };
    if (body && !Buffer.isBuffer(body)) headers['content-type'] = 'application/json';
    if (id) Object.assign(headers, { 'idempotency-key': id, 'x-paid-generation-intent': 'user_authorized_real_provider',
      'x-paid-generation-reason': 'customer_authorized_video_generation' });
    Object.assign(headers, additionalHeaders);
    const request = new NextRequest('https://site.fixture.invalid/api/v1/' + route,
      { method, headers, body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body) });
    return api[method](request, { params: { path: route.split('?')[0].split('/') } });
  }
  const read = async response => ({ code: response.status, body: await response.json() });
  await prisma.apiConfiguration.create({ data: { id: 'global', enabled: true, license_confirmed: true,
    concurrency_limit: 8, storage_limit_bytes: 40_000_000n, max_output_bytes: 2_000_000n } });
  const webPriceInput = { provider: 'volcengine_ip', model: 'doubao-seedance-2-5-260628', resolution: '720p', duration: 5 };
  const standardWebPriceInput = { provider: 'seedance', model: 'sd2-ark-seedance-2-0', resolution: '720p',
    duration: 5, referenceVideo: 'none', pricingPurpose: 'standard' };
  async function setWebPrice(amount, input = webPriceInput, pointsPerCny = '1.0') {
    const snapshot = await getAdminPricingSnapshot(admin, prisma);
    const channel = input.provider === 'volcengine_ip' ? 'volcengine_ark' : input.provider;
    const row = snapshot.rows.find(rule => rule.identity.channelId === channel
      && rule.identity.modelId === input.model && rule.identity.specifications.resolution === input.resolution
      && (!input.toolVersion || rule.identity.specifications.toolVersion === input.toolVersion
        && rule.identity.specifications.fpsTier === 'lte30')
      && (!input.referenceVideo || rule.identity.specifications.referenceVideo === input.referenceVideo
        && rule.identity.specifications.pricingPurpose === input.pricingPurpose));
    assert.ok(row, 'The same website pricing row is available');
    const action = { kind: 'save', changes: { standards: { site_base_cny: pointsPerCny }, rows: [{
      id: row.id, mode: 'follow', pricingEnabled: true,
      base: { currency: 'CNY', amount, unit: 'second', source: { type: 'admin_defined', reference: 'isolated fixture', note: '' } },
    }] } };
    const change = { expectedRevision: snapshot.revision, catalogFingerprint: snapshot.catalogFingerprint, action };
    const preview = await previewAdminPricing(admin, change, prisma);
    assert.equal((await saveAdminPricing(admin, { ...change, operationId: randomBytes(16).toString('hex'), previewToken: preview.previewToken }, prisma)).state, 'succeeded');
  }
  await prisma.platformSetting.create({ data: { key: 'seedance_ark_api_v1', value_json: JSON.stringify({
    enabled: true, api_key: 'synthetic-standard-key', base_url: 'https://ark.cn-beijing.volces.com/api/v3',
    default_model: 'doubao-seedance-2-0-260128',
  }) } });
  await prisma.platformSetting.create({ data: { key: 'volcengine_ip_api_v1', value_json: JSON.stringify({
    enabled: true, api_key: process.env.VOLCENGINE_IP_API_KEY, base_url: process.env.VOLCENGINE_IP_BASE_URL, default_model: webPriceInput.model,
  }) } });
  await setWebPrice('0.2');
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: false } });
  phase = 'existing member application and Key';
  const memberRole = process.env.CUSTOMER_API_FIXTURE_MEMBER_ROLE || 'user';
  assert.ok(['user', 'admin'].includes(memberRole));
  const member = await prisma.user.create({ data: { name: 'Existing member', username: 'fixture-member',
    email: 'existing@fixture.invalid', password_hash: 'synthetic', role: memberRole, account_type: 'internal', status: 'active',
    feishu_open_id: 'ou_fixture_member', feishu_tenant_key: 'fixture-tenant' } });
  const preferred = memberRole === 'admin' ? member : admin;
  Object.assign(process.env, { FEISHU_FEEDBACK_ENABLED: 'true', FEISHU_APP_ID: 'cli_fixture_approval',
    FEISHU_APP_SECRET: 'fixture-feishu-signing-only', FEISHU_ALLOWED_TENANT_KEY: 'fixture-tenant',
    FEISHU_FEEDBACK_RECIPIENT_USER_ID: preferred.id,
    FEISHU_FEEDBACK_IDENTITY_SHA256: recipientIdentity(preferred.id, preferred.feishu_open_id, 'cli_fixture_approval', 'fixture-tenant') });
  await prisma.creditAccount.create({ data: { user_id: member.id, balance: 1 } });
  const originalUserCount = await prisma.user.count();
  if (memberRole === 'admin') process.env.FEISHU_FEEDBACK_ENABLED = 'false';
  await Promise.all([requestMemberApi(member.id), requestMemberApi(member.id)]);
  assert.equal(await prisma.user.count(), originalUserCount);
  const applications = await prisma.approvalRecord.findMany({ where: { requester_user_id: member.id } });
  assert.equal(applications.length, 1);
  const approval = applications[0];
  async function approvalWeb(userId, approvalId, action, pageActor = userId) {
    const token = await createSession(userId);
    const host = 'site.fixture.invalid';
    const headers = new Headers({ host, cookie: `session=${token}` });
    if (action) {
      headers.set('Content-Type', 'application/json');
      headers.set('Origin', 'https://' + host);
      headers.set('x-app-session-user', pageActor);
    }
    const path = action ? '/' + approvalId : '?id=' + approvalId;
    const request = new NextRequest('https://' + host + '/api/approvals' + path, {
      headers, method: action ? 'PATCH' : 'GET', body: action ? JSON.stringify({ action }) : undefined,
    });
    const store = { headers, cookies: new RequestCookies(headers) };
    return requestAsyncStorage.run(store, async () => read(action
      ? await approvalDecision.PATCH(request, { params: { id: approvalId } })
      : await approvalsList.GET(request)));
  }
  const applicantView = await approvalWeb(member.id, approval.id);
  assert.equal(applicantView.code, 200);
  assert.equal(applicantView.body.actor_id, member.id);
  assert.equal(applicantView.body.approvals[0].can_manage, false);
  const approverView = await approvalWeb(admin.id, approval.id);
  assert.equal(approverView.code, 200);
  assert.equal(approverView.body.approvals[0].can_manage, true);
  assert.equal((await approvalWeb(admin.id, approval.id, 'approve', member.id)).code, 403);
  if (memberRole === 'admin') {
    const denied = await approvalWeb(member.id, approval.id, 'approve');
    assert.equal(denied.code, 403);
    assert.equal(denied.body.error, '请由其他管理员审批这笔 API 申请。');
  }
  assert.equal((await prisma.approvalRecord.findUniqueOrThrow({ where: { id: approval.id } })).status, 'pending');
  assert.equal(await prisma.notification.count({ where: { approval_id: approval.id, channel: 'feishu' } }), memberRole === 'admin' ? 0 : 1);
  process.env.FEISHU_FEEDBACK_ENABLED = 'true';
  const delivered = await processApprovalDeliveries();
  assert.equal(delivered.recovered, memberRole === 'admin' ? 1 : 0);
  assert.equal(delivered.sent, 1);
  assert.equal(delivered.submissionReceipts.recovered, memberRole === 'admin' ? 1 : 0);
  assert.equal(delivered.submissionReceipts.sent, memberRole === 'admin' ? 1 : 0);
  const noDuplicate = await processApprovalDeliveries();
  assert.equal(noDuplicate.sent, 0);
  assert.equal(noDuplicate.recovered, 0);
  assert.equal(noDuplicate.submissionReceipts.sent, 0);
  assert.equal(noDuplicate.submissionReceipts.recovered, 0);
  assert.equal(await prisma.approvalRecord.count({ where: { requester_user_id: member.id } }), 1);
  assert.equal(feishuMessages.length, memberRole === 'admin' ? 2 : 1);
  assert.equal(feishuMessages[0].receive_id, 'ou_fixture_admin');
  if (memberRole === 'admin') {
    const receipt = feishuMessages[1];
    assert.equal(receipt.receive_id, 'ou_fixture_member');
    assert.notEqual(receipt.uuid, feishuMessages[0].uuid);
    assertSubmissionReceipt(receipt, approval.id, '视频');
  }
  const button = JSON.parse(feishuMessages[0].content).elements.flatMap(element => element.actions || [])
    .find(item => item.value?.action === 'approval_approve').value;
  async function clickApproval(openId, messageId, action = button.action, validSignature = true, payload = button) {
    const body = JSON.stringify({ header: { app_id: 'cli_fixture_approval', tenant_key: 'fixture-tenant', event_type: 'card.action.trigger' },
      event: { operator: { open_id: openId }, action: { value: { ...payload, action } } }, context: { open_message_id: messageId } });
    const now = String(Date.now());
    const signature = createHmac('sha256', validSignature ? 'fixture-feishu-signing-only' : 'wrong-key')
      .update(['sd2-feedback-relay-v1', now, body].join('\n')).digest('hex');
    return read(await feedbackActions.POST(new NextRequest('https://site.fixture.invalid/api/feishu/feedback-actions', {
      method: 'POST', headers: { 'x-sd2-feedback-time': now, 'x-sd2-feedback-signature': signature }, body,
    })));
  }
  assert.equal((await clickApproval('ou_fixture_member', 'om_fixture_api_approval_1')).body.toast.type, 'error');
  assert.equal((await clickApproval('ou_fixture_admin', 'om_another_message')).body.toast.type, 'error');
  if (memberRole === 'admin') {
    assert.equal((await clickApproval('ou_fixture_member', 'om_fixture_api_approval_2')).body.toast.type, 'error');
    assert.equal((await clickApproval('ou_fixture_admin', 'om_fixture_api_approval_2')).body.toast.type, 'error');
  }
  assert.equal((await clickApproval('ou_fixture_admin', 'om_fixture_api_approval_1', button.action, false)).code, 401);
  const before = await prisma.apiCustomer.findUniqueOrThrow({ where: { user_id: member.id } });
  await assert.rejects(() => claimMemberApiKey(member.id), { code: 'APPROVAL_REQUIRED' });
  const approve = approverUserId => prisma.$transaction(tx => decideApproval(tx, { approvalId: approval.id, approverUserId, action: 'approve' }));
  assert.equal(before.create_enabled, false);
  assert.equal(await prisma.apiRate.count({ where: { customer_id: before.id } }), 0);
  await assert.rejects(() => approve(member.id), {
    code: memberRole === 'admin' ? 'OTHER_APPROVER_REQUIRED' : 'ADMIN_REQUIRED',
  });
  assert.equal((await clickApproval('ou_fixture_admin', 'om_fixture_api_approval_1')).body.toast.content, '申请已通过');
  assert.equal((await clickApproval('ou_fixture_admin', 'om_fixture_api_approval_1', 'approval_reject')).body.toast.content, '申请已通过');
  assert.equal(await prisma.operationLog.count({ where: { action: 'approval_approve', target_id: approval.id } }), 1);
  const team = { user: member, customer: await prisma.apiCustomer.findUniqueOrThrow({ where: { id: before.id } }) };
  const outside = await provision('outside-fixture', 1);
  await assert.rejects(() => requestMemberApi(outside.user.id), { code: 'MEMBER_REQUIRED' });
  await assert.rejects(() => claimMemberApiKey(outside.user.id), { code: 'MEMBER_REQUIRED' });
  const own = await claimMemberApiKey(member.id);
  const first = { token: own.token, id: own.key.id };
  const contract = await read(await call('GET', 'openapi.json', first));
  assert.equal(contract.code, 200);
  assert.equal(contract.body.servers[0].url, 'https://site.fixture.invalid/api/v1');
  const memberHeaders = new Headers({ cookie: `session=${await createSession(member.id)}` });
  const memberContract = await requestAsyncStorage.run({ headers: memberHeaders, cookies: new RequestCookies(memberHeaders) },
    async () => read(await memberApiAccess.GET(new NextRequest('https://untrusted.fixture.invalid/api/me/api-access?contract=1', { headers: memberHeaders }))));
  assert.equal(memberContract.code, 200);
  assert.deepEqual(memberContract.body, contract.body);
  assert.ok(contract.body.paths['/video/tasks'].post.parameters.some(header => header.name === 'X-Paid-Generation-Intent'));
  const context = await authenticateCustomerApi(new Request('https://site.fixture.invalid/api/v1/models', {
    headers: { authorization: `Bearer ${first.token}` },
  }), 'models:read');
  assert.equal(context.user.id, member.id);
  assert.equal(context.user.role, 'user');
  await assert.rejects(() => claimMemberApiKey(member.id), { code: 'KEY_ALREADY_BOUND', status: 409 });
  await assert.rejects(() => issue(team.customer, 'admin-cannot-claim'), { code: 'MEMBER_KEY_SELF_SERVICE', status: 403 });
  assert.equal((await apiAdminSnapshot(team.customer.id)).customer.has_bound_key, true);
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: true } });
  const stranger = await issue(outside.customer, 'stranger');
  if (process.argv[2] === '--video-route-only') {
    phase = 'customer video quote and create after default route changes';
    const { ROUTE_KEY, modelOnRoute, routeModels } = require('../src/lib/integrations/seedance-route');
    for (const [index, overseas] of routeModels.overseas.entries()) {
      const ark = routeModels.ark[index];
      for (const selected of [ark, overseas]) {
        assert.equal(modelOnRoute(selected, 'ark'), ark);
        assert.equal(modelOnRoute(selected, 'overseas'), overseas);
      }
    }
    assert.equal(modelOnRoute(webPriceInput.model, 'overseas'), webPriceInput.model);
    const { SEEDANCE_2_0_MODEL_ID } = require('../src/lib/provider/seedance-models');
    const input = { model: 'seedance-2.0', resolution: '480p', ratio: '16:9', duration: 8,
      generation_mode: 'all_in_one_reference', prompt: 'A paper boat floats on calm water.',
      generate_audio: true, watermark: false };
    const pricingInput = { ...standardWebPriceInput, resolution: input.resolution, duration: input.duration };
    await setWebPrice('0.5', pricingInput, '10.0');
    await setWebPrice('0.5', { ...pricingInput, model: SEEDANCE_2_0_MODEL_ID }, '10.0');
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 120 } });

    async function quote() {
      const result = await read(await call('POST', 'video/quotes', first, { input, max_cost_points: 40 }));
      assert.equal(result.code, 200, JSON.stringify(result));
      assert.equal(result.body.points, 40);
      return { input: result.body.input, quote_id: result.body.id };
    }
    const arkQuote = await quote();
    const arkOrder = await read(await call('POST', 'video/tasks', first, arkQuote, 'fixture-ark-accepted'));
    assert.equal(arkOrder.code, 202, JSON.stringify(arkOrder));
    assert.equal(standardCreates, 1);
    assert.equal(standardPayload.model, 'doubao-seedance-2-0-260128');
    const unusedArkQuote = await quote();
    await prisma.platformSetting.create({ data: { key: ROUTE_KEY, value_json: JSON.stringify({ line: 'overseas', revision: 1 }) } });
    const requestId = 'fixture-create-after-requote';
    const rejected = await read(await call('POST', 'video/tasks', first, unusedArkQuote, requestId));
    assert.equal(rejected.code, 409, JSON.stringify(rejected));
    assert.equal(rejected.body.error.code, 'QUOTE_CHANGED');
    const rejection = await read(await call('GET', 'video/requests/' + requestId, first));
    assert.equal(rejection.body.status, 'rejected', JSON.stringify(rejection));
    assert.equal(rejection.body.retry, 'new_quote');
    assert.equal(await prisma.apiRequest.count({ where: { request_id: requestId } }), 0);
    assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_freeze' } }), 1);
    assert.equal(overseasCreates, 0);
    assert.equal(standardCreates, 1);

    const overseasQuote = await quote();
    const saved = await prisma.apiQuote.findUniqueOrThrow({ where: { id: overseasQuote.quote_id } });
    const snapshot = JSON.parse(saved.pricing_json);
    assert.equal(snapshot.pricing.model, 'Seedance 2.0');
    assert.equal(snapshot.identity.modelId, SEEDANCE_2_0_MODEL_ID);
    assert.equal(snapshot.routeRevision, 1);
    const accepted = await read(await call('POST', 'video/tasks', first, overseasQuote, requestId));
    assert.equal(accepted.code, 202, JSON.stringify(accepted));
    const receipt = await prisma.apiRequest.findUniqueOrThrow({ where: { id: accepted.body.id } });
    assert.equal(receipt.reserved_points, 40);
    assert.equal(overseasPayload.model, SEEDANCE_2_0_MODEL_ID);
    assert.equal(overseasPayload.generate_audio, true);
    assert.equal(overseasPayload.watermark, false);
    assert.deepEqual(overseasPayload.content.map(item => item.type), ['text']);
    const replay = await read(await call('POST', 'video/tasks', first, overseasQuote, requestId));
    assert.equal(replay.body.id, accepted.body.id);
    assert.equal(overseasCreates, 1);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: receipt.task_id, type: 'task_freeze' } }), 1);
    console.log('PASS Ark and overseas 40-point quotes and creates, true route-change rejection, requote and one reservation on same-request replay');
    return;
  }
  if (process.argv[2] === '--enhance-only') {
    phase = 'customer video enhance, stable source and one settlement';
    await prisma.platformSetting.create({ data: { key: 'aimediakit_enhance_video_api_v1', value_json: JSON.stringify({
      enabled: true, api_key: 'fixture-mediakit-key', base_url: 'https://mediakit.fixture.invalid',
    }) } });
    await setWebPrice('1', { provider: 'volcengine_mediakit', model: 'enhance-video', resolution: '1080p', toolVersion: 'standard' });
    const proofHash = createHash('sha256').update(mp4).digest('hex');
    const { uploadFileVersion } = require('../src/lib/assets/verified-upload');
    const ownerHash = createHash('sha256').update(member.id).digest('hex');
    const key = `videos/${ownerHash}/${proofHash}.mp4`;
    const filepath = path.join(runtime, 'storage/verified-uploads/api-clients', key);
    fs.mkdirSync(path.dirname(filepath), { recursive: true, mode: 0o700 });
    fs.writeFileSync(filepath, mp4, { mode: 0o600 });
    const ordinaryTask = await prisma.videoTask.create({ data: { id: 'enhance-ready-source', user_id: member.id, owner_user_id: member.id,
      project_id: team.customer.project_id, video_card_id: team.customer.video_card_id, source_type: 'customer_api',
      provider: 'seedance', model: 'dreamina-seedance-2-0-260128', generation_mode: 'text_to_video', prompt: 'Fixture',
      duration: 1, local_status: 'succeeded', provider_task_id: 'original-provider-receipt', local_video_path: `api-private://${key}`,
      delivery_status: 'succeeded', raw_status_response: JSON.stringify({ result: { duration: 1, frames_per_second: 25 } }),
      result_video_url: 'https://expired.fixture.invalid/expired.mp4',
    } });
    const previous = await prisma.apiProviderCredential.create({ data: { digest: 'enhance-fixture-original', configuration_json: '{}' } });
    const ordinaryReceipt = await prisma.apiRequest.create({ data: { customer_id: team.customer.id, request_id: 'enhance-ready-source',
      fingerprint: 'fixture-original', task_id: ordinaryTask.id, agent_id: 'fixture', key_id: first.id, quote_id: 'fixture-original',
      reserved_points: 0, day_key: 'fixture', month_key: 'fixture', timezone: 'UTC', credential_id: previous.id,
      output_reserved_bytes: BigInt(mp4.length), output_bytes: BigInt(mp4.length), output_sha256: proofHash,
      output_version: await uploadFileVersion(filepath),
    } });
    const foreignTask = await prisma.videoTask.create({ data: { id: 'enhance-foreign-source', user_id: outside.user.id,
      source_type: 'customer_api', provider: 'seedance', model: 'dreamina-seedance-2-0-260128',
      generation_mode: 'text_to_video', prompt: 'Other fixture', local_status: 'succeeded',
    } });
    const foreign = await prisma.apiRequest.create({ data: { customer_id: outside.customer.id, request_id: 'enhance-foreign-source',
      fingerprint: 'other-source', task_id: foreignTask.id, agent_id: 'fixture', key_id: stranger.id, quote_id: 'fixture-original',
      reserved_points: 0, day_key: 'fixture', month_key: 'fixture', timezone: 'UTC', credential_id: previous.id,
      output_reserved_bytes: 1000n } });
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 10 } });
    const recent = await requestAsyncStorage.run({ headers: memberHeaders, cookies: new RequestCookies(memberHeaders) },
      async () => read(await recentVideos.GET(new NextRequest('https://site.fixture.invalid/api/video/list', { headers: memberHeaders }))));
    assert.equal(recent.code, 200, JSON.stringify(recent));
    const listed = recent.body.tasks.find(row => row.id === ordinaryTask.id);
    assert.equal(listed.delivery_stage.key, 'ready');
    assert.equal(listed.stable_download_ready, true);
    assert.equal(listed.retry_after_ms, null);

    const enhanceInput = { source_id: ordinaryReceipt.id, resolution: '1080p', tool_version: 'standard', fps: null };
    const enhanceQuoteBody = { input: enhanceInput, max_cost_points: 10 };
    const initialBalance = await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: member.id } });
    const enhanceQuote = await read(await call('POST', 'video/enhance/quotes', first, enhanceQuoteBody));
    assert.equal(enhanceQuote.code, 200, JSON.stringify(enhanceQuote));
    assert.equal(enhanceQuote.body.points, 1);
    assert.equal(enhanceQuote.body.input.source_id, ordinaryTask.id);
    assert.ok(Date.parse(enhanceQuote.body.expires_at) > Date.now());
    assert.equal(enhanceUploads, 0);
    const body = { input: enhanceInput, quote_id: enhanceQuote.body.id };
    const assertEnhanceError = async (method, route, key, payload, requestId, status, code, headers) => {
      const result = await read(await call(method, route, key, payload, requestId, headers));
      assert.equal(result.code, status, JSON.stringify(result));
      assert.equal(result.body.error.code, code, JSON.stringify(result));
    };
    await assertEnhanceError('POST', 'video/enhance/quotes', stranger, enhanceQuoteBody, null, 403, 'ENHANCE_NOT_ENABLED');
    await assertEnhanceError('POST', 'video/enhance/quotes', first,
      { ...enhanceQuoteBody, input: { ...enhanceInput, source_id: foreign.id } }, null, 404, 'SOURCE_TASK_NOT_FOUND');
    await assertEnhanceError('POST', 'video/enhance/tasks', first, body, 'enhance-missing-declaration',
      403, 'PAID_GENERATION_AUTH_REQUIRED', { 'x-paid-generation-intent': '' });
    const original = await apiOutputFile(ordinaryTask.id);
    assert.ok(original);
    fs.renameSync(original.file, original.file + '.unavailable');
    try {
      await assertEnhanceError('POST', 'video/enhance/tasks', first, body, 'enhance-source-unreadable', 409, 'SOURCE_VIDEO_UNAVAILABLE');
      await assertEnhanceError('POST', 'video/enhance/quotes', first, enhanceQuoteBody, null, 409, 'SOURCE_VIDEO_UNAVAILABLE');
    } finally { fs.renameSync(original.file + '.unavailable', original.file); }
    assert.equal(enhanceUploads, 0);
    // Restoring a renamed inode can change its version; bind the recovered file to a fresh quote.
    await prisma.apiRequest.update({ where: { id: ordinaryReceipt.id }, data: { output_version: await uploadFileVersion(filepath) } });
    const restoredQuote = await read(await call('POST', 'video/enhance/quotes', first, enhanceQuoteBody));
    assert.equal(restoredQuote.code, 200, JSON.stringify(restoredQuote));
    body.quote_id = restoredQuote.body.id;
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 0 } });
    await assertEnhanceError('POST', 'video/enhance/tasks', first, body, 'enhance-balance-low', 402, 'INSUFFICIENT_BALANCE');
    assert.equal(enhanceCreates, 0);
    assert.equal(await prisma.apiRequest.count({ where: { customer_id: team.customer.id, request_id: 'enhance-balance-low' } }), 0);
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: member.id } })).frozen_credits, initialBalance.frozen_credits);
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: initialBalance.balance } });

    const submit = () => call('POST', 'video/enhance/tasks', first, body, 'enhance-fixture-original').then(read);
    const results = await Promise.all([submit(), submit()]);
    const enhanced = results.find(result => result.code === 202);
    assert.ok(enhanced, JSON.stringify(results));
    assert.equal(enhanced.body.reserved_points, 1);
    assert.ok(enhanced.body.task_id);
    assert.equal((await submit()).code, 200);
    assert.equal((await submit()).body.id, enhanced.body.id);
    assert.equal(enhanceCreates, 1);
    assert.equal(enhancePayload.video_url, 'mediakit://fixture-original');
    assert.equal(enhancePayload.fps, undefined);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: enhanced.body.task_id, type: 'task_freeze' } }), 1);
    const { reconcileVideoDeliveryBatch } = require('../src/lib/video/reconcile-delivery');
    const firstPoll = Date.now() + 7 * 60_000;
    enhanceStatus = 'running';
    const checksBefore = enhanceStatusChecks;
    await Promise.all([reconcileVideoDeliveryBatch(new Date(firstPoll)), reconcileVideoDeliveryBatch(new Date(firstPoll))]);
    assert.equal(enhanceStatusChecks, checksBefore + 1);
    const stillRunning = await read(await call('GET', 'video/requests/enhance-fixture-original', first));
    assert.equal(stillRunning.body.status, 'running');
    assert.equal(stillRunning.body.fee_status, 'reserved');
    assert.equal(stillRunning.body.links.content, null);
    assert.equal(await prisma.videoDeliveryJob.count({ where: { task_id: enhanced.body.task_id } }), 0);

    // The periodic worker resumes from the persisted original after reconnecting.
    await prisma.$disconnect();
    enhanceStatus = 'completed';
    const nextPoll = new Date(firstPoll + 61_000);
    await Promise.all([reconcileVideoDeliveryBatch(nextPoll), reconcileVideoDeliveryBatch(nextPoll)]);
    assert.equal(enhanceStatusChecks, checksBefore + 2);
    assert.equal(enhanceCreates, 1);
    assert.equal(await prisma.videoDeliveryJob.count({ where: { task_id: enhanced.body.task_id } }), 1);
    const saving = await read(await call('GET', 'video/requests/enhance-fixture-original', first));
    assert.equal(saving.body.delivery_status, 'pending');
    assert.equal(saving.body.links.content, null);
    const delivery = await processVideoDeliveryQueueBatch({ limit: 1 });
    assert.equal(delivery.succeeded, 1, JSON.stringify(await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { task_id: enhanced.body.task_id } })));
    const enhancedReady = await read(await call('GET', 'video/requests/enhance-fixture-original', first));
    assert.equal(enhancedReady.body.id, enhanced.body.id);
    assert.equal(enhancedReady.body.delivery_status, 'ready', JSON.stringify(enhancedReady));
    assert.equal(enhancedReady.body.charged_points, 1);
    assert.equal(enhancedReady.body.content_sha256, createHash('sha256').update(mp4).digest('hex'));
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: enhanced.body.task_id, type: 'task_success_deduct' } }), 1);
    const download = await upscaleDownload.GET(new NextRequest(enhancedReady.body.links.content, {
      headers: { authorization: 'Bearer ' + first.token },
    }), { params: { id: enhanced.body.task_id } });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-disposition'), /_%E8%B6%85%E5%88%86\.mp4/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), mp4);

    loseEnhanceResponse = true;
    const uncertain = await read(await call('POST', 'video/enhance/tasks', first, body, 'enhance-fixture-unconfirmed'));
    assert.equal(uncertain.code, 202, JSON.stringify(uncertain));
    assert.equal(uncertain.body.status, 'submission_unconfirmed');
    assert.equal(uncertain.body.fee_status, 'reserved');
    assert.equal(uncertain.body.resubmit_allowed, false);
    assert.equal((await read(await call('POST', 'video/enhance/tasks', first, body, 'enhance-fixture-unconfirmed'))).body.id, uncertain.body.id);
    const afterDeliveryChecks = enhanceStatusChecks;
    await reconcileVideoDeliveryBatch(new Date(firstPoll + 122_000));
    assert.equal(enhanceStatusChecks, afterDeliveryChecks);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: enhanced.body.task_id, type: 'task_success_deduct' } }), 1);
    const uncertainAfterSweep = await read(await call('GET', 'video/requests/enhance-fixture-unconfirmed', first));
    assert.equal(uncertainAfterSweep.body.status, 'submission_unconfirmed');
    assert.equal(enhanceCreates, 2);
    console.log('PASS enhance quote, source isolation and exact bytes, unreadable original, insufficient balance, concurrent replay, background completion after reconnect, single settlement, download, and lost response.');

    await feedbackPrisma.$disconnect();
    return;
  }
  assert.equal((await read(await call('GET', 'images/models', stranger))).body.error.code, 'KEY_PRODUCT_MISMATCH');
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: false } });
  assert.equal((await call('POST', 'video/quotes', stranger, { input: {
    model: 'seedance-2.5-ip', duration: 5, resolution: '720p', prompt: 'fixture',
  }, max_cost_points: 1 })).status, 403);
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: true } });
  phase = 'private input upload';
  const image = await require('sharp')({ create: {
    width: 640, height: 640, channels: 3, background: '#252525',
  } }).png().toBuffer();
  const imageHash = createHash('sha256').update(image).digest('hex');
  const uploadInput = { request_id: 'fixture-upload', sha256: imageHash, size_bytes: image.length,
    mime_type: 'image/png', file_name: 'reference.png' };
  const preparedUpload = await read(await call('POST', 'assets/uploads', first, uploadInput));
  assert.equal(preparedUpload.code, 201, JSON.stringify(preparedUpload));
  assert.equal(preparedUpload.body.status, 'prepared');
  const uploadPath = 'assets/uploads/' + preparedUpload.body.id;
  assert.equal((await call('GET', uploadPath, stranger)).status, 404);
  const transfer = await read(await call('PUT', uploadPath + '/transfer', first, image, null, {
    'content-type': 'image/png', 'content-length': String(image.length), 'upload-nonce': preparedUpload.body.transfer_nonce,
  }));
  assert.equal(transfer.code, 200, JSON.stringify(transfer));
  assert.equal(transfer.body.status, 'completed');
  assert.equal(transfer.body.asset.sha256, imageHash);
  const completedUpload = await read(await call('POST', uploadPath + '/complete', first));
  assert.equal(completedUpload.body.asset.id, transfer.body.asset.id);
  assert.equal((await call('POST', uploadPath + '/release', first)).status, 409);
  const abandoned = await read(await call('POST', 'assets/uploads', first, { ...uploadInput, request_id: 'abandoned-upload' }));
  assert.equal(abandoned.code, 201, JSON.stringify(abandoned));
  const abandonedPath = 'assets/uploads/' + abandoned.body.id;
  const released = await read(await call('POST', abandonedPath + '/release', first));
  assert.equal(released.code, 200, JSON.stringify(released));
  assert.equal(released.body.status, 'released');
  assert.equal((await call('POST', abandonedPath + '/recover', first)).status, 200);
  assert.equal((await call('PUT', abandonedPath + '/transfer', first, image, null, {
    'content-type': 'image/png', 'upload-nonce': abandoned.body.transfer_nonce,
  })).status, 409);
  const assetId = transfer.body.asset.id;
  if (process.argv[2] === '--video-validation-only') {
    phase = 'customer video validation at the submission entry point';
    const privateDiagnostic = 'internal workspace diagnostic id and path';
    const safePromptError = publicVideoCreateError(400, { error: 'PROMPT_REFERENCE_ERROR', message: privateDiagnostic,
      stack: privateDiagnostic, missing_reference_labels: ['图1', privateDiagnostic, '图2\n'] }, true);
    assert.equal(safePromptError.message, '提示词中引用的图号不存在：图1。');
    const unknownCreateError = publicVideoCreateError(503, { code: 'PROMPT_REFERENCE_ERROR', message: privateDiagnostic }, true);
    assert.equal(unknownCreateError.code, 'REQUEST_NOT_ACCEPTED');
    assert.ok(!unknownCreateError.message.includes(privateDiagnostic));

    const numberedPrompt = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')).prompt
      : '以参考图1作为开场姿势，以参考图2收尾。';
    const correctedPrompt = numberedPrompt.replaceAll('参考图1', '第一张参考图').replaceAll('参考图2', '第二张参考图');
    const numberedInput = { model: 'seedance-2.0', duration: 4, resolution: '480p', ratio: '1:1',
      generation_mode: 'all_in_one_reference', image_assets: [assetId], prompt: numberedPrompt };
    await setWebPrice('0.4', { ...standardWebPriceInput, resolution: numberedInput.resolution, duration: numberedInput.duration });
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 30 } });

    const assertError = (result, status, code) => {
      assert.equal(result.code, status, JSON.stringify(result));
      assert.equal(result.body.error.code, code, JSON.stringify(result));
    };
    const quoteBody = { input: numberedInput, max_cost_points: 20 };
    const unusedQuoteId = 'not-accepted-fixture-quote';
    assertError(await read(await call('POST', 'video/tasks', first, { quote_id: unusedQuoteId,
      input: { ...numberedInput, duration: 1 } }, 'ordinary-invalid-specification')), 400, 'INVALID_SPECIFICATION');
    assertError(await read(await call('POST', 'video/quotes', stranger, { input: { ...numberedInput, model: 'seedance-2.5-ip', resolution: '720p' },
      max_cost_points: 20 })), 404, 'ASSET_NOT_FOUND');
    assertError(await read(await call('POST', 'video/quotes', stranger, quoteBody)), 403, 'MODEL_DENIED');
    const numberedQuote = await read(await call('POST', 'video/quotes', first, quoteBody));
    assert.equal(numberedQuote.code, 200, JSON.stringify(numberedQuote));
    const savedQuote = await prisma.apiQuote.findUniqueOrThrow({ where: { id: numberedQuote.body.id } });
    const { arkBinding, ...legacyPrice } = JSON.parse(savedQuote.pricing_json);
    assert.ok(arkBinding);
    const legacyQuote = await prisma.apiQuote.create({ data: { ...savedQuote, id: 'fixture-video-legacy-quote', pricing_json: JSON.stringify(legacyPrice) } });
    assertError(await read(await call('POST', 'video/tasks', first, {
      input: numberedQuote.body.input, quote_id: legacyQuote.id,
    }, 'ordinary-legacy-quote-fixture')), 409, 'QUOTE_CHANGED');
    const numberedRequest = 'ordinary-missing-prompt-reference';
    const missingReference = await read(await call('POST', 'video/tasks', first,
      { input: numberedQuote.body.input, quote_id: numberedQuote.body.id }, numberedRequest));
    assert.deepEqual(missingReference, { code: 400,
      body: { error: { code: 'PROMPT_REFERENCE_ERROR', message: '提示词中引用的图号不存在：图1、图2。' } } });
    assert.equal((await call('GET', 'video/requests/' + numberedRequest, first)).status, 404);
    assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_freeze' } }), 0);
    assert.equal(standardCreates, 0);

    const revisedQuote = await read(await call('POST', 'video/quotes', first,
      { input: { ...numberedInput, prompt: correctedPrompt }, max_cost_points: 20 }));
    assert.equal(revisedQuote.code, 200, JSON.stringify(revisedQuote));
    const revisedBody = { input: revisedQuote.body.input, quote_id: revisedQuote.body.id };
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 0 } });
    assertError(await read(await call('POST', 'video/tasks', first, revisedBody, 'ordinary-balance-insufficient')), 402, 'INSUFFICIENT_BALANCE');
    assert.equal(standardCreates, 0);
    await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: 30 } });
    const correctedRequest = 'ordinary-corrected-prompt-reference';
    const corrected = await read(await call('POST', 'video/tasks', first, revisedBody, correctedRequest));
    assert.equal(corrected.code, 202, JSON.stringify(corrected));
    const receipt = await prisma.apiRequest.findUniqueOrThrow({ where: { id: corrected.body.id } });
    assert.equal(receipt.request_id, correctedRequest);
    assert.equal(standardCreates, 1);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: receipt.task_id, type: 'task_freeze' } }), 1);
    assert.equal(standardPayload.model, 'doubao-seedance-2-0-260128');
    const ark = await prisma.platformSetting.findUniqueOrThrow({ where: { key: 'seedance_ark_api_v1' } });
    await prisma.platformSetting.update({ where: { id: ark.id }, data: {
      value_json: JSON.stringify({ ...JSON.parse(ark.value_json), enabled: false, api_key: 'rotated-synthetic-key' }),
    } });
    const replay = await read(await call('POST', 'video/tasks', first, revisedBody, correctedRequest));
    assert.equal(replay.body.id, corrected.body.id);
    assert.equal(standardCreates, 1);
    const originalOptions = await require('../src/lib/generation-retry/video').getFrozenSeedanceArkConfig(receipt.task_id);
    assert.equal(originalOptions.apiKey, 'synthetic-standard-key');
    const currentTask = await prisma.videoTask.findUniqueOrThrow({ where: { id: receipt.task_id } });
    const status = await require('../src/lib/provider/seedance-ark').getSeedanceArkTaskStatus(currentTask.provider_task_id, originalOptions);
    assert.equal(status.local_status, 'succeeded');
    assert.equal(status.result_video_url, 'https://media.fixture.invalid/original.mp4');
    console.log('PASS stale overseas quote rejection, accepted original replay after disable, and original Ark credential status read');
    console.log('PASS original 400 PROMPT_REFERENCE_ERROR (图1、图2) without receipt/freeze; corrected 202 with one provider call; asset, specification, permission and balance errors');
    return;
  }
  const input = { model: 'seedance-2.5-ip', duration: 5, resolution: '720p', prompt: 'synthetic camera movement',
    image_assets: [assetId] };
  async function quote(key) {
    const response = await read(await call('POST', 'video/quotes', key, { input, max_cost_points: 1 }));
    assert.equal(response.code, 200, JSON.stringify(response));
    assert.equal(response.body.points, (await quoteVideoPricing(webPriceInput)).pricing.estimatedCost);
    return { quote_id: response.body.id, input: response.body.input };
  }
  phase = 'quote and single-key admission';
  const models = await read(await call('GET', 'models', first));
  assert.deepEqual(models.body.models[0].resolutions, ['720p']);
  const foreignAsset = await read(await call('POST', 'video/quotes', stranger, { input, max_cost_points: 1 }));
  assert.equal(foreignAsset.code, 404);
  assert.equal(foreignAsset.body.error.code, 'ASSET_NOT_FOUND');
  const invalidSpecification = await read(await call('POST', 'video/quotes', first, { input: { ...input, duration: 1 }, max_cost_points: 1 }));
  assert.equal(invalidSpecification.code, 400);
  assert.equal(invalidSpecification.body.error.code, 'INVALID_SPECIFICATION');
  const stale = await quote(first);
  await setWebPrice('0.18');
  const changed = await read(await call('POST', 'video/tasks', first, stale, 'stale-website-fee'));
  assert.equal(changed.body.error.code, 'QUOTE_CHANGED');
  assert.equal(creates, 0);
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_freeze' } }), 0);
  await setWebPrice('0.2');
  const winner = { key: first, id: 'first-attempt', body: await quote(first) };
  const folder = await read(await call('POST', 'assets/folders', first, { name: 'Video fixture' }, 'video-fixture-folder'));
  assert.equal(folder.code, 201);
  winner.body.folder_id = folder.body.id;
  const other = { key: first, id: 'second-attempt', body: await quote(first) };
  const submission = await read(await call('POST', 'video/tasks', winner.key, winner.body, winner.id));
  assert.equal(submission.code, 202, JSON.stringify(submission));
  const accepted = submission.body;
  assert.equal(accepted.folder_id, folder.body.id);
  assert.equal(creates, 1);
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_freeze' } }), 1);
  const receipt = await prisma.apiRequest.findUnique({ where: { id: accepted.id } });
  assert.equal(receipt.key_id, winner.key.id);
  const task = await prisma.videoTask.findUniqueOrThrow({ where: { id: receipt.task_id } });
  assert.equal(task.user_id, member.id);
  assert.equal(task.owner_user_id, member.id);
  assert.equal(task.billing_account_id, member.id);
  await assert.rejects(() => prisma.$transaction(tx => allocateTaskCredits(tx, member, 1, 'fixture-internal-web-freeze')));
  assert.equal((await call('GET', 'video/tasks/' + accepted.id, stranger)).status, 404);
  const signed = new URL(acceptedInput.content.find(entry => entry.type === 'image_url').image_url.url);
  const providerReference = new URL(signed);
  assert.equal(signed.pathname, '/api/internal/customer-media/' + assetId);
  const signedImage = await providerMedia.GET(new Request(signed), { params: { id: assetId } });
  assert.equal(signedImage.status, 200);
  assert.deepEqual(Buffer.from(await signedImage.arrayBuffer()), image);
  signed.searchParams.delete('signature');
  assert.equal((await providerMedia.GET(new Request(signed), { params: { id: assetId } })).status, 404);

  phase = 'archived charge uses the original record and no active slot';
  const activeBeforeArchive = (await read(await call('GET', 'usage', winner.key))).body.active_requests;
  const archivedTask = await prisma.videoTask.create({ data: {
    provider: 'volcengine', model: 'seedance-2.5-ip', generation_mode: 'text_to_video', prompt: 'Archived fixture',
    user_id: member.id, source_type: 'customer_api', source_request_id: 'archived-fixture',
    source_metadata_json: JSON.stringify({ archived_api_test_receipt: true }),
    local_status: 'succeeded', delivery_status: 'succeeded', actual_cost: 2.7, completed_at: new Date(),
  } });
  const archivedReceipt = await prisma.apiRequest.create({ data: {
    customer_id: receipt.customer_id, key_id: receipt.key_id, agent_id: receipt.agent_id,
    task_id: archivedTask.id, request_id: 'archived-fixture', quote_id: receipt.quote_id, credential_id: receipt.credential_id,
    fingerprint: 'archived-fixture', reserved_points: 2.7, output_reserved_bytes: 0n,
    day_key: receipt.day_key, month_key: receipt.month_key, timezone: receipt.timezone,
  } });
  const archivedByRequest = await read(await call('GET', 'video/requests/' + archivedReceipt.request_id, winner.key));
  assert.equal(archivedByRequest.body.charged_points, 2.7);
  assert.equal(archivedByRequest.body.fee_status, 'charged');
  assert.equal(archivedByRequest.body.settlement_source, 'archived_test_receipt');
  const usageWithArchive = await read(await call('GET', 'usage', winner.key));
  assert.equal(usageWithArchive.body.active_requests, activeBeforeArchive);
  assert.equal(usageWithArchive.body.records.find(record => record.id === archivedReceipt.id).charged_points, 2.7);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: archivedTask.id } }), 0);
  await prisma.apiRequest.delete({ where: { id: archivedReceipt.id } });
  await prisma.videoTask.delete({ where: { id: archivedTask.id } });

  phase = 'original replay and private delivery';
  const replay = await read(await call('POST', 'video/tasks', winner.key, winner.body, winner.id));
  assert.equal(replay.body.id, accepted.id);
  const { folder_id, ...unfiledRetry } = winner.body;
  assert.equal(folder_id, folder.body.id);
  assert.equal((await read(await call('POST', 'video/tasks', first, unfiledRetry, winner.id))).body.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(creates, 1);
  await prisma.$transaction(tx => applyMemberDirectoryObservation(tx, {
    userId: member.id, binding: 'a'.repeat(64), observation: 'active', observedAt: Date.now() - 33 * 86400_000,
    source: 'isolated-fixture', enroll: true,
  }));
  assert.equal((await read(await call('GET', 'video/tasks/' + accepted.id, first))).body.error.code, 'MEMBER_API_RENEWAL_REQUIRED');
  const expiredReference = await providerMedia.GET(new Request(providerReference), { params: { id: assetId } });
  assert.equal(expiredReference.status, 200);
  assert.deepEqual(Buffer.from(await expiredReference.arrayBuffer()), image);
  const finalized = await finalizeVideoTaskStatus(receipt.task_id, { cacheOnSuccess: true, generateThumbnail: false });
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: receipt.task_id, type: 'task_success_deduct' } }), 1);
  assert.equal((await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { task_id: receipt.task_id } })).status, 'pending');
  assert.equal((await processVideoDeliveryQueueBatch({ limit: 1 })).succeeded, 1);
  const expiredRenewal = await readMemberApiRenewal(prisma, member.id);
  await prisma.platformSetting.delete({ where: { id: expiredRenewal.row.id } }); // End the isolated expiry window.
  const ready = await read(await call('GET', 'video/tasks/' + accepted.id, winner.key));
  const readySelf = contract.body.servers[0].url + '/video/tasks/' + accepted.id;
  assert.deepEqual(ready.body.links, { self: readySelf, content: readySelf + '/content', recover_delivery: null });
  assert.equal(ready.body.content_url, ready.body.links.content);
  assert.deepEqual([ready.body.status, ready.body.delivery_status, ready.body.delivery_retryable, ready.body.review_required,
    ready.body.retry_after_seconds, ready.body.phase, ready.body.next_action], ['succeeded', 'ready', false, false, null, 'ready', 'download']);
  assert.equal(ready.body.delivery_status, 'ready', JSON.stringify({ response: ready, cache: finalized.cacheResult?.error,
    taskDelivery: finalized.task?.delivery_status, providerError: finalized.providerError }));
  assert.equal(ready.body.charged_points, 1);
  const file = await call('GET', 'video/tasks/' + accepted.id + '/content', winner.key);
  assert.equal(file.status, 200);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), mp4);
  const range = await call('GET', 'video/tasks/' + accepted.id + '/content', winner.key, undefined, null, { range: 'bytes=0-15' });
  assert.equal(range.status, 206);
  assert.deepEqual(Buffer.from(await range.arrayBuffer()), mp4.subarray(0, 16));
  const usage = await read(await call('GET', 'usage?agent_id=' + accepted.agent_id, winner.key));
  assert.equal(usage.body.records[0].charged_points, 1);
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_success_deduct' } }), 1);

  phase = 'website media retention applies to member keys';
  await prisma.apiKey.update({ where: { id: first.id }, data: { window_start: new Date(Date.now() - 61_000) } });
  for (const retention_status of ['user_deleted', 'admin_hidden']) {
    await prisma.videoTask.update({ where: { id: receipt.task_id }, data: { retention_status } });
    assert.equal((await call('GET', 'video/tasks/' + accepted.id, winner.key)).status, 404);
    assert.equal((await call('GET', 'video/tasks/' + accepted.id + '/content', winner.key)).status, 404);
    assert.equal((await call('POST', 'video/tasks/' + accepted.id + '/recover-delivery', winner.key)).status, 404);
    assert.equal((await read(await call('GET', 'usage', winner.key))).body.records[0].charged_points, 1);
  }
  await prisma.videoTask.update({ where: { id: receipt.task_id }, data: { retention_status: 'retained' } });
  assert.equal((await call('GET', 'video/tasks/' + accepted.id + '/content', winner.key)).status, 200);

  phase = 'delivery recovery and closing new admissions';
  await prisma.apiRequest.update({ where: { id: receipt.id }, data: { output_bytes: null, output_version: 'unavailable-original-fixture' } });
  const fifthClaim = await prisma.videoDeliveryJob.update({ where: { task_id: receipt.task_id },
    data: { status: 'running', attempts: 5, max_attempts: 5, locked_by: 'fifth-fixture-attempt', locked_at: new Date() } });
  await failVideoDeliveryJob(fifthClaim, new Error('fixture original save timeout'));
  const failedDelivery = await read(await call('GET', 'video/tasks/' + accepted.id, winner.key));
  assert.equal(failedDelivery.body.delivery_status, 'failed');
  assert.equal(failedDelivery.body.delivery_retryable, true);
  assert.equal(failedDelivery.body.retry_after_seconds, null);
  assert.deepEqual([failedDelivery.body.status, failedDelivery.body.review_required, failedDelivery.body.content_url,
    failedDelivery.body.phase, failedDelivery.body.next_action], ['succeeded', true, null, 'delivery_failed', 'recover_delivery']);
  assert.deepEqual(failedDelivery.body.links, { self: readySelf, content: null, recover_delivery: readySelf + '/recover-delivery' });
  const recovery = await read(await call('POST', 'video/tasks/' + accepted.id + '/recover-delivery', winner.key));
  assert.equal(recovery.code, 202, JSON.stringify(recovery));
  assert.equal(recovery.body.delivery_status, 'pending');
  assert.deepEqual([recovery.body.phase, recovery.body.next_action, recovery.body.retry_after_seconds,
    recovery.body.delivery_retryable, recovery.body.review_required], ['delivering', 'poll', 10, false, false]);
  const renewed = await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { task_id: receipt.task_id } });
  assert.equal(renewed.id, fifthClaim.id);
  assert.equal(renewed.attempts, 5);
  assert.equal(renewed.max_attempts, 10);
  assert.equal(JSON.parse(renewed.payload_json).recoveries[0].previousError, 'fixture original save timeout');
  assert.equal((await processVideoDeliveryQueueBatch({ limit: 1 })).succeeded, 1);
  const recovered = await read(await call('GET', 'video/tasks/' + accepted.id, winner.key));
  assert.equal(recovered.body.delivery_status, 'ready');
  assert.equal(recovered.body.content_sha256, ready.body.content_sha256);
  console.log('PASS both contract routes use the trusted origin; video links and legacy fields agree during ready, exhausted and recovery states');
  console.log('PASS budget 5/5 → failed + delivery_retryable → same job 5/10 → ready');
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_success_deduct' } }), 1);
  assert.equal(creates, 1);
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: false } });
  assert.equal((await call('POST', 'video/quotes', winner.key, { input, max_cost_points: 1 })).status, 200);
  assert.equal((await call('GET', 'video/tasks/' + accepted.id + '/content', winner.key)).status, 200);
  await prisma.apiConfiguration.update({ where: { id: 'global' }, data: { enabled: true } });

  phase = 'durable rejection and lost submission recovery';
  const rejected = await read(await call('POST', 'video/tasks', other.key, other.body, other.id));
  assert.equal(rejected.code, 402, JSON.stringify(rejected));
  const rejectedLookup = await read(await call('GET', 'video/requests/' + other.id, other.key));
  assert.equal(rejectedLookup.body.retry, 'same_request');
  const daily = await prisma.creditBucket.create({ data: {
    user_id: member.id, source_type: 'daily_quota', amount_total: 1, amount_remaining: 1,
    expires_at: new Date(Date.now() + 3600000),
  } });
  const balanceWithQuota = await read(await call('GET', 'usage', other.key));
  assert.equal(balanceWithQuota.body.available_points, 1);
  loseSubmissionResponse = true;
  const unknown = await read(await call('POST', 'video/tasks', other.key, other.body, other.id));
  assert.equal(unknown.body.status, 'submission_unconfirmed', JSON.stringify(unknown));
  assert.equal(unknown.body.fee_status, 'reserved');
  assert.equal(creates, 2);
  assert.equal((await prisma.creditBucket.findUniqueOrThrow({ where: { id: daily.id } })).amount_remaining, 0);
  providerStatus = 'failed';
  const secondRef = new URL(acceptedInput.content.find(entry => entry.type === 'image_url').image_url.url);
  const otherReceipt = await prisma.apiRequest.findUniqueOrThrow({ where: { id: unknown.body.id } });
  await prisma.$transaction(tx => applyMemberDirectoryObservation(tx, {
    userId: member.id, binding: 'a'.repeat(64), observation: 'departed', observedAt: Date.now(),
    source: 'isolated-fixture', enroll: true,
  }));
  assert.equal((await call('GET', 'video/requests/' + other.id, other.key)).status, 401);
  const departureReference = await providerMedia.GET(new Request(secondRef), { params: { id: assetId } });
  assert.equal(departureReference.status, 200);
  assert.deepEqual(Buffer.from(await departureReference.arrayBuffer()), image);
  const callbackRequest = new Request(acceptedInput.callback_url, { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'fixture-provider-2' }) });
  const attached = await callback.POST(callbackRequest, { params: { id: acceptedInput.client_request_id } });
  assert.equal(attached.status, 204, await attached.text());
  assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: otherReceipt.task_id } })).provider_task_id, 'fixture-provider-2');
  await finalizeVideoTaskStatus(otherReceipt.task_id, { cacheOnSuccess: true, generateThumbnail: false });
  assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_failed_refund' } }), 1);
  assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_success_deduct' } }), 1);
  assert.equal(await prisma.creditLedger.count({ where: { user_id: admin.id } }), 0);
  const departedRenewal = await readMemberApiRenewal(prisma, member.id);
  await prisma.platformSetting.delete({ where: { id: departedRenewal.row.id } });
  const credential = await prisma.apiProviderCredential.findFirst();
  assert(credential.configuration_json.startsWith('ppenc:v1:'));
  assert(!credential.configuration_json.includes('synthetic-upstream-key'));
  await revokeMemberApiKey(member.id, first.id);
  assert.equal((await apiAdminSnapshot(team.customer.id)).customer.has_bound_key, false);
  assert.equal((await call('GET', 'models', first)).status, 401);
  const replacement = await claimMemberApiKey(member.id);
  assert.equal((await call('GET', 'video/tasks/' + accepted.id + '/content', replacement)).status, 200);
  assert.equal(await prisma.apiKey.count({ where: { customer_id: team.customer.id, active: true } }), 1);

  phase = 'concurrent page and API credit allocation';
  await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: { increment: 1 } } });
  await prisma.creditBucket.update({ where: { id: daily.id }, data: { status: 'expired', expires_at: new Date(Date.now() - 1000) } });
  const allocations = await Promise.allSettled([
    prisma.$transaction(tx => allocateTaskCredits(tx, member, 1, 'fixture-page-reservation')),
    prisma.$transaction(tx => allocateTaskCredits(tx, member, 1, 'fixture-api-reservation')),
  ]);
  assert.equal(allocations.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: member.id } })).frozen_credits, 1);

  phase = 'ordinary member video quote, submission and private delivery';
  await setWebPrice('0.4', standardWebPriceInput);
  await prisma.creditAccount.update({ where: { user_id: member.id }, data: { balance: { increment: 10 } } });
  await prisma.apiKey.update({ where: { id: replacement.key.id }, data: { window_start: new Date(Date.now() - 61_000) } });
  const memberModels = (await read(await call('GET', 'models', replacement))).body.models;
  assert.deepEqual(memberModels.map(model => model.id), ['seedance-2.5-ip', 'seedance-2.0']);
  assert.ok(memberModels[1].resolutions.includes('720p'));
  assert.equal(memberModels[1].durations.at(-1), 15);
  const externalModels = (await read(await call('GET', 'models', stranger))).body.models;
  assert.deepEqual(externalModels.map(model => model.id), ['seedance-2.5-ip']);
  const standardInput = { ...input, model: 'seedance-2.0' };
  const standardQuoteBody = { input: standardInput, max_cost_points: 10 };
  const outsideStandard = await read(await call('POST', 'video/quotes', stranger, standardQuoteBody));
  assert.equal(outsideStandard.body.error.code, 'MODEL_DENIED');
  const quoteStandard = await read(await call('POST', 'video/quotes', replacement, standardQuoteBody));
  assert.equal(quoteStandard.code, 200, JSON.stringify(quoteStandard));
  const ordinaryPrice = await quoteVideoPricing(standardWebPriceInput);
  assert.equal(quoteStandard.body.points, ordinaryPrice.pricing.estimatedCost);
  const ordinaryBody = { quote_id: quoteStandard.body.id, input: quoteStandard.body.input, folder_id: folder.body.id };
  const disallowed = await read(await call('POST', 'video/tasks', replacement, ordinaryBody, 'ordinary-not-authorized', { 'x-paid-generation-intent': '' }));
  assert.equal(disallowed.body.error.code, 'PAID_GENERATION_AUTH_REQUIRED');
  assert.equal(standardCreates, 0);
  const ordinary = await read(await call('POST', 'video/tasks', replacement, ordinaryBody, 'ordinary-fixture-original'));
  assert.equal(ordinary.code, 202, JSON.stringify(ordinary));
  assert.equal(ordinary.body.folder_id, folder.body.id);
  const ordinaryReceipt = await prisma.apiRequest.findUniqueOrThrow({ where: { id: ordinary.body.id } });
  const ordinaryTask = await prisma.videoTask.findUniqueOrThrow({ where: { id: ordinaryReceipt.task_id } });
  assert.equal(ordinaryTask.user_id, member.id);
  assert.equal(ordinaryTask.owner_user_id, member.id);
  assert.equal(ordinaryTask.billing_account_id, member.id);
  assert.equal(ordinaryTask.source_type, 'customer_api');
  assert.equal(ordinaryTask.model, standardWebPriceInput.model);
  assert.equal(ordinaryTask.provider_task_id, 'fixture-standard-1');
  assert.equal(standardPayload.model, 'doubao-seedance-2-0-260128');
  const standardReference = standardPayload.content.find(entry => entry.type === 'image_url').image_url.url;
  const ordinaryImage = await providerMedia.GET(new Request(standardReference), { params: { id: assetId } });
  assert.deepEqual(Buffer.from(await ordinaryImage.arrayBuffer()), image);
  const ordinaryReplay = await read(await call('POST', 'video/tasks', replacement, ordinaryBody, 'ordinary-fixture-original'));
  assert.equal(ordinaryReplay.body.id, ordinary.body.id);
  assert.equal(standardCreates, 1);
  if (!await readRetry('video', ordinaryTask.id)) {
    await beginRetry({ kind: 'video', taskId: ordinaryTask.id, ownerId: member.id,
      scope: { provider: 'seedance', channel: 'seedance', model: ordinaryTask.model, endpoint: '/call' }, inputHash: 'fixture-accepted' });
  }
  await acceptRetry('video', ordinaryTask.id, ordinaryTask.provider_task_id);
  await processVideoRetries();
  const ordinaryJob = await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { task_id: ordinaryTask.id } });
  assert.equal(JSON.parse(ordinaryJob.payload_json).source, 'safe_retry_worker');
  assert.equal(ordinaryJob.status, 'pending');
  assert.equal((await processVideoDeliveryQueueBatch({ limit: 1 })).succeeded, 1);
  const ordinaryReady = await read(await call('GET', 'video/requests/ordinary-fixture-original', replacement));
  assert.equal(ordinaryReady.body.delivery_status, 'ready', JSON.stringify(ordinaryReady));
  assert.equal(ordinaryReady.body.charged_points, ordinaryPrice.pricing.estimatedCost);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: ordinaryTask.id, user_id: member.id, type: 'task_success_deduct' } }), 1);
  const savedOrdinary = await prisma.videoTask.findUniqueOrThrow({ where: { id: ordinaryTask.id } });
  assert.equal(savedOrdinary.public_video_url, null);
  assert.ok(savedOrdinary.local_video_path.startsWith('api-private://'));
  assert.equal(savedOrdinary.delivery_status, 'succeeded');
  assert.equal((await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { task_id: ordinaryTask.id } })).status, 'succeeded');
  const ordinaryFile = await call('GET', 'video/tasks/' + ordinary.body.id + '/content', replacement);
  assert.equal(ordinaryFile.status, 200);
  const ordinaryBytes = Buffer.from(await ordinaryFile.arrayBuffer());
  assert.deepEqual(ordinaryBytes, mp4);
  assert.equal(ordinaryReady.body.content_sha256, createHash('sha256').update(ordinaryBytes).digest('hex'));
  assert.equal(standardCreates, 1, 'Delivery must not resubmit the original generation');
  console.log('PASS safe_retry_worker → private queue completion → authenticated content HTTP 200, exact SHA-256');
  assert.equal((await call('GET', 'video/tasks/' + ordinary.body.id + '/content', stranger)).status, 404);

  phase = 'Feishu rejection writeback';
  Object.assign(process.env, { FEISHU_FEEDBACK_RECIPIENT_USER_ID: admin.id,
    FEISHU_FEEDBACK_IDENTITY_SHA256: recipientIdentity(admin.id, admin.feishu_open_id, 'cli_fixture_approval', 'fixture-tenant') });
  const rejectedMember = await prisma.user.create({ data: { name: 'Rejected member', username: 'fixture-member-rejected',
    email: 'rejected@fixture.invalid', password_hash: 'synthetic', role: 'user', account_type: 'internal', status: 'active' } });
  await requestMemberApi(rejectedMember.id);
  assert.equal((await processApprovalDeliveries()).sent, 1);
  const rejectionMessage = feishuMessages.at(-1);
  const rejectButton = JSON.parse(rejectionMessage.content).elements.flatMap(element => element.actions || [])
    .find(item => item.value?.action === 'approval_reject').value;
  const rejection = await clickApproval('ou_fixture_admin', `om_fixture_api_approval_${feishuMessages.length}`, 'approval_reject', true, rejectButton);
  assert.equal(rejection.body.toast.content, '申请未通过');
  assert.equal((await prisma.approvalRecord.findUniqueOrThrow({ where: { id: rejectButton.approvalId } })).status, 'rejected');
  await assert.rejects(() => claimMemberApiKey(rejectedMember.id), { code: 'APPROVAL_REQUIRED' });
  if (memberRole === 'user') {
    phase = 'image submission receipt when the applicant is the only Feishu administrator';
    const imageApprovalCount = await prisma.approvalRecord.count({ where: { requester_user_id: admin.id } });
    const priorMessages = feishuMessages.length;
    await requestMemberApi(admin.id, 'image');
    await requestMemberApi(admin.id, 'image');
    const ownImage = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: admin.id, status: 'pending' } });
    assert.equal(await prisma.approvalRecord.count({ where: { requester_user_id: admin.id } }), imageApprovalCount + 1);
    assert.deepEqual(await prisma.notification.findMany({
      where: { approval_id: ownImage.id }, select: { type: true, status: true, target_user_id: true },
    }), [{ type: 'approval_submission_feishu_v1', status: 'pending', target_user_id: admin.id }]);
    const delivery = await processApprovalDeliveries();
    assert.equal(delivery.recovered, 0);
    assert.equal(delivery.sent, 0);
    assert.equal(delivery.submissionReceipts.recovered, 0);
    assert.equal(delivery.submissionReceipts.sent, 1);
    assert.equal(feishuMessages.length, priorMessages + 1);
    assert.equal(feishuMessages.at(-1).receive_id, 'ou_fixture_admin');
    assertSubmissionReceipt(feishuMessages.at(-1), ownImage.id, '图片');
    assert.equal((await processApprovalDeliveries()).submissionReceipts.sent, 0);
    assert.equal(feishuMessages.length, priorMessages + 1);
    await assert.rejects(() => prisma.$transaction(tx => decideApproval(tx, {
      approvalId: ownImage.id, approverUserId: admin.id, action: 'approve',
    })), { code: 'OTHER_APPROVER_REQUIRED' });
    await assert.rejects(() => claimMemberApiKey(admin.id, 'image'), { code: 'APPROVAL_REQUIRED' });
    const websiteApprover = await prisma.user.create({ data: { name: 'Site approver', username: 'fixture-site-approver',
      email: 'site-approver@fixture.invalid', password_hash: 'synthetic', role: 'admin', account_type: 'internal', status: 'active' } });
    assert.equal((await approvalWeb(websiteApprover.id, ownImage.id)).body.approvals[0].can_manage, true);
    const approved = await approvalWeb(websiteApprover.id, ownImage.id, 'approve');
    assert.equal(approved.code, 200);
    assert.equal(approved.body.approval.status, 'approved');
    assert.equal(approved.body.approval.approver_user_id, websiteApprover.id);
  }
  function assertSubmissionReceipt(message, approvalId, product) {
    const card = JSON.parse(message.content);
    assert.equal(card.header.title.content, `SD2 · ${product} API 申请已提交`);
    const actions = card.elements.flatMap(element => element.actions || []);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].text.content, '查看原申请');
    assert.equal(actions[0].value, undefined);
    assert.equal(new URL(actions[0].url).searchParams.get('id'), approvalId);
  }
  console.log(`PASS ${memberRole} Feishu approval/rejection, single Key, original account billing, replay, isolation, private media and recovery.`);
  await feedbackPrisma.$disconnect();
}

main().catch(error => {
  console.error('Customer API fixture failed in ' + phase, error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma?.$disconnect();
  process.chdir(root);
  fs.rmSync(fixture, { recursive: true, force: true });
  if (storageFixture) fs.rmSync(storageFixture, { recursive: true, force: true });
  process.exit(process.exitCode || 0);
});
