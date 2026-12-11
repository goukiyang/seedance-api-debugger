import { Prisma } from '@prisma/client';
import type { SessionUser } from '@/lib/auth/session';
import { readPickerDirectory } from '@/lib/assets/picker-directory';
import { ownReferencePickerParams } from '@/lib/assets/picker-types';
import { prisma } from '@/lib/prisma';

export type RecentTaskFilter =
  | { mode: 'liked' }
  | { mode: 'references'; keys: string[] }
  | { mode: 'prompt'; prompt: string };

export const recentTaskOrder = [{ created_at: 'desc' }, { id: 'desc' }] satisfies Prisma.VideoTaskOrderByWithRelationInput[];

export function readRecentTaskFilter(value: unknown): RecentTaskFilter | null {
  if (!value || typeof value !== 'object' || !('mode' in value)) return null;
  if (value.mode === 'liked') return { mode: 'liked' };
  if (value.mode === 'prompt' && 'prompt' in value && typeof value.prompt === 'string' && value.prompt.length) {
    return { mode: 'prompt', prompt: value.prompt };
  }
  if (value.mode === 'references' && 'keys' in value && Array.isArray(value.keys) && value.keys.length > 0
    && value.keys.length <= 9 && value.keys.every(key => typeof key === 'string' && /^(asset|reference_image):[A-Za-z0-9_-]{1,100}$/.test(key))) {
    return { mode: 'references', keys: Array.from(new Set<string>(value.keys)) };
  }
  return null;
}

export async function canFilterByReferenceImages(user: SessionUser, keys: string[]) {
  const selection = await readPickerDirectory(prisma, user, new URLSearchParams(ownReferencePickerParams), keys);
  return keys.every(key => selection.keys.includes(key));
}

type SetFilter = Exclude<RecentTaskFilter, { mode: 'prompt' }>;

function filterRecentTaskIds(ids: string[], filter: SetFilter, userId: string) {
  const scope = JSON.stringify(ids);
  if (filter.mode === 'liked') {
    return prisma.$queryRaw<{ id: string }[]>`
      SELECT task.value AS id
      FROM json_each(${scope}) AS task
      JOIN "ContentReaction" AS reaction
        ON reaction."user_id" = ${userId} AND reaction."content_key" = 'video_task:' || task.value
        AND reaction."liked" = 1`;
  }

  // Tasks store reference records. Multiple records can share one asset. Legacy
  // references with no asset keep their own identity, and URLs supply no identity.
  return prisma.$queryRaw<{ id: string }[]>`
    WITH task_references AS (
      SELECT task."id", CASE
        WHEN ref."asset_id" IS NOT NULL THEN 'asset:' || ref."asset_id"
        WHEN ref."id" IS NOT NULL THEN 'reference_image:' || ref."id"
      END AS identity
      FROM json_each(${scope}) AS scoped
      JOIN "VideoTask" AS task ON task."id" = scoped.value
      JOIN json_each(CASE WHEN json_valid(task."reference_image_ids") THEN
        CASE WHEN json_type(task."reference_image_ids") = 'array' THEN task."reference_image_ids" END
      END) AS item
      LEFT JOIN "ReferenceImage" AS ref ON item.type = 'text' AND ref."id" = item.value
    )
    SELECT "id" FROM task_references
    GROUP BY "id"
    HAVING COUNT(DISTINCT identity) = ${filter.keys.length}
      AND SUM(CASE WHEN identity IN (SELECT value FROM json_each(${JSON.stringify(filter.keys)})) THEN 0 ELSE 1 END) = 0`;
}

export async function readRecentTaskFilterPage(
  where: Prisma.VideoTaskWhereInput,
  filter: SetFilter,
  userId: string,
  skip: number,
  limit: number,
) {
  const batchSize = 400;
  const ids: string[] = [];
  let cursor: string | undefined;
  let total = 0;

  // Reuse the Prisma list ACL before applying the set predicate. Each batch only
  // reads IDs and the page stays in the order of the unfiltered task list.
  for (;;) {
    const batch = await prisma.videoTask.findMany({
      where,
      orderBy: recentTaskOrder,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: batchSize,
      select: { id: true },
    });
    if (!batch.length) break;
    const matched = new Set((await filterRecentTaskIds(batch.map(task => task.id), filter, userId)).map(task => task.id));
    for (const task of batch) {
      if (!matched.has(task.id)) continue;
      if (total >= skip && ids.length < limit) ids.push(task.id);
      total += 1;
    }
    if (batch.length < batchSize) break;
    cursor = batch[batch.length - 1].id;
  }
  return { ids, total };
}
