import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mock } from 'node:test';

const require = createRequire(import.meta.url);
Reflect.set(globalThis, 'AsyncLocalStorage', AsyncLocalStorage);

async function main() {
  const scratch = mkdtempSync(path.join(tmpdir(), 'sd2-recent-task-filters-'));
  const database = path.join(scratch, 'fixture.sqlite');
  process.env.DATABASE_URL = `file:${database}`;
  Object.assign(process.env, { NODE_ENV: 'test' });
  process.env.SESSION_SECRET = 'isolated-recent-task-filter-fixture-secret';
  const network = mock.method(globalThis, 'fetch', () => { throw new Error('Network disabled in this fixture'); });
  try {
    const schema = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff',
      '--from-empty', '--to-schema-datamodel', path.resolve('prisma/schema.prisma'), '--script'], { cwd: scratch });
    execFileSync('sqlite3', [database], { input: schema });
    const { prisma } = await import('../src/lib/prisma');
    try {
      const { createSession } = await import('../src/lib/auth/session');
      const { initializeCatalogRevisions } = await import('../src/lib/image-studio/catalog-revision');
      const { GET, POST } = await import('../src/app/api/video/list/route');
      const { NextRequest } = await import('next/server');
      const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
      const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');

      const user = (id: string) => prisma.user.create({ data: {
        id, name: id, username: id, email: `${id}@fixture.invalid`, password_hash: 'fixture',
        feishu_user_id: `synthetic-${id}`, feishu_tenant_key: 'synthetic-tenant',
      } });
      const viewer = await user('fixture-viewer');
      const other = await user('fixture-other');
      const otherProject = await prisma.project.create({ data: {
        name: 'Private project', type: 'personal', owner_user_id: other.id, created_by: other.id,
      } });
      const session = await createSession(viewer.id);
      await initializeCatalogRevisions(prisma);

      const asset = (id: string, owner = viewer.id, status = 'active') => prisma.asset.create({ data: {
        id, owner_id: owner, status, type: 'image', file_name: `${id}.png`,
        original_url: `/uploads/${id}.png`, mime_type: 'image/png', file_size: 16,
      } });
      await asset('fixture-a');
      await asset('fixture-b');
      await asset('fixture-c');
      await asset('fixture-hidden', viewer.id, 'hidden');
      await asset('fixture-foreign', other.id);
      const album = await prisma.referenceAlbum.create({ data: {
        name: 'Reference fixtures', album_type: 'personal', owner_user_id: viewer.id,
      } });
      const ref = (id: string, assetId: string | null) => ({ id, album_id: album.id, owner_user_id: viewer.id,
        asset_id: assetId, url: `/uploads/${id}.png` });
      await prisma.referenceImage.createMany({ data: [
        ref('ref-a1', 'fixture-a'), ref('ref-a2', 'fixture-a'),
        ref('ref-b', 'fixture-b'), ref('ref-c', 'fixture-c'), ref('ref-legacy', null),
      ] });
      const task = (id: string, index: number, references: string | null, prompt = 'Other') => ({
        id, created_at: new Date(1700000000000 + index * 1000),
        provider: 'seedance', model: 'fixture', generation_mode: 'text_to_video', prompt, local_status: 'succeeded',
        user_id: viewer.id, reference_image_ids: references,
      });
      const basePrompt = '  Exact Case, 标点！\n第二行  ';
      await prisma.videoTask.createMany({ data: [
        task('new-match', 1000, '["ref-a1","ref-b"]', basePrompt),
        task('old-match', 1, '["ref-b","ref-a2","ref-a1"]', basePrompt),
        task('missing', 1001, '["ref-a1"]', basePrompt.trim()),
        task('extra', 1002, '["ref-a1","ref-b","ref-c"]', basePrompt.replace('Case', 'case')),
        task('different', 1003, '["ref-a1","ref-c"]', basePrompt.replace('，', ',').replace('！','!')),
        task('unknown', 1004, '["ref-a1","ref-b","gone"]'),
        task('malformed', 1005, '{"id":"ref-a1"}'),
        task('legacy', 1006, '["ref-legacy"]'),
        { ...task('hidden', 1007, '["ref-a1","ref-b"]', basePrompt), retention_status: 'admin_hidden' },
        { ...task('private-project', 1008, '["ref-a1","ref-b"]', basePrompt), user_id: other.id, project_id: otherProject.id },
        { ...task('other-owner', 1009, '["ref-a1","ref-b"]', basePrompt), user_id: other.id },
        { ...task('protected', 1010, '["ref-a1","ref-b"]', basePrompt), source_metadata_json: '{"protected_module":null}' },
        ...Array.from({ length: 435 }, (_, i) => task(`filler-${i}`, i + 20, '["ref-c"]')),
      ] });
      await prisma.contentReaction.createMany({ data: [
        { user_id: viewer.id, content_key: 'video_task:new-match', liked: true, category: 'video' },
        { user_id: viewer.id, content_key: 'video_task:old-match', liked: true, category: 'video' },
        { user_id: viewer.id, content_key: 'video_task:hidden', liked: true, category: 'video' },
        { user_id: other.id, content_key: 'video_task:extra', liked: true, category: 'video' },
        { user_id: viewer.id, content_key: 'video_task:different', favorited: true, category: 'video' },
      ] });

      const list = async (filter?: object, page = 1, limit = 2, token: string | null = session) => {
        const headers = new Headers(token ? { cookie: `session=${token}` } : {});
        const request = new NextRequest(`https://site.fixture.invalid/api/video/list?page=${page}&limit=${limit}`, {
          headers, ...(filter ? { method: 'POST', body: JSON.stringify(filter) } : {}),
        });
        const response = await requestAsyncStorage.run({ headers, cookies: new RequestCookies(headers) }, () =>
          filter ? POST(request) : GET(request));
        const body = await response.json();
        return { status: response.status, ids: body.tasks?.map((item: { id: string }) => item.id), total: body.pagination?.total, error: body.error };
      };

      assert.equal((await list({ mode: 'liked' }, 1, 2, null)).status, 401);
      assert.deepEqual(await list(), { status: 200, ids: ['protected', 'legacy'], total: 444, error: undefined });
      assert.deepEqual(await list({ mode: 'liked' }, 2, 1), { status: 200, ids: ['old-match'], total: 2, error: undefined });
      assert.deepEqual((await list({ mode: 'liked' })).ids, ['new-match', 'old-match']);
      assert.deepEqual(await list({ mode: 'references', keys: ['asset:fixture-b', 'asset:fixture-a'] }, 2, 1),
        { status: 200, ids: ['old-match'], total: 2, error: undefined });
      assert.deepEqual((await list({ mode: 'references', keys: ['asset:fixture-a', 'asset:fixture-b'] })).ids, ['new-match', 'old-match']);
      assert.deepEqual((await list({ mode: 'references', keys: ['reference_image:ref-legacy'] })).ids, ['legacy']);
      assert.equal((await list({ mode: 'references', keys: ['asset:fixture-foreign'] })).status, 403);
      assert.equal((await list({ mode: 'references', keys: ['asset:fixture-hidden'] })).status, 403);
      assert.deepEqual((await list({ mode: 'prompt', prompt: basePrompt })).ids, ['new-match', 'old-match']);
      for (const prompt of ['Exact Case', basePrompt.replace('Case', 'CASE'), basePrompt.slice(1), basePrompt.replace('！', '。')]) {
        assert.deepEqual((await list({ mode: 'prompt', prompt })).ids, []);
      }
      assert.deepEqual((await list({ mode: 'prompt', prompt: basePrompt.trim() })).ids, ['missing']);
      assert.equal((await list({ mode: 'references', keys: [] })).status, 400);
      assert.equal(network.mock.callCount(), 0);
      console.log('Recent task filters passed: signed session, ACL, own references, identity sets, 400+ row paging, exact prompt, default order, and empty results.');
    } finally {
      await prisma.$disconnect();
    }
  } finally {
    network.mock.restore();
    rmSync(scratch, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
