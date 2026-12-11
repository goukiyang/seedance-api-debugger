import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

async function main() {
  const root = process.cwd();
  mkdirSync('.role-tests', { recursive: true });
  const fixture = mkdtempSync(path.resolve('.role-tests/video-delivery-reconcile-'));
  writeFileSync(path.join(fixture, 'fixture.db'), '');
  process.env.DATABASE_URL = `file:${fixture}/fixture.db`;
  process.env.SEEDANCE_BASE_URL = 'https://supplier.fixture.invalid/api';
  process.env.SEEDANCE_API_KEY = 'synthetic';
  Reflect.set(process.env, 'NODE_ENV', 'test');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { stdio: 'pipe' });
  process.chdir(fixture);
  const { prisma } = await import('../src/lib/prisma');
  const { finalizeVideoTaskStatus } = await import('../src/lib/video/task-finalizer');
  const queue = await import('../src/lib/video/delivery-queue');
  const { reconcileVideoDeliveryBatch, generationReviewThreshold } = await import('../src/lib/video/reconcile-delivery');
  const { videoReconciliationPolicy } = await import('../src/lib/video/reconciliation-policy');
  const { videoDeliveryStageForTask } = await import('../src/lib/video/delivery-status');
  const { verifyDeliveryOriginal } = await import('../src/lib/video/original-proof');
  const mediaNames = new Set<string>();
  mkdirSync('public/videos', { recursive: true });
  const videoId = randomUUID();
  const originalName = `public/videos/${videoId}.mp4`;
  mediaNames.add(originalName);
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=0.3',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', originalName]);
  const original = await verifyDeliveryOriginal(originalName);
  const now = new Date();
  const old = new Date(now.getTime() - 3_700_000);
  const taskData = { provider: 'seedance', model: 'fixture-model', generation_mode: 'all_in_one_reference', prompt: 'fixture' };
  let statusResponse = 'succeeded';
  let providerChecks = 0;
  globalThis.fetch = async url => {
    if (String(url) === 'https://original.fixture.invalid/result.mp4') return new Response(new Uint8Array([0]), { status: 206 });
    assert.ok(String(url).startsWith(process.env.SEEDANCE_BASE_URL!));
    providerChecks++;
    return Response.json({ id: 'provider-original', status: statusResponse, content: { video_url: 'https://original.fixture.invalid/result.mp4' } });
  };

  try {
    assert.equal(generationReviewThreshold(Array.from({ length: 100 }, (_, i) => (i + 1) * 1_000), null), 148_500);
    assert.equal(generationReviewThreshold([10_000], 72_000), 72_000_000);
    assert.deepEqual(Object.values(videoReconciliationPolicy()).slice(0, 4), [3_600_000, 300_000, 50, 2]);
    process.env.VIDEO_RECONCILE_BATCH_LIMIT = '3';
    assert.equal(videoReconciliationPolicy().limit, 3);
    delete process.env.VIDEO_RECONCILE_BATCH_LIMIT;

    const user = await prisma.user.create({ data: { name: 'fixture', username: videoId, email: videoId + '@fixture.invalid', password_hash: 'fixture' } });
    await prisma.creditAccount.create({ data: { user_id: user.id, balance: 100, frozen_credits: 5 } });
    const originalTask = await prisma.videoTask.create({ data: { ...taskData, id: videoId, local_status: 'submitted',
      provider_task_id: 'provider-original', estimated_cost: 5, frozen_cost: 5, user_id: user.id,
      credit_freeze_snapshot: JSON.stringify([{ source_type: 'balance', amount: 5 }]) } });
    await prisma.$executeRawUnsafe("CREATE TRIGGER fixture_no_queue BEFORE INSERT ON VideoDeliveryJob BEGIN SELECT RAISE(ABORT, 'fixture outbox failure'); END");
    await finalizeVideoTaskStatus(originalTask.id, { cacheOnSuccess: false });
    assert.notEqual((await prisma.videoTask.findUniqueOrThrow({ where: { id: originalTask.id } })).local_status, 'succeeded');
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: originalTask.id, type: 'task_success_deduct' } }), 0);
    await prisma.$executeRawUnsafe('DROP TRIGGER fixture_no_queue');
    await finalizeVideoTaskStatus(originalTask.id, { cacheOnSuccess: false });
    const completedGeneration = await prisma.videoTask.findUniqueOrThrow({ where: { id: originalTask.id } });
    assert.equal(completedGeneration.local_status, 'succeeded');
    assert.equal(completedGeneration.delivery_status, 'pending');
    await finalizeVideoTaskStatus(originalTask.id, { cacheOnSuccess: false });
    assert.equal(await prisma.videoDeliveryJob.count({ where: { task_id: originalTask.id } }), 1);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: originalTask.id, type: 'task_success_deduct' } }), 1);
    statusResponse = 'running';
    await finalizeVideoTaskStatus(originalTask.id, { forceProviderRefresh: true, cacheOnSuccess: false });
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: originalTask.id } })).local_status, 'succeeded');
    statusResponse = 'succeeded';

    const interrupted = await queue.claimNextVideoDeliveryJob({ workerId: 'first-worker' });
    assert.equal(interrupted?.task_id, originalTask.id);
    await prisma.videoTask.update({ where: { id: originalTask.id }, data: { local_video_path: `/videos/${videoId}.mp4` } });
    await prisma.$disconnect();
    const replacement = await queue.claimNextVideoDeliveryJob({ workerId: 'restarted-worker', now: new Date(Date.now() + 660_000) });
    assert.equal(replacement?.id, interrupted?.id);
    assert.equal(replacement!.attempts, interrupted!.attempts + 1);
    const details = { publicVideoUrl: null, localOriginalPath: `/videos/${videoId}.mp4`, storageProvider: 'local-original',
      storageKey: null, fileSize: original.bytes, original, source: { provider_task_id: completedGeneration.provider_task_id,
        result_video_url: completedGeneration.result_video_url } };
    await assert.rejects(queue.completeVideoDeliveryJob(interrupted!, details), /VIDEO_SAVE_LEASE_LOST/);
    await queue.completeVideoDeliveryJob(replacement!, details);
    const ready = await prisma.videoTask.findUniqueOrThrow({ where: { id: videoId } });
    assert.ok(videoDeliveryStageForTask(ready).stableDownloadReady);
    assert.equal(await prisma.creditLedger.count({ where: { related_task_id: originalTask.id, type: 'task_success_deduct' } }), 1);

    const backlogId = randomUUID();
    const backlogVideo = `public/videos/${backlogId}.mp4`;
    mediaNames.add(backlogVideo);
    copyFileSync(originalName, backlogVideo);
    const backlog = await prisma.videoTask.create({ data: { ...taskData, id: backlogId, local_status: 'succeeded', delivery_status: 'running',
      local_video_path: `/videos/${backlogId}.mp4`, completed_at: old, updated_at: old } });
    const corruptId = randomUUID();
    const badVideoName = `public/videos/${corruptId}.mp4`;
    mediaNames.add(badVideoName);
    writeFileSync(badVideoName, 'not video data');
    const corrupt = await prisma.videoTask.create({ data: { ...taskData, id: corruptId, local_status: 'succeeded', delivery_status: 'running',
      local_video_path: '/' + badVideoName.replace('public/', ''), completed_at: old, updated_at: old } });
    const longTask = await prisma.videoTask.create({ data: { ...taskData, local_status: 'running', provider_task_id: 'provider-still-running',
      created_at: old, updated_at: old, execution_expires_after: 7200 } });
    const checksBefore = providerChecks;
    statusResponse = 'running';
    const batches = await Promise.all([reconcileVideoDeliveryBatch(now), reconcileVideoDeliveryBatch(now)]);
    assert.equal(batches.filter(Boolean).length, 1);
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: backlog.id } })).delivery_status, 'succeeded');
    assert.equal((await prisma.videoTask.findUniqueOrThrow({ where: { id: corrupt.id } })).delivery_status, 'failed');
    const stillGenerating = await prisma.videoTask.findUniqueOrThrow({ where: { id: longTask.id } });
    assert.equal(stillGenerating.local_status, 'running');
    assert.equal(stillGenerating.delivery_status, null);
    assert.equal(providerChecks, checksBefore);
    await assert.rejects(verifyDeliveryOriginal(originalName, { bytes: original.bytes, sha256: 'different' }), /回执字节不一致/);
    console.log('PASS atomic success, queue and single settlement; restarted lease; duplicate scan; real MP4 hash/decode; bad original; long generation protection');
  } finally {
    await prisma.$disconnect();
    mediaNames.forEach(filename => rmSync(filename, { force: true }));
    process.chdir(root);
    rmSync(fixture, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
