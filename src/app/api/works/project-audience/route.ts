import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth/session';
import { mutateProjectWorkAudience, projectAudienceReceipt, projectBackfillCandidates } from '@/lib/works/project-audience';
import { getProjectAccess } from '@/lib/projects/permissions';
import { WorkError } from '@/lib/works/types';
import { endedWorkOperation, workApiUser } from '@/lib/works/operations';
import { worksSchemaReady } from '@/lib/works/source-policy';
import { canUseWorksPreview } from '@/lib/works/rollout.server';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
const id = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(value);
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
function failed(error: unknown) {
  return NextResponse.json({ error: error instanceof WorkError ? error.message : '作品范围暂时无法保存，请核对原操作编号',
    code: error instanceof WorkError ? error.code : 'WORKS_PROJECT_AUDIENCE_UNAVAILABLE' }, { status: error instanceof WorkError ? error.status : 503, headers });
}
export async function GET(request: NextRequest) {
  try {
    const user = await getSession();
    if (!user) throw new WorkError('请先登录', 401, 'WORKS_UNAUTHENTICATED');
    if (!canUseWorksPreview(user)) throw new WorkError('页面暂不可用', 404, 'WORK_PREVIEW_UNAVAILABLE');
    if (!await worksSchemaReady()) throw new WorkError('作品功能正在准备', 503, 'WORKS_SCHEMA_UNAVAILABLE');
    const requestId = request.nextUrl.searchParams.get('requestId');
    if (requestId) {
      if (!uuid(requestId)) throw new WorkError('操作编号无效');
      const receipt = await prisma.workOperation.findUnique({ where: { owner_id_request_id: { owner_id: user.id, request_id: requestId.toLowerCase() } } });
      const ended = receipt && endedWorkOperation(requestId.toLowerCase(), receipt.fingerprint);
      if (ended) return NextResponse.json({ viewerId: user.id, operation: ended }, { headers });
      const result = receipt ? JSON.parse(receipt.result_json) : null;
      if (result && result.action !== 'project-audience') throw new WorkError('原操作编号用于其他内容', 409, 'WORKS_OPERATION_CONFLICT');
      return NextResponse.json({ viewerId: user.id, operation: receipt ? projectAudienceReceipt(requestId.toLowerCase(), receipt.result_json) : null }, { headers });
    }
    const projectId = request.nextUrl.searchParams.get('projectId');
    if (!id(projectId)) throw new WorkError('项目编号无效');
    const access = await getProjectAccess(user, projectId);
    if (!access?.canView) throw new WorkError('无权查看此项目', 403, 'WORKS_PROJECT_FORBIDDEN');
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project || project.status === 'deleted') throw new WorkError('项目不存在', 404);
    const canManage = user.account_type === 'internal' && project.owner_user_id === user.id && project.status === 'active' && project.type === 'team';
    const candidates = canManage ? await projectBackfillCandidates(prisma, user, projectId) : [];
    const privateCount = candidates.filter(row => Boolean(row.private_by_author)).length;
    return NextResponse.json({ viewerId: user.id, projectId, projectType: project.type, audience: project.work_audience,
      expectedUpdatedAt: project.updated_at.toISOString(), canManage, backfillCount: candidates.length - privateCount, privateCount }, { headers });
  } catch (error) { return failed(error); }
}
export async function POST(request: NextRequest) {
  try {
    const user = await workApiUser(request);
    const body = await request.json();
    if (body.viewerId !== user.id || request.headers.get('x-app-session-user') && request.headers.get('x-app-session-user') !== user.id) throw new WorkError('账号已变化，请回原账号核对原操作', 409, 'WORKS_ACTOR_CHANGED');
    if (!id(body.projectId) || !uuid(body.requestId) || ![null, 'team', 'project', 'private'].includes(body.audience)
      || body.backfill !== undefined && typeof body.backfill !== 'boolean' || body.backfill && body.audience !== 'team'
      || typeof body.expectedUpdatedAt !== 'string' || !Number.isFinite(Date.parse(body.expectedUpdatedAt))) throw new WorkError('项目范围设置无效');
    if (!await worksSchemaReady()) throw new WorkError('作品功能正在准备', 503, 'WORKS_SCHEMA_UNAVAILABLE');
    const result = await mutateProjectWorkAudience(user, body);
    return NextResponse.json(result, { headers });
  } catch (error) { return failed(error); }
}
