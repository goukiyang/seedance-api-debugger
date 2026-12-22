import type { Prisma } from '@prisma/client';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { readKvDocument } from './store';
import { resolveCanvasStudioReferenceUse } from '@/lib/canvas-studio-reference-use';
import type { KvJob } from './generation';
export type KvTaskSource = { user: SessionUser; requestId: string };
export async function resolveKvTaskSource(source: KvTaskSource, owner: string, body: Record<string, unknown>, tx: Prisma.TransactionClient) {
  if (source.user.id !== owner || source.user.account_type !== 'internal' || source.user.status !== 'active' || source.requestId !== body.requestId) throw new AuthError('造境 KV 来源不匹配', 403);
  const record = await readKvDocument(owner, 'request', source.requestId, tx), job = record.data as KvJob;
  const fields = ['requestId', 'projectId', 'prompt', 'count', 'revision', 'referenceIds', 'model', 'channelId', 'quality', 'resolution', 'aspectRatio', 'draft'];
  if (job.id !== source.requestId || fields.some(key => JSON.stringify(job.body[key]) !== JSON.stringify(body[key]))) throw new AuthError('原提交内容已变化，请核对原任务', 409);
  const shared = job.references.filter(reference => reference.referenceImageId);
  const owners = await resolveCanvasStudioReferenceUse(source.user, shared.map(reference => reference.referenceImageId!), tx);
  if (shared.some(reference => !owners.has(reference.assetId))) throw new AuthError('共享参考与原素材不匹配', 403);
  const assets = await tx.asset.findMany({ where: { id: { in: job.references.map(reference => reference.assetId) }, status: 'active', type: 'image' }, select: { id: true, hash: true, owner_id: true } });
  if (job.references.some(reference => {
    const asset = assets.find(asset => asset.id === reference.assetId);
    return !asset || (asset.hash || '') !== reference.hash || !reference.referenceImageId && asset.owner_id !== owner;
  })) throw new AuthError('原素材内容或权限已变化，请保留输入重新核对', 409);
  return { job, owners };
}
