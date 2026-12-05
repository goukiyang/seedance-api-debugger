import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { deleteStudioResult, listStudioTasks, cancelQueuedChannelTask, StudioError, submitStudioBatch, studioBusinessErrorStatus } from '@/lib/image-studio/tasks';
import { canAccessImageTemplates, isExternalImageStudioActor } from '@/lib/image-studio/access';
import { externalStudioErrorMessage } from '@/lib/image-studio/external-task-projection';
import { ContextVersionError } from '@/lib/image-studio/context-version';
import { studioTemplateEntrySnapshot } from '@/lib/image-studio/viewer-receipts';
import { QueueCapacityError, QueueMaintenanceError } from '@/lib/image-studio/queue-capacity';
import { ImageGenerationChannelError } from '@/lib/integrations/image-generation';
import { listStudioResultFeed } from '@/lib/image-studio/result-feed';
import { StudioPinError } from '@/lib/image-studio/result-pins';
import { STUDIO_RESULT_FEED } from '@/lib/image-studio/result-pin-types';
import { requestStudioAsyncRecheck, StudioAsyncRecoveryError } from '@/lib/image-studio/async-recovery';
import { VideoFeishuError } from '@/lib/video/feishu-contract';
import { videoFeishuErrorText } from '@/lib/video/feishu-errors';
import { submitStudioWithCurrentPricing, logImagePricingFailure } from '@/lib/image-studio/billing-quote-service';
import { activeStudioTaskPage } from '@/lib/image-studio/active-tasks';
import { readStudioTaskRestoredSettings, studioTaskDTOs } from '@/lib/image-studio/tasks';
import { prisma } from '@/lib/prisma';
import { validStudioModuleId } from '@/lib/image-studio/modules';
import { projectStudioTaskSummary, STUDIO_TASK_SUMMARY } from '@/lib/image-studio/task-summary';
import { observeOperation } from '@/lib/performance/server-operations';
import { studioTemplateTaskWhere } from '@/lib/image-studio/task-visibility';
import { isPrivatePromptError } from '@/lib/security/private-prompts.server';
import { rejectStudioSubmission, studioSubmitFailureDetail, StudioSubmitReceiptError, validStudioSubmitRequestId } from '@/lib/image-studio/submit-receipts.server';
import { characterLabTaskBatchIds } from '@/lib/character-lab/task-source';
import { assertStudioActor, resolveSharedStudioModule, studioMethodHistoryModuleId } from '@/lib/image-studio/shared-contract';
import { readSharedStudioSnapshot } from '@/lib/image-studio/read-snapshot';
import { StudioSharingError } from '@/lib/image-studio/shared-command-storage';
import { RestoredStudioSettingsError } from '@/lib/image-studio/restored-settings';
import { StudioTaskSettingsError } from '@/lib/image-studio/task-settings';
import { StudioStyleError } from '@/lib/image-studio/style-groups';

