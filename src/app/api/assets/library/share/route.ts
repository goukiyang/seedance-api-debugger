import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { workAccessSql } from '@/lib/works/access';
import { workApiError, workApiUser, workJson } from '@/lib/works/operations';
import type { WorkAudience, WorkShareAudience } from '@/lib/works/types';

export const dynamic = 'force-dynamic';

type SharedAudience = Exclude<WorkShareAudience, 'private'>;

export type AssetWorkShare = {
  workId: string;
  mediaVersion: string;
  revision: number;
  sharedAudience: SharedAudience | null;
  canWithdraw?: boolean;
  enableAudience: SharedAudience | null;
  reason: string | null;
};

type ShareRow = {
  id: string;
  media_id: string;
  revision: number | bigint;
  medium: string;
  effective_audience: WorkAudience;
  max_audience: WorkShareAudience;
  selected_audience: WorkAudience;
  team_project: number | bigint | null;
  preview_ready: number | bigint;
  can_withdraw: number | bigint;
};

export async function GET(request: Request) {
  try {
    const user = await workApiUser(request);
    const item = new URL(request.url).searchParams.get('content');
    const source = /^(asset|video_task|multiview_work):([a-zA-Z0-9_-]{1,180})$/.exec(item || '');
    if (!source) return workJson({ error: '请选择一件成品' }, 400);

    const [, kind, id] = source;
    const match = kind === 'asset'
      ? Prisma.sql`w.source_kind IN ('image_task','upload_asset')
          AND v.id IN (SELECT id FROM WorkMediaVersion WHERE asset_id = ${id})`
      : Prisma.sql`w.source_kind = ${kind} AND w.source_id = ${id}
          AND w.output_role = ${kind === 'multiview_work' ? 'collage' : 'output'}`;

    const access = await workAccessSql(prisma, user);
    const rows = await prisma.$queryRaw<ShareRow[]>(Prisma.sql`
      WITH ${access.ctes}
      SELECT w.id, v.id AS media_id, w.revision, w.medium, w.withdrawn_at IS NULL AS can_withdraw,
        (${access.visibility.effective}) AS effective_audience,
        (${access.visibility.maximum}) AS max_audience, (${access.visibility.choice}) AS selected_audience,
        project_source.type = 'team' AS team_project,
        (v.preview_status = 'ready' AND
          CASE WHEN w.medium = 'video' THEN v.preview_url ELSE v.thumbnail_url END IS NOT NULL) AS preview_ready
      FROM Work w ${access.joins}
      WHERE (${match}) AND (${access.owner}) AND (${access.sourceFresh})
        AND (w.project_id IS NULL OR project_source.status <> 'deleted')
      LIMIT 2`);

    if (rows.length !== 1) {
      const reason = rows.length > 1 ? '此资产对应多件作品，请在作品广场分别设置' : '此资产暂无可管理的广场作品';
      return workJson({ viewerId: user.id, share: null, reason });
    }

    const row = rows[0];
    const { effective_audience: effective, max_audience: maximum } = row;
    const sharedAudience = effective === 'team' || effective === 'project' ? effective
      : effective === 'source' && row.team_project && row.medium === 'video' ? 'project' : null;
    const intendedAudience = maximum === 'private' ? null
      : row.selected_audience === 'project' && row.team_project ? 'project' : maximum;
    const canPreview = Boolean(row.preview_ready) || row.medium === 'video' && intendedAudience === 'project';
    const share: AssetWorkShare = {
      workId: row.id,
      mediaVersion: row.media_id,
      revision: Number(row.revision),
      sharedAudience,
      canWithdraw: Boolean(row.can_withdraw),
      enableAudience: canPreview ? intendedAudience : null,
      reason: intendedAudience === null ? '当前项目或账号限制分享'
        : canPreview ? null : '成品预览尚未就绪',
    };
    return workJson({ viewerId: user.id, share });
  } catch (error) {
    return workApiError(error, 'read');
  }
}
