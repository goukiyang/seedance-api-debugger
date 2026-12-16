import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { prisma } from '../src/lib/prisma';
import { authenticateCustomerApi, type ApiContext } from '../src/lib/customer-api/auth';
import { requestMemberApi, claimMemberApiKey } from '../src/lib/customer-api/members';
import { decideApproval } from '../src/lib/approvals';
import { quoteModel3D, createModel3DTask, ownModel3DTask, cancelModel3DTask, expireQueuedModel3DTasks, settleModel3DTask } from '../src/lib/model3d/tasks';
import { claimModel3D, heartbeatModel3D, completeModel3D, failModel3D } from '../src/lib/model3d/runner';
import { normalizeModel3DInput, MODEL3D_SETTINGS, LEASE_MS, QUEUE_TIMEOUT_MS } from '../src/lib/model3d/contract';

if (!process.env.DATABASE_URL?.includes('model3d-local') || process.env.MODEL3D_DRY_RUN_ONLY !== '1') throw new Error('Isolated local dry-run database required');
const endpoint = 'http://127.0.0.1:3337', token = process.env.MODEL3D_RUNNER_TOKEN!;
const input = { tool: 'tripo_text_to_3d', args: { model_type: 'hd', ai_model: 'H3.5', prompt: 'a small ceramic teapot', texture_quality: '2K' }, dryRun: true };
const result: Record<string, string> = {};
async function context(key: string) {
  return authenticateCustomerApi(new Request(`${endpoint}/api/v1/3d/models`, { headers: { authorization: `Bearer ${key}` } }), 'model3d:write', ['model3d']);
}
async function create(ctx: ApiContext) {
  const quote = await quoteModel3D(ctx, input);
  return createModel3DTask(ctx, { quoteId: quote.quoteId }, randomUUID());
}
async function main() {
  // Finish the real client's connection setup before timing fixture writes.
  await prisma.$queryRawUnsafe('SELECT 1');
  const normalArgs = normalizeModel3DInput(input).args;
  assert.equal(normalArgs.part_precision, undefined);
  const oldArgs = normalizeModel3DInput({ ...input, args: { ...input.args, ai_model: 'H2.5' } }).args;
  assert.equal(oldArgs.ultra_geometry, undefined);
  const suffix = randomUUID().slice(0, 8);
  const admin = await prisma.user.create({ data: { name: '3D test admin', username: `3d-admin-${suffix}`, email: `3d-admin-${suffix}@example.invalid`, password_hash: 'local-test-only', role: 'admin' } });
  await prisma.platformSetting.upsert({ where: { key: MODEL3D_SETTINGS }, create: { key: MODEL3D_SETTINGS, value_json: JSON.stringify({ pointsPerCredit: 2, dailyCredits: 100000, memberDailyCredits: {}, revision: 1 }) }, update: {} });
  async function member(name: string) {
    const user = await prisma.user.create({ data: { name, username: `${name}-${suffix}`, email: `${name}-${suffix}@example.invalid`, password_hash: 'local-test-only' } });
    await prisma.creditAccount.create({ data: { user_id: user.id, balance: 10000 } });
    await requestMemberApi(user.id, 'model3d');
    const approval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: user.id, type: 'member_3d_api_access' } });
    await prisma.$transaction(tx => decideApproval(tx, { approvalId: approval.id, approverUserId: admin.id, action: 'approve', decisionSource: 'web' }));
    const key = await claimMemberApiKey(user.id, 'model3d');
    assert(key.token.startsWith('sd2_3d_'));
    return { user, key: key.token, context: await context(key.token) };
  }
  const a = await member('member-a'), b = await member('member-b');
  await assert.rejects(() => quoteModel3D(a.context, { tool: 'tripo_text_to_3d', args: { prompt: 'local-only', model_type: 'smart_mesh', quantity: 2 }, dryRun: true }), /一个模型/);
  const original = await create(a.context);
  await assert.rejects(() => ownModel3DTask(b.context, original.id), /任务不存在/);
  result['1_key_isolation'] = 'PASS';
  const outsider = await prisma.user.create({ data: { name: 'external', username: `external-${suffix}`, email: `external-${suffix}@example.invalid`, account_type: 'external', password_hash: 'local-test-only' } });
  await assert.rejects(() => requestMemberApi(outsider.id, 'model3d'), /成员账号/);
  await prisma.user.update({ where: { id: b.user.id }, data: { account_type: 'external' } });
  await assert.rejects(() => context(b.key));
  await prisma.user.update({ where: { id: b.user.id }, data: { account_type: 'internal' } });
  result['2_nonmember_refused'] = 'PASS';
  const quote = await quoteModel3D(a.context, input), requestId = randomUUID();
  const first = await createModel3DTask(a.context, { quoteId: quote.quoteId }, requestId);
  const second = await createModel3DTask(a.context, { quoteId: quote.quoteId }, requestId);
  assert.equal(first.id, second.id);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: first.id, type: 'task_freeze' } }), 1);
  result['3_idempotency'] = 'PASS';
  const expired = await quoteModel3D(a.context, input);
  await prisma.apiQuote.update({ where: { id: expired.quoteId }, data: { expires_at: new Date(Date.now() - 1) } });
  await assert.rejects(() => createModel3DTask(a.context, { quoteId: expired.quoteId }, randomUUID()), /报价已过期/);
  result['4_expired_quote'] = 'PASS';
  // Exercise the real settlement helper with synthetic costs in this isolated DB. No provider is called.
  const billingTask = await create(a.context);
  const billingRow = await prisma.model3DTask.findUniqueOrThrow({ where: { id: billingTask.id } });
  await prisma.$transaction(tx => settleModel3DTask(tx, billingRow, 'succeeded', 40, 80));
  const settled = await prisma.model3DTask.findUniqueOrThrow({ where: { id: billingTask.id } });
  assert.equal(settled.actual_cost, 80); assert.equal(settled.refund_amount, 40);
  await prisma.$transaction(tx => settleModel3DTask(tx, settled, 'succeeded', 40, 80));
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: billingTask.id, type: 'task_success_deduct' } }), 1);
  const canceled = await cancelModel3DTask(a.context, first.id);
  assert.equal(canceled.refundedPoints, 120);
  result['5_freeze_settle_refund'] = 'PASS';
  const claim1 = (await claimModel3D('engineering-runner', endpoint, token)).task!;
  assert.equal(claim1.id, original.id);
  await prisma.model3DTask.update({ where: { id: claim1.id }, data: { lease_until: new Date(Date.now() - LEASE_MS) } });
  assert.equal((await claimModel3D('another-runner', endpoint, token)).task, null);
  assert.equal((await claimModel3D('engineering-runner', endpoint, token, false)).task, null);
  const claim2 = (await claimModel3D('engineering-runner', endpoint, token)).task!;
  assert.equal(claim2.resumeOnly, true);
  assert.equal(claim2.id, claim1.id); assert.notEqual(claim2.leaseToken, claim1.leaseToken);
  await assert.rejects(() => heartbeatModel3D({ taskId: claim1.id, leaseToken: claim1.leaseToken, stage: 'running' }), /租约/);
  await assert.rejects(() => cancelModel3DTask(a.context, claim1.id), /已被领取/);
  result['6_expired_lease_redelivery'] = 'PASS';
  const offline = await create(a.context);
  await prisma.model3DTask.update({ where: { id: offline.id }, data: { created_at: new Date(Date.now() - QUEUE_TIMEOUT_MS - 1) } });
  await expireQueuedModel3DTasks();
  const timedOut = await prisma.model3DTask.findUniqueOrThrow({ where: { id: offline.id } });
  assert.equal(timedOut.status, 'failed'); assert.equal(timedOut.refund_amount, 120);
  result['7_offline_timeout_refund'] = 'PASS';
  await failModel3D({ taskId: claim2.id, leaseToken: claim2.leaseToken, reason: 'synthetic interrupted job', submitted: true, tripoCredits: 0 });
  const unknown = await prisma.model3DTask.findUniqueOrThrow({ where: { id: claim2.id } });
  assert.equal(unknown.review_required, true); assert.equal(unknown.frozen_cost, 120); assert.equal(unknown.settled_at, null);
  assert.equal((await claimModel3D('engineering-runner', endpoint, token)).task, null);
  result['8_submitted_unknown_retains_freeze'] = 'PASS';
  const completed = await create(a.context), liveClaim = (await claimModel3D('engineering-runner', endpoint, token)).task!;
  assert.equal(liveClaim.id, completed.id);
  const report = { taskId: liveClaim.id, leaseToken: liveClaim.leaseToken, tripoTaskId: null, tripoCredits: 60, dryRun: true, quote: { button: '60' } };
  await completeModel3D(report, null); await completeModel3D(report, null);
  assert.equal((await ownModel3DTask(a.context, completed.id)).actual_cost, 0);
  const asset = await prisma.asset.create({ data: { owner_id: a.user.id, type: 'image', original_url: '/uploads/assets/local-only.png',
    file_name: 'local-only.png', mime_type: 'image/png', file_size: 1, hash: 'local-input-hash' } });
  const imageInput = { tool: 'tripo_image_to_3d', args: { model_type: 'hd', ai_model: 'H3.5' }, image_asset_id: asset.id, dryRun: true };
  const imageQuote = await quoteModel3D(a.context, imageInput);
  const invalidInput = await createModel3DTask(a.context, { quoteId: imageQuote.quoteId }, randomUUID());
  await prisma.asset.update({ where: { id: asset.id }, data: { status: 'deleted' } });
  assert.equal((await claimModel3D('engineering-runner', endpoint, token)).task, null);
  const invalidRow = await ownModel3DTask(a.context, invalidInput.id);
  assert.equal(invalidRow.status, 'failed'); assert.equal(invalidRow.refund_amount, 120);
  const independent = await create(a.context), independentClaim = (await claimModel3D('engineering-runner', endpoint, token)).task!;
  assert.equal(independentClaim.id, independent.id);
  await failModel3D({ taskId: independentClaim.id, leaseToken: independentClaim.leaseToken, submitted: false });
  await prisma.asset.update({ where: { id: asset.id }, data: { status: 'active' } });
  const retryQuote = await quoteModel3D(a.context, imageInput);
  const claimedImage = await createModel3DTask(a.context, { quoteId: retryQuote.quoteId }, randomUUID());
  assert.equal((await claimModel3D('engineering-runner', endpoint, token)).task?.id, claimedImage.id);
  await prisma.asset.update({ where: { id: asset.id }, data: { status: 'deleted' } });
  await prisma.model3DTask.update({ where: { id: claimedImage.id }, data: { lease_until: new Date(Date.now() - 1) } });
  assert.equal((await claimModel3D('engineering-runner', endpoint, token)).task, null);
  const protectedImage = await ownModel3DTask(a.context, claimedImage.id);
  assert.equal(protectedImage.review_required, true); assert.equal(protectedImage.settled_at, null);
  result['input_change_preserves_original_and_independent_queue'] = 'PASS';
  await prisma.asset.update({ where: { id: asset.id }, data: { status: 'active' } });
  const { POST: runnerClaimRoute } = await import('../src/app/api/internal/model3d-runner/claim/route');
  const oldPublicBase = process.env.SITE_PUBLIC_BASE_URL;
  process.env.SITE_PUBLIC_BASE_URL = 'https://sd2.youdooart.com';
  for (const host of ['sd2.youdooart.com', '127.0.0.1:3337']) {
    const quote = await quoteModel3D(a.context, imageInput);
    const created = await createModel3DTask(a.context, { quoteId: quote.quoteId }, randomUUID());
    const response = await runnerClaimRoute(new Request(`${endpoint}/api/internal/model3d-runner/claim`, { method: 'POST',
      headers: { authorization: `Bearer ${token}`, host, 'content-type': 'application/json' }, body: JSON.stringify({ runnerId: 'engineering-runner' }) }));
    const claimed = (await response.json()).task;
    assert.equal(response.status, 200); assert.equal(claimed.id, created.id);
    assert.equal(new URL(claimed.args.image_url).origin, host === 'sd2.youdooart.com' ? 'https://sd2.youdooart.com' : endpoint);
    await failModel3D({ taskId: claimed.id, leaseToken: claimed.leaseToken, submitted: false });
  }
  if (oldPublicBase === undefined) delete process.env.SITE_PUBLIC_BASE_URL; else process.env.SITE_PUBLIC_BASE_URL = oldPublicBase;
  result['runner_image_urls_public_proxy_and_local'] = 'PASS';

  await requestMemberApi(a.user.id, 'video');
  const videoApproval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: a.user.id, type: 'member_api_access' } });
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: videoApproval.id, approverUserId: admin.id, action: 'approve', decisionSource: 'web' }));
  const videoContext = await authenticateCustomerApi(new Request(`${endpoint}/api/v1/models`, { headers: { authorization: `Bearer ${a.key}` } }), 'video:read', ['video']);
  assert.equal(videoContext.key.id, a.context.key.id);
  await assert.rejects(() => claimMemberApiKey(a.user.id, 'video'), /账号已绑定/);
  result['one_account_one_key_across_approved_products'] = 'PASS';
  const { POST: runnerHeartbeatRoute } = await import('../src/app/api/internal/model3d-runner/heartbeat/route');
  const { POST: createRoute } = await import('../src/app/api/v1/3d/tasks/route');
  const { handleFormLabMember3D } = await import('../src/lib/tools/formlab/member-3d');
  const { model3dRunnerStatus, LEGACY_RUNNER_SEEN } = await import('../src/lib/model3d/intake');
  const dedicatedToken = randomBytes(36).toString('hex');
  process.env.MODEL3D_DEDICATED_TOKEN = dedicatedToken;
  const legacyTask = await create(a.context);
  const legacyClaim = (await claimModel3D('banzhuan', endpoint, token)).task!;
  assert.equal(legacyClaim.id, legacyTask.id);
  const waiting = await create(a.context);
  const dedicatedQuote = await quoteModel3D(a.context, input);
  const dedicatedRequestId = randomUUID();

  function jsonRequest(path: string, credential: string, body: unknown, customHeaders: Record<string,string> = {}) {
    return new Request(endpoint + path, { method: 'POST', headers: {
      authorization: 'Bearer ' + credential, 'content-type': 'application/json', ...customHeaders,
    }, body: JSON.stringify(body) });
  }
  const claim = (credential: string, runnerId: string) => runnerClaimRoute(jsonRequest(
    '/api/internal/model3d-runner/claim', credential, { runnerId, resumeOnly: true }));
  const ready = (credential: string, value: boolean) => runnerHeartbeatRoute(jsonRequest(
    '/api/internal/model3d-runner/heartbeat', credential, { ready: value }));
  const apiCreate = (quoteId: string, original: string) => createRoute(jsonRequest(
    '/api/v1/3d/tasks', a.key, { quoteId }, { 'idempotency-key': original }));
  const memberCreate = () => handleFormLabMember3D(jsonRequest('/api/tools/formlab/member-3d', a.key,
    { operation: 'create', quoteId: dedicatedQuote.quoteId }, { 'idempotency-key': dedicatedRequestId,
      origin: endpoint, host: new URL(endpoint).host, 'x-app-session-user': a.user.id }), a.user.id);
  const setIntake = (mode: string) => spawnSync(process.execPath, ['--import', 'tsx', 'ops/model3d-intake.ts', mode],
    { env: process.env, encoding: 'utf8' });
  const changeMode = (mode: string) => {
    const changed = setIntake(mode);
    assert.equal(changed.status, 0, changed.stderr);
    assert.equal(JSON.parse(changed.stdout).mode, mode);
  };

  assert.equal((await claim(token, 'banzhuan-dedicated')).status, 401);
  assert.equal((await ready(token, true)).status, 401);
  changeMode('draining');
  assert.equal((await ready(dedicatedToken, true)).status, 200);
  assert.equal(setIntake('dedicated').status, 1, 'legacy lease prevents premature cutover');
  assert.equal((await model3dRunnerStatus()).online, false);
  assert.equal((await (await claim(token, 'mac-gouki')).json()).task, null);
  assert.equal((await (await claim(dedicatedToken, 'banzhuan-dedicated')).json()).task, null);
  const totals = () => Promise.all([prisma.model3DTask.count(), prisma.creditLedger.count()]);
  const before = await totals();
  for (const response of await Promise.all([apiCreate(dedicatedQuote.quoteId, dedicatedRequestId), memberCreate()])) {
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'RUNNER_OFFLINE');
  }
  assert.deepEqual(await totals(), before);
  assert.equal((await apiCreate(quote.quoteId, requestId)).status, 202, 'draining still replays original receipt');
  const legacyReport = { taskId: legacyClaim.id, leaseToken: legacyClaim.leaseToken };
  await heartbeatModel3D({ ...legacyReport, stage: 'uploading' });
  await completeModel3D({ ...legacyReport, dryRun: true }, null);
  await completeModel3D({ ...legacyReport, dryRun: true }, null);

  changeMode('dedicated');
  assert.equal((await claim(token, 'mac-gouki')).status, 401);
  assert.equal((await claim(token, 'banzhuan-dedicated')).status, 401);
  assert.equal((await claim(token, 'office01')).status, 401);
  assert.equal((await claim(dedicatedToken, 'banzhuan')).status, 401);
  assert.equal((await ready(dedicatedToken, false)).status, 200);
  await prisma.platformSetting.update({ where: { key: LEGACY_RUNNER_SEEN },
    data: { value_json: JSON.stringify({ at: new Date().toISOString(), runnerId: 'mac-gouki' }) } });
  assert.equal((await model3dRunnerStatus()).online, false);
  assert.equal((await (await claim(dedicatedToken, 'banzhuan-dedicated')).json()).task, null);
  const beforeOffline = await totals();
  for (const response of await Promise.all([apiCreate(dedicatedQuote.quoteId, dedicatedRequestId), memberCreate()])) {
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'RUNNER_OFFLINE');
  }
  assert.deepEqual(await totals(), beforeOffline);
  assert.equal((await ready(dedicatedToken, true)).status, 200);
  assert.equal((await model3dRunnerStatus()).online, true);
  const newResponse = await memberCreate();
  assert.equal(newResponse.status, 202);
  const accepted = await newResponse.json();
  assert.equal((await (await memberCreate()).json()).id, accepted.id, 'same request can retry without double freeze');
  const picked = (await (await claim(dedicatedToken, 'banzhuan-dedicated')).json()).task;
  assert.equal(picked.id, waiting.id);
  await failModel3D({ taskId: picked.id, leaseToken: picked.leaseToken, submitted: false }, 'dedicated');
  const apiQuote = await quoteModel3D(a.context, input);
  const apiResponse = await apiCreate(apiQuote.quoteId, randomUUID());
  assert.equal(apiResponse.status, 202);
  const acceptedApi = await apiResponse.json();
  for (const expectedId of [accepted.id, acceptedApi.id]) {
    const dryClaim = (await (await claim(dedicatedToken, 'banzhuan-dedicated')).json()).task;
    assert.equal(dryClaim.id, expectedId);
    assert.equal(dryClaim.dryRun, true);
    await completeModel3D({ taskId: dryClaim.id, leaseToken: dryClaim.leaseToken, dryRun: true }, null, 'dedicated');
  }
  changeMode('dedicated-paused');
  assert.equal((await (await claim(dedicatedToken, 'banzhuan-dedicated')).json()).task, null);
  assert.equal((await claim(token, 'mac-gouki')).status, 401);
  assert.equal(setIntake('draining').status, 1, 'reject restoring legacy access');
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: accepted.id, type: 'task_freeze' } }), 1);
  assert.equal((await ownModel3DTask(a.context, unknown.id)).review_required, true);
  result['dedicated_intake_identity_and_drain'] = 'PASS';
  result['dedicated_rejection_and_idempotency_both_entries'] = 'PASS';
  if (process.env.MODEL3D_LOCAL_KEYS_FILE) writeFileSync(process.env.MODEL3D_LOCAL_KEYS_FILE, JSON.stringify({ memberKey: a.key, otherMemberKey: b.key, memberId: a.user.id, adminId: admin.id }), { mode: 0o600 });
  console.log(JSON.stringify({ ...result, dry_run_complete_replay: 'PASS', test_database: process.env.DATABASE_URL, provider_calls: 0 }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
