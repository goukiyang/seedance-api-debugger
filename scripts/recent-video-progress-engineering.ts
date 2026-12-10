import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { NextRequest } from 'next/server';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { keepSubmissionPlaceholder, mergeDefinedVideoFields, recentVideoStage, recordRecentVideoRead } from '../src/components/generate/recent-video-progress';

function verifyPresentation() {
  const submitted = { local_status: 'submitted', id: 'first-task' };
  assert.equal(recentVideoStage(submitted).step, 0);
  assert.equal(recentVideoStage({ ...submitted, provider_task_id: 'receipt' }).label, '生成排队');
  assert.equal(recentVideoStage({ ...submitted, local_status: 'running' }).step, 1);
  assert.equal(recentVideoStage({ ...submitted, local_status: 'submission_unknown' }).activity, 'waiting');
  assert.equal(recentVideoStage({ ...submitted, local_status: 'cancelled' }).activity, 'failed');
  assert.equal(keepSubmissionPlaceholder(true, undefined, [submitted]), true);
  assert.equal(keepSubmissionPlaceholder(true, 'first-task', [submitted]), false);

  const reads = new Map<string, number>();
  assert.equal(recordRecentVideoRead(reads, 'first-task', 3), true);
  assert.equal(recordRecentVideoRead(reads, 'first-task', 1), false);
  assert.equal(recordRecentVideoRead(reads, 'second-task', 1), true);
  const ready = { play_url: '/play', download_url: '/download', stable_download_ready: true, local_status: 'succeeded' };
  assert.equal(recentVideoStage(ready).step, 3);
  assert.equal(mergeDefinedVideoFields(ready, { play_url: undefined }).play_url, '/play');
  const revoked = mergeDefinedVideoFields({ ...ready, play_url: ready.play_url as string | null }, {
    play_url: null, stable_download_ready: false,
  });
  assert.equal(revoked.play_url, null);
  assert.equal(recentVideoStage(revoked).step, 2);

  require.extensions['.css'] = module => { module.exports = {}; };
  Object.assign(globalThis, { React });
  const { RecentVideoProgress } = require('../src/components/generate/RecentVideoProgress');
  const readyMarkup = renderToStaticMarkup(React.createElement(RecentVideoProgress, {
    stage: recentVideoStage(ready), playUrl: ready.play_url, downloadUrl: ready.download_url,
  }));
  assert.match(readyMarkup, /aria-current="step">可取件/);
  assert.match(readyMarkup, /href="\/download"/);
  assert.doesNotMatch(readyMarkup, /<video/);
  const waitingMarkup = renderToStaticMarkup(React.createElement(RecentVideoProgress, {
    stage: recentVideoStage(submitted), action: React.createElement('button', { type: 'button' }, '查询原请求'),
  }));
  assert.match(waitingMarkup, /aria-current="step">提交/);
  assert.match(waitingMarkup, /查询原请求/);
  assert.doesNotMatch(waitingMarkup, /href="\/download"/);
}

