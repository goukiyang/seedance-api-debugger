import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { VideoTask } from '@prisma/client';
import type { CreateVideoInput } from '@/types';
import type { SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { siteUploadBaseUrls, siteUploadPathFromUrl } from '@/lib/assets/site-url';
import { assertUse, signingIdentity } from './reference-video-delivery.server';
import { PROVIDER_REFERENCE_MEDIA_ISSUANCE_ENABLED } from './reference-video-delivery-build-mode';

const HOUR = 3600_000;
const MAX_IMAGE_BYTES = 30_000_000;
const fields = ['reference_image_base64_data', 'first_frame_base64_data', 'last_frame_base64_data', 'frame_image_base64_data'] as const;
type Field = typeof fields[number];
type ImageTask = Pick<VideoTask, 'id' | 'user_id' | 'owner_user_id' | 'provider'>;
type Entry = { field: Field; index: number; mime: string; bytes: number; hash: string; assetId: string | null; sourceVersion: string | null };
type Manifest = { version: 1; taskId: string; ownerId: string; entries: Entry[] };
export type ReferenceImageDelivery = { version: 'private-image-v1'; manifestHash: string };
type Grant = { taskId: string; ownerId: string; manifestHash: string; entry: number; expires: number };
const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const unavailable = () => new Error('参考图片无法安全发放，尚未发送生成请求，请保留原素材后重试。');
const imageRoot = (taskId: string) => {
  if (!/^[A-Za-z0-9-]{1,120}$/.test(taskId)) throw unavailable();
  return path.join(process.cwd(), 'storage/generation-retry', taskId, 'reference-images');
};
const grantRoot = () => path.join(process.cwd(), 'storage/provider-reference-image-grants');
const grantFile = (nonce: string, expires: number) => path.join(grantRoot(), String(Math.floor(expires / HOUR)), nonce + '.json');
const assetVersion = (asset: { id: string; original_url: string; hash: string | null; file_size: number }) =>
  digest(JSON.stringify([asset.id, asset.original_url, asset.hash, asset.file_size]));

// Ark explicitly supports HTTPS image_url. The custom gateway remains inline until its contract is verified.
export function referenceImageSignedUrlsSupported(provider: string, baseUrl = 'https://ark.cn-beijing.volces.com/api/v3') {
  if (provider !== 'volcengine_ark') return false;
  try { return new URL(baseUrl).origin === 'https://ark.cn-beijing.volces.com'; }
  catch { return false; }
}

async function taskActor(task: ImageTask): Promise<SessionUser> {
  const user = await prisma.user.findUnique({ where: { id: task.owner_user_id || task.user_id || '' } });
  if (!user || user.status !== 'active' || user.expires_at && user.expires_at <= new Date()
    || !['admin', 'user'].includes(user.role) || !['internal', 'external'].includes(user.account_type)) throw unavailable();
  return user as SessionUser;
}

async function sourceAsset(actor: SessionUser, url: string) {
  const local = siteUploadPathFromUrl(url);
  if (!local || local.startsWith('/uploads/thumbs/')) throw unavailable();
  const aliases = [local, ...siteUploadBaseUrls().map(base => base + local)];
  const assets = await prisma.asset.findMany({ where: { original_url: { in: aliases }, type: 'image', status: 'active' } });
  for (const asset of assets) {
    try { await assertUse(actor, asset.id); return asset; } catch { /* Only an actual use grant authorizes a matching asset. */ }
  }
  throw unavailable();
}

function originals(input: CreateVideoInput, field: Field) {
  if (field === 'reference_image_base64_data') return input.reference_image_urls || [];
  if (field === 'frame_image_base64_data') return input.frame_image_urls || [];
  return [field === 'first_frame_base64_data' ? input.first_frame_url : input.last_frame_url].filter(Boolean) as string[];
}

export async function stageReferenceImageDelivery(task: ImageTask, input: CreateVideoInput, privateGuideAllowed = false) {
  const clean = { ...input };
  if (!fields.some(field => input[field]?.length)) return { input: clean, delivery: undefined };
  const actor = await taskActor(task), root = imageRoot(task.id);
  const manifest: Manifest = { version: 1, taskId: task.id, ownerId: actor.id, entries: [] };
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  for (const field of fields) {
    const raw = input[field];
    const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const urls = originals(input, field);
    for (let index = 0; index < values.length; index++) {
      const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(values[index]);
      if (!match) {
        if (values[index] !== urls[index]) throw unavailable();
        continue;
      }
      const bytes = Buffer.from(match[2], 'base64');
      if (!bytes.length || bytes.length >= MAX_IMAGE_BYTES) throw unavailable();
      const original = urls[index];
      const asset = original ? await sourceAsset(actor, original) : null;
      if (!asset && !(privateGuideAllowed && field === 'reference_image_base64_data' && index === urls.length && values.length === urls.length + 1)) throw unavailable();
      const entry: Entry = { field, index, mime: match[1], bytes: bytes.length, hash: digest(bytes),
        assetId: asset?.id || null, sourceVersion: asset ? assetVersion(asset) : null };
      await fs.writeFile(path.join(root, manifest.entries.length + '.image'), bytes, { flag: 'wx', mode: 0o600 });
      manifest.entries.push(entry);
    }
    delete clean[field];
  }
  const serialized = JSON.stringify(manifest);
  await fs.writeFile(path.join(root, 'manifest.json'), serialized, { flag: 'wx', mode: 0o600 });
  return { input: clean, delivery: { version: 'private-image-v1' as const, manifestHash: digest(serialized) } };
}

async function readManifest(taskId: string, delivery: ReferenceImageDelivery) {
  if (delivery.version !== 'private-image-v1' || !/^[a-f0-9]{64}$/.test(delivery.manifestHash)) throw unavailable();
  const raw = await fs.readFile(path.join(imageRoot(taskId), 'manifest.json'), 'utf8');
  if (digest(raw) !== delivery.manifestHash) throw unavailable();
  return JSON.parse(raw) as Manifest;
}

async function assertEntryUse(actor: SessionUser, entry: Entry) {
  if (!entry.assetId) return;
  const asset = await prisma.asset.findUnique({ where: { id: entry.assetId } });
  if (!asset || asset.type !== 'image' || asset.status !== 'active' || assetVersion(asset) !== entry.sourceVersion) throw unavailable();
  await assertUse(actor, asset.id);
}

function signature(nonce: string, expires: number) {
  return createHmac('sha256', signingIdentity().key).update(`image:v1:${nonce}:${expires}`).digest('base64url');
}

async function pruneExpiredGrants() {
  await fs.mkdir(grantRoot(), { recursive: true, mode: 0o700 });
  for (const name of await fs.readdir(grantRoot())) {
    if (/^\d+$/.test(name) && (Number(name) + 1) * HOUR <= Date.now()) await fs.rm(path.join(grantRoot(), name), { recursive: true, force: true });
  }
}

export async function prepareReferenceImageDelivery(task: ImageTask, input: CreateVideoInput, delivery?: ReferenceImageDelivery, baseUrl?: string) {
  if (!delivery) return {};
  const current = await prisma.videoTask.findUnique({ where: { id: task.id } });
  if (!current || current.retention_status !== 'active' || ['succeeded', 'failed', 'cancelled'].includes(current.local_status)) throw unavailable();
  const actor = await taskActor(current), manifest = await readManifest(task.id, delivery);
  if (manifest.taskId !== task.id || manifest.ownerId !== actor.id) throw unavailable();
  const signed = referenceImageSignedUrlsSupported(current.provider, baseUrl);
  if (signed && !PROVIDER_REFERENCE_MEDIA_ISSUANCE_ENABLED) throw unavailable();
  if (signed) await pruneExpiredGrants();
  const patch: Partial<CreateVideoInput> = {};
  for (let position = 0; position < manifest.entries.length; position++) {
    const entry = manifest.entries[position];
    await assertEntryUse(actor, entry);
    const bytes = await fs.readFile(path.join(imageRoot(task.id), position + '.image'));
    if (bytes.length !== entry.bytes || digest(bytes) !== entry.hash) throw unavailable();
    let value: string;
    if (signed) {
      const nonce = randomBytes(24).toString('hex'), expires = Date.now() + HOUR;
      const file = grantFile(nonce, expires);
      await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      const grant: Grant = { taskId: task.id, ownerId: actor.id, manifestHash: delivery.manifestHash, entry: position, expires };
      await fs.writeFile(file, JSON.stringify(grant), { flag: 'wx', mode: 0o600 });
      value = `${signingIdentity().base}/api/provider/reference-media?ticket=i1.${nonce}.${expires}.${signature(nonce, expires)}`;
    } else value = `data:${entry.mime};base64,${bytes.toString('base64')}`;
    if (entry.field === 'first_frame_base64_data' || entry.field === 'last_frame_base64_data') patch[entry.field] = value;
    else (patch[entry.field] ??= [...originals(input, entry.field)])[entry.index] = value;
  }
  return patch;
}

export async function providerReferenceImageResponse(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const denied = () => Response.json({ error: '参考素材读取凭证无效或素材已不可用' }, { status: 403, headers });
  const ticket = new URL(request.url).searchParams.get('ticket') || '';
  const match = /^i1\.([a-f0-9]{48})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(ticket);
  if (!match) return denied();
  const nonce = match[1], expires = Number(match[2]);
  if (expires <= Date.now() || expires > Date.now() + HOUR) return denied();
  const actual = Buffer.from(match[3]), expected = Buffer.from(signature(nonce, expires));
  if (!timingSafeEqual(actual, expected)) return denied();
  const file = grantFile(nonce, expires);
  let grant: Grant;
  try { grant = JSON.parse(await fs.readFile(file, 'utf8')); } catch { return denied(); }
  const task = await prisma.videoTask.findUnique({ where: { id: grant.taskId } });
  if (!task || task.retention_status !== 'active' || grant.expires !== expires || ['succeeded', 'failed', 'cancelled'].includes(task.local_status)) return denied();
  try {
    const actor = await taskActor(task), delivery: ReferenceImageDelivery = { version: 'private-image-v1', manifestHash: grant.manifestHash };
    const manifest = await readManifest(task.id, delivery), entry = manifest.entries[grant.entry];
    if (grant.ownerId !== actor.id || manifest.ownerId !== actor.id || manifest.taskId !== task.id || !entry) return denied();
    await assertEntryUse(actor, entry);
    const bytes = await fs.readFile(path.join(imageRoot(task.id), grant.entry + '.image'));
    if (bytes.length !== entry.bytes || digest(bytes) !== entry.hash) return denied();
    if (request.method !== 'HEAD') {
      try { await fs.rename(file, file + '.consumed'); } catch { return denied(); }
    }
    return new Response(request.method === 'HEAD' ? null : bytes, { headers: { ...headers, 'Content-Type': entry.mime, 'Content-Length': String(bytes.length) } });
  } catch { return denied(); }
}
