// Offline: isolated SQLite, production handlers for the member image API. No supplier, Feishu or network calls.
// It loads TypeScript sources, so it runs itself under the same runtime as the .ts tests when started with plain node.
if (!process.env.SD2_IMAGE_API_TEST_CHILD) {
  const { status } = require('node:child_process').spawnSync(process.execPath,
    ['--require', './scripts/server-runtime.cjs', '--import', 'tsx', __filename],
    { stdio: 'inherit', env: { ...process.env, SD2_IMAGE_API_TEST_CHILD: '1' } });
  process.exit(status ?? 1);
}
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const Module = require('node:module');

const root = process.cwd();
const fixture = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'sd2-image-api-'));
const policyFile = path.join(fixture, 'policy.json');
const write = (file, value) => fs.writeFileSync(file, Buffer.isBuffer(value) ? value : JSON.stringify(value), { mode: 0o600 });
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'file:' + path.join(fixture, 'fixture.db'),
  SITE_PUBLIC_BASE_URL: 'https://site.fixture.invalid', SESSION_SECRET: randomBytes(48).toString('hex'),
  PRIVATE_PROMPTS_POLICY_FILE: policyFile, PRIVATE_PROMPTS_FIXTURE_ROOT: fixture, PRIVATE_PROMPTS_READ_ONLY: '0',
  PRIVATE_PROMPTS_MIN_STATE: 'compatible-read', PRIVATE_PROMPTS_CONSUMER_ID: 'fixture', PRIVATE_PROMPTS_RUNTIME_REVISION: 'a'.repeat(40),
});
write(policyFile, { schema: 'private-prompt-policy.v1', revision: 'fixture-policy', state: 'compatible-read', minimumReader: 1,
  identities: [], origins: [], authorKinds: [], destinations: [], consumers: ['fixture'],
  keys: Object.fromEntries(['body', 'index', 'backup'].map(domain => {
    const file = path.join(fixture, domain + '.key');
    write(file, randomBytes(32));
    return [domain, { active: domain, files: { [domain]: file } }];
  })) });
const load = Module._load;
Module._load = function (id, ...args) { return id === 'server-only' ? {} : load.call(this, id, ...args); };