export const dynamic = 'force-dynamic';
export async function PATCH(request: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  if (user.status !== 'active' || !canAccessImageTemplates(user)) return NextResponse.json({ error: '无权操作图片任务' }, { status: 403 });
  let recheck = false;
  try {
    const body = await request.json();
    if (body.action === 'recheck') {
      recheck = true;
      if (typeof body.id !== 'string' || !/^[a-zA-Z0-9-]{1,120}$/.test(body.id)
        || typeof body.requestId !== 'string' || body.requestId.length > 180) throw new StudioError('原任务核对参数无效', 400);
      const result = await requestStudioAsyncRecheck(user.id, body.id, body.requestId);
      return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    }
    if (body.action !== 'cancel' || typeof body.id !== 'string' || !/^[a-zA-Z0-9-]{1,120}$/.test(body.id)) throw new StudioError('取消参数无效', 400);
    const cancelled = await cancelQueuedChannelTask(user.id, body.id);
    return NextResponse.json({ cancelled, message: '未受理排队任务已取消，原记录保留；没有取消供应商任务' });
  } catch (error) {
    const expected = error instanceof StudioError || error instanceof StudioAsyncRecoveryError;
    return NextResponse.json({ error: expected ? error.message : recheck
      ? '原任务核对状态暂未确认，请刷新原记录；没有重新生成或改变费用预留'
      : '取消未确认，请重新读取原任务；未承诺释放费用',
    ...(error instanceof StudioAsyncRecoveryError ? { code: error.code } : {}) },
    { status: expected ? error.status : 503, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  }
}
export async function DELETE(request: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  if (!canAccessImageTemplates(user)) return NextResponse.json({ error: '图片不存在或无权访问' }, { status: 404 });
  try { await deleteStudioResult(user.id, (await request.json()).id); return NextResponse.json({ deleted: true }); }
  catch (error) {
    if (error instanceof StudioError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: '删除未确认，请重试；不会重复删除其他图片' }, { status: 503 });
  }
}
export async function GET(request: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  if (!canAccessImageTemplates(user)) return NextResponse.json({ error: '当前账号没有图片使用权限' }, { status: 403 });
  try {
    const params = request.nextUrl.searchParams;
    const moduleId = params.get('moduleId') || undefined;
    const summary = params.get('projection') === STUDIO_TASK_SUMMARY;
    const observed = observeOperation(params.get('active') === '1' ? 'studio.active' : 'studio.tasks');
    if (summary && params.has('id')) {
      const ids = Array.from(new Set(params.getAll('id')));
      if (ids.length > 24 || ids.some(id => !/^[a-zA-Z0-9-]{1,120}$/.test(id))
        || moduleId && !validStudioModuleId(moduleId, user.id)) throw new StudioError('记录查询无效');
      const [excludedToolBatches, historyModuleId] = await Promise.all([
        characterLabTaskBatchIds(user.id, prisma), moduleId ? studioMethodHistoryModuleId(user, moduleId) : undefined,
      ]);
      let rows = await prisma.imageStudioTask.findMany({ where: { AND: [
        studioTemplateTaskWhere(user.id, moduleId, false, excludedToolBatches, historyModuleId), { id: { in: ids } },
      ] } });
      if (params.get('liked') === '1') {
        const marks = await prisma.contentReaction.findMany({ where: { user_id: user.id,
          content_key: { in: rows.flatMap(row => row.asset_id ? [`asset:${row.asset_id}`] : []) },
          OR: [{ liked: true }, { favorited: true }] }, select: { content_key: true } });
        const liked = new Set(marks.map(mark => mark.content_key));
        rows = rows.filter(row => row.asset_id && liked.has(`asset:${row.asset_id}`));
      }
      const tasks = (await studioTaskDTOs(user.id, user.role === 'admin', rows)).map(projectStudioTaskSummary);
      observed({ rows: tasks.length });
      return NextResponse.json({ projection: STUDIO_TASK_SUMMARY, viewerId: user.id, tasks, requestedIds: ids },
        { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    }
    if (summary && params.get('active') === '1') {
      if (moduleId && !validStudioModuleId(moduleId, user.id)) throw new StudioError('模块编号无效');
      const page = await activeStudioTaskPage(user.id, moduleId, params.get('cursor') || undefined);
      const rows = await prisma.imageStudioTask.findMany({ where: { id: { in: page.ids }, owner_id: user.id, deleted_at: null } });
      const tasks = (await studioTaskDTOs(user.id, user.role === 'admin', rows)).map(projectStudioTaskSummary);
      const result = { projection: STUDIO_TASK_SUMMARY, viewerId: user.id, tasks, nextCursor: page.nextCursor };
      observed({ rows: tasks.length, bytes: Buffer.byteLength(JSON.stringify(result)) });
      return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
    }
    const likedOnly = params.get('liked') === '1';
    const entering = !likedOnly && params.get('attention') === 'entry' && moduleId && !params.has('cursor') && !params.has('taskId') && !params.has('requestId');
    const entrySnapshot = entering ? await studioTemplateEntrySnapshot(user.id, moduleId) : undefined;
    const pinnedFeed = params.get('feed') === STUDIO_RESULT_FEED && moduleId && !params.has('taskId') && !params.has('requestId');
    const taskId = params.get('taskId') || undefined;
    const requestId = params.get('requestId') || undefined;
    const historyModuleId = moduleId && taskId && !requestId && validStudioModuleId(moduleId, user.id)
      ? await studioMethodHistoryModuleId(user, moduleId) : undefined;
    const result = pinnedFeed
      ? await listStudioResultFeed(user, moduleId, params.get('cursor') || undefined, likedOnly)
      : await listStudioTasks(user.id, params.get('cursor') || undefined, moduleId, user.role === 'admin', taskId, requestId, likedOnly, historyModuleId);
    const verifyRestore = params.get('restore') === '1';
    if (verifyRestore) {
      if (!moduleId || !taskId || requestId || !result.tasks.some(task => task.id === taskId)) {
        throw new StudioError('原记录或当前工作区不可用，当前输入保留', 403);
      }
      await readSharedStudioSnapshot(async tx => {
        const actor = await assertStudioActor(user.id, tx);
        if (isExternalImageStudioActor(actor)) throw new StudioError('只能将本人参数用于当前可用模板', 403);
        const shared = await resolveSharedStudioModule(actor, moduleId, tx);
        await readStudioTaskRestoredSettings(actor, moduleId, taskId, shared, tx);
      });
    }
    const response = { ...result, ...(verifyRestore ? { restoreVerified: true } : {}),
      ...(summary ? { projection: STUDIO_TASK_SUMMARY, tasks: result.tasks.map(projectStudioTaskSummary) } : {}),
      ...(likedOnly ? { viewerId: user.id } : {}), ...(entrySnapshot ? { entrySnapshot } : {}) };
    observed({ rows: result.tasks.length, bytes: Buffer.byteLength(JSON.stringify(response)) });
    return NextResponse.json(response, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  }
  catch (error) {
    const expected = error instanceof StudioError || error instanceof StudioPinError
      || error instanceof StudioSharingError || error instanceof RestoredStudioSettingsError;
    return NextResponse.json({
      error: expected ? error.message : '生成记录读取失败，请重试',
      ...(error instanceof StudioPinError && error.code ? { code: error.code } : {}),
    }, { status: expected ? error.status : 503, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  }
}
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const user = await getSession();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  if (!canAccessImageTemplates(user)) return NextResponse.json({ error: '当前账号没有图片使用权限' }, { status: 403 });
  let body: Record<string, unknown> | undefined;
  try {
    const input: unknown = await request.json();
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new StudioError('提交内容无效');
    body = input as Record<string, unknown>;
    if (body.currentFixedPricing !== undefined) {
      const result = await submitStudioWithCurrentPricing(user.id, body);
      return NextResponse.json(result, { status: 'batchId' in result ? 202 : 200,
        headers: { 'Cache-Control': 'private, no-store' } });
    }
    const batchId = await submitStudioBatch(user.id, body);
    return NextResponse.json({ batchId }, { status: 202 });
  } catch (error) {
    const expected = error instanceof VideoFeishuError || error instanceof ImageGenerationChannelError
      || error instanceof QueueCapacityError || error instanceof QueueMaintenanceError || error instanceof StudioError
      || error instanceof ContextVersionError || error instanceof StudioSubmitReceiptError || isPrivatePromptError(error)
      || error instanceof StudioSharingError || error instanceof RestoredStudioSettingsError || error instanceof StudioTaskSettingsError || error instanceof StudioStyleError;
    const insufficientCredits = error instanceof Error && error.message.startsWith('点数不足');
    const detail = studioSubmitFailureDetail(error);
    const requestId = validStudioSubmitRequestId(body?.requestId) ? body.requestId : undefined;
    logImagePricingFailure('acceptance', error, startedAt, requestId, detail.stage);
    // A failed database/transport or an HTTP code never proves that nothing was accepted.
    const receipt = requestId && (expected || insufficientCredits)
      ? await rejectStudioSubmission(user.id, requestId, detail).catch(() => null) : null;
    const status = expected ? error.status : error instanceof SyntaxError ? 400
      : insufficientCredits ? 409 : studioBusinessErrorStatus(error) || 503;
    const message = error instanceof VideoFeishuError ? videoFeishuErrorText(error.code)
      : expected || insufficientCredits ? (error as Error).message
        : error instanceof SyntaxError ? '提交内容无效'
          : '提交结果待确认，请查询这次提交，不要重复新建任务';
    return NextResponse.json({ error: isExternalImageStudioActor(user) ? externalStudioErrorMessage(status, insufficientCredits) : message, code: receipt?.code || detail.code,
      ...(requestId ? { requestId } : {}), ...(receipt ? { receipt, submitted: false } : {}) },
    { status, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  }
}
