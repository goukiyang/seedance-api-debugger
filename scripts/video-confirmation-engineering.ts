import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

async function main() {
  const root = process.cwd();
  fs.mkdirSync('.role-tests', { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, '.role-tests/video-confirmation-'));
  fs.closeSync(fs.openSync(path.join(dir, 'fixture.db'), 'w'));
  process.env.DATABASE_URL = `file:${dir}/fixture.db`;
  process.env.SEEDANCE_BASE_URL = 'https://supplier.fixture.invalid/api';
  process.env.SEEDANCE_API_KEY = 'synthetic';
  Reflect.set(process.env, 'NODE_ENV', 'test');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { stdio: 'pipe' });
  const { prisma } = await import('../src/lib/prisma');
  const video = await import('../src/lib/generation-retry/video');
  const store = await import('../src/lib/generation-retry/store');
  const reconcile = await import('../src/lib/generation-retry/video-reconciliation');
  process.chdir(dir);
  let creates = 0;
  let reply: () => Promise<Response> = async () => { throw new Error('fixture reply missing'); };
  globalThis.fetch = async (_url, init) => {
    const url = String(_url);
    assert.ok(url.startsWith(process.env.SEEDANCE_BASE_URL!));
    if (url.endsWith('/call')) creates++;
    assert.equal(init?.method, 'POST');
    return reply();
  };
  async function task(ageHours = 0, provider = 'seedance') {
    const id = randomUUID(), owner = randomUUID();
    await prisma.user.create({ data: { id: owner, name: 'fixture', username: owner, email: owner + '@fixture.invalid', password_hash: 'fixture' } });
    await prisma.creditAccount.create({ data: { user_id: owner, balance: 100, frozen_credits: 5 } });
    return prisma.videoTask.create({ data: { id, provider, model: 'dreamina-seedance-2-0-260128', generation_mode: 'all_in_one_reference',
      prompt: 'fixture', user_id: owner, owner_user_id: owner, local_status: 'submission_unknown', estimated_cost: 5, frozen_cost: 5,
      created_at: new Date(Date.now() - ageHours * 3600_000), credit_freeze_snapshot: JSON.stringify([{ source_type: 'balance', amount: 5 }]) } });
  }
  try {
    for (const sample of [
      { code: -1, message: 'call api error' },
      { code: -1, message: 'syntax error, expect {' },
      { code: -1, message: '上传失败：tos: request exception' },
      { error: { code: 'InvalidParameter', message: 'InvalidParameter' } },
      { error: { code: 'UnlistedProviderError', message: 'rejected' } },
      'HTTP 403 rejected',
    ]) {
      const t = await task();
      const frozen = await video.freezeVideoRetry(t, { provider: 'seedance', input: { model: t.model, generation_mode: 'all_in_one_reference', prompt: 'fixture' }, privateOrigins: [], sensitiveRecipe: false });
      reply = async () => typeof sample === 'string' ? new Response(sample, { status: 403 }) : Response.json(sample);
      await assert.rejects(video.dispatchFrozenVideoRetry(t, frozen));
      const saved = await prisma.videoTask.findUniqueOrThrow({ where: { id: t.id } });
      assert.equal(saved.local_status, 'failed'); assert.equal(saved.frozen_cost, 0); assert.equal(saved.refund_amount, 5);
      assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: t.user_id! } })).frozen_credits, 0);
      assert.equal(await prisma.creditLedger.count({ where: { related_task_id: t.id, type: 'task_failed_refund' } }), 1);
      assert.equal((await store.readRetry('video', t.id))!.value.state, 'failed');
      // Refund notice: exactly one per refund, unbound owners stay in-app only and never enter the Feishu queue.
      await (await import('../src/lib/video/task-finalizer')).settleTask(t.id, t.user_id!, 5, 'failed');
      const notices = await prisma.notification.findMany({ where: { type: 'video_refund_notice_v1', target_user_id: t.user_id! } });
      assert.equal(notices.length, 1); assert.equal(notices[0].channel, 'in_app'); assert.match(notices[0].title, /已退回 5 点/);
    }
    const lost = await task();
    const frozen = await video.freezeVideoRetry(lost, { provider: 'seedance', input: { model: lost.model, generation_mode: 'all_in_one_reference', prompt: 'fixture' }, privateOrigins: [], sensitiveRecipe: false });
    reply = async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('ECONNRESET')); } }));
    await assert.rejects(video.dispatchFrozenVideoRetry(lost, frozen), video.SafeVideoPending);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: lost.id } })).local_status, 'submission_unknown');
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: lost.user_id! } })).frozen_credits, 5);
    const before = creates;
    const old = await task(49);
    reply = async () => Response.json({ code: -1, message: 'task not found' });
    assert.equal(await reconcile.reconcileVideoSubmission(old), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: old.id } })).frozen_cost, 5);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: old.id } })).error_code, 'VIDEO_SUBMISSION_NEEDS_REVIEW');
    assert.equal(await reconcile.resolveVideoSubmission(old.id, { reason: 'repeat' }), false);
    const explicit404 = await task(49);
    reply = async () => Response.json({ error: { code: 'TaskNotFound' } }, { status: 404 });
    assert.equal(await reconcile.reconcileVideoSubmission(explicit404), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: explicit404.id } })).frozen_cost, 5);
    const young = await task(47);
    assert.equal(await reconcile.reconcileVideoSubmission(young), false);
    const outage = await task(49);
    reply = async () => { throw new Error('timeout'); };
    assert.equal(await reconcile.reconcileVideoSubmission(outage), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: outage.id } })).frozen_cost, 5);
    const briefOutage = await task(47);
    assert.equal(await reconcile.reconcileVideoSubmission(briefOutage), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: briefOutage.id } })).frozen_cost, 5);
    for (const [body, httpStatus] of [
      ['not-json', 200], ['{}', 200], ['{"code":-1,"message":"call api error"}', 200],
      ['{"code":-1,"message":"no request permission"}', 200],
      ['{"code":"TaskNotFound","message":"task not found"}', 503],
    ] as const) {
      const uncertain = await task(49);
      reply = async () => new Response(body, { status: httpStatus });
      assert.equal(await reconcile.reconcileVideoSubmission(uncertain), false);
      assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: uncertain.id } })).frozen_cost, 5);
    }
    // Repeated blank replies cannot close the original or release its reservation.
    const blank = await task(49);
    reply = async () => new Response('', { status: 200 });
    assert.equal(await reconcile.reconcileVideoSubmission(blank), false);
    assert.equal(await reconcile.reconcileVideoSubmission(await prisma.videoTask.findUniqueOrThrow({ where: { id: blank.id } })), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: blank.id } })).frozen_cost, 5);
    const youngBlank = await task(47);
    assert.equal(await reconcile.reconcileVideoSubmission(youngBlank), false);
    const flicker = await task(49);
    let flickerCalls = 0;
    reply = async () => ++flickerCalls === 1 ? new Response('', { status: 200 }) : Response.json({ id: 'provider-late', client_request_id: flicker.id, status: 'running' });
    assert.equal(await reconcile.reconcileVideoSubmission(flicker), false);
    assert.equal(await reconcile.reconcileVideoSubmission(await prisma.videoTask.findUniqueOrThrow({ where: { id: flicker.id } })), true);
    const flickerSaved = await prisma.videoTask.findUniqueOrThrow({ where: { id: flicker.id } });
    assert.equal(flickerSaved.provider_task_id, 'provider-late'); assert.equal(flickerSaved.frozen_cost, 5);
    const blankThenOutage = await task(49);
    let outageCalls = 0;
    reply = async () => { if (++outageCalls === 1) return new Response('', { status: 200 }); throw new Error('timeout'); };
    assert.equal(await reconcile.reconcileVideoSubmission(blankThenOutage), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: blankThenOutage.id } })).frozen_cost, 5);
    const definiteFailure = await task(49);
    reply = async () => Response.json({ status: 'failed', client_request_id: definiteFailure.id });
    assert.equal(await reconcile.reconcileVideoSubmission(definiteFailure), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: definiteFailure.id } })).frozen_cost, 5);
    const recovered = await task(49);
    reply = async () => Response.json({ id: 'provider-original', client_request_id: recovered.id, status: 'running' });
    assert.equal(await reconcile.reconcileVideoSubmission(recovered), true);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: recovered.id } })).provider_task_id, 'provider-original');
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: recovered.id } })).frozen_cost, 5);
    const legacy = await task(49, 'volcengine_ark');
    await prisma.videoTask.update({ where: { id: legacy.id }, data: { local_status: 'submitted', error_code: 'IP_SUBMISSION_UNCONFIRMED' } });
    assert.equal(await reconcile.reconcileVideoSubmission(await prisma.videoTask.findUniqueOrThrow({ where: { id: legacy.id } })), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: legacy.id } })).frozen_cost, 5);
    const youngIp = await task(47, 'volcengine_ark');
    await prisma.videoTask.update({ where: { id: youngIp.id }, data: { local_status: 'submitted', error_code: 'IP_SUBMISSION_UNCONFIRMED' } });
    assert.equal(await reconcile.reconcileVideoSubmission(await prisma.videoTask.findUniqueOrThrow({ where: { id: youngIp.id } })), false);
    const callbackTask = await task(49);
    reply = async () => { throw new Error('callback status outage'); };
    await video.observeRetryCallback(callbackTask, 'provider-callback');
    const receiptTask = await prisma.videoTask.findUniqueOrThrow({ where: { id: callbackTask.id } });
    assert.equal(JSON.parse(receiptTask.raw_status_response!).submission_callback_received, true);
    assert.equal(await reconcile.reconcileVideoSubmission(receiptTask), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: callbackTask.id } })).frozen_cost, 5);
    reply = async () => Response.json({ id: 'provider-callback', client_request_id: callbackTask.id, status: 'running' });
    assert.equal(await reconcile.reconcileVideoSubmission(await prisma.videoTask.findUniqueOrThrow({ where: { id: callbackTask.id } })), true);
    const rollback = await task(49);
    await prisma.creditAccount.update({ where: { user_id: rollback.user_id! }, data: { frozen_credits: 4 } });
    assert.equal(await reconcile.resolveVideoSubmission(rollback.id, { reason: 'missing affirmative evidence' }), false);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: rollback.id } })).local_status, 'submission_unknown');
    assert.equal(await prisma.operationLog.count({ where: { target_id: rollback.id } }), 0);
    assert.equal(creates, before, 'Reconciliation must never submit another generation');
    const admin = randomUUID();
    const author = randomUUID();
    process.env.FEISHU_FEEDBACK_ENABLED = 'true';
    process.env.FEISHU_FEEDBACK_RECIPIENT_USER_ID = admin;
    process.env.FEISHU_APP_ID = 'fixture-app';
    process.env.FEISHU_APP_SECRET = 'fixture-secret';
    process.env.FEISHU_ALLOWED_TENANT_KEY = 'fixture-tenant';
    process.env.FEISHU_FEEDBACK_IDENTITY_SHA256 = createHash('sha256').update(JSON.stringify([admin, 'fixture-admin', 'fixture-app', 'fixture-tenant'])).digest('hex');
    for (const [id, role, openId] of [[admin, 'admin', 'fixture-admin'], [author, 'user', 'fixture-author']]) {
      await prisma.user.create({ data: { id, role, name: 'fixture', username: id, email: id + '@fixture.invalid', password_hash: 'fixture',
        feishu_open_id: openId, feishu_tenant_key: 'fixture-tenant' } });
    }
    const confirmedEnd = { reason: 'synthetic authoritative supplier rejection', operatorId: admin, providerConfirmedNotAccepted: true };
    await assert.rejects(reconcile.resolveVideoSubmission(rollback.id, confirmedEnd));
    const stops = await Promise.all([reconcile.resolveVideoSubmission(old.id, confirmedEnd), reconcile.resolveVideoSubmission(old.id, confirmedEnd)]);
    assert.equal(stops.filter(Boolean).length, 1);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: old.id, type: 'task_failed_refund' } }), 1);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: old.id } })).error_code, 'VIDEO_SUBMISSION_ENDED');
    const sealed = await prisma.videoTask.findUniqueOrThrow({ where: { id: old.id } });
    assert.equal(await video.observeRetryCallback(sealed, 'supplier-after-close'), true);
    assert.equal(await video.observeRetryCallback(sealed, 'supplier-after-close'), true);
    assert.equal(await prisma.platformSetting.count({ where: { key: { startsWith: `video-ended-late-receipt:v1:${old.id}:` } } }), 1);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: old.id } })).provider_task_id, null);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: old.id, type: 'task_failed_refund' } }), 1);
    const notification = await import('../src/lib/feedback/notification');
    const lifecycle = await import('../src/lib/feedback/lifecycle');
    const f = await prisma.feedback.create({ data: { user_id: author, content: 'fixture issue', pathname: '/generate' } });
    await prisma.$transaction(tx => notification.enqueueFeedbackNotification(tx, f, { id: author }, 0));
    const event = await prisma.notification.findFirstOrThrow({ where: { type: 'feedback_ack_feishu_v1' } });
    const meta = JSON.parse(event.metadata_json!);
    meta.receiptId = 'fixture-message'; meta.state = 'sent';
    await prisma.notification.update({ where: { id: event.id }, data: { status: 'sent', metadata_json: JSON.stringify(meta) } });
    const args = { feedbackId: f.id, nonce: meta.ackNonce, openId: 'fixture-admin', messageId: 'fixture-message' };
    await assert.rejects(prisma.$transaction(tx => lifecycle.acknowledgeFeedback(tx, { ...args, openId: 'foreign' })));
    await prisma.$transaction(tx => lifecycle.acknowledgeFeedback(tx, args));
    assert.equal((await prisma.feedback.findUniqueOrThrow({ where: { id: f.id } })).status, 'reviewed');
    await prisma.$transaction(tx => lifecycle.acknowledgeFeedback(tx, { ...args, fixed: true }));
    assert.equal((await prisma.feedback.findUniqueOrThrow({ where: { id: f.id } })).status, 'resolved');
    const rounds = await prisma.platformSetting.count({ where: { key: { startsWith: 'feedback-repair:v1:' } } });
    assert.equal(rounds, 1);
    await prisma.$transaction(tx => lifecycle.acknowledgeFeedback(tx, { ...args, fixed: true }));
    assert.equal(await prisma.platformSetting.count({ where: { key: { startsWith: 'feedback-repair:v1:' } } }), rounds);
    assert.equal(await prisma.notification.count({ where: { type: 'feedback_retest_feishu_v1' } }), 1);
    const attention = await import('../src/lib/video/task-attention');
    const failedDelivery = await task();
    await prisma.videoTask.update({ where: { id: failedDelivery.id }, data: { local_status: 'succeeded', actual_cost: 5, frozen_cost: 0,
      result_video_url: 'https://result.fixture.invalid/original.mp4', delivery_status: 'failed' } });
    const deliveryJob = await prisma.videoDeliveryJob.create({ data: { task_id: failedDelivery.id, status: 'failed', attempts: 5, max_attempts: 5,
      last_error: 'fixture save failed', completed_at: new Date() } });
    await attention.enqueueExhaustedVideoDeliveryAlerts();
    const queuedAttention = await prisma.notification.count({ where: { type: attention.VIDEO_DELIVERY_ATTENTION_TYPE } });
    assert.ok(queuedAttention > 1);
    await attention.enqueueExhaustedVideoDeliveryAlerts();
    assert.equal(await prisma.notification.count({ where: { type: attention.VIDEO_DELIVERY_ATTENTION_TYPE } }), queuedAttention);
    const savedAccount = await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: failedDelivery.user_id! } });
    globalThis.fetch = async url => {
      assert.ok(String(url).startsWith('https://open.feishu.cn/open-apis/'));
      return String(url).includes('tenant_access_token') ? Response.json({ code: 0, tenant_access_token: 'fixture-token' })
        : Response.json({ code: 0, data: { message_id: 'fixture-delivery-reminder' } });
    };
    let sent = 0;
    for (let offset = 0; offset < queuedAttention; offset += 3) sent += (await attention.processVideoDeliveryAttentionAlerts()).sent;
    assert.equal(sent, queuedAttention);
    assert.equal((await attention.processVideoDeliveryAttentionAlerts()).sent, 0);
    assert.equal((await attention.retryExhaustedVideoDelivery(failedDelivery.id, admin, 5, 5)).queued, true);
    assert.equal((await attention.retryExhaustedVideoDelivery(failedDelivery.id, admin, 5, 5)).queued, true);
    const retried = await prisma.videoDeliveryJob.findUniqueOrThrow({ where: { id: deliveryJob.id } });
    assert.equal(retried.attempts, 5); assert.equal(retried.max_attempts, 10); assert.equal(retried.status, 'pending');
    assert.deepEqual(await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: failedDelivery.user_id! } }), savedAccount);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: failedDelivery.id } })).result_video_url, 'https://result.fixture.invalid/original.mp4');
    assert.equal(creates, before);
    console.log('PASS delivery exhaustion durable alert once, existing Feishu delivery, same-job retry, no new generation or credit mutation');
    await notification.feedbackPrisma.$disconnect();
    console.log('PASS C original-recipient authorization, ack reviewed, fixed resolved and one retest round on repeated callbacks');
    console.log('PASS A1 six actual rejection/4xx samples, partial body unknown, same-transaction refund and rollback');
    console.log('PASS A2 original ID recovery, 48h manual escalation, legacy IP, no resend, reservation preserved until affirmative evidence, one settlement, no duplicate alerts');
  } finally { await prisma.$disconnect(); process.chdir(root); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
