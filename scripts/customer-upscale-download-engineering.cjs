const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { createHash, randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;

const root = process.cwd();
const fixture = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'sd2-upscale-download-'));
const database = path.join(fixture, 'fixture.db');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: `file:${database}`, SESSION_SECRET: randomBytes(48).toString('hex') });

const load = Module._load;
Module._load = function (id, ...args) {
  return id === 'server-only' ? {} : load.call(this, id, ...args);
};

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const input = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : [];
const syntheticBytes = Buffer.from('local download transport fixture');
const cases = [...input, { receiptId: 'legacy-receipt', sourceId: 'legacy-source', orderId: 'legacy-upscale', legacy: true }];
let storageFixture;

async function main() {
  const schema = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
    '--from-empty', '--to-schema-datamodel', path.join(root, 'prisma/schema.prisma'), '--script'], { cwd: fixture });
  execFileSync('python3', ['-c', 'import sqlite3,sys; sqlite3.connect(sys.argv[1]).executescript(sys.stdin.read())', database], { input: schema });

  process.chdir(fixture);
  fs.mkdirSync('public/videos', { recursive: true, mode: 0o700 });
  if (process.env.CUSTOMER_API_TEST_STORAGE_ROOT) {
    const storageRoot = fs.realpathSync(process.env.CUSTOMER_API_TEST_STORAGE_ROOT);
    assert(storageRoot.startsWith('/data/video-api-debugger/'), 'Use an isolated Linux data mount for the test');
    storageFixture = fs.mkdtempSync(path.join(storageRoot, 'sd2-upscale-download-'));
    fs.symlinkSync(storageFixture, 'storage');
  } else {
    fs.mkdirSync('storage', { mode: 0o700 });
  }
  const { prisma } = require('../src/lib/prisma');
  const { GET, HEAD } = require('../src/app/api/v1/video/download/[id]/route');
  const { createSession } = require('../src/lib/auth/session');
  const { newApiKey } = require('../src/lib/customer-api/auth');
  const { recordUpscaleCreatorDownload } = require('../src/lib/video/upscale-download-grants');
  const { uploadFileVersion } = require('../src/lib/assets/verified-upload');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');

  try {
    const createAccount = (id, role = 'user', account_type = 'internal') => prisma.user.create({ data: {
      id, name: id, username: id, email: `${id}@fixture.invalid`, password_hash: 'isolation-fixture', role, account_type,
    } });
    const originalOwner = await createAccount('original-owner', 'user', 'external');
    const upscaleOwner = await createAccount('upscale-owner', 'admin');
    const other = await createAccount('other-admin', 'admin');
    const outsider = await createAccount('outsider-with-key', 'user', 'external');
    const [originalSession, upscaleSession, otherSession] = await Promise.all(
      [originalOwner, upscaleOwner, other].map(user => createSession(user.id)),
    );
    const createCustomer = async owner => {
      const project = await prisma.project.create({ data: { name: 'Fixture', type: 'personal',
        visibility: 'private', owner_user_id: owner.id, created_by: owner.id } });
      const card = await prisma.videoCard.create({ data: { project_id: project.id, title: 'Fixture',
        created_by: owner.id, owner_user_id: owner.id } });
      return prisma.apiCustomer.create({ data: { name: 'Fixture', user_id: owner.id,
        project_id: project.id, video_card_id: card.id, timezone: 'UTC' } });
    };
    const issueKey = async (customer, scopes) => {
      const { token, digest: keyDigest, prefix } = newApiKey();
      await prisma.apiKey.create({ data: { customer_id: customer.id, name: 'Fixture', agent_id: 'fixture',
        digest: keyDigest, prefix, expires_at: new Date(Date.now() + 60_000 * 15),
        scopes_json: JSON.stringify(scopes), models_json: '[]', requests_per_minute: 60 } });
      return token;
    };
    const customer = await createCustomer(originalOwner);
    const creatorKey = await issueKey(customer, ['content:read']);
    const noContentKey = await issueKey(customer, ['video:read']);
    const otherKey = await issueKey(await createCustomer(outsider), ['content:read']);
    const credential = await prisma.apiProviderCredential.create({ data: { digest: 'fixture', configuration_json: '{}' } });

    const originalBytes = Buffer.from('private original fixture, distinct from upscale');
    const originalHash = digest(originalBytes);
    const originalKey = `videos/${digest(originalOwner.id)}/${originalHash}.mp4`;
    const originalFile = path.join(fixture, 'storage', 'verified-uploads', 'api-clients', originalKey);
    fs.mkdirSync(path.dirname(originalFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(originalFile, originalBytes, { mode: 0o600 });
    const version = await uploadFileVersion(originalFile);

    async function call(id, session, { method = 'GET', variant, range, key } = {}) {
      const url = new URL(`/api/v1/video/download/${encodeURIComponent(id)}`, 'https://site.fixture.invalid');
      if (variant !== undefined) url.searchParams.set('variant', variant);
      const headers = new Headers(session ? { cookie: `session=${session}` } : {});
      if (key) headers.set('Authorization', `Bearer ${key}`);
      if (range) headers.set('Range', range);
      const request = new Request(url, { method, headers });
      return requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) }, () =>
        (method === 'HEAD' ? HEAD : GET)(request, { params: { id } }));
    }

    async function assertError(id, session, status, code, options) {
      const response = await call(id, session, options);
      assert.equal(response.status, status);
      assert.equal((await response.json()).error.code, code);
      assert.equal(response.headers.get('content-disposition'), null);
    }

    for (const sample of cases) {
      const staged = sample.sourceFile ? fs.readFileSync(sample.sourceFile) : syntheticBytes;
      const expected = sample.expectedFile ? fs.readFileSync(sample.expectedFile) : syntheticBytes;
      const dst = `public/videos/${sample.orderId}.mp4`;
      fs.writeFileSync(dst, staged, { mode: 0o600 });
      await prisma.videoTask.create({ data: { id: sample.sourceId, source_type: 'customer_api',
        provider: 'seedance', model: 'seedance-2.0', generation_mode: 'text_to_video', prompt: 'Fixture',
        user_id: originalOwner.id, project_id: customer.project_id, local_status: 'succeeded', local_video_path: `api-private://${originalKey}` } });
      await prisma.apiRequest.create({ data: { id: sample.receiptId, customer_id: customer.id, request_id: sample.sourceId,
        fingerprint: 'fixture', agent_id: 'fixture', key_id: 'fixture', task_id: sample.sourceId, quote_id: 'fixture',
        reserved_points: 1, day_key: 'fixture', month_key: 'fixture', timezone: 'UTC', credential_id: credential.id,
        output_reserved_bytes: originalBytes.length, output_bytes: originalBytes.length,
        output_sha256: originalHash, output_version: version } });
      await prisma.videoTask.create({ data: { id: sample.orderId, provider: 'volcengine_mediakit', model: 'enhance-video',
        generation_mode: 'enhance_video', prompt: 'Fixture', user_id: upscaleOwner.id,
        owner_user_id: upscaleOwner.id, project_id: customer.project_id, local_status: 'succeeded',
        local_video_path: `/videos/${sample.orderId}.mp4`, derived_from_task_id: sample.legacy ? null : sample.sourceId,
        source_metadata_json: JSON.stringify({ source_task_id: sample.sourceId }) } });

      await assertError(sample.orderId, originalSession, 404, 'TASK_NOT_FOUND');
      await assertError(sample.receiptId, originalSession, 404, 'UPSCALE_NOT_FOUND');
      const grant = await prisma.$transaction(tx => recordUpscaleCreatorDownload(tx, sample.orderId));
      assert.deepEqual(grant, { orderId: sample.orderId, sourceTaskId: sample.sourceId, creatorUserId: originalOwner.id });
      assert.deepEqual(await prisma.$transaction(tx => recordUpscaleCreatorDownload(tx, sample.orderId)), grant);

      for (const id of [sample.receiptId, sample.sourceId, sample.orderId]) {
        for (const [session, options] of [[upscaleSession, {}], [originalSession, {}], [null, { key: creatorKey }]]) {
          const response = await call(id, session, options);
          assert.equal(response.status, 200, `${sample.orderId}: ${id}`);
          assert.equal(response.headers.get('content-length'), String(expected.length));
          assert.match(response.headers.get('content-disposition'), /filename\*=UTF-8''.+_%E8%B6%85%E5%88%86\.mp4/);
          assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(expected));
        }
        await assertError(id, otherSession, 404, 'TASK_NOT_FOUND');
        await assertError(id, null, 404, 'TASK_NOT_FOUND', { key: otherKey });
      }
      await prisma.videoTask.update({ where: { id: sample.sourceId }, data: { retention_status: 'admin_hidden' } });
      await assertError(sample.orderId, originalSession, 404, 'TASK_NOT_FOUND');
      await assertError(sample.orderId, null, 404, 'TASK_NOT_FOUND', { key: creatorKey });
      assert.equal((await call(sample.orderId, upscaleSession, { method: 'HEAD' })).status, 200);
      await prisma.videoTask.update({ where: { id: sample.sourceId }, data: { retention_status: 'active' } });
      console.log(`${sample.orderId} bytes=${expected.length} sha256=${digest(expected)} owner+creator+content-read verified`);
    }

    await assertError('legacy-receipt', null, 401, 'LOGIN_REQUIRED');
    await assertError('legacy-upscale', null, 403, 'SCOPE_DENIED', { key: noContentKey });
    await assertError('legacy-upscale', originalSession, 401, 'INVALID_KEY', { key: 'wrong-key' });
    await assertError('legacy-upscale', upscaleSession, 404, 'TASK_NOT_FOUND', { variant: 'original' });
    await assertError('legacy-source', upscaleSession, 404, 'TASK_NOT_FOUND', { variant: 'original' });
    await assertError('legacy-source', upscaleSession, 400, 'INVALID_DOWNLOAD_REQUEST', { variant: 'other' });

    await prisma.videoTask.create({ data: { id: 'web-only-original', source_type: 'web',
      user_id: originalOwner.id, project_id: customer.project_id, provider: 'seedance',
      model: 'seedance-2.0', generation_mode: 'text_to_video', prompt: 'Fixture',
      local_status: 'succeeded', local_video_path: '/videos/legacy-upscale.mp4' } });
    await assertError('web-only-original', null, 404, 'TASK_NOT_FOUND', { variant: 'original', key: creatorKey });
    const apiOriginal = await call('legacy-source', null, { variant: 'original', key: creatorKey });
    assert.equal(apiOriginal.status, 200);
    assert.equal(digest(Buffer.from(await apiOriginal.arrayBuffer())), originalHash);
    const original = await call('legacy-receipt', originalSession, { variant: 'original' });
    assert.equal(original.status, 200);
    assert.equal(digest(Buffer.from(await original.arrayBuffer())), originalHash);
    const partial = await call('legacy-source', upscaleSession, { range: 'bytes=0-3' });
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), `bytes 0-3/${syntheticBytes.length}`);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), syntheticBytes.subarray(0, 4));
    const head = await call('legacy-upscale', upscaleSession, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(syntheticBytes.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);

    await prisma.videoTask.update({ where: { id: 'legacy-upscale' }, data: { local_status: 'running' } });
    await assertError('legacy-receipt', upscaleSession, 409, 'CONTENT_NOT_READY');
    await prisma.videoTask.update({ where: { id: 'legacy-upscale' }, data: { local_status: 'succeeded', local_video_path: null } });
    await assertError('legacy-upscale', upscaleSession, 409, 'CONTENT_UNAVAILABLE');
    await prisma.videoTask.update({ where: { id: 'legacy-upscale' }, data: { retention_status: 'admin_hidden' } });
    await assertError('legacy-upscale', upscaleSession, 404, 'TASK_NOT_FOUND');
    console.log('Owned original, denial, legacy relationship, HEAD, Range and unavailable cases passed.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  process.chdir(root);
  fs.rmSync(fixture, { recursive: true, force: true });
  if (storageFixture) fs.rmSync(storageFixture, { recursive: true, force: true });
});
