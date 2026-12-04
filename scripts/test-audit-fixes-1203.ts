// Behaviour checks for the 2026-12-03 audit fixes (A3 callback tokens, A4 settlement,
// A6 session lifetime, A7 secret handling). Offline: a throwaway SQLite file, no
// credentials, no network.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sd2-audit-fixes-'));
const databasePath = path.join(scratch, 'fixture.db');
process.env.DATABASE_URL = `file:${databasePath}`;
process.env.SESSION_SECRET = 'audit-fixture-secret-0123456789abcdef0123456789';
execFileSync(process.execPath, [path.join(root, 'node_modules/prisma/build/index.js'), 'db', 'push', '--skip-generate',
  '--schema', path.join(root, 'prisma/schema.prisma')], { env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' }, stdio: 'ignore' });

async function main() {
  const checks: string[] = [];
  const check = async (name: string, body: () => unknown) => { await body(); checks.push(name); };

  // A3: callback URLs carry a per-task token; the shared secret no longer works for new tasks.
  const policy = await import('../src/lib/video/delivery-policy');
  const secret = 'callback-secret-'.padEnd(48, 'x');
  await check('callback_token_is_per_task', () => {
    const config = policy.resolveVideoDeliveryCallbackConfig({ baseUrl: 'https://sd2.example.com', taskId: 'task-a', callbackSecret: secret });
    const token = new URL(config.providerCallbackUrl).searchParams.get('token');
    assert.ok(token && token !== secret, 'the shared secret must not appear in the callback URL');
    const taskA = { id: 'task-a', callback_url: config.providerCallbackUrl };
    const taskB = { id: 'task-b', callback_url: policy.resolveVideoDeliveryCallbackConfig({ baseUrl: 'https://sd2.example.com', taskId: 'task-b', callbackSecret: secret }).providerCallbackUrl };
    assert.equal(policy.isValidVideoDeliveryCallbackToken(taskA, token, secret), true);
    assert.equal(policy.isValidVideoDeliveryCallbackToken(taskB, token, secret), false, 'a token is valid for its own task only');
    assert.equal(policy.isValidVideoDeliveryCallbackToken(taskA, secret, secret), false, 'the shared secret is refused for per-task tasks');
    assert.equal(policy.isValidVideoDeliveryCallbackToken(taskA, null, secret), false);
  });
  await check('legacy_task_keeps_its_registered_callback', () => {
    const legacy = { id: 'task-old', callback_url: `https://sd2.example.com/api/provider/seedance/callback?taskId=task-old&token=${secret}` };
    assert.equal(policy.isValidVideoDeliveryCallbackToken(legacy, secret, secret), true);
    assert.equal(policy.isValidVideoDeliveryCallbackToken(legacy, 'wrong', secret), false);
  });
  await check('responses_drop_callback_plumbing', () => {
    const visible = policy.withoutDeliveryCallback({ id: 't', callback_url: 'https://x/cb?token=abc',
      params_json: JSON.stringify({ source_task_id: 's1', videoDeliveryCallback: { systemCallbackUrl: 'https://x/cb?token=abc' } }) });
    assert.equal(visible.callback_url, null);
    assert.deepEqual(JSON.parse(visible.params_json), { source_task_id: 's1' });
    assert.ok(!JSON.stringify(visible).includes('token=abc'));
  });

  // A7: one secret reader; production never signs with the public placeholder.
  const { sessionSecret } = await import('../src/lib/security/session-secret');
  await check('production_refuses_missing_secret', () => {
    const saved = { secret: process.env.SESSION_SECRET, env: process.env.NODE_ENV, phase: process.env.NEXT_PHASE };
    const env = process.env as Record<string, string | undefined>;
    try {
      delete env.SESSION_SECRET; env.NODE_ENV = 'production'; delete env.NEXT_PHASE;
      assert.throws(() => sessionSecret(), /SESSION_SECRET/);
      env.SESSION_SECRET = 'dev-secret-change-in-production';
      assert.throws(() => sessionSecret(), /SESSION_SECRET/, 'the public placeholder is refused');
      env.NEXT_PHASE = 'phase-production-build';
      assert.doesNotThrow(() => sessionSecret(), 'next build does not serve requests');
      delete env.NEXT_PHASE; env.SESSION_SECRET = 'configured-secret-value';
      assert.equal(sessionSecret(), 'configured-secret-value');
    } finally {
      env.SESSION_SECRET = saved.secret; env.NODE_ENV = saved.env;
      if (saved.phase === undefined) delete env.NEXT_PHASE; else env.NEXT_PHASE = saved.phase;
    }
  });

  // A6: sessions expire server-side; the nonce-less legacy format is refused.
  const { prisma } = await import('../src/lib/prisma');
  const { hashPassword } = await import('../src/lib/auth/password');
  const session = await import('../src/lib/auth/session');
  const binding = await import('../src/lib/auth/session-account-binding');
  const user = await prisma.user.create({ data: { name: 'Fixture', username: 'fixture-user', email: 'fixture@fixture.invalid',
    password_hash: hashPassword('Fixture-Password-1'), role: 'user', account_type: 'internal', user_profile: 'other', status: 'active' } });
  const sign = (payload: string) => { const body = Buffer.from(payload).toString('base64');
    return `${body}.${crypto.createHmac('sha256', process.env.SESSION_SECRET!).update(body).digest('base64')}`; };
  const account = binding.sessionAccountPayload(user, process.env.SESSION_SECRET!);
  const nonceAt = (ms: number) => { const b = Buffer.alloc(24); b[0] = 2; b.writeUIntBE(Math.floor(ms / 1000), 1, 5); crypto.randomBytes(18).copy(b, 6); return b.toString('base64url'); };
  await check('fresh_session_is_accepted', async () => {
    const token = await session.createSession(user.id);
    assert.equal((await session.getSessionByToken(token))?.id, user.id);
  });
  await check('legacy_nonce_less_session_is_refused', async () => {
    assert.equal(await session.getSessionByToken(sign(account)), null);
  });
  await check('old_random_nonce_session_is_refused', async () => {
    const random = crypto.randomBytes(24); random[0] = 7;
    assert.equal(await session.getSessionByToken(sign(`${account}~${random.toString('base64url')}`)), null);
  });
  await check('session_older_than_cookie_lifetime_is_refused', async () => {
    const maxAgeMs = binding.SESSION_COOKIE_MAX_AGE * 1000;
    assert.equal((await session.getSessionByToken(sign(`${account}~${nonceAt(Date.now() - maxAgeMs + 60_000)}`)))?.id, user.id);
    assert.equal(await session.getSessionByToken(sign(`${account}~${nonceAt(Date.now() - maxAgeMs - 60_000)}`)), null);
    assert.equal(await session.getSessionByToken(sign(`${account}~${nonceAt(Date.now() + 10 * 60_000)}`)), null, 'future issue time');
  });
  await check('production_session_cookie_is_secure', async () => {
    const env = process.env as Record<string, string | undefined>; const saved = env.NODE_ENV;
    const { sessionCookieOptions } = await import('../src/lib/auth/session-cookie');
    try { env.NODE_ENV = 'production'; assert.equal(sessionCookieOptions().secure, true); }
    finally { env.NODE_ENV = saved; }
  });

  // A4: a repeated finalizer must not reset a settled task's recorded cost.
  const { settleTask } = await import('../src/lib/video/task-finalizer');
  const base = { user_id: user.id, provider: 'seedance', model: 'fixture', generation_mode: 'text_to_video', prompt: 'fixture' };
  await check('settled_cost_survives_repeat_settlement', async () => {
    const task = await prisma.videoTask.create({ data: { ...base, local_status: 'succeeded', frozen_cost: 0, actual_cost: 5 } });
    await settleTask(task.id, user.id, 0, 'succeeded');
    const after = await prisma.videoTask.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(after.actual_cost, 5);
  });
  await check('unsettled_zero_cost_task_is_settled_once', async () => {
    const task = await prisma.videoTask.create({ data: { ...base, local_status: 'failed', frozen_cost: 0 } });
    await settleTask(task.id, user.id, 0, 'failed');
    const after = await prisma.videoTask.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(after.actual_cost, 0); assert.equal(after.refund_amount, 0);
  });
  await check('settlement_joins_the_callers_transaction', async () => {
    const task = await prisma.videoTask.create({ data: { ...base, local_status: 'running', frozen_cost: 0 } });
    await assert.rejects(prisma.$transaction(async tx => {
      await tx.videoTask.update({ where: { id: task.id }, data: { local_status: 'failed' } });
      await settleTask(task.id, user.id, 0, 'failed', tx);
      throw new Error('interrupted before commit');
    }), /interrupted/);
    const after = await prisma.videoTask.findUniqueOrThrow({ where: { id: task.id } });
    assert.equal(after.local_status, 'running', 'status and settlement roll back together');
    assert.equal(after.actual_cost, null);
  });

  await prisma.$disconnect();
  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(JSON.stringify({ passed: checks.length, checks }));
}

main().catch(error => { fs.rmSync(scratch, { recursive: true, force: true }); console.error(error); process.exit(1); });
