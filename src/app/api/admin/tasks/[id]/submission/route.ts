import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser, errorJson } from '@/lib/auth/api-helpers';
import { prisma } from '@/lib/prisma';
import { resolveVideoSubmission } from '@/lib/generation-retry/video-reconciliation';
import { getProviderTaskStatus } from '@/lib/provider/video-task-status';
import { finalizeVideoTaskStatus } from '@/lib/video/task-finalizer';
import { enqueueVideoDeliveryJob } from '@/lib/video/delivery-queue';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  let admin;
  try { admin = await getAdminUser(request); } catch { return errorJson('权限不足', 403); }
  const body = await request.json();
  if (!['failed', 'succeeded'].includes(body.outcome) || typeof body.reason !== 'string' || !body.reason.trim()
    || body.reason.length > 400) return errorJson('请填写判定理由并刷新任务状态', 400);
  if (body.outcome === 'failed' && body.providerConfirmedNotAccepted !== true) {
    return errorJson('只有取得服务商明确未受理的证据才能结束原号', 409);
  }
  const task = await prisma.videoTask.findUnique({ where: { id: params.id } });
  if (!task) return errorJson('任务不存在', 404);
  let providerTaskId: string | undefined;
  if (body.outcome === 'succeeded') {
    if (typeof body.providerTaskId !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(body.providerTaskId)) return errorJson('请填写服务商任务号', 400);
    providerTaskId = body.providerTaskId;
    const duplicate = await prisma.videoTask.findFirst({ where: { provider_task_id: providerTaskId, id: { not: task.id } } });
    if (duplicate) return errorJson('该服务商任务号已绑定其他任务', 409);
    const result = await getProviderTaskStatus({ ...task, provider_task_id: providerTaskId! }, { signal: AbortSignal.timeout(30000) });
    if (result.local_status !== 'succeeded' || result.client_request_id && result.client_request_id !== (task.provider_client_request_id || task.id)) return errorJson('服务商成功结果或原请求归属尚未确认', 409);
  }
  const changed = await resolveVideoSubmission(task.id, { providerTaskId, reason: body.reason.trim(), operatorId: admin.id,
    providerConfirmedNotAccepted: body.outcome === 'failed' && body.providerConfirmedNotAccepted === true, expectedUpdatedAt: task.updated_at });
  if (!changed) {
    const current = await prisma.videoTask.findUnique({ where: { id: task.id }, select: { error_code: true, provider_task_id: true } });
    if (body.outcome === 'failed' && current?.error_code === 'VIDEO_SUBMISSION_ENDED') {
      return NextResponse.json({ resolved: true, state: 'ended' });
    }
    if (providerTaskId && current?.provider_task_id === providerTaskId) return NextResponse.json({ resolved: true, state: 'accepted' });
    return errorJson('任务状态已变化，请重新读取原任务', 409);
  }
  if (providerTaskId) {
    const result = await finalizeVideoTaskStatus(task.id, { cacheOnSuccess: false, generateThumbnail: false });
    if (result.task?.local_status === 'succeeded') await enqueueVideoDeliveryJob(task.id, { payload: { source: 'admin_submission_resolution' } });
  }
  return NextResponse.json({ resolved: true });
}
