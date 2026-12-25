import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../src/lib/prisma';
import { authenticateCustomerApi } from '../src/lib/customer-api/auth';
import { requestMemberApi, claimMemberApiKey } from '../src/lib/customer-api/members';
import { decideApproval } from '../src/lib/approvals';
import { quoteModel3D, createModel3DTask, expireQueuedModel3DTasks } from '../src/lib/model3d/tasks';
import { claimModel3D, heartbeatModel3D, completeModel3D, failModel3D, model3dRunnerStatus } from '../src/lib/model3d/runner';
import { revokeModel3DAccess, model3dAccessList, reportModel3DRunnerReadiness } from '../src/lib/model3d/settings';
import { MODEL3D_SETTINGS, QUEUE_TIMEOUT_MS, normalizeModel3DInput } from '../src/lib/model3d/contract';

if (!process.env.DATABASE_URL?.includes('model3d-local-closure') || process.env.MODEL3D_DRY_RUN_ONLY !== '1') throw new Error('Dedicated isolated closure database required');
async function main() {
  process.env.MODEL3D_RUNNER_ID = 'closure-fixture';
  await prisma.$queryRawUnsafe('SELECT 1');
  await reportModel3DRunnerReadiness('closure-fixture', true);
  const suffix = randomUUID();
  const admin = await prisma.user.create({ data: { name: 'closure admin', username: `closure-admin-${suffix}`, email: `admin-${suffix}@example.invalid`, password_hash: 'local-only', role: 'admin' } });
  const member = await prisma.user.create({ data: { name: 'closure member', username: `closure-${suffix}`, email: `${suffix}@example.invalid`, password_hash: 'local-only' } });
  await prisma.creditAccount.create({ data: { user_id: member.id, balance: 10000 } });
  await prisma.platformSetting.create({ data: { key: MODEL3D_SETTINGS, value_json: JSON.stringify({ pointsPerCredit: 2, dailyCredits: 100000, memberDailyCredits: {}, revision: 1 }) } });
  await requestMemberApi(member.id, 'model3d');
  const approval = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: member.id, type: 'member_3d_api_access' } });
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: approval.id, approverUserId: admin.id, action: 'approve', decisionSource: 'web' }));
  const key = await claimMemberApiKey(member.id, 'model3d');
  if (process.env.MODEL3D_LOCAL_KEYS_FILE) writeFileSync(process.env.MODEL3D_LOCAL_KEYS_FILE, JSON.stringify({ memberKey: key.token }), { mode: 0o600 });
  const ctx = await authenticateCustomerApi(new Request('http://127.0.0.1/api/v1/3d/models', { headers: { authorization: `Bearer ${key.token}` } }), 'model3d:write', ['model3d']);
  const { GET: taskGet } = await import('../src/app/api/v1/3d/tasks/[id]/route');
  const { GET: requestGet } = await import('../src/app/api/v1/3d/requests/[id]/route');
  async function checkBothQueries(taskId: string, expected: Record<string, unknown>) {
    const row = await prisma.model3DTask.findUniqueOrThrow({ where: { id: taskId }, select: { request_id: true } });
    const get = new Request('http://127.0.0.1/api/v1/3d', { headers: { authorization: `Bearer ${key.token}` } });
    const byTask = await taskGet(get, { params: { id: taskId, format: '' } });
    const byRequest = await requestGet(get, { params: { id: row.request_id, format: '' } });
    assert.equal(byTask.status, 200);
    assert.equal(byRequest.status, 200);
    const payload = await byTask.json();
    assert.deepEqual(payload, await byRequest.json());
    for (const [field, value] of Object.entries(expected)) assert.deepEqual(payload[field], value);
  }
  async function fixture(dryRun = false) {
    const quote = await quoteModel3D(ctx, { tool: 'tripo_text_to_3d', args: { prompt: 'isolated financial fixture' }, dryRun: true });
    const task = await createModel3DTask(ctx, { quoteId: quote.quoteId }, randomUUID());
    // Synthetic financial replay only. No provider or real queue is connected to this database.
    if (!dryRun) await prisma.model3DTask.update({ where: { id: task.id }, data: { dry_run: false } });
    const claim = (await claimModel3D('closure-fixture', 'http://127.0.0.1', process.env.MODEL3D_RUNNER_TOKEN!)).task!;
    assert.equal(claim.id, task.id);
    return { taskId: task.id, leaseToken: claim.leaseToken, tripoTaskId: `provider-${task.id}`, tripoCredits: 40, dryRun };
  }
  const beforeClick = await fixture();
  const failed = { taskId: beforeClick.taskId, leaseToken: beforeClick.leaseToken, submitted: false, preSubmit: true };
  await failModel3D(failed);
  await failModel3D(failed);
  const returned = await prisma.model3DTask.findUniqueOrThrow({ where: { id: beforeClick.taskId } });
  assert.equal(returned.status, 'failed');
  assert.equal(returned.refund_amount, returned.frozen_cost);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: returned.id, type: 'task_failed_refund' } }), 1);
  await checkBothQueries(returned.id, { status: 'failed', stage: 'failed', reviewRequired: false,
    chargedPoints: 0, refundedPoints: returned.frozen_cost, downloadUrl: null });

  const lateHeartbeat = await fixture();
  const lateComplete = await fixture();
  const lateFailure = await fixture();
  for (const item of [lateHeartbeat, lateComplete, lateFailure]) {
    await failModel3D({ taskId: item.taskId, leaseToken: item.leaseToken, submitted: true });
    item.tripoTaskId = randomUUID();
  }
  const lateBeat = { ...lateHeartbeat, stage: 'generating' };
  await assert.rejects(() => heartbeatModel3D({ ...lateBeat, leaseToken: 'wrong-lease' }), /租约/);
  assert.equal((await prisma.model3DTask.findUniqueOrThrow({ where: { id: lateHeartbeat.taskId } })).tripo_task_id, null);
  await assert.rejects(() => heartbeatModel3D(lateBeat), /待核对|需要核对/);
  await assert.rejects(() => heartbeatModel3D(lateBeat), /待核对|需要核对/);
  await assert.rejects(() => heartbeatModel3D({ ...lateBeat, tripoTaskId: randomUUID() }), /原号/);
  await assert.rejects(() => completeModel3D({ ...lateComplete, tripoTaskId: lateHeartbeat.tripoTaskId }, null), /其他任务/);
  await assert.rejects(() => completeModel3D(lateComplete, null), /待核对|需要核对/);
  assert.equal((await failModel3D({ ...lateFailure, submitted: true })).status, 'review_required');
  for (const item of [lateHeartbeat, lateComplete, lateFailure]) {
    const current = await prisma.model3DTask.findUniqueOrThrow({ where: { id: item.taskId } });
    assert.equal(current.tripo_task_id, item.tripoTaskId);
    assert.equal(current.lease_until, null);
    assert.equal(current.settled_at, null);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: item.taskId } }), 1);
    assert.equal(await prisma.model3DVersion.count({ where: { task_id: item.taskId } }), 0);
  }
  await checkBothQueries(lateHeartbeat.taskId, { status: 'review_required', stage: 'review_required',
    reviewRequired: true, chargedPoints: null, refundedPoints: null, downloadUrl: null });
  const unverified = await fixture();
  assert.equal((await completeModel3D(unverified, null)).status, 'review_required');
  const row = await prisma.model3DTask.findUniqueOrThrow({ where: { id: unverified.taskId } });
  assert.equal(row.error_code, 'COST_UNVERIFIED'); assert.equal(row.settled_at, null); assert.equal(row.refund_amount, null);
  await prisma.model3DTask.update({ where: { id: row.id }, data: { created_at: new Date(Date.now() - QUEUE_TIMEOUT_MS - 1) } });
  await expireQueuedModel3DTasks();
  assert.equal((await prisma.model3DTask.findUniqueOrThrow({ where: { id: row.id } })).settled_at, null);

  const wrong = await fixture();
  assert.equal((await completeModel3D({ ...wrong, costEvidence: { source: 'tripo_balance_delta', taskId: 'other-original', balanceBefore: 1000, balanceAfter: 960, credits: 40 } }, null)).status, 'review_required');
  const unchanged = await fixture();
  assert.equal((await completeModel3D({ ...unchanged, tripoCredits: 0, costEvidence: { source: 'tripo_balance_delta', taskId: unchanged.tripoTaskId, balanceBefore: 1000, balanceAfter: 1000, credits: 0 } }, null)).status, 'review_required');
  const accepted = await fixture();
  await heartbeatModel3D({ ...accepted, stage: 'generating' });
  await assert.rejects(() => heartbeatModel3D({ ...accepted, tripoTaskId: 'replacement', stage: 'generating' }), /原号/);
  await assert.rejects(() => completeModel3D({ ...accepted, tripoTaskId: 'replacement' }, null), /原号/);
  await failModel3D({ taskId: accepted.taskId, leaseToken: accepted.leaseToken, submitted: false });
  const retained = await prisma.model3DTask.findUniqueOrThrow({ where: { id: accepted.taskId } });
  assert.equal(retained.tripo_task_id, accepted.tripoTaskId); assert.equal(retained.review_required, true); assert.equal(retained.settled_at, null);

  await failModel3D({ ...accepted, submitted: true });
  assert.equal(await prisma.notification.count({ where: { target_user_id: admin.id, type: 'model3d_review_required', body: { contains: accepted.taskId } } }), 1);
  const verified = await fixture();
  const costEvidence = { source: 'tripo_balance_delta', taskId: verified.tripoTaskId, balanceBefore: 1000, balanceAfter: 960, credits: 40 };
  const json = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [] }));
  const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32); json.copy(padded);
  const bytes = Buffer.alloc(20 + padded.length); bytes.write('glTF'); bytes.writeUInt32LE(2, 4); bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(padded.length, 12); bytes.writeUInt32LE(0x4e4f534a, 16); padded.copy(bytes, 20);
  const file = new File([bytes], 'synthetic.glb', { type: 'model/gltf-binary' });
  // A zero balance drop must not prevent preserving the GLB, and must never release it or settle.
  const held = await fixture();
  await heartbeatModel3D({ ...held, stage: 'uploading' });
  const noDebit = { ...held, tripoCredits: 0, costEvidence: { source: 'tripo_balance_delta', taskId: held.tripoTaskId, balanceBefore: 1000, balanceAfter: 1000, credits: 0 } };
  for (let n = 0; n < 2; n++) assert.equal((await completeModel3D(noDebit, file)).status, 'review_required');
  await checkBothQueries(held.taskId, { status: 'review_required', hasProviderTask: true, delivery: 'held',
    chargedPoints: null, refundedPoints: null, downloadUrl: null });
  const pendingFile = await prisma.model3DTask.findUniqueOrThrow({ where: { id: held.taskId } });
  assert.equal(pendingFile.error_code, 'COST_UNVERIFIED');
  assert.deepEqual(readFileSync(process.env.MODEL3D_STORAGE_ROOT + '/' + held.taskId + '-' + pendingFile.completion_hash + '.glb'), bytes);
  assert.equal(await prisma.model3DVersion.count({ where: { task_id: held.taskId } }), 0);
  assert.equal(await prisma.creditLedger.count({ where: { related_task_id: held.taskId } }), 1);
  assert.equal(await prisma.notification.count({ where: { target_user_id: admin.id, body: { contains: held.taskId } } }), 1);
  await assert.rejects(() => completeModel3D({ ...noDebit, tripoTaskId: randomUUID() }, file), /原号/);
  await assert.rejects(() => completeModel3D({ ...noDebit, leaseToken: 'expired' }, file), /租约/);
  const { GET: download } = await import('../src/app/api/v1/3d/tasks/[id]/files/[format]/route');
  const downloadRequest = new Request('http://127.0.0.1/api/v1/3d', { headers: { authorization: 'Bearer ' + key.token } });
  assert.equal((await download(downloadRequest, { params: { id: held.taskId, format: 'glb' } })).status, 409);
  for (const [failureStage, code] of [['download', 'GLB_DOWNLOAD_PENDING'], ['upload', 'GLB_UPLOAD_PENDING'], ['failed', 'PROVIDER_FAILURE_REVIEW']]) {
    const interrupted = await fixture();
    await failModel3D({ ...interrupted, submitted: true, failureStage });
    const record = await prisma.model3DTask.findUniqueOrThrow({ where: { id: interrupted.taskId } });
    assert.equal(record.error_code, code);
    await checkBothQueries(record.id, { status: 'review_required', hasProviderTask: true, delivery: 'unavailable' });
    if (failureStage === 'upload') {
      await completeModel3D(interrupted, file);
      await checkBothQueries(record.id, { status: 'review_required', delivery: 'held', downloadUrl: null, chargedPoints: null });
    }
  }
  await completeModel3D({ ...verified, costEvidence }, file);
  await completeModel3D({ ...verified, costEvidence }, file);
  const settled = await prisma.model3DTask.findUniqueOrThrow({ where: { id: verified.taskId } });
  assert.equal(settled.actual_cost, 80); assert.equal(settled.refund_amount, 40);
  await checkBothQueries(settled.id, { status: 'succeeded', stage: 'succeeded', reviewRequired: false, delivery: 'available',
    chargedPoints: 80, refundedPoints: 40, downloadUrl: `/api/v1/3d/tasks/${settled.id}/files/glb` });
  assert.equal(await prisma.model3DVersion.count({ where: { task_id: verified.taskId } }), 1);
  const ledgers = await prisma.creditLedger.findMany({ where: { related_task_id: verified.taskId, type: 'task_success_deduct' } });
  assert.equal(ledgers.length, 1); assert.deepEqual(JSON.parse(ledgers[0].metadata_json!).costEvidence, costEvidence);
  await assert.rejects(() => completeModel3D({ ...verified, costEvidence: { ...costEvidence, balanceBefore: 1001, balanceAfter: 961 } }, file), /原结算/);
  // Someone else spending from the same team at the same moment inflates the drop; the member pays at most the quote.
  const inflated = await fixture();
  await completeModel3D({ ...inflated, tripoCredits: 90, costEvidence: { source: 'tripo_balance_delta', taskId: inflated.tripoTaskId, balanceBefore: 1000, balanceAfter: 910, credits: 90 } }, file);
  const capped = await prisma.model3DTask.findUniqueOrThrow({ where: { id: inflated.taskId } });
  assert.equal(capped.status, 'succeeded'); assert.equal(capped.actual_cost, capped.frozen_cost); assert.equal(capped.refund_amount, 0);
  const dry = await fixture(true);
  await completeModel3D({ ...dry, tripoTaskId: null, tripoCredits: 60, quote: { button: '60' } }, null);
  assert.equal((await prisma.model3DTask.findUniqueOrThrow({ where: { id: dry.taskId } })).actual_cost, 0);
  const p1 = (args: Record<string, unknown>) => normalizeModel3DInput({ tool: 'tripo_text_to_3d', args: { prompt: 'p1', model_type: 'smart_mesh', ai_model: 'P1.0', ...args } });
  assert.equal(p1({}).args.topology, 'triangle');
  assert.throws(() => p1({ topology: 'quad' }), /triangle/);
  assert.equal(normalizeModel3DInput({ tool: 'tripo_text_to_3d', args: { prompt: 'p2', model_type: 'smart_mesh', ai_model: 'P2.0' } }).args.topology, 'quad');
  assert.equal((await model3dRunnerStatus()).online, true);
  await assert.rejects(() => revokeModel3DAccess(member.id, { approvalId: approval.id }), /管理员/);
  assert.equal((await model3dAccessList(admin.id)).length, 1);
  await revokeModel3DAccess(admin.id, { approvalId: approval.id });
  await assert.rejects(() => revokeModel3DAccess(admin.id, { approvalId: approval.id }), /已变化/);
  await assert.rejects(() => authenticateCustomerApi(new Request('http://127.0.0.1/api/v1/3d/models', { headers: { authorization: `Bearer ${key.token}` } }), 'model3d:read', ['model3d']), /未开放|已停用/);
  assert.equal(await prisma.model3DVersion.count({ where: { task_id: verified.taskId } }), 1);
  await requestMemberApi(member.id, 'model3d');
  const again = await prisma.approvalRecord.findFirstOrThrow({ where: { requester_user_id: member.id, type: 'member_3d_api_access' }, orderBy: { created_at: 'desc' } });
  assert.equal(again.status, 'pending');
  await prisma.$transaction(tx => decideApproval(tx, { approvalId: again.id, approverUserId: admin.id, action: 'approve', decisionSource: 'web' }));
  console.log(JSON.stringify({ p1_triangle_only: 'PASS', runner_seen_online: 'PASS', single_3d_revoke: 'PASS', reapply_after_revoke: 'PASS' }));
  console.log(JSON.stringify({ unverified_quote_keeps_freeze: 'PASS', mismatched_receipt_refused: 'PASS', unchanged_balance_review: 'PASS', inflated_drop_capped_at_quote: 'PASS', acceptance_id_durable: 'PASS',
    verified_receipt_settles_once: 'PASS', receipt_saved_in_ledger: 'PASS', changed_receipt_replay_refused: 'PASS',
    reviewed_late_provider_id_without_settlement: 'PASS', task_and_request_lookup_agree: 'PASS', independent_dry_task_zero: 'PASS', providerCalls: 0 }));
}
async function paidAdmissionOnly() {
  process.env.MODEL3D_RUNNER_ID = 'closure-fixture';
  await reportModel3DRunnerReadiness('closure-fixture', true);
  const key = JSON.parse(readFileSync(process.env.MODEL3D_LOCAL_KEYS_FILE!, 'utf8')).memberKey;
  const ctx = await authenticateCustomerApi(new Request('http://127.0.0.1/api/v1/3d/models', { headers: { authorization: `Bearer ${key}` } }), 'model3d:write', ['model3d']);
  const input = { tool: 'tripo_text_to_3d', args: { prompt: 'isolated quote only, never dispatched' }, dryRun: false };
  const before = await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: ctx.user.id } });
  const count = await prisma.model3DTask.count({ where: { user_id: ctx.user.id } });
  process.env.MODEL3D_DRY_RUN_ONLY = '0';
  const quote = await quoteModel3D(ctx, input);
  delete process.env.MODEL3D_DRY_RUN_ONLY;
  await assert.rejects(() => quoteModel3D(ctx, input), /演练/);
  await assert.rejects(() => createModel3DTask(ctx, { quoteId: quote.quoteId }, randomUUID()), /演练/);
  const original = await prisma.model3DTask.findFirstOrThrow({ where: { user_id: ctx.user.id, dry_run: false, status: 'succeeded' } });
  assert.equal((await createModel3DTask(ctx, { quoteId: original.quote_id }, original.request_id)).id, original.id);
  assert.equal(await prisma.model3DTask.count({ where: { user_id: ctx.user.id } }), count);
  const after = await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: ctx.user.id } });
  assert.equal(after.balance, before.balance); assert.equal(after.frozen_credits, before.frozen_credits);
  console.log(JSON.stringify({ default_dry_only_quote_and_create: 'PASS', no_new_freeze: 'PASS', original_receipt_recovery_allowed: 'PASS', providerCalls: 0 }));
}
(process.argv.includes('--paid-admission-only') ? paidAdmissionOnly() : main()).finally(() => prisma.$disconnect()).catch(error => { console.error(error); process.exitCode = 1; });
