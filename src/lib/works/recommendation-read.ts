import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { WORK_EDITORIAL_PREFIX } from './editorial';
import { scoreWorkBase, type ScoredWork } from './recommendation-score';

export const workReactionTotalsSql = Prisma.sql`SELECT w.id AS work_id,
  sum(CASE WHEN personal.liked=1 THEN 1 ELSE 0 END) AS likes,
  sum(CASE WHEN personal.favorited=1 THEN 1 ELSE 0 END) AS favorites
  FROM WorkPersonalState personal JOIN Work w ON w.id=personal.work_id AND w.author_id<>personal.owner_id
  JOIN User actor ON actor.id=personal.owner_id AND actor.account_type='internal'`;

export async function readWorkRankingRows(db: Prisma.TransactionClient, now: number): Promise<ScoredWork[]> {
  type Row = { id: string; author_id: string; completed_at: Date; featured_at: number | bigint | null;
    outside_reuses: bigint; project_reuses: bigint; favorites: bigint; likes: bigint; downloads: bigint };
  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    WITH reactions AS (${workReactionTotalsSql} GROUP BY w.id),
    reuse_actors AS (
      SELECT w.id AS work_id,event.actor_id FROM WorkRecommendationEvent event
      JOIN Work w ON w.id=event.work_id AND w.current_version_id=event.media_version_id
      WHERE event.signal IN ('input','retained','method')
      UNION
      SELECT json_extract(receipt.result_json,'$.workId'),receipt.owner_id FROM WorkOperation receipt
      WHERE json_valid(receipt.result_json) AND json_extract(receipt.result_json,'$.kind') IN ('image-template','video-template')
    ), reuses AS (
      SELECT w.id AS work_id, sum(CASE WHEN EXISTS (
        SELECT 1 FROM Project project WHERE project.id=w.project_id AND project.type='team' AND
        (project.owner_user_id=actors.actor_id OR EXISTS (SELECT 1 FROM ProjectMember member
          WHERE member.project_id=project.id AND member.user_id=actors.actor_id AND member.status='active'))
      ) THEN 1 ELSE 0 END) AS project_reuses, count(*) AS total
      FROM reuse_actors actors JOIN Work w ON w.id=actors.work_id AND w.author_id<>actors.actor_id
      JOIN User actor ON actor.id=actors.actor_id AND actor.account_type='internal' GROUP BY w.id
    ), downloads AS (
      SELECT w.id AS work_id,count(DISTINCT event.actor_id) AS total FROM WorkRecommendationEvent event
      JOIN Work w ON w.id=event.work_id AND w.author_id<>event.actor_id AND w.current_version_id=event.media_version_id
      JOIN User actor ON actor.id=event.actor_id AND actor.account_type='internal'
      WHERE event.signal='download' GROUP BY w.id
    )
    SELECT w.id,w.author_id,w.completed_at,
      CASE WHEN json_extract(editorial.value_json,'$.featured')=1
        AND json_extract(editorial.value_json,'$.mediaVersion')=w.current_version_id
        AND json_extract(editorial.value_json,'$.authorId')=w.author_id
        THEN json_extract(editorial.value_json,'$.featuredAt') END AS featured_at,
      coalesce(reuses.total-reuses.project_reuses,0) AS outside_reuses,coalesce(reuses.project_reuses,0) AS project_reuses,
      coalesce(reactions.favorites,0) AS favorites,coalesce(reactions.likes,0) AS likes,coalesce(downloads.total,0) AS downloads
    FROM Work w
    LEFT JOIN reactions ON reactions.work_id=w.id LEFT JOIN reuses ON reuses.work_id=w.id LEFT JOIN downloads ON downloads.work_id=w.id
    LEFT JOIN PlatformSetting editorial ON editorial.key=${WORK_EDITORIAL_PREFIX}||w.id AND json_valid(editorial.value_json)
    WHERE w.current_version_id IS NOT NULL AND w.withdrawn_at IS NULL AND w.discoverable=1`);
  return rows.map(row => {
    const input = { id: row.id, authorId: row.author_id, completedAt: new Date(row.completed_at).getTime(),
      featuredAt: row.featured_at === null ? null : Number(row.featured_at), outsideReuses: Number(row.outside_reuses),
      projectReuses: Number(row.project_reuses), favorites: Number(row.favorites), likes: Number(row.likes), downloads: Number(row.downloads) };
    return { ...input, score: scoreWorkBase(input, now) };
  });
}

let shared: { expires: number; rows: Promise<ScoredWork[]> } | undefined;

export function sharedWorkRankingRows(db: Prisma.TransactionClient, now: number) {
  if (db !== prisma) return readWorkRankingRows(db, now);
  if (!shared || shared.expires <= now) {
    const rows = readWorkRankingRows(db, now).catch(error => {
      if (shared?.rows === rows) shared = undefined;
      throw error;
    });
    shared = { expires: now + 30_000, rows };
  }
  return shared.rows;
}
