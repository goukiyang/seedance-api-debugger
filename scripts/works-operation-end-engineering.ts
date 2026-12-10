import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { SessionUser } from '../src/lib/auth/session';
import type { WorkLifecycleMutation } from '../src/lib/works/types';
import { endWorkOperation as endFromClient, pendingWorkOperations, queryWorkOperation } from '../src/lib/works/client';

async function main() {
  const dir = mkdtempSync(path.join(tmpdir(), 'works-ended-receipt-'));
  const databaseUrl = 'file:' + path.join(dir, 'synthetic.db');
  const require = createRequire(import.meta.url);
  process.env.DATABASE_URL = databaseUrl;
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate',
    '--schema', path.resolve('prisma/schema.prisma')], { cwd: dir, env: { NODE_ENV: 'test', DATABASE_URL: databaseUrl } });

  const { prisma } = await import('../src/lib/prisma');
  const { endWorkOperation, readWorkOperation, runWorkOperation } = await import('../src/lib/works/operations');
  const { mutateWorkLifecycle } = await import('../src/lib/works/lifecycle');
  const { mutateProjectWorkAudience } = await import('../src/lib/works/project-audience');
  const code = (expected: string) => (error: unknown) => (error as { code?: string }).code === expected;
  const actor = (id: string) => ({ id } as SessionUser);
  const owner = actor('owner'), other = actor('other');
  const target = 'original-work', second = 'other-work';
  const original = { requestId: randomUUID(), key: 'work:' + target };
  const end = (requestId: string, workId = target) => endWorkOperation(owner, requestId, { viewerId: owner.id, workId });
  const withdraw = (requestId: string, workId = target) => mutateWorkLifecycle(owner, workId, {
    action: 'withdraw', viewerId: owner.id, requestId, expectedRevision: 1, expectedMediaVersion: 'media-' + workId,
  } satisfies WorkLifecycleMutation);
  const current = (workId: string) => prisma.work.findUniqueOrThrow({ where: { id: workId } });

  try {
    assert.equal(await prisma.workOperation.count(), 0);
    for (const person of [owner, other]) {
      await prisma.user.create({ data: { id: person.id, name: person.id, username: person.id,
        email: person.id + '@example.invalid', password_hash: 'synthetic' } });
    }
    for (const workId of [target, second, 'race-work']) {
      const asset = await prisma.asset.create({ data: { owner_id: owner.id, type: 'image', original_url: '/fixture.png',
        file_name: 'fixture.png', mime_type: 'image/png', file_size: 1 } });
      await prisma.work.create({ data: { id: workId, source_kind: 'upload_asset', source_id: asset.id,
        author_id: owner.id, medium: 'image', title: workId, completed_at: new Date(), current_version_id: 'media-' + workId } });
    }

    assert.equal((await readWorkOperation(owner, original.requestId)).state, 'unknown');
    const [ended, repeatedEnd] = await Promise.all([end(original.requestId), end(original.requestId)]);
    assert.equal(ended.state, 'ended');
    assert.deepEqual(ended, repeatedEnd);
    assert.deepEqual(await readWorkOperation(owner, original.requestId), ended);
    await assert.rejects(withdraw(original.requestId), code('WORK_OPERATION_ENDED'));
    await assert.rejects(withdraw(original.requestId, second), code('WORK_OPERATION_ENDED'));
    await assert.rejects(runWorkOperation(owner, { viewerId: owner.id, requestId: original.requestId, intent: ['different-work-action'] },
      async () => { assert.fail('A changed intent cannot bypass the sealed request'); }), code('WORK_OPERATION_ENDED'));
    await assert.rejects(mutateProjectWorkAudience(owner, {
      requestId: original.requestId, projectId: 'arbitrary-project', audience: 'private', expectedUpdatedAt: new Date().toISOString(),
    }), code('WORK_OPERATION_ENDED'));
    await assert.rejects(end(original.requestId, second), code('WORK_OPERATION_CONFLICT'));
    assert.equal((await readWorkOperation(other, original.requestId)).state, 'unknown');
    await assert.rejects(endWorkOperation(other, randomUUID(), { viewerId: other.id, workId: target }), code('WORK_OPERATION_TARGET_UNAVAILABLE'));
    assert.equal((await current(target)).revision, 1);

    const next = randomUUID();
    const saved = await withdraw(next);
    assert.deepEqual(await withdraw(next), saved);
    assert.deepEqual(await end(next), saved);
    assert.equal((await current(target)).revision, 2);
    assert.equal((await readWorkOperation(owner, original.requestId)).state, 'ended');

    const racing = randomUUID();
    const raceWork = 'race-work';
    const [decision, mutation] = await Promise.allSettled([end(racing, raceWork), withdraw(racing, raceWork)]);
    assert.equal(decision.status, 'fulfilled');
    const outcome = await readWorkOperation(owner, racing);
    assert.deepEqual(decision.value, outcome);
    if (outcome.state === 'ended') {
      assert.equal(mutation.status, 'rejected');
      assert.ok(code('WORK_OPERATION_ENDED')(mutation.reason));
      assert.equal((await current(raceWork)).revision, 1);
    } else {
      assert.equal(mutation.status, 'fulfilled');
      assert.deepEqual(mutation.value, outcome);
      assert.equal((await current(raceWork)).revision, 2);
    }
    assert.equal(await prisma.workOperation.count(), 3);

    const clientPending = { requestId: randomUUID(), key: 'work:' + second };
    const storage = new Map([[ 'sd2:works:operations:v1:' + owner.id, JSON.stringify([clientPending]) ]]);
    const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const originalFetch = globalThis.fetch;
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    } });
    let submits = 0;
    globalThis.fetch = async (url, init) => {
      assert.equal(url, '/api/works/operations/' + clientPending.requestId);
      if (init?.method === 'POST') {
        submits++;
        await endWorkOperation(owner, clientPending.requestId, JSON.parse(String(init.body)));
        throw new TypeError('Synthetic lost response');
      }
      return Response.json({ viewerId: owner.id, operation: await readWorkOperation(owner, clientPending.requestId) });
    };
    try {
      await assert.rejects(endFromClient(owner.id, clientPending), /Synthetic lost response/);
      assert.deepEqual(pendingWorkOperations(owner.id), [clientPending]);
      await assert.rejects(queryWorkOperation(owner.id, clientPending), code('WORK_OPERATION_ENDED'));
      assert.deepEqual(pendingWorkOperations(owner.id), []);
      assert.equal(submits, 1);
      assert.equal((await current(second)).revision, 1);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
    console.log('PASS: duplicate commit, concurrent end, commit/end race, late writes, changed intent, project writer, account isolation, fresh operation, and lost response recovery');
  } finally {
    await prisma.$disconnect();
    rmSync(dir, { recursive: true, force: true });
  }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
