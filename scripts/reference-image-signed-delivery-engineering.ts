import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';

async function main() {
  const root = process.cwd();
  await fs.mkdir('.role-tests', { recursive: true });
  const directory = await fs.realpath(await fs.mkdtemp(path.join(root, '.role-tests/reference-image-signed-')));
  const policyRoot = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'reference-image-policy-')));
  await fs.writeFile(path.join(directory, 'fixture.db'), '');
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: `file:${directory}/fixture.db`,
    SITE_PUBLIC_BASE_URL: 'https://delivery.fixture.invalid', SESSION_SECRET: randomBytes(48).toString('hex'), SEEDANCE_API_KEY: 'fixture-only' });
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], { stdio: 'pipe' });
  const { prisma } = await import('../src/lib/prisma');
  const images = await import('../src/lib/provider/reference-image-delivery.server');
  const transport = await import('../src/lib/provider/reference-image-transport');
  const ark = await import('../src/lib/provider/volcengine-ip');
  const retry = await import('../src/lib/generation-retry/video');
  const route = await import('../src/app/api/provider/reference-media/route');
  const realFetch = globalThis.fetch;
  const logs: string[] = [], originalLog = console.log;
  globalThis.fetch = async () => { throw new Error('Real network is prohibited'); };
  console.log = (...args) => { logs.push(args.map(value => typeof value === 'string' ? value : JSON.stringify(value)).join(' ')); };
  process.chdir(directory);
  const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const id = randomUUID();
  const user = await prisma.user.create({ data: { id, name: 'Fixture', username: id, email: id + '@fixture.invalid', password_hash: 'fixture-only', role: 'user', account_type: 'internal' } });
  const origin = { kind: 'video-template', id: 'fixture-guide', ownerId: id };
  const policy = { schema: 'private-prompt-policy.v1', revision: 'fixture', state: 'compatible-read', minimumReader: 1,
    identities: [{ userId: id, tenant: 'fixture', subject: 'fixture' }], origins: [origin], authorKinds: [], destinations: [], consumers: ['fixture'],
    keys: Object.fromEntries(['body', 'index', 'backup'].map(domain => [domain, { active: domain, files: { [domain]: path.join(policyRoot, domain + '.key') } }])) };
  await fs.writeFile(path.join(policyRoot, 'policy.json'), JSON.stringify(policy), { mode: 0o600 });
  Object.assign(process.env, { PRIVATE_PROMPTS_FIXTURE_ROOT: policyRoot, PRIVATE_PROMPTS_POLICY_FILE: path.join(policyRoot, 'policy.json') });
  const checks: string[] = [];
  try {
    await fs.mkdir('public/uploads/assets', { recursive: true });
    const firstBytes = await sharp({ create: { width: 600, height: 400, channels: 3, background: 'red' } }).png().toBuffer();
    const guideBytes = await sharp({ create: { width: 600, height: 400, channels: 3, background: 'blue' } }).png().toBuffer();
    const url = process.env.SITE_PUBLIC_BASE_URL + '/uploads/assets/original.png';
    await fs.writeFile('public/uploads/assets/original.png', firstBytes);
    const asset = await prisma.asset.create({ data: { owner_id: id, type: 'image', original_url: url, file_name: 'original.png',
      mime_type: 'image/png', file_size: firstBytes.length, hash: hash(firstBytes), width: 600, height: 400 } });
    const task = async (provider = 'volcengine_ark') => {
      return prisma.videoTask.create({ data: { user_id: id, owner_user_id: id, provider,
        model: 'doubao-seedance-2-0-pro-260215', generation_mode: 'all_in_one_reference', prompt: 'fixture', local_status: 'submitted' } });
    };
    const base = { model: 'doubao-seedance-2-0-pro-260215', prompt: 'fixture', duration: 5 as const, resolution: '480p' as const, ratio: '16:9' as const };
    let posts = 0;
    for (const mode of ['all_in_one_reference', 'first_last_frame', 'smart_multi_frame'] as const) {
      const input = { ...base, generation_mode: mode, reference_image_urls: [url], first_frame_url: url, last_frame_url: url, frame_image_urls: [url, url] };
      const patch = await ark.volcengineIpLocalReferenceTransport(input, [{ url, asset }]);
      const t = await task();
      const staged = await images.stageReferenceImageDelivery(t, { ...input, ...patch });
      assert.ok(staged.delivery); assert.equal(JSON.stringify(staged).includes(firstBytes.toString('base64')), false);
      const delivered = await images.prepareReferenceImageDelivery(t, staged.input, staged.delivery);
      const unverified = await images.prepareReferenceImageDelivery(t, staged.input, staged.delivery, 'https://custom.fixture.invalid/api/v3');
      assert.ok(JSON.stringify(unverified).includes('base64,'));
      let sent: any;
      const received = await ark.createVolcengineIpVideoTask({ ...staged.input, ...delivered }, { apiKey: 'fixture-only', model: base.model, baseUrl: 'https://ark.fixture.invalid/api/v3', fetchImpl: async (_url, init) => {
        posts++; sent = JSON.parse(String(init?.body));
        const url = sent.content.find((item: any) => item.type === 'image_url').image_url.url;
        return Response.json({ id: 'fixture-provider-task', echo: { url, ticket: new URL(url).searchParams.get('ticket') } });
      } });
      assert.equal(JSON.stringify(sent).includes('base64,'), false);
      const urls = sent.content.filter((item: any) => item.type === 'image_url').map((item: any) => item.image_url.url) as string[];
      assert.equal(new Set(urls).size, urls.length, 'Each occurrence receives its own ticket');
      for (const signed of urls) {
        assert.ok(signed.startsWith(process.env.SITE_PUBLIC_BASE_URL + '/api/provider/reference-media?ticket=i1.'));
        for (const hidden of [id, t.id, asset.id, 'original.png']) assert.equal(signed.includes(hidden), false);
        const ticket = new URL(signed).searchParams.get('ticket')!;
        assert.equal(JSON.stringify(received).includes(ticket), false);
        assert.equal(logs.join('\n').includes(ticket), false);
        const expires = Number(ticket.split('.')[2]); assert.ok(expires - Date.now() <= 3600_000);
        const tampered = signed.slice(0, -1) + (signed.endsWith('a') ? 'b' : 'a');
        assert.equal((await route.GET(new Request(tampered))).status, 403);
        const now = Date.now; Date.now = () => expires + 1;
        try { assert.equal((await route.GET(new Request(signed))).status, 403); } finally { Date.now = now; }
        assert.equal((await route.HEAD(new Request(signed, { method: 'HEAD' }))).status, 200);
        const response = await route.GET(new Request(signed)); assert.equal(response.status, 200);
        assert.equal(hash(Buffer.from(await response.arrayBuffer())), hash(firstBytes));
        assert.equal((await route.GET(new Request(signed))).status, 403);
      }
    }
    checks.push('three_modes_actual_provider_post_signed_only_unique_opaque_tickets_expiry_tamper_head_and_one_use');
    const input = { ...base, model: 'dreamina-seedance-2-0-260128', generation_mode: 'all_in_one_reference' as const, reference_image_urls: [url] };
    const privatePatch = await transport.seedanceLocalReferenceTransport(input, [{ url, asset }], undefined, [{ mimeType: 'image/png', bytes: guideBytes }]);
    const privateTask = await task('seedance');
    const frozen = await retry.freezeVideoRetry(privateTask, { provider: 'seedance', input: { ...input, ...privatePatch }, sensitiveRecipe: true, privateOrigins: [origin] });
    assert.ok(frozen.referenceImageDelivery);
    for (const text of [guideBytes.toString('base64'), 'reference_image_base64_data', '/api/provider/reference-media?']) assert.equal(JSON.stringify(frozen).includes(text), false);
    const snapshot = await fs.readFile(path.join('storage/generation-retry', privateTask.id, 'video-input.json'), 'utf8');
    for (const text of [guideBytes.toString('base64'), 'reference_image_base64_data', '/api/provider/reference-media?']) assert.equal(snapshot.includes(text), false);
    const guideOwner = await task();
    const privatePlan = await images.stageReferenceImageDelivery(guideOwner, { ...input, ...privatePatch }, true);
    const guideDelivery = await images.prepareReferenceImageDelivery(guideOwner, privatePlan.input, privatePlan.delivery);
    assert.equal(guideDelivery.reference_image_base64_data?.length, 2);
    const second = guideDelivery.reference_image_base64_data![1];
    assert.equal(hash(Buffer.from(await (await route.GET(new Request(second))).arrayBuffer())), hash(guideBytes));
    assert.deepEqual(await fs.readdir('public/uploads/assets'), ['original.png']);
    assert.equal(logs.join('\n').includes(guideBytes.toString('base64')), false);
    checks.push('private_guide_only_in_private_cache_absent_from_frozen_task_snapshot_public_directory_and_logs');
    const blockedTask = await task();
    const foreignId = randomUUID();
    await prisma.user.create({ data: { id: foreignId, name: 'Foreign', username: foreignId, email: foreignId + '@fixture.invalid',
      password_hash: 'fixture-only', role: 'user', account_type: 'internal' } });
    await prisma.asset.update({ where: { id: asset.id }, data: { owner_id: foreignId } });
    await assert.rejects(images.stageReferenceImageDelivery(blockedTask, { ...input, ...privatePatch }, true));
    await prisma.asset.update({ where: { id: asset.id }, data: { owner_id: id } });
    await prisma.asset.update({ where: { id: asset.id }, data: { status: 'deleted' } });
    await assert.rejects(images.stageReferenceImageDelivery(blockedTask, { ...input, ...privatePatch }, true));
    await prisma.asset.update({ where: { id: asset.id }, data: { status: 'active' } });
    const terminalTask = await task();
    const staged = await images.stageReferenceImageDelivery(terminalTask, { ...input, reference_image_base64_data: [`data:image/png;base64,${firstBytes.toString('base64')}`] });
    const issued = await images.prepareReferenceImageDelivery(terminalTask, staged.input, staged.delivery);
    await prisma.videoTask.update({ where: { id: terminalTask.id }, data: { local_status: 'failed' } });
    assert.equal((await route.GET(new Request(issued.reference_image_base64_data![0]))).status, 403);
    checks.push('unauthorized_original_not_staged_and_terminal_task_ticket_revoked');
    assert.equal(images.referenceImageSignedUrlsSupported('seedance'), false);
    assert.equal(images.referenceImageSignedUrlsSupported('volcengine_ark', 'https://custom.fixture.invalid/api/v3'), false);
    assert.equal(images.referenceImageSignedUrlsSupported('volcengine_ark', 'https://ark.cn-shanghai.volces.com/api/v3'), false);
    const noisy = await sharp(randomBytes(2000 * 1500 * 3), { raw: { width: 2000, height: 1500, channels: 3 } }).png().toBuffer();
    const compressed = await transport.seedanceLocalReferenceTransport(input, [{ url, asset: { ...asset, file_size: noisy.length } }], async () => noisy);
    const body = (await import('../src/lib/provider/jimeng')).buildSeedanceVideoPayload({ ...input, ...compressed });
    assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 8_000_000);
    const reduced = Buffer.from(compressed.reference_image_base64_data![0].split(',')[1], 'base64');
    const size = await sharp(reduced).metadata(); assert.equal(size.width! / size.height!, 2000 / 1500);
    const repeatedInput = { ...input, reference_image_urls: [url, url, url] };
    const repeated = await transport.seedanceLocalReferenceTransport(repeatedInput, [{ url, asset: { ...asset, file_size: noisy.length } }], async () => noisy);
    assert.ok(Buffer.byteLength(JSON.stringify((await import('../src/lib/provider/jimeng')).buildSeedanceVideoPayload({ ...repeatedInput, ...repeated }))) <= 8_000_000);
    await assert.rejects(transport.seedanceLocalReferenceTransport({ ...input, prompt: 'x'.repeat(8_000_001) }, [{ url, asset }]));
    assert.equal(hash(await fs.readFile('public/uploads/assets/original.png')), hash(firstBytes));
    checks.push('unverified_gateway_proportional_compression_complete_8mb_limit_no_post_or_original_mutation');
    const largeUrl = process.env.SITE_PUBLIC_BASE_URL + '/uploads/assets/large.png';
    await fs.writeFile('public/uploads/assets/large.png', noisy);
    await prisma.asset.create({ data: { owner_id: id, type: 'image', original_url: largeUrl, file_name: 'large.png',
      mime_type: 'image/png', file_size: noisy.length, hash: hash(noisy), width: 2000, height: 1500 } });
    const oversizedTask = await task('seedance');
    await prisma.creditAccount.create({ data: { user_id: id, balance: 100, frozen_credits: 5 } });
    const reserved = await prisma.videoTask.update({ where: { id: oversizedTask.id }, data: { model: input.model,
      frozen_cost: 5, estimated_cost: 5, credit_freeze_snapshot: JSON.stringify([{ source_type: 'balance', amount: 5 }]) } });
    const oldInline = await retry.freezeVideoRetry(reserved, { provider: 'seedance', privateOrigins: [], sensitiveRecipe: false,
      input: { ...input, reference_image_urls: [largeUrl], reference_image_base64_data: [`data:image/png;base64,${noisy.toString('base64')}`] } });
    await assert.rejects(retry.dispatchFrozenVideoRetry(reserved, oldInline), retry.SafeVideoPreparationFailed);
    const refunded = await prisma.videoTask.findUniqueOrThrow({ where: { id: reserved.id } });
    assert.equal(refunded.local_status, 'failed'); assert.equal(refunded.refund_amount, 5);
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: id } })).frozen_credits, 0);
    assert.equal(posts, 3);
    checks.push('oversized_frozen_input_stops_before_mark_sent_and_uses_existing_refund_without_provider_post');
    originalLog(JSON.stringify({ passed: checks.length, checks, syntheticProviderPosts: posts, paidGenerationRequests: 0 }));
  } finally {
    console.log = originalLog; globalThis.fetch = realFetch; process.chdir(root);
    await prisma.$disconnect(); await fs.rm(policyRoot, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
