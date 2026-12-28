import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/lib/prisma';
import { authenticateCustomerApi, type ApiContext } from '../src/lib/customer-api/auth';
import { requestMemberApi, claimMemberApiKey } from '../src/lib/customer-api/members';
import { decideApproval } from '../src/lib/approvals';
import { quoteModel3D, createModel3DTask, ownModel3DTask, cancelModel3DTask, expireQueuedModel3DTasks, settleModel3DTask } from '../src/lib/model3d/tasks';
import { claimModel3D, heartbeatModel3D, completeModel3D, failModel3D } from '../src/lib/model3d/runner';
import { reportModel3DRunnerReadiness, runnerState } from '../src/lib/model3d/settings';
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
  process.env.MODEL3D_RUNNER_ID = 'engineering-runner';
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
  await reportModel3DRunnerReadiness('engineering-runner', true);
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
  await reportModel3DRunnerReadiness('engineering-runner', false);
  const second = await createModel3DTask(a.context, { quoteId: quote.quoteId }, requestId);
  assert.equal(first.id, second.id);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: first.id, type: 'task_freeze' } }), 1);
  const unavailable = await quoteModel3D(a.context, input);
  const ledgerBefore = await prisma.creditLedger.count({ where: { user_id: a.user.id } });
  await assert.rejects(() => createModel3DTask(a.context, { quoteId: unavailable.quoteId }, randomUUID()), /3D 暂停接单/);
  assert.equal(await prisma.creditLedger.count({ where: { user_id: a.user.id } }), ledgerBefore);
  assert.equal(await prisma.model3DTask.count({ where: { quote_id: unavailable.quoteId } }), 0);
  await reportModel3DRunnerReadiness('engineering-runner', true);
  result['offline_without_reservation'] = 'PASS';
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
  const { GET: modelsRoute } = await import('../src/app/api/v1/3d/models/route');
  process.env.MODEL3D_RUNNER_ID = 'engineering-runner';
  const claimRequest = (host: string, runnerId: string, version?: string, runnerToken = token) =>
    runnerClaimRoute(new Request(`${endpoint}/api/internal/model3d-runner/claim`, { method: 'POST',
      headers: { authorization: `Bearer ${runnerToken}`, host, 'content-type': 'application/json' },
      body: JSON.stringify({ runnerId, version }) }));
  const refused = await claimRequest('127.0.0.1:3337', 'mac-gouki');
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).error.code, 'RUNNER_ID_MISMATCH');
  assert.equal((await claimRequest('127.0.0.1:3337', 'engineering-runner', undefined, 'old-test-token')).status, 401);
  const oldPublicBase = process.env.SITE_PUBLIC_BASE_URL;
  process.env.SITE_PUBLIC_BASE_URL = 'https://sd2.youdooart.com';
  for (const host of ['sd2.youdooart.com', '127.0.0.1:3337']) {
    const quote = await quoteModel3D(a.context, imageInput);
    const created = await createModel3DTask(a.context, { quoteId: quote.quoteId }, randomUUID());
    const version = host === 'sd2.youdooart.com' ? undefined : '1.2.3+33107bd';
    const response = await claimRequest(host, 'engineering-runner', version);
    const claimed = (await response.json()).task;
    assert.equal(response.status, 200); assert.equal(claimed.id, created.id);
    assert.equal(new URL(claimed.args.image_url).origin, host === 'sd2.youdooart.com' ? 'https://sd2.youdooart.com' : endpoint);
    const models = await modelsRoute(new Request(`${endpoint}/api/v1/3d/models`, { headers: { authorization: `Bearer ${a.key}` } }));
    assert.equal(models.status, 200);
    const { runner } = await models.json();
    assert.equal(runner.online, true);
    assert.equal(runner.runnerId, 'engineering-runner');
    assert.equal(runner.version, version ?? null);
    assert.ok(!Number.isNaN(Date.parse(runner.lastSeenAt)));
    await failModel3D({ taskId: claimed.id, leaseToken: claimed.leaseToken, submitted: false });
  }
  if (oldPublicBase === undefined) delete process.env.SITE_PUBLIC_BASE_URL; else process.env.SITE_PUBLIC_BASE_URL = oldPublicBase;
  result['runner_image_urls_public_proxy_and_local'] = 'PASS';
  result['runner_identity_and_version'] = 'PASS';
  assert.equal((await claimRequest('127.0.0.1:3337', 'office01')).status, 403);
  const started = Date.now() - 1000;
  let sampled = started;
  const reportStatus = (ready: boolean, confirmed: string[] = []) => reportModel3DRunnerReadiness('engineering-runner', ready, {
    started, sampled: ++sampled, version: 'session-fixture', reason: ready ? 'ready' : 'login', confirmed });
  const queued = await create(a.context);
  await reportStatus(false);
  assert.equal((await claimModel3D('engineering-runner', endpoint, token, true, 'session-fixture', started)).task, null);
  assert.equal((await ownModel3DTask(a.context, queued.id)).claimed_at, null);
  await cancelModel3DTask(a.context, queued.id);
  async function checkCatalogHeartbeat(reason: string) {
    const response = await modelsRoute(new Request(`${endpoint}/api/v1/3d/models`, { headers: { authorization: `Bearer ${a.key}` } }));
    const { runner, trace } = await response.json();
    assert.equal(runner.reason, reason);
    assert.equal(trace.heartbeatId, `${started}-${sampled}`);
    assert.equal(trace.receivedAt, (await runnerState())?.receivedAt);
    assert.equal(trace.requestId, response.headers.get('x-request-id'));
    return trace.requestId;
  }
  const incident = (await runnerState())?.since;
  await reportStatus(false);
  assert.ok(incident && incident === (await runnerState())?.since);
  const loginRead = await checkCatalogHeartbeat('login');
  await assert.rejects(reportModel3DRunnerReadiness('engineering-runner', true, {
    started, sampled: started, version: 'stale', reason: 'ready' }), /过期/);
  await assert.rejects(reportModel3DRunnerReadiness('engineering-runner', true), /过期/);
  await reportStatus(true);
  assert.equal((await runnerState())?.since, undefined);
  assert.notEqual(await checkCatalogHeartbeat('ready'), loginRead);
  const { POST: previewRoute } = await import('../src/app/api/v1/3d/preflight/route');
  const { POST: finishRoute } = await import('../src/app/api/internal/model3d-runner/preflight/route');
  const { runnerInput } = await import('../src/lib/model3d/runner');
  const ledgerCount = await prisma.creditLedger.count();
  const taskCount = await prisma.model3DTask.count();
  const previewRequest = (quoteId: string, preflightId?: string, auth = a.key) =>
    previewRoute(new Request(endpoint + '/api/v1/3d/preflight', { method: 'POST',
      headers: { authorization: 'Bearer ' + auth, 'content-type': 'application/json' }, body: JSON.stringify({ quoteId, preflightId }) }));
  const previewQuote = await quoteModel3D(a.context, imageInput);
  const qid = previewQuote.quoteId;
  assert.equal((await previewRequest(qid, undefined, b.key)).status, 409);
  await reportStatus(false);
  assert.equal((await (await previewRequest(qid)).json()).reason, 'login');
  await reportStatus(true);
  const queuedCheck = await previewRequest(qid);
  assert.equal(queuedCheck.status, 202);
  const { preflightId } = await queuedCheck.json();
  assert.ok(preflightId);
  assert.equal((await (await previewRequest(qid)).json()).preflightId, preflightId);
  assert.equal((await (await previewRequest(qid, 'other')).json()).status, 'blocked');
  const take = () => claimModel3D('engineering-runner', endpoint, token, true, 'session-fixture', started, true);
  const check = await take();
  assert.ok(!check.task && 'preflight' in check && check.preflight && check.preflight.id === preflightId);
  const url = new URL(String(check.preflight.args.image_url));
  const img = url.pathname.split('/').pop()!;
  assert.equal((await runnerInput(preflightId, img, url.searchParams, token)).id, img);
  await assert.rejects(runnerInput(preflightId, img, url.searchParams, 'wrong'), /无权/);
  const finish = (id: string, verified: boolean, cost: number) => finishRoute(new Request(endpoint + '/api/internal/model3d-runner/preflight', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ id, runnerId: 'engineering-runner', started, reason: 'checked', ready: true, cost,
      settingsVerified: verified, sufficient: true }) }));
  assert.equal((await finish('unknown', true, 1)).status, 409);
  assert.equal((await finish(preflightId, true, previewQuote.estimatedTripoCredits)).status, 200);
  await finish(preflightId, false, 1);
  await assert.rejects(runnerInput(preflightId, img, url.searchParams, token), /不可用/);
  await reportStatus(true);
  const passed = await (await previewRequest(qid, preflightId)).json();
  assert.equal(passed.status, 'passed');
  assert.match(passed.markdown, /网页预检通过/);
  assert.ok(!passed.markdown.includes(img));
  for (const [verified, reason] of [[false, 'settings'], [true, 'price']] as const) {
    const test = await quoteModel3D(a.context, input);
    const id = (await (await previewRequest(test.quoteId)).json()).preflightId;
    await take();
    await finish(id, verified, 1);
    await reportStatus(true);
    const blocked = await (await previewRequest(test.quoteId, id)).json();
    assert.equal(blocked.status, 'blocked');
    assert.equal(blocked.reason, reason);
  }
  assert.equal(await prisma.creditLedger.count(), ledgerCount);
  assert.equal(await prisma.model3DTask.count(), taskCount);
  result['quote_preflight_no_tasks_no_ledger'] = 'PASS';
  const freshQuote = await quoteModel3D(a.context, input);
  const key = randomUUID();
  const submit = () => createModel3DTask(a.context, { quoteId: freshQuote.quoteId }, key);
  const before = await prisma.creditLedger.count();
  await assert.rejects(submit(), /3D 暂停接单/);
  assert.equal(await prisma.creditLedger.count(), before);
  assert.equal(await prisma.model3DTask.count({ where: { quote_id: freshQuote.quoteId } }), 0);
  const pending = Promise.all([submit(), submit()]);
  for (let i = 0; i < 50; i++) {
    if ((await runnerState())?.probes?.length === 2) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const poll = await claimModel3D('engineering-runner', endpoint, token, true, 'session-fixture', started);
  assert.ok('probes' in poll && poll.probes?.length === 2 && !poll.task);
  await reportStatus(true, poll.probes);
  const [one, two] = await pending;
  assert.equal(one.id, two.id);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: one.id, type: 'task_freeze' } }), 1);
  await reportStatus(false);
  assert.equal((await submit()).id, one.id);
  assert.equal((await ownModel3DTask(a.context, key, true)).id, one.id);
  await cancelModel3DTask(a.context, one.id);
  result['session_probe_timeout_zero_freeze_and_original_replay'] = 'PASS';

  await requestMemberApi(a.user.id, 'video');
  const videoApproval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: a.user.id, type: 'member_api_access' } });
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: videoApproval.id, approverUserId: admin.id, action: 'approve', decisionSource: 'web' }));
  const videoContext = await authenticateCustomerApi(new Request(`${endpoint}/api/v1/models`, { headers: { authorization: `Bearer ${a.key}` } }), 'video:read', ['video']);
  assert.equal(videoContext.key.id, a.context.key.id);
  await assert.rejects(() => claimMemberApiKey(a.user.id, 'video'), /账号已绑定/);
  result['one_account_one_key_across_approved_products'] = 'PASS';
  if (process.env.MODEL3D_LOCAL_KEYS_FILE) writeFileSync(process.env.MODEL3D_LOCAL_KEYS_FILE, JSON.stringify({ memberKey: a.key, otherMemberKey: b.key, memberId: a.user.id, adminId: admin.id }), { mode: 0o600 });
  console.log(JSON.stringify({ ...result, dry_run_complete_replay: 'PASS', test_database: process.env.DATABASE_URL, provider_calls: 0 }, null, 2));
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
