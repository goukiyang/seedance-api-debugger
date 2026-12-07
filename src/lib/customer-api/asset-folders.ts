import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { CustomerApiError, digest, recheckApiContext, type ApiContext, type ApiProduct } from './auth';

const FOLDER_PREFIX = 'member-api-asset-folder:v1:';
const ASSIGNMENT_PREFIX = 'member-api-folder-assignment:v1:';

export type ApiAssetFolder = { id: string; name: string };
type StoredFolder = ApiAssetFolder & { initialName: string };
type FolderRef = { ownerId: string; product: ApiProduct; id: string };

export function parseApiFolderId(value: unknown) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !/^[a-f0-9]{32}$/.test(value)) {
    throw new CustomerApiError('INVALID_FOLDER_ID', '无效的 API 资产文件夹编号。');
  }
  return value;
}

function folderName(body: Record<string, unknown>) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name) || Object.keys(body).some(key => key !== 'name')) {
    throw new CustomerApiError('INVALID_FOLDER_NAME', '文件夹名称应为 1 到 80 个字符。');
  }
  return name;
}

function folderKey(ownerId: string, folderId: string) {
  return FOLDER_PREFIX + ownerId + ':' + folderId;
}

function rejectExternal(context: ApiContext) {
  if (context.user.account_type !== 'internal') throw new CustomerApiError('MEMBER_REQUIRED', '此操作仅向已开通 API 的站内成员提供。', 403);
}

function projectFolder({ id, name }: StoredFolder): ApiAssetFolder {
  return { id, name };
}

export async function listApiAssetFolders(context: ApiContext) {
  rejectExternal(context);
  const rows = await prisma.platformSetting.findMany({
    where: { key: { startsWith: folderKey(context.user.id, '') } }, orderBy: { created_at: 'asc' },
  });
  return rows.map(row => projectFolder(JSON.parse(row.value_json) as StoredFolder));
}

export function createApiAssetFolder(context: ApiContext, requestId: string, body: Record<string, unknown>) {
  rejectExternal(context);
  const name = folderName(body);
  const id = digest(JSON.stringify(['member-api-asset-folder', context.user.id, requestId])).slice(0, 32);
  const key = folderKey(context.user.id, id);
  return prisma.$transaction(async tx => {
    await recheckApiContext(tx, context, 'assets:write');
    const row = await tx.platformSetting.upsert({
      where: { key }, update: {}, create: { key, value_json: JSON.stringify({ id, name, initialName: name }), updated_by: context.user.id },
    });
    const folder = JSON.parse(row.value_json) as StoredFolder;
    if (folder.initialName !== name) throw new CustomerApiError('IDEMPOTENCY_CONFLICT', '原请求号已用于不同的文件夹名称。', 409);
    return projectFolder(folder);
  });
}

export function renameApiAssetFolder(context: ApiContext, id: string, body: Record<string, unknown>) {
  rejectExternal(context);
  const name = folderName(body);
  return prisma.$transaction(async tx => {
    await recheckApiContext(tx, context, 'assets:write');
    const key = folderKey(context.user.id, id);
    const row = await tx.platformSetting.findUnique({ where: { key } });
    if (!row) throw missingFolder();
    const folder = JSON.parse(row.value_json) as StoredFolder;
    if (folder.name !== name) {
      await tx.platformSetting.update({ where: { key }, data: { value_json: JSON.stringify({ ...folder, name }), updated_by: context.user.id } });
    }
    return { id: folder.id, name };
  });
}

function missingFolder() {
  return new CustomerApiError('API_FOLDER_NOT_FOUND', '找不到此 API 资产文件夹。', 404);
}

export function apiFolderAssignmentKey(ref: FolderRef) {
  return ASSIGNMENT_PREFIX + ref.ownerId + ':' + ref.product + ':' + ref.id;
}

export async function requireApiFolder(tx: Prisma.TransactionClient, context: ApiContext, folderId: string) {
  rejectExternal(context);
  if (!await tx.platformSetting.findUnique({ where: { key: folderKey(context.user.id, folderId) }, select: { id: true } })) throw missingFolder();
}

export async function recordApiFolderAssignment(tx: Prisma.TransactionClient, ref: FolderRef, folderId: string) {
  await tx.platformSetting.create({ data: {
    key: apiFolderAssignmentKey(ref), value_json: JSON.stringify(folderId), updated_by: ref.ownerId,
  } });
}

// References come from already authorized video receipts and image batches, never from the viewer.
export async function resolveApiAssetFolders(refs: FolderRef[]) {
  const keys = Array.from(new Set(refs.map(apiFolderAssignmentKey)));
  const folderKeyByAssignment = new Map<string, string>();
  const refsByKey = new Map(refs.map(ref => [apiFolderAssignmentKey(ref), ref]));
  const read = async (allKeys: string[]) => {
    const found: Array<{ key: string; value_json: string }> = [];
    for (let offset = 0; offset < allKeys.length; offset += 400) {
      found.push(...await prisma.platformSetting.findMany({
        where: { key: { in: allKeys.slice(offset, offset + 400) } }, select: { key: true, value_json: true },
      }));
    }
    return found;
  };
  for (const row of await read(keys)) {
    const ref = refsByKey.get(row.key)!;
    const id = JSON.parse(row.value_json) as string;
    folderKeyByAssignment.set(row.key, folderKey(ref.ownerId, id));
  }
  const folders = new Map((await read(Array.from(new Set(folderKeyByAssignment.values()))))
    .map(row => [row.key, projectFolder(JSON.parse(row.value_json) as StoredFolder)]));
  const result = new Map<string, ApiAssetFolder>();
  for (const [assignment, key] of Array.from(folderKeyByAssignment)) {
    const folder = folders.get(key);
    if (folder) result.set(assignment, folder);
  }
  return result;
}
