import 'server-only';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/lib/auth/session';
import { workAccessSql } from './access';
import { endedWorkOperation } from './operations';
import { audienceRank, projectAudienceMaximum } from './visibility';
import { requireCanonicalWorksAudienceWriter } from './rollout.server';
import { WorkError, type WorkShareAudience } from './types';

export function projectAudienceReceipt(requestId: string, resultJson: string) {
  return { requestId, state: 'committed' as const, result: JSON.parse(resultJson) };
}

export async function projectBackfillCandidates(db: Prisma.TransactionClient, user: SessionUser, projectId: string) {
  const access = await workAccessSql(db, user);
  return db.$queryRaw<Array<{ id: string; private_by_author: bigint }>>(Prisma.sql`WITH ${access.ctes}
    SELECT w.id, CASE WHEN visibility.audience='private' OR w.withdrawn_at IS NOT NULL THEN 1 ELSE 0 END AS private_by_author
    FROM Work w ${access.joins}
    WHERE w.project_id=${projectId} AND work_author.account_type='internal' AND (${access.sourceFresh})
      AND (${access.visibility.effective})<>'team' ORDER BY w.id`);
}

export async function mutateProjectWorkAudience(user: SessionUser, body: {
  projectId: string; requestId: string; audience: WorkShareAudience | null; expectedUpdatedAt: string; backfill?: boolean;
}) {
  const requestId = body.requestId.toLowerCase();
  const fingerprint = createHash('sha256').update(JSON.stringify(['project-audience', body.projectId, body.audience, body.expectedUpdatedAt, ...(body.backfill ? [true] : [])])).digest('hex');
  return prisma.$transaction(async db => {
    const actor = await db.user.findUnique({ where: { id: user.id }, select: { status: true, account_type: true, expires_at: true } });
    if (!actor || actor.status !== 'active' || actor.account_type !== 'internal' || actor.expires_at && actor.expires_at <= new Date()) throw new WorkError('当前账号不能修改项目范围', 403, 'WORKS_PROJECT_FORBIDDEN');
    const receipt = await db.workOperation.findUnique({ where: { owner_id_request_id: { owner_id: user.id, request_id: requestId } } });
    if (receipt) {
      if (endedWorkOperation(requestId, receipt.fingerprint)) throw new WorkError('此原操作已结束', 409, 'WORK_OPERATION_ENDED');
      if (receipt.fingerprint !== fingerprint) throw new WorkError('原操作编号已用于不同内容，请核对原回执', 409, 'WORKS_OPERATION_CONFLICT');
      return { ...JSON.parse(receipt.result_json), operation: projectAudienceReceipt(requestId, receipt.result_json) };
    }
    requireCanonicalWorksAudienceWriter();
    const project = await db.project.findUnique({ where: { id: body.projectId } });
    if (!project || project.owner_user_id !== user.id || project.status !== 'active' || !['team', 'personal'].includes(project.type)) throw new WorkError('仅项目所有者可修改本项目的作品范围', 403, 'WORKS_PROJECT_FORBIDDEN');
    if (project.type === 'personal' && body.audience !== 'private') throw new WorkError('个人项目仅本人可见');
    const now = new Date();
    const oldCeiling = audienceRank(projectAudienceMaximum(project, 'video'));
    const newCeiling = audienceRank(projectAudienceMaximum({ ...project, work_audience: body.audience }, 'video'));
    const backfill = body.backfill && project.type === 'team' ? await projectBackfillCandidates(db, user, project.id) : [];
    const openedIds = backfill.filter(row => !row.private_by_author).map(row => row.id);
    const changed = await db.project.updateMany({ where: { id: project.id, owner_user_id: user.id, status: 'active', updated_at: new Date(body.expectedUpdatedAt) }, data: { work_audience: body.audience } });
    if (changed.count !== 1) throw new WorkError('项目已更新，请重新读取后保存；本次未覆盖', 409, 'WORKS_PROJECT_CONFLICT');
    if (newCeiling > oldCeiling) await db.workProjectAudienceFence.create({ data: { project_id: project.id, ceiling: oldCeiling, created_at: now } });
    if (body.backfill) {
      if (openedIds.length) await db.$executeRaw(Prisma.sql`INSERT INTO WorkVisibility(work_id,audience,audience_changed_at)
        SELECT value,'team',${now} FROM json_each(${JSON.stringify(openedIds)}) WHERE 1=1
        ON CONFLICT(work_id) DO UPDATE SET audience=excluded.audience,audience_changed_at=excluded.audience_changed_at`);
      await db.operationLog.create({ data: { operator_id: user.id, action: 'works_project_audience_backfill',
        target_type: 'Project', target_id: project.id, created_at: now,
        detail: JSON.stringify({ count: openedIds.length, workIds: openedIds }) } });
    }
    const fresh = await db.project.findUniqueOrThrow({ where: { id: project.id }, select: { updated_at: true } });
    const committed = { action: 'project-audience', viewerId: user.id, projectId: project.id, projectType: project.type, audience: body.audience,
      expectedUpdatedAt: fresh.updated_at.toISOString(), canManage: project.type === 'team', openedCount: openedIds.length };
    const row = await db.workOperation.create({ data: { owner_id: user.id, request_id: requestId, fingerprint, result_json: JSON.stringify(committed) } });
    return { ...committed, operation: projectAudienceReceipt(requestId, row.result_json) };
  }, { timeout: 15_000 });
}