let phase = 'isolated database';
async function main() {
  const schemaSql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', path.join(root, 'prisma/schema.prisma'), '--script'], { cwd: fixture });
  execFileSync('python3', ['-c', 'import sqlite3, sys\nsqlite3.connect(sys.argv[1]).executescript("BEGIN;\\n" + sys.stdin.read() + "\\nCOMMIT;")',
    path.join(fixture, 'fixture.db')], { input: schemaSql });
  global.fetch = async url => { throw new Error('External transport is forbidden: ' + url); };

  const prisma = require('../src/lib/prisma').prisma;
  const { authenticateCustomerApi } = require('../src/lib/customer-api/auth');
  const { requestMemberApi, claimMemberApiKey, revokeMemberApiKey, memberApiStatus } = require('../src/lib/customer-api/members');
  const { decideApproval } = require('../src/lib/approvals');
  const settings = require('../src/lib/image-studio/settings');
  const integration = require('../src/lib/integrations/image-generation');
  const { NextRequest } = require('next/server');
  const api = require('../src/app/api/v1/[...path]/route');

  await prisma.platformSetting.create({ data: { key: settings.IMAGE_STUDIO_SETTING_KEY, value_json: JSON.stringify({
    model: 'gpt-image-2', revision: 0, context: 'SITE_GLOBAL_CONTEXT_MUST_NOT_REACH_API', prices: { ...settings.DEFAULT_STUDIO_PRICES, 'gpt-image-2': 3 } }) } });
  await prisma.platformSetting.create({ data: { key: integration.IMAGE_GENERATION_API_SETTING_KEY, value_json: JSON.stringify({
    ...integration.DEFAULT_IMAGE_GENERATION_API_SETTINGS, enabled: true, provider: 'ai_media_vip', default_model: 'gpt-image-2',
    base_url: 'https://fixture.invalid/v1/', api_key: 'synthetic-not-a-credential' }) } });

  const admin = await prisma.user.create({ data: { name: 'Fixture administrator', username: 'fixture-admin', email: 'admin@fixture.invalid',
    password_hash: 'synthetic', role: 'admin', account_type: 'internal', status: 'active' } });
  const outsider = await prisma.user.create({ data: { name: 'No image access', username: 'no-image', email: 'no-image@fixture.invalid',
    password_hash: 'synthetic', role: 'user', account_type: 'internal', status: 'active' } });
  const member = await prisma.user.create({ data: { name: 'Image member', username: 'image-member', email: 'member@fixture.invalid',
    password_hash: 'synthetic', role: 'user', account_type: 'internal', status: 'active',
    feishu_open_id: 'ou_fixture_member', feishu_user_id: 'fixture-member', feishu_tenant_key: 'fixture-tenant' } });
  await prisma.creditAccount.create({ data: { user_id: member.id, balance: 100 } });

  async function call(method, route, key, body, id, paid = true) {
    const headers = { authorization: 'Bearer ' + key };
    if (body) headers['content-type'] = 'application/json';
    if (id) headers['idempotency-key'] = id;
    if (id && paid) Object.assign(headers, { 'x-paid-generation-intent': 'user_authorized_real_provider',
      'x-paid-generation-reason': 'customer_authorized_image_generation' });
    const request = new NextRequest('https://site.fixture.invalid/api/v1/' + route, { method, headers, body: body && JSON.stringify(body) });
    return api[method](request, { params: { path: route.split('?')[0].split('/') } });
  }
  const read = async response => ({ code: response.status, body: await response.json() });

  phase = 'image approval and account key';
  await assert.rejects(() => requestMemberApi(outsider.id, 'image'), { code: 'IMAGE_ACCESS_REQUIRED' },
    'The image API follows the web image permission');
  await requestMemberApi(member.id, 'image');
  const [approval] = await prisma.approvalRecord.findMany({ where: { requester_user_id: member.id } });
  assert.equal(JSON.parse(approval.scope_json).product, 'image');
  let status = await memberApiStatus(member.id);
  assert.equal(status.products.image.status, 'pending');
  assert.equal(status.products.video.status, 'unrequested', 'An image application never grants video access');
  await assert.rejects(() => claimMemberApiKey(member.id, 'image'), { code: 'APPROVAL_REQUIRED' });
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: approval.id, approverUserId: admin.id, action: 'approve' }));
  const notice = await prisma.notification.findFirst({ where: { approval_id: approval.id, channel: 'in_app' } });
  if (notice) assert.match(notice.title, /图片 API/);
  await assert.rejects(() => claimMemberApiKey(member.id, 'video'), { code: 'APPROVAL_REQUIRED' });
  const claimed = await claimMemberApiKey(member.id, 'image');
  assert.match(claimed.token, /^sd2_img_[A-Za-z0-9_-]{43}$/);
  await assert.rejects(() => claimMemberApiKey(member.id, 'image'), { code: 'KEY_ALREADY_BOUND' });
  let key = claimed.token;
  status = await memberApiStatus(member.id);
  assert.equal(status.products.image.key.id, claimed.key.id);
  assert.equal(status.key, null, 'Top-level status stays the video status for existing clients');
  // This fixture exercises both products in one minute with the same synthetic key.
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { requests_per_minute: 60 } });

  phase = 'agent contract without a browser session';
  const contractResponse = await call('GET', 'openapi.json', key);
  assert.equal(contractResponse.headers.get('cache-control'), 'no-store');
  const contract = await read(contractResponse);
  assert.equal(contract.code, 200);
  assert.equal(contract.body.servers[0].url, 'https://site.fixture.invalid/api/v1');
  assert.deepEqual(contract.body.paths['/images/tasks'].post.parameters.map(header => header.name),
    ['Idempotency-Key', 'X-Paid-Generation-Intent', 'X-Paid-Generation-Reason']);
  assert.equal((await call('GET', 'openapi.json', '')).status, 200);
  assert.equal(await prisma.imageStudioTask.count(), 0);
  assert.equal(await prisma.creditLedger.count(), 0);

  phase = 'product isolation';
  const mismatch = await read(await call('GET', 'models', key));
  assert.equal(mismatch.code, 403);
  assert.equal(mismatch.body.error.code, 'KEY_PRODUCT_MISMATCH');
  const forged = await read(await call('GET', 'images/models', 'sd2_live_' + 'A'.repeat(43)));
  assert.equal(forged.code, 403, 'An unknown video-shaped token is refused on image routes');
  const context = await authenticateCustomerApi(new Request('https://site.fixture.invalid/api/v1/images/models',
    { headers: { authorization: 'Bearer ' + key } }), 'models:read', ['image']);
  assert.equal(context.product, 'image');

  phase = 'video approval uses the same account key';
  await requestMemberApi(member.id, 'video');
  const videoApproval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: member.id, status: 'pending' } });
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: videoApproval.id, approverUserId: admin.id, action: 'approve' }));
  await assert.rejects(() => claimMemberApiKey(member.id, 'video'), { code: 'KEY_ALREADY_BOUND' });
  status = await memberApiStatus(member.id);
  assert.equal(status.accountKey.id, claimed.key.id);
  assert.equal(status.products.video.key.id, claimed.key.id);
  const videoRead = await read(await call('GET', 'video/requests/original-video-fixture', key));
  assert.equal(videoRead.code, 404);
  assert.equal(videoRead.body.status, 'not_found');
  const videoContext = await authenticateCustomerApi(new Request('https://site.fixture.invalid/api/v1/video/quotes',
    { headers: { authorization: 'Bearer ' + key } }), 'video:write');
  assert.equal(videoContext.product, 'video');
  assert.equal(videoContext.key.id, claimed.key.id);
  assert.deepEqual(JSON.parse(videoContext.key.models_json), ['seedance-2.5-ip']);
  const { recheckApiContext } = require('../src/lib/customer-api/auth');
  await prisma.approvalRecord.update({ where: { id: videoApproval.id }, data: { effect_status: 'pending' } });
  await assert.rejects(() => prisma.$transaction(tx => recheckApiContext(tx, videoContext, 'video:write')), { code: 'KEY_PRODUCT_MISMATCH' });
  await prisma.approvalRecord.update({ where: { id: videoApproval.id }, data: { effect_status: 'applied' } });

  phase = 'video-issued shared key image admission';
  const { newApiKey, apiProductScopes } = require('../src/lib/customer-api/auth');
  const sharedKey = newApiKey('video');
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { product: 'video', digest: sharedKey.digest,
    prefix: sharedKey.prefix, scopes_json: JSON.stringify(apiProductScopes('video')) } });
  key = sharedKey.token;
  const { resolveCustomerApiStudioSource } = require('../src/lib/image-studio/headless-source');
  const source = { kind: 'customer_api', ownerId: member.id, requestId: 'shared-key-source',
    customerId: context.customer.id, keyId: claimed.key.id, agentId: claimed.key.agent_id };
  const resolveSource = () => prisma.$transaction(tx => resolveCustomerApiStudioSource(source, member.id,
    { requestId: source.requestId, referenceIds: [] }, tx));
  assert.equal((await resolveSource()).snapshot.keyId, claimed.key.id);
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { active: false } });
  await assert.rejects(resolveSource, { code: 'INVALID_KEY' });
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { active: true, expires_at: new Date(0) } });
  await assert.rejects(resolveSource, { code: 'INVALID_KEY' });
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { expires_at: new Date(Date.now() + 86400_000), scopes_json: '[]' } });
  await assert.rejects(resolveSource, { code: 'SCOPE_DENIED' });
  await prisma.apiKey.update({ where: { id: claimed.key.id }, data: { scopes_json: JSON.stringify(apiProductScopes('video')) } });
  await prisma.approvalRecord.update({ where: { id: approval.id }, data: { effect_status: 'pending' } });
  await assert.rejects(resolveSource, { code: 'KEY_PRODUCT_MISMATCH' });
  await prisma.approvalRecord.update({ where: { id: approval.id }, data: { effect_status: 'applied' } });
  console.log('PASS video-issued shared image source; disabled, expired, scopeless and unapproved keys refused.');

  phase = 'models';
  const models = await read(await call('GET', 'images/models', key));
  assert.equal(models.code, 200, JSON.stringify(models));
  const gpt = models.body.models.find(model => model.id === 'gpt-image-2');
  assert.ok(gpt, JSON.stringify(models.body));
  assert.ok(gpt.qualities.includes('medium') && gpt.resolutions.includes('1K'));

  phase = 'quote';
  const input = { model: 'gpt-image-2', prompt: 'Synthetic red cube on white', count: 2, quality: 'medium', resolution: '1K', aspect_ratio: '1:1' };
  assert.equal((await read(await call('POST', 'images/quotes', key, { input: { ...input, moduleId: 'x' }, max_cost_points: 100 }))).body.error.code, 'UNKNOWN_FIELD');
  assert.equal((await read(await call('POST', 'images/quotes', key, { input: { ...input, quality: 'ultra' }, max_cost_points: 100 }))).body.error.code, 'INVALID_SPECIFICATION');
  const ceiling = await read(await call('POST', 'images/quotes', key, { input, max_cost_points: 1 }));
  assert.equal(ceiling.body.error.code, 'COST_CEILING', JSON.stringify(ceiling));
  const quote = await read(await call('POST', 'images/quotes', key, { input, max_cost_points: 100 }));
  assert.equal(quote.code, 200, JSON.stringify(quote));
  assert.equal(quote.body.points, 6, 'Site image price × count');
  assert.equal(await prisma.imageStudioTask.count(), 0, 'A quote never accepts tasks');
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_freeze' } }), 0);

  phase = 'submission';
  const requestId = 'ext-image-0001';
  const folder = await read(await call('POST', 'assets/folders', key, { name: '图片试验' }, 'create-image-folder-001'));
  assert.equal(folder.code, 201, JSON.stringify(folder));
  const submitBody = { quote_id: quote.body.id, input: quote.body.input, folder_id: folder.body.id };
  const undeclared = await read(await call('POST', 'images/tasks', key, { quote_id: quote.body.id, input: quote.body.input }, requestId, false));
  assert.equal(undeclared.body.error.code, 'PAID_GENERATION_AUTH_REQUIRED', 'Paid generation must be declared');
  const changed = await read(await call('POST', 'images/tasks', key, { quote_id: quote.body.id, input: { ...input, prompt: 'Other' } }, requestId));
  assert.equal(changed.body.error.code, 'QUOTE_CHANGED');
  const submitted = await read(await call('POST', 'images/tasks', key, submitBody, requestId));
  assert.equal(submitted.code, 202, JSON.stringify(submitted));
  assert.equal(submitted.body.images.length, 2);
  assert.equal(submitted.body.status, 'queued');
  assert.equal(submitted.body.fee_status, 'reserved');
  assert.equal(submitted.body.folder_id, folder.body.id);
  const receipt = await prisma.apiImageRequest.findUniqueOrThrow({ where: { id: submitted.body.id } });
  assert.equal(receipt.key_id, claimed.key.id);
  const tasks = await prisma.imageStudioTask.findMany({ where: { batch_id: receipt.batch_id } });
  assert.equal(tasks.length, 2);
  assert.ok(tasks.every(task => task.owner_id === member.id && task.module_id === null && task.unit_credits === 3));
  assert.ok(tasks.every(task => !String(task.context).includes('SITE_GLOBAL_CONTEXT_MUST_NOT_REACH_API')), 'API generations do not inherit the site global context');
  assert.equal(await prisma.creditLedger.count({ where: { type: 'task_freeze', user_id: member.id } }), 2);

  phase = 'idempotency';
  const replay = await read(await call('POST', 'images/tasks', key, submitBody, requestId));
  assert.equal(replay.code, 200);
  assert.equal(replay.body.id, submitted.body.id);
  assert.equal(replay.body.folder_id, folder.body.id);
  const noFolderReplay = await read(await call('POST', 'images/tasks', key, { quote_id: quote.body.id, input: quote.body.input }, requestId));
  assert.equal(noFolderReplay.body.error?.code, 'IDEMPOTENCY_CONFLICT');
  const conflict = await read(await call('POST', 'images/tasks', key, { quote_id: quote.body.id, input: { ...quote.body.input, count: 1 } }, requestId));
  assert.equal(conflict.body.error?.code, 'IDEMPOTENCY_CONFLICT', JSON.stringify(conflict));
  const reused = await read(await call('POST', 'images/tasks', key, { quote_id: quote.body.id, input: quote.body.input }, 'ext-image-0002'));
  assert.equal(reused.body.error?.code, 'QUOTE_CHANGED', JSON.stringify(reused) + 'A quote is consumed by exactly one accepted request');
  assert.equal(await prisma.imageStudioTask.count(), 2);

  phase = 'recovery and content';
  const byRequest = await read(await call('GET', 'images/requests/' + requestId, key));
  assert.equal(byRequest.body.id, submitted.body.id);
  assert.equal(byRequest.body.folder_id, folder.body.id);
  assert.equal((await call('GET', 'images/requests/never-sent-0001', key)).status, 404);
  const byId = await read(await call('GET', 'images/tasks/' + submitted.body.id, key));
  assert.equal(byId.body.request_id, requestId);
  assert.deepEqual(byId.body.links, { self: contract.body.servers[0].url + '/images/tasks/' + submitted.body.id,
    content: null, recover_delivery: null });
  assert.deepEqual(byRequest.body.links, byId.body.links);
  const notReady = await read(await call('GET', `images/tasks/${submitted.body.id}/images/0/content`, key));
  assert.equal(notReady.body.error.code, 'CONTENT_NOT_READY');
  const usage = await read(await call('GET', 'usage', key));
  assert.equal(usage.body.image_records[0].request_id, requestId);

  phase = 'image failure feedback';
  const first = [...tasks].sort((a, b) => a.ordinal - b.ordinal)[0];
  assert.equal(byId.body.images[0].issue, null);
  await prisma.imageStudioTask.update({ where: { id: first.id }, data: { status: 'failed', error: '内容审核未通过' } });
  const failed = await read(await call('GET', 'images/requests/' + requestId, key));
  assert.equal(failed.body.images[0].issue.code, 'CONTENT_REJECTED');
  const failedFile = await read(await call('GET', `images/tasks/${submitted.body.id}/images/0/content`, key));
  assert.equal(failedFile.body.error.message, failed.body.images[0].error);
  await prisma.imageStudioTask.update({ where: { id: first.id }, data: { status: first.status, error: null } });

  phase = 'provider reconciliation on the original request';
  await prisma.imageStudioTask.update({ where: { id: tasks[0].id }, data: { status: 'sr_rate_uncertain' } });
  const receiptDir = path.join(fixture, 'storage', 'studio-delivery', tasks[0].id);
  fs.mkdirSync(receiptDir, { recursive: true });
  const snapshot = JSON.parse(tasks[0].snapshot_json);
  const original = { taskId: tasks[0].id, ownerId: tasks[0].owner_id, batchId: tasks[0].batch_id,
    localRequestId: snapshot.requestId || tasks[0].batch_id, fingerprint: tasks[0].fingerprint,
    channelId: snapshot.imageChannel?.channelId, configRevision: snapshot.imageChannel?.configRevision,
    dispatchState: 'attempted', submittedAt: 1000, returnedAt: 135000, status: 524 };
  try {
    process.chdir(fixture);
    const receiptFile = path.join(receiptDir, 'request.json');
    write(receiptFile, original);
    const expected = '网关超时（524），结果待核对，请勿重复提交';
    const index = [...tasks].sort((a, b) => a.ordinal - b.ordinal).findIndex(task => task.id === tasks[0].id);
    for (const path of ['images/requests/' + requestId, 'images/tasks/' + submitted.body.id]) {
      const row = (await read(await call('GET', path, key))).body.images[index];
      assert.equal(row.error, expected);
      assert.equal(row.issue.code, 'RESULT_UNCONFIRMED');
      assert.equal(row.review_required, true);
    }
    const download = await read(await call('GET', `images/tasks/${submitted.body.id}/images/${index}/content`, key));
    assert.equal(download.body.error.message, expected);
    const { kvBatchResult, activeKvBatches } = require('../src/lib/zaojing-kv/generation');
    const { kvKey } = require('../src/lib/zaojing-kv/store');
    const kvId = 'kv-fixture-524-original', jobId = original.localRequestId;
    for (const [kind, data] of [
      ['batch', { id: kvId, draftId: 'fixture', state: 'ready', jobIds: [jobId] }],
      ['request', { id: jobId, index: 0, name: 'KV', state: 'accepted', body: {} }],
    ]) {
      await prisma.platformSetting.create({ data: { key: kvKey(member.id, kind, data.id),
        value_json: JSON.stringify({ ownerId: member.id, id: data.id, kind, revision: 1, data }) } });
    }
    const kv = await kvBatchResult(member, kvId, { readOnly: true });
    assert.equal(kv.unknown, true);
    assert.equal(kv.done, false);
    assert.equal(kv.items.find(item => item.taskId === tasks[0].id).error, expected);
    assert.ok(kv.error.includes(expected));
    assert.ok((await activeKvBatches(member, 'fixture'))[0].state.includes(expected));
    write(receiptFile, { ...original, fingerprint: 'wrong' });
    const mismatch = await read(await call('GET', 'images/requests/' + requestId, key));
    assert.equal(mismatch.body.images[index].error, '结果待核对，请勿重复提交');
  } finally { process.chdir(root); }
  const mixed = await read(await call('GET', 'images/requests/' + requestId, key));
  assert.equal(mixed.body.images.filter(image => image.review_required).length, 1);
  assert.equal(mixed.body.images.find(image => image.review_required).issue.code, 'RESULT_UNCONFIRMED');
  assert.equal(mixed.body.review_required, false, 'Keep polling for the other active image');
  assert.equal(mixed.body.retry_after_seconds, 5);
  await prisma.imageStudioTask.update({ where: { id: tasks[1].id }, data: { status: 'rate_uncertain' } });
  const review = await read(await call('GET', 'images/tasks/' + submitted.body.id, key));
  assert.equal(review.body.id, submitted.body.id);
  assert.equal(review.body.review_required, true);
  assert.equal(review.body.retry_after_seconds, null);
  assert.equal(review.body.resubmit_allowed, false);
  assert.equal(review.body.fee_status, 'reserved');
  assert.equal(review.body.charged_points, null);
  assert.ok(review.body.images.every(image => image.review_required && image.content_url === null && image.links.content === null));
  assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_freeze' } }), 2);
  assert.equal(await prisma.creditLedger.count({ where: { user_id: member.id, type: 'task_failed_refund' } }), 0);

  phase = 'disabled route has a quote rejection';
  const { IMAGE_GENERATION_MODEL_DEFAULTS_SETTING_KEY } = require('../src/lib/integrations/image-generation-defaults');
  await prisma.platformSetting.create({ data: {
    key: IMAGE_GENERATION_MODEL_DEFAULTS_SETTING_KEY,
    value_json: JSON.stringify({ version: 1, revision: 1, models: { 'gpt-image-2': 'fluxport' } }),
  } });
  const unavailable = await read(await call('POST', 'images/quotes', key, { input, max_cost_points: 100 }));
  assert.equal(unavailable.code, 409, JSON.stringify(unavailable));
  assert.equal(unavailable.body.error.code, 'MODEL_UNAVAILABLE');
  await prisma.platformSetting.delete({ where: { key: IMAGE_GENERATION_MODEL_DEFAULTS_SETTING_KEY } });

  // Use a separate runtime prepared by the existing root-owned pricing fixture bootstrap.
  if (process.env.SD2_IMAGE_API_REFERENCE_FIXTURE) {
    phase = 'private upload reference';
    const runtime = fs.realpathSync(process.env.SD2_IMAGE_API_REFERENCE_FIXTURE);
    assert.ok(runtime.startsWith(path.join(fs.realpathSync(root), '.role-tests') + path.sep));
    const fixture = JSON.parse(fs.readFileSync(path.join(runtime, 'g19-bootstrap.json'), 'utf8'));
    assert.equal(fixture.candidateRoot, fs.realpathSync(root));
    assert.equal(fixture.fixtureRoot, runtime);
    try {
      process.chdir(runtime);
      const { capturePricingWorkerCapability, renewPricingWorkerCapability } = require('../src/lib/pricing/runtime');
      await renewPricingWorkerCapability(prisma, capturePricingWorkerCapability(fixture.source));
      const { privateCredentialVersion } = require('../src/lib/security/private-prompt-send.server');
      const policy = JSON.parse(fs.readFileSync(policyFile, 'utf8'));
      policy.destinations = [{ endpoint: 'https://fixture.invalid/v1/images/edits', provider: 'ai_media_vip',
        credentialVersion: privateCredentialVersion('ai_media_vip', 'synthetic-not-a-credential'), models: ['gpt-image-2'] }];
      write(policyFile, policy);
      const png = await require('sharp')({ create: { width: 1024, height: 1024, channels: 3, background: 'red' } }).png().toBuffer();
      const upload = await read(await call('POST', 'assets/uploads', key, { request_id: 'fixture-private-reference-upload',
        sha256: createHash('sha256').update(png).digest('hex'), size_bytes: png.length, mime_type: 'image/png', file_name: 'reference.png' }));
      assert.equal(upload.code, 201, JSON.stringify(upload));
      const transfer = new NextRequest('https://site.fixture.invalid' + upload.body.transfer_url, { method: 'PUT', body: png,
        headers: { authorization: 'Bearer ' + key, 'content-type': 'image/png', 'upload-nonce': upload.body.transfer_nonce } });
      const stored = await read(await api.PUT(transfer, { params: { path: upload.body.transfer_url.slice('/api/v1/'.length).split('/') } }));
      assert.equal(stored.body.status, 'completed', JSON.stringify(stored));
      const apiAsset = await prisma.apiAsset.findUniqueOrThrow({ where: { id: stored.body.asset.id } });
      const sourceAsset = await prisma.asset.findUniqueOrThrow({ where: { id: apiAsset.asset_id } });
      assert.match(sourceAsset.original_url, /^api-private:\/\/uploads\//);
      const refInput = { ...input, count: 1, reference_assets: [apiAsset.id] };
      const refQuote = await read(await call('POST', 'images/quotes', key, { input: refInput, max_cost_points: 3 }));
      assert.equal(refQuote.code, 200, JSON.stringify(refQuote));
      const refRequest = 'fixture-private-reference-image';
      const accepted = await read(await call('POST', 'images/tasks', key, { quote_id: refQuote.body.id, input: refQuote.body.input }, refRequest));
      assert.equal(accepted.code, 202, JSON.stringify(accepted));
      const { processStudioTask } = require('../src/lib/image-studio/worker');
      assert.equal(await processStudioTask(async ({ images }) => {
        assert.equal(images.length, 1);
        const pixels = await require('sharp')(images[0].bytes).raw().toBuffer();
        assert.deepEqual(pixels.subarray(0, 3), Buffer.from([255, 0, 0]));
        const generated = await require('sharp')({ create: { width: 1024, height: 1024, channels: 3, background: 'blue' } }).png().toBuffer();
        return { images: [generated.toString('base64')], usage: null };
      }), true, 'The isolated worker must claim the accepted task');
      const result = await read(await call('GET', 'images/requests/' + refRequest, key));
      assert.equal(result.body.status, 'succeeded', JSON.stringify(result));
      assert.equal(result.body.charged_points, 3);
      assert.equal((await call('GET', result.body.images[0].content_url.slice('/api/v1/'.length), key)).status, 200);
      assert.equal(result.body.images[0].links.content, 'https://site.fixture.invalid' + result.body.images[0].content_url);
      const { readStudioReferenceImage } = require('../src/lib/image-studio/media');
      await assert.rejects(() => readStudioReferenceImage({ ...sourceAsset, owner_id: outsider.id }), /Invalid private media reference/);
      console.log('PASS private reference upload through the actual image API and worker, single settlement, result download and owner check.');
    } finally {
      process.chdir(root);
    }
  }

  phase = 'supplier key lacks the selected model';
  const imageIntegration = await prisma.platformSetting.findUniqueOrThrow({
    where: { key: integration.IMAGE_GENERATION_API_SETTING_KEY },
  });
  const fetchFixture = global.fetch;
  await prisma.platformSetting.update({
    where: { id: imageIntegration.id },
    data: { value_json: JSON.stringify({ ...JSON.parse(imageIntegration.value_json), base_url: 'https://api.uselg.top' }) },
  });
  global.fetch = async (url, options) => {
    assert.equal(String(url), 'https://api.uselg.top/v1/models');
    assert.equal(options.method ?? 'GET', 'GET');
    return Response.json({ data: [{ id: 'gpt-image-2.5-flare' }] });
  };
  try {
    const taskCount = await prisma.imageStudioTask.count();
    const rejected = await read(await call('POST', 'images/quotes', key, { input, max_cost_points: 100 }));
    assert.equal(rejected.code, 409, JSON.stringify(rejected));
    assert.equal(rejected.body.error.code, 'MODEL_UNAVAILABLE');
    assert.equal(await prisma.imageStudioTask.count(), taskCount);
    const { getImageGenerationDefaultRoutes } = require('../src/lib/integrations/image-generation-defaults');
    const defaults = await getImageGenerationDefaultRoutes();
    await assert.rejects(() => integration.setImageGenerationModelDefaultRoute('gpt-image-2', 'shared', defaults.revision, admin.id),
      { code: 'image_channel_model_not_enabled' });
    assert.deepEqual(await getImageGenerationDefaultRoutes(), defaults);
  } finally {
    global.fetch = fetchFixture;
    await prisma.platformSetting.update({ where: { id: imageIntegration.id }, data: { value_json: imageIntegration.value_json } });
  }

  phase = 'revocation';
  await revokeMemberApiKey(member.id, claimed.key.id);
  assert.equal((await call('GET', 'openapi.json', key)).status, 200);
  assert.equal((await call('GET', 'images/models', key)).status, 401);
  assert.equal((await call('GET', 'images/tasks/' + submitted.body.id, key)).status, 401);
  assert.equal((await call('GET', 'video/requests/original-video-fixture', key)).status, 401);
  assert.equal(await prisma.imageStudioTask.count({ where: { batch_id: receipt.batch_id, status: { not: 'cancelled' } } }), 2,
    'Revoking a key does not cancel accepted work');

  phase = 'simultaneous claims across products';
  const claims = await Promise.allSettled([claimMemberApiKey(member.id, 'video'), claimMemberApiKey(member.id, 'image')]);
  assert.equal(claims.filter(claim => claim.status === 'fulfilled').length, 1);
  assert.deepEqual(claims.filter(claim => claim.status === 'rejected').map(claim => claim.reason.code), ['KEY_ALREADY_BOUND']);
  assert.equal(await prisma.apiKey.count({ where: { customer_id: receipt.customer_id, active: true } }), 1);
  const replacement = claims.find(claim => claim.status === 'fulfilled').value;
  const historical = await read(await call('GET', 'images/requests/' + requestId, replacement.token));
  assert.equal(historical.code, 200);
  assert.equal(historical.body.id, submitted.body.id);

  phase = 'asset provenance';
  const { generationOrigins } = require('../src/lib/assets/generation-origin');
  const { apiFolderAssignmentKey } = require('../src/lib/customer-api/asset-folders');
  const asset = await prisma.asset.create({ data: { owner_id: member.id, type: 'image', original_url: '/fixture/result.png',
    file_name: 'result.png', mime_type: 'image/png', file_size: 100 } });
  await prisma.imageStudioTask.update({ where: { id: tasks[0].id }, data: { asset_id: asset.id, status: 'succeeded' } });
  const owned = (await generationOrigins(member, [asset], true)).get(asset.id);
  assert.equal(owned?.viaApi, true);
  assert.deepEqual(owned?.apiFolder, { id: folder.body.id, name: '图片试验' });
  const adminOrigin = (await generationOrigins({ id: 'admin-reader', role: 'admin' }, [asset], true)).get(asset.id);
  assert.deepEqual(adminOrigin?.apiFolder, owned.apiFolder);
  const viewer = (await generationOrigins({ id: 'shared-reader', role: 'user' }, [asset], true)).get(asset.id);
  assert.equal(viewer?.viaApi, true);
  assert.equal(viewer?.apiFolder, undefined, 'An authorized shared image does not reveal a private folder');
  await prisma.platformSetting.delete({ where: { key: apiFolderAssignmentKey({ ownerId: member.id, product: 'image', id: receipt.batch_id }) } });
  const legacy = (await generationOrigins(member, [asset], true)).get(asset.id);
  assert.equal(legacy?.viaApi, true, 'A historical API receipt is enough to show the badge');
  assert.equal(legacy?.apiFolder, undefined);
  console.log('PASS member image API: approval, pricing, original receipt and folder, revocation, current and historical asset provenance.');
}

main().then(() => process.exit(0)).catch(error => { console.error('Image API fixture failed in ' + phase, error); process.exit(1); });
