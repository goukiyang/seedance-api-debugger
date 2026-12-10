import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Success is charged only when the provider's result file can still be fetched; an expired file refunds.
async function main() {
  const root = process.cwd();
  fs.mkdirSync('.role-tests', { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, '.role-tests/video-result-file-'));
  fs.closeSync(fs.openSync(path.join(dir, 'fixture.db'), 'w'));
  process.env.DATABASE_URL = `file:${dir}/fixture.db`;
  process.env.SEEDANCE_BASE_URL = 'https://supplier.fixture.invalid/api';
  process.env.SEEDANCE_API_KEY = 'synthetic';
  process.env.RESULT_FILE_PROBE_RECHECK_MS = '1';
  Reflect.set(process.env, 'NODE_ENV', 'test');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { stdio: 'pipe' });
  const { prisma } = await import('../src/lib/prisma');
  const { finalizeVideoTaskStatus } = await import('../src/lib/video/task-finalizer');
  process.chdir(dir);
  let fileStatus = 200;
  let generations = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith('https://cdn.fixture.invalid/')) {
      if (fileStatus < 0) throw new Error('ECONNRESET');
      assert.equal(new Headers(init?.headers).get('Range'), 'bytes=0-0', 'The probe must never download the video');
      return new Response(fileStatus === 206 ? 'x' : null, { status: fileStatus });
    }
    assert.equal(url, `${process.env.SEEDANCE_BASE_URL}/getResult`);
    if (!JSON.parse(String(init?.body)).id) generations++;
    return Response.json({ id: 'cgt-fixture', status: 'succeeded', content: { video_url: 'https://cdn.fixture.invalid/v.mp4' } });
  };
  async function task() {
    const id = randomUUID(), owner = randomUUID();
    await prisma.user.create({ data: { id: owner, name: 'fixture', username: owner, email: owner + '@fixture.invalid', password_hash: 'fixture' } });
    await prisma.creditAccount.create({ data: { user_id: owner, balance: 100, frozen_credits: 5 } });
    return prisma.videoTask.create({ data: { id, provider: 'seedance', model: 'dreamina-seedance-2-0-260128', generation_mode: 'all_in_one_reference',
      prompt: 'fixture', user_id: owner, owner_user_id: owner, local_status: 'submitted', provider_task_id: 'cgt-fixture', estimated_cost: 5, frozen_cost: 5,
      created_at: new Date(Date.now() - 200 * 3600_000), credit_freeze_snapshot: JSON.stringify([{ source_type: 'balance', amount: 5 }]) } });
  }
  const options = { cacheOnSuccess: false, generateThumbnail: false };
  try {
    fileStatus = 206;
    const fetched = await task();
    await finalizeVideoTaskStatus(fetched.id, options);
    const ok = await prisma.videoTask.findUniqueOrThrow({ where: { id: fetched.id } });
    assert.equal(ok.local_status, 'succeeded'); assert.equal(ok.refund_amount, null); assert.equal(ok.frozen_cost, 0);

    fileStatus = 403;
    const expired = await task();
    await finalizeVideoTaskStatus(expired.id, options);
    const gone = await prisma.videoTask.findUniqueOrThrow({ where: { id: expired.id } });
    assert.equal(gone.local_status, 'failed'); assert.equal(gone.error_code, 'RESULT_FILE_UNAVAILABLE');
    assert.equal(gone.refund_amount, 5); assert.equal(gone.actual_cost, 0);
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: expired.user_id! } })).frozen_credits, 0);
    assert.equal(await prisma.notification.count({ where: { type: 'video_refund_notice_v1', target_user_id: expired.user_id! } }), 1);

    fileStatus = -1;
    const outage = await task();
    const deferred = await finalizeVideoTaskStatus(outage.id, options);
    assert.equal(deferred.skippedReason, 'result_file_probe_deferred');
    const kept = await prisma.videoTask.findUniqueOrThrow({ where: { id: outage.id } });
    assert.equal(kept.local_status, 'submitted'); assert.equal(kept.frozen_cost, 5);
    assert.equal(generations, 0, 'Checking a result must never start a new generation');
    console.log('PASS result file fetchable -> charged, expired -> failed refund + notice, probe outage -> unchanged');
  } finally {
    await prisma.$disconnect();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exit(1); });
