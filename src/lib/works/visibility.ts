import { Prisma } from '@prisma/client';
import type { WorkShareAudience } from './types';

const ranks = { private: 0, project: 1, team: 2 } as const;
export const audienceRank = (audience: WorkShareAudience) => ranks[audience];

export function projectAudienceMaximum(project: { type: string; work_audience: string | null } | null, medium: string): WorkShareAudience {
  if (project?.type === 'team') {
    if (project.work_audience === 'project' || project.work_audience === 'private') return project.work_audience;
    return project.work_audience === null || project.work_audience === 'team' ? 'team' : 'private';
  }
  return project?.type === 'personal' || (!project && medium === 'image') ? 'team' : 'private';
}

const rankSql = (audience: Prisma.Sql) => Prisma.sql`CASE ${audience}
  WHEN 'private' THEN 0 WHEN 'project' THEN 1 WHEN 'team' THEN 2 ELSE 3 END`;

export function workVisibilitySql(frozen: Prisma.Sql) {
  const original = Prisma.sql`CASE WHEN ${frozen} THEN w.audience ELSE 'source' END`;
  const choice = Prisma.sql`COALESCE(visibility.audience,${original})`;
  const maximum = Prisma.sql`CASE
    WHEN work_author.account_type IS NOT 'internal' THEN 'private'
    WHEN project_source.type='team' THEN CASE
      WHEN project_source.work_audience IS NULL THEN 'team'
      WHEN project_source.work_audience IN ('team','project','private') THEN project_source.work_audience
      ELSE 'private' END
    WHEN project_source.type='personal' OR (w.project_id IS NULL AND w.medium='image') THEN 'team'
    ELSE 'private' END`;
  const projectCeiling = Prisma.sql`CASE WHEN project_source.type='team' THEN ${rankSql(maximum)}
    WHEN project_source.type='personal' AND visibility.audience IS NULL THEN 0
    WHEN visibility.audience IS NOT NULL THEN ${rankSql(maximum)}
    ELSE 2 END`;
  // A widening preserves the previous ceiling for earlier grants, including in-flight frozen policies.
  const historicalCeiling = Prisma.sql`COALESCE((SELECT min(fence.ceiling)
    FROM WorkProjectAudienceFence fence WHERE fence.project_id=w.project_id AND fence.created_at >
      COALESCE(visibility.audience_changed_at,policy.captured_at,w.admitted_at)),2)`;
  const ceiling = Prisma.sql`min(${projectCeiling},${historicalCeiling})`;
  const effective = Prisma.sql`CASE
    WHEN work_author.account_type IS NOT 'internal' OR w.withdrawn_at IS NOT NULL THEN 'private'
    WHEN min(${rankSql(choice)},${ceiling})=0 THEN 'private'
    WHEN ${choice}='source' THEN 'source'
    WHEN min(${rankSql(choice)},${ceiling})=1 THEN 'project' ELSE 'team' END`;
  return { choice, ceiling, effective, maximum };
}