async function verifyRoutes() {
  const root = process.cwd();
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(tmpdir()), 'sd2-recent-progress-'));
  const database = path.join(scratch, 'fixture.db');
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: 'file:' + database,
    SESSION_SECRET: randomBytes(48).toString('hex'),
    SITE_PUBLIC_BASE_URL: 'https://site.fixture.invalid',
  });
  Object.assign(globalThis, { AsyncLocalStorage });
  const nodeModule = require('node:module');
  const load = nodeModule._load;
  nodeModule._load = (name: string, ...args: unknown[]) => name === 'server-only' ? {} : load.call(nodeModule, name, ...args);
  const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', path.join(root, 'prisma/schema.prisma'), '--script'], { cwd: scratch });
  execFileSync('python3', ['-c', 'import sqlite3, sys; sqlite3.connect(sys.argv[1]).executescript(sys.stdin.read())', database], { input: sql });
  const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
  Object.assign(globalThis, { prisma: db });
  const queries: string[] = [];
  db.$on('query', event => queries.push(event.query));
  try {
    fs.mkdirSync(path.join(scratch, 'storage'), { mode: 0o700 });
    process.chdir(scratch);
    const { createSession } = require('../src/lib/auth/session');
    const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
    const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
    const list = require('../src/app/api/video/list/route').GET;
    const status = require('../src/app/api/video/status/[id]/route').GET;
    const play = require('../src/app/api/video/play/[id]/route').GET;
    const download = require('../src/app/api/video/download/[id]/route').GET;
    const versions = require('../src/app/api/tasks/[id]/versions/route').GET;
    const { apiMediaRoot } = require('../src/lib/customer-api/private-media');
    const { digest } = require('../src/lib/customer-api/auth');
    const { uploadFileVersion } = require('../src/lib/assets/verified-upload');
    const [owner, colleague, admin] = await Promise.all(['owner', 'colleague', 'admin'].map(name =>
      db.user.create({ data: { name, username: name, email: name + '@fixture.invalid',
        password_hash: 'fixture', role: name === 'admin' ? 'admin' : 'user', account_type: 'internal',
        status: 'active', feishu_open_id: 'fixture-' + name, feishu_tenant_key: 'fixture' } })));
    const project = await db.project.create({ data: {
      name: 'Shared project', type: 'team', visibility: 'private', owner_user_id: owner.id, created_by: owner.id,
    } });
    await db.projectMember.create({ data: { project_id: project.id, user_id: colleague.id } });
    const card = await db.videoCard.create({ data: { project_id: project.id, title: 'Video',
      owner_user_id: owner.id, created_by: owner.id } });
    const customer = await db.apiCustomer.create({ data: { name: 'Owner API', user_id: owner.id,
      project_id: project.id, video_card_id: card.id, timezone: 'Asia/Shanghai' } });
    const credential = await db.apiProviderCredential.create({ data: { digest: 'fixture', configuration_json: '{}' } });
    const baseTask = { provider: 'seedance', model: 'fixture', generation_mode: 'all_in_one_reference',
      prompt: 'Fixture', user_id: owner.id, owner_user_id: owner.id, project_id: project.id, video_card_id: card.id };
    const original = await db.videoTask.create({ data: { ...baseTask, id: 'private-fixture', source_type: 'customer_api',
      local_status: 'succeeded', delivery_status: 'pending' } });
    await db.videoTask.create({ data: { ...baseTask, id: 'public-fixture', local_status: 'succeeded',
      public_video_url: 'https://media.fixture.invalid/public.mp4' } });
    const request = await db.apiRequest.create({ data: { customer_id: customer.id, request_id: 'original-request',
      fingerprint: 'fixture', agent_id: 'fixture', key_id: 'fixture', task_id: original.id,
      quote_id: 'fixture', reserved_points: 20, day_key: '2026-12-10', month_key: '2026-12',
      timezone: 'Asia/Shanghai', credential_id: credential.id, output_reserved_bytes: BigInt(100_000) } });
    const authCookies = new Map(await Promise.all([owner, colleague, admin].map(async user =>
      [user.id, 'session=' + await createSession(user.id)] as const)));
    const read = async (handler: (req: NextRequest, context: { params: { id: string } }) => Promise<Response>,
      url: string, user = owner) => {
      const headers = new Headers({ cookie: authCookies.get(user.id)! });
      const req = new NextRequest('https://site.fixture.invalid' + url, { headers });
      return requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) },
        () => handler(req, { params: { id: original.id } })) as Promise<Response>;
    };
    const listUrl = '/api/video/list?view=generation-progress&project_id=' + project.id;
    const statusUrl = '/api/video/status/' + original.id;
    const versionsUrl = '/api/tasks/' + original.id + '/versions';
    const entry = async (user = owner, url = listUrl) => {
      const response = await read(list, url, user);
      const payload = await response.json();
      assert.equal(response.status, 200, JSON.stringify(payload));
      return payload.tasks.find((task: { id: string }) => task.id === original.id);
    };
    assert.equal(recentVideoStage(await entry()).label, '转存排队');
    await db.videoTask.update({ where: { id: original.id }, data: { delivery_status: 'running' } });
    assert.equal(recentVideoStage(await entry()).label, '正在保存原片');

    const file = path.join(scratch, 'original.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=64x64:d=1', '-pix_fmt', 'yuv420p', file]);
    const bytes = fs.readFileSync(file);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const key = `videos/${digest(owner.id)}/${hash}.mp4`;
    const originalPath = path.join(await apiMediaRoot(), key);
    fs.mkdirSync(path.dirname(originalPath), { mode: 0o700, recursive: true });
    fs.writeFileSync(originalPath, bytes, { mode: 0o600 });
    await db.$transaction([
      db.apiRequest.update({ where: { id: request.id }, data: { output_bytes: BigInt(bytes.length),
        output_sha256: hash, output_version: await uploadFileVersion(originalPath) } }),
      db.videoTask.update({ where: { id: original.id }, data: { delivery_status: 'succeeded', local_video_path: 'api-private://' + key } }),
    ]);
    queries.length = 0;
    const ready = await entry();
    assert.equal(queries.filter(query => query.includes('`ApiRequest`')).length, 1);
    assert.equal(queries.filter(query => query.includes('`VideoTask`')).length, 2);
    assert.equal(recentVideoStage(ready).label, '视频已就绪');
    assert.equal(ready.local_video_path, null);
    assert.equal((await entry(admin)).play_url, ready.play_url);
    assert.equal(await entry(colleague), undefined);
    for (const [handler, url] of [[play, ready.play_url], [download, ready.download_url]] as const) {
      const response = await read(handler, url);
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      assert.equal((await read(handler, url, colleague)).status, 404);
    }
    const getStatus = async () => (await read(status, statusUrl)).json();
    const getVersion = async () => (await (await read(versions, versionsUrl)).json()).items
      .find((item: { id: string }) => item.id === original.id);
    assert.equal((await getStatus()).download_url, ready.download_url);
    assert.equal((await getVersion()).stable_download_ready, true);
    const publicRow = (await (await read(list, listUrl, colleague)).json()).tasks
      .find((task: { id: string }) => task.id === 'public-fixture');
    assert.equal(recentVideoStage(publicRow).step, 3);
    const legacy = await entry(owner, '/api/video/list');
    assert.equal(legacy.local_video_path, 'api-private://' + key);
    assert.equal(legacy.delivery_retryable, undefined);
    fs.unlinkSync(originalPath);
    assert.equal((await entry()).play_url, null);
    assert.equal((await getStatus()).download_url, null);
    assert.equal((await getVersion()).stable_download_ready, false);
    assert.equal(await db.videoTask.count(), 2);
    assert.equal(await db.apiRequest.count(), 1);
    assert.equal(await db.creditLedger.count(), 0);
  } finally {
    await db.$disconnect();
    process.chdir(root);
    nodeModule._load = load;
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

verifyPresentation();
verifyRoutes().then(() => console.log('PASS: original-task card, ordered reads, list/status/version agreement, permissions, real bytes, and file removal'))
  .catch(error => { console.error(error); process.exitCode = 1; });
