import type { Prisma, VideoTask } from '@prisma/client';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { assertCanViewTask } from '@/lib/projects/permissions';
import { isTaskHiddenFromRegularUsers } from '@/lib/tasks/retention';

const grantBinding = {
  id: true, provider: true, source_type: true, generation_mode: true, retention_status: true,
  user_id: true, owner_user_id: true, derived_from_task_id: true, source_metadata_json: true,
} satisfies Prisma.VideoTaskSelect;

type Upscale = Prisma.VideoTaskGetPayload<{ select: typeof grantBinding }>;
const grantKey = (taskId: string) => `upscale_download_creator_v1:${taskId}`;
const grantValue = (sourceTaskId: string, creatorUserId: string) => JSON.stringify({ sourceTaskId, creatorUserId });

export function upscaleDownloadSourceId(task: Pick<VideoTask, 'derived_from_task_id' | 'source_metadata_json'>) {
  let sourceId: unknown = null;
  try { sourceId = JSON.parse(task.source_metadata_json || '{}')?.source_task_id; } catch { return task.derived_from_task_id; }
  if (typeof sourceId !== 'string') return task.derived_from_task_id;
  return task.derived_from_task_id && task.derived_from_task_id !== sourceId ? null : sourceId;
}

function eligibleSourceId(task: Upscale) {
  if (task.provider !== 'volcengine_mediakit' || task.source_type !== 'web'
    || task.generation_mode !== 'enhance_video' || isTaskHiddenFromRegularUsers(task)) return null;
  return upscaleDownloadSourceId(task);
}

async function originalForGrant(db: Prisma.TransactionClient, id: string) {
  const source = await db.videoTask.findUnique({ where: { id }, select: {
    id: true, user_id: true, owner_user_id: true, project_id: true, source_type: true,
    generation_mode: true, local_status: true, retention_status: true,
  } });
  if (!source?.user_id || source.generation_mode === 'enhance_video' || source.local_status !== 'succeeded'
    || isTaskHiddenFromRegularUsers(source)) return null;
  return source;
}

/** Call in the same transaction as creation, or for an explicitly selected historical order. */
export async function recordUpscaleCreatorDownload(db: Prisma.TransactionClient, orderId: string) {
  const order = await db.videoTask.findUnique({ where: { id: orderId }, select: grantBinding });
  if (!order) return null;
  const sourceId = eligibleSourceId(order);
  if (!sourceId) return null;
  const source = await originalForGrant(db, sourceId);
  const creatorUserId = source?.user_id;
  if (!creatorUserId || creatorUserId === (order.owner_user_id ?? order.user_id)) return null;

  const key = grantKey(orderId), value_json = grantValue(sourceId, creatorUserId);
  const existing = await db.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: {} });
  if (existing.value_json !== value_json) throw new Error('超分取件授权与原任务记录不一致');
  return { orderId, sourceTaskId: sourceId, creatorUserId };
}

export async function canOriginalCreatorDownloadUpscale(db: Prisma.TransactionClient, task: Upscale, actor: SessionUser) {
  const sourceId = eligibleSourceId(task);
  if (!sourceId) return false;
  const grant = await db.platformSetting.findUnique({ where: { key: grantKey(task.id) }, select: { value_json: true } });
  if (grant?.value_json !== grantValue(sourceId, actor.id)) return false;
  const original = await originalForGrant(db, sourceId);
  if (original?.user_id !== actor.id) return false;
  try {
    await assertCanViewTask(actor, original, db);
    return true;
  } catch (error) {
    if (error instanceof AuthError) return false;
    throw error;
  }
}
