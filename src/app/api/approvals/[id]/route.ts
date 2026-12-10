import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth/session';
import { AuthError } from '@/lib/auth/session';
import { assertCanManageProject, logProjectAction } from '@/lib/projects/permissions';
import { decideApproval } from '@/lib/approvals';
import { projectSelectedMultiviewTask } from '@/lib/video/multiview-task-privacy';
import { CustomerApiError, isMemberApiSessionWrite, MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL } from '@/lib/customer-api/auth';

export const dynamic = 'force-dynamic';

const APPROVAL_INCLUDE = {
  project: { select: { id: true, name: true, type: true, status: true, owner_user_id: true } },
  videoCard: { select: { id: true, title: true, status: true, project_id: true } },
  task: { select: { id: true, source_metadata_json: true, prompt: true, local_status: true } },
  requester: { select: { id: true, name: true, username: true, email: true, avatar_url: true, account_type: true } },
  approver: { select: { id: true, name: true, username: true, email: true, avatar_url: true, account_type: true } },
} as const;

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function parseDate(value: unknown) {
  if (!value) return undefined;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

    const approval = await prisma.approvalRecord.findUnique({
      where: { id: params.id },
      include: { project: true },
    });
    if (!approval) return NextResponse.json({ error: '审批记录不存在' }, { status: 404 });
    if ([MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL].includes(approval.type)) {
      if (user.role !== 'admin') return NextResponse.json({ error: '只有管理员可以审批 API 使用权限。' }, { status: 403 });
      if (!isMemberApiSessionWrite(request, user.id)) {
        return NextResponse.json({ error: '请在原账号下打开审批。' }, { status: 403 });
      }
    }

    if (user.role !== 'admin') {
      if (!approval.project_id) return NextResponse.json({ error: '无权处理此审批' }, { status: 403 });
      const access = await assertCanManageProject(user, approval.project_id);
      if (!access.canManageProject) return NextResponse.json({ error: '无权处理此审批' }, { status: 403 });
    }

    const body = await request.json();
    const action = body.action === 'reject' ? 'reject' : body.action === 'approve' ? 'approve' : null;
    if (!action) return NextResponse.json({ error: 'action 必须是 approve 或 reject' }, { status: 400 });

    if (action === 'reject' && [MEMBER_API_APPROVAL, MEMBER_MODEL3D_API_APPROVAL].includes(approval.type) && approval.requester_user_id === user.id) {
      return NextResponse.json({ error: '不能拒绝自己的 API 申请。' }, { status: 403 });
    }

    const updated = await prisma.$transaction(async (tx) => decideApproval(tx, {
      approvalId: params.id,
      approverUserId: user.id,
      action,
      decisionSource: 'web',
      reason: optionalString(body.reason),
      expiresAt: parseDate(body.expires_at ?? body.expiresAt),
    }));

    await logProjectAction(user.id, `approval_${action}`, 'approval', params.id, {
      type: approval.type,
      project_id: updated.project_id,
      video_card_id: updated.video_card_id,
    });

    const serializable = await prisma.approvalRecord.findUnique({
      where: { id: updated.id },
      include: APPROVAL_INCLUDE,
    });

    return NextResponse.json({ approval: serializable ? { ...serializable,
      task: serializable.task ? projectSelectedMultiviewTask(serializable.task) : null,
    } : null }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof AuthError || error instanceof CustomerApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('[Approvals] Decide error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
