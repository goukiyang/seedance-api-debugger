import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, realpath, rename, stat, unlink } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import type { Model3DTask, Model3DVersion } from '@prisma/client';
import { CustomerApiError, type ApiTx } from '@/lib/customer-api/auth';
import { parsePreviewRange } from '@/lib/media/preview-response';

const MAX_GLB_BYTES = 512 * 1024 * 1024;
export function model3dStorageRoot() {
  const configured = process.env.MODEL3D_STORAGE_ROOT;
  if (!configured && process.env.NODE_ENV === 'production') return '/data/video-api-debugger/var-lib/storage/model3d';
  return path.resolve(configured || '.cache/model3d');
}
/** Only embedded resources are admitted, so a GLB preview cannot fetch arbitrary remote URLs. */
export function validateGLB(bytes: Buffer) {
  if (bytes.length < 20 || bytes.length > MAX_GLB_BYTES || bytes.toString('ascii', 0, 4) !== 'glTF'
    || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw new CustomerApiError('INVALID_GLB', 'GLB 文件头或大小无效。');
  const size = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || size % 4 || size > bytes.length - 20) throw new CustomerApiError('INVALID_GLB', 'GLB JSON 内容无效。');
  let json: Record<string, unknown>;
  try { json = JSON.parse(bytes.subarray(20, 20 + size).toString('utf8')); }
  catch { throw new CustomerApiError('INVALID_GLB', 'GLB JSON 内容无效。'); }
  for (const group of ['buffers', 'images']) {
    const items = json[group];
    if (items !== undefined && !Array.isArray(items)) throw new CustomerApiError('INVALID_GLB', 'GLB 资源无效。');
    if (Array.isArray(items) && items.some(item => item?.uri !== undefined && (typeof item.uri !== 'string' || !item.uri.startsWith('data:')))) throw new CustomerApiError('EXTERNAL_GLB_RESOURCE', 'GLB 需要包含完整的内嵌资源。');
  }
}
export async function saveModel3DFile(task: Model3DTask, file: File | null) {
  if (!file || file.size < 20 || file.size > MAX_GLB_BYTES) throw new CustomerApiError('GLB_REQUIRED', '需要有效的 GLB 成品，最大 512MB。');
  const bytes = Buffer.from(await file.arrayBuffer());
  validateGLB(bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const configured = model3dStorageRoot();
  await mkdir(configured, { recursive: true, mode: 0o700 });
  const root = await realpath(configured);
  const storage_key = `${task.id}-${sha256}.glb`;
  const temporary = path.join(root, `.${randomUUID()}.upload`);
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
  try { await rename(temporary, path.join(root, storage_key)); }
  catch (error) { await unlink(temporary).catch(() => {}); throw error; }
  return { storage_key, bytes: bytes.length, sha256, format: 'glb' };
}
export async function registerModel3DWork(tx: ApiTx, task: Model3DTask, version: Model3DVersion) {
  const policy = await tx.workSourcePolicy.create({ data: { source_kind: 'model3d_task', source_id: task.id,
    operation_id: 'initial', owner_id: task.user_id, audience: 'private' } });
  const work = await tx.work.create({ data: { source_kind: 'model3d_task', source_id: task.id,
    author_id: task.user_id, title: '3D API 作品', medium: 'model3d', audience: 'private', discoverable: true, completed_at: new Date() } });
  const media = await tx.workMediaVersion.create({ data: { work_id: work.id, source_revision: version.id,
    policy_id: policy.id, content_hash: version.sha256, source_url: version.storage_key, source_updated_at: version.created_at,
    preview_status: 'ready', preview_url: version.storage_key } });
  await tx.work.update({ where: { id: work.id }, data: { current_version_id: media.id } });
}
export async function model3DFilePath(version: Model3DVersion) {
  if (!/^[a-zA-Z0-9_-]+-[a-f0-9]{64}\.glb$/.test(version.storage_key)) throw new CustomerApiError('CONTENT_UNAVAILABLE', '原文件不可用。', 409);
  const root = await realpath(model3dStorageRoot()), file = path.join(root, version.storage_key);
  if (await realpath(file) !== file || (await stat(file)).size !== version.bytes) throw new CustomerApiError('CONTENT_UNAVAILABLE', '原文件不可用。', 409);
  return file;
}
export async function model3DFileResponse(request: Request, version: Model3DVersion, download = false) {
  const file = await model3DFilePath(version);
  const requested = request.headers.get('range'), range = requested ? parsePreviewRange(requested, version.bytes) : null;
  const headers = new Headers({ 'Cache-Control': 'private, no-store', 'Vary': 'Authorization, Cookie',
    'Content-Type': 'model/gltf-binary', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="model.glb"`, 'ETag': `"${version.sha256}"` });
  if (requested && !range) { headers.set('Content-Range', `bytes */${version.bytes}`); return new Response(null, { status: 416, headers }); }
  headers.set('Content-Length', String(range ? range.end - range.start + 1 : version.bytes));
  if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${version.bytes}`);
  if (request.method === 'HEAD') return new Response(null, { headers });
  const stream = createReadStream(file, range || undefined);
  const abort = () => stream.destroy();
  request.signal.addEventListener('abort', abort, { once: true });
  stream.once('close', () => request.signal.removeEventListener('abort', abort));
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers });
}
