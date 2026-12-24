import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ApiTx } from './auth';

export type Product = 'image' | 'model3d';
export type Grant = {
  id: string; owner: string; keyId: string | null; products: Product[];
  challenge: string; codeHash: string; codeUntil: number;
  created: number; expires: number;
  accessHash?: string; accessUntil?: number; refreshHash?: string; spent: string[];
};
export type Binding = { id: string; accessHash: string };
export const PREFIX = 'formlab-device:v1:';
export const ACCESS_SECONDS = 900;
export const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
export const deviceId = () => randomUUID();
export const issue = (kind: 'a' | 'c' | 'r', id: string) =>
  'fl_' + kind + '.' + id + '.' + randomBytes(32).toString('base64url');

export function parseHandle(value: string) {
  const m = /^fl_([acr])\.([0-9a-f-]{36})\.[\w-]{43}$/.exec(value);
  return m && { kind: m[1], id: m[2], digest: hash(value) };
}

export async function readGrant(tx: ApiTx, id: string) {
  const row = await tx.platformSetting.findUnique({ where: { key: PREFIX + id } });
  if (!row) return null;
  const grant: Grant = JSON.parse(row.value_json);
  return grant.id === id && grant.owner === row.updated_by && grant.expires > Date.now() ? grant : null;
}

// API 写入在原业务事务里再次核对，不能只凭请求刚进入时的授权快照。
export async function currentAccess(tx: ApiTx, binding: Binding) {
  const grant = await readGrant(tx, binding.id);
  return grant?.accessHash === binding.accessHash && grant.keyId && (grant.accessUntil ?? 0) > Date.now()
    ? grant : null;
}
