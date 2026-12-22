import { prisma } from '@/lib/prisma';
import { AuthError } from '@/lib/auth/session';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { JsonObject, KvDocument } from './types';

function kvKind(value: unknown) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(value)) throw new AuthError('记录类型无效', 400);
  return value;
}

export function kvId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9:._-]{1,160}$/.test(value)) throw new AuthError('设计记录编号无效', 400);
  return value;
}

export const kvKey = (owner: string, kind: string, id: string) => `zaojing-kv:v1:${owner}:${kvKind(kind)}:${kvId(id)}`;
const versionScope = (owner: string, kind: string, id: string) =>
  `zaojing-kv-history:v1:${owner}:${kvKind(kind)}:${createHash('sha256').update(kvId(id)).digest('hex')}`;
const versionKey = (owner: string, kind: string, id: string, revision: number) =>
  `${versionScope(owner, kind, id)}:${String(revision).padStart(12, '0')}`;

export async function readKvDocument(
  owner: string,
  kind: string,
  id: string,
  db: Pick<Prisma.TransactionClient, 'platformSetting'> = prisma,
) {
  const row = await db.platformSetting.findUnique({ where: { key: kvKey(owner, kind, id) } });
  if (!row) throw new AuthError('设计记录不存在或无权读取', 404);
  const document = JSON.parse(row.value_json) as KvDocument;
  if (document.ownerId !== owner || document.id !== id || document.kind !== kind) throw new AuthError('设计记录归属不符', 403);
  return document;
}

export async function saveKvDocument(
  owner: string,
  kind: string,
  id: string,
  revision: number,
  data: JsonObject,
  archived = false,
  forceHistory = false,
) {
  kvKind(kind); kvId(id);
  if (!Number.isSafeInteger(revision) || revision < 0 || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AuthError('保存内容无效', 400);
  }
  const serialized = JSON.stringify(data);
  if (serialized.length > 4_000_000 || /data:image\//.test(serialized)) {
    throw new AuthError('请先登记图片为素材引用；单条设计资料最多 4 MB，输入保留', 413);
  }
  return prisma.$transaction(async tx => {
    const key = kvKey(owner, kind, id);
    const row = await tx.platformSetting.findUnique({ where: { key } });
    const current = row ? JSON.parse(row.value_json) as KvDocument : null;
    if ((current?.revision || 0) !== revision) throw new AuthError('此记录已在另一页更新，当前草稿保留；请读取服务器版本后继续', 409);
    const result: KvDocument = {
      id,
      ownerId: owner,
      kind,
      revision: revision + 1,
      updatedAt: new Date().toISOString(),
      archived,
      data,
    };
    const value_json = JSON.stringify(result);
    if (row) {
      let preservePrevious = kind === 'work' || forceHistory && kind === 'draft';
      if (kind === 'draft' && !preservePrevious) {
        const latest = await tx.platformSetting.findFirst({
          where: { key: { startsWith: `${versionScope(owner, kind, id)}:` } },
          orderBy: { created_at: 'desc' },
          select: { created_at: true },
        });
        preservePrevious = !latest || Date.now() - latest.created_at.getTime() >= 5 * 60_000;
      }
      if (preservePrevious) {
        const historyKey = versionKey(owner, kind, id, current!.revision);
        await tx.platformSetting.upsert({
          where: { key: historyKey },
          create: { key: historyKey, value_json: row.value_json, updated_by: owner },
          update: {},
        });
      }
      const changed = await tx.platformSetting.updateMany({
        where: { key, value_json: row.value_json },
        data: { value_json, updated_by: owner },
      });
      if (!changed.count) throw new AuthError('保存发生冲突，当前草稿保留', 409);
    } else {
      await tx.platformSetting.create({ data: { key, value_json, updated_by: owner } });
    }
    return result;
  });
}

export async function listKvDocuments(owner: string, kind: string) {
  const prefix = `zaojing-kv:v1:${owner}:${kvKind(kind)}:`;
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: prefix } }, orderBy: { updated_at: 'desc' } });
  return rows.map(row => JSON.parse(row.value_json) as KvDocument).filter(document => !document.archived);
}

export async function listKvVersions(owner: string, kind: string, id: string) {
  if (kind !== 'work' && kind !== 'draft') throw new AuthError('此记录不提供历史版本', 400);
  const prefix = `${versionScope(owner, kind, id)}:`;
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: prefix } }, orderBy: { key: 'desc' }, take: 30 });
  return rows.map(row => JSON.parse(row.value_json) as KvDocument);
}

export async function restoreKvVersion(owner: string, kind: string, id: string, version: number, currentRevision: number) {
  if (kind !== 'work' && kind !== 'draft' || !Number.isSafeInteger(version) || version < 1) throw new AuthError('历史版本无效', 400);
  const current = await readKvDocument(owner, kind, id);
  if (current.archived) throw new AuthError('此记录已归档', 409);
  if (current.revision !== currentRevision) throw new AuthError('此记录已在另一页更新，当前草稿保留', 409);
  const row = await prisma.platformSetting.findUnique({ where: { key: versionKey(owner, kind, id, version) } });
  if (!row) throw new AuthError('历史版本不存在', 404);
  const source = JSON.parse(row.value_json) as KvDocument;
  if (source.ownerId !== owner || source.kind !== kind || source.id !== id || source.revision !== version) throw new AuthError('历史版本归属不符', 403);
  return saveKvDocument(owner, kind, id, currentRevision, source.data, false, true);
}
