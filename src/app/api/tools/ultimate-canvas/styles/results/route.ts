import { withLegacyImageReasons } from '@/lib/image-studio/provider-error-evidence';
import { imageIssue } from '@/lib/image-studio/image-issue.cjs';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError } from '@/lib/auth/session';
import { defaultStudioModuleId, validStudioModuleId } from '@/lib/image-studio/modules';
import { imageBillingPending, imageBillingView } from '@/lib/image-studio/billing-contract';
import { publicImageTaskStatus, cancelQueuedChannelTask, StudioError } from '@/lib/image-studio/tasks';
import { historicalImageSupplier } from '@/lib/image-studio/channel-history';
import { studioAssetUrl } from '@/lib/image-studio/media';
import { readWorkspaceForTab } from '@/lib/assets/workspace';
import { readLegacyCanvasWorkspace, resolveCanvasWorkspaceScope, writeCanvasWorkspace } from '@/lib/canvas-workspace';
import { canvasAssetSourceVersion } from '@/lib/canvas-reference-inputs';
import { attachAssetToSiteReferenceImage } from '@/lib/assets/reference-import';
import {
  assertCanvasStyleContext, canvasStyleBatchId, canvasStyleFailure, canvasStyleJson,
  parseCanvasStyleContext, readCanvasStyleJson, requireCanvasStyleUser,
} from '@/lib/canvas-style-bridge';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9-]{16,80}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireCanvasStyleUser();
    const body = await readCanvasStyleJson(request);
    const context = parseCanvasStyleContext(body);
    await assertCanvasStyleContext(user, context);

    const moduleId = typeof body.moduleId === 'string' ? body.moduleId : '';
    if (!validStudioModuleId(moduleId, user.id)) throw new AuthError('风格模板模块编号无效', 400);
    const unframed = moduleId === defaultStudioModuleId(user.id);
    const studioModule = unframed ? null : await prisma.imageStudioModule.findFirst({ where: { id: moduleId, owner_id: user.id }, select: { id: true } });
    if (!unframed && !studioModule) throw new AuthError('风格模板模块不存在或无权使用', 404);
    const requestId = typeof body.requestId === 'string' ? body.requestId : '';
    if (!REQUEST_ID_PATTERN.test(requestId)) throw new AuthError('生成请求编号无效', 400);
    const expectedBatchId = canvasStyleBatchId(user.id, requestId);
    if (body.batchId !== undefined && body.batchId !== null
      && (typeof body.batchId !== 'string' || body.batchId !== expectedBatchId)) {
      throw new AuthError('生成批次编号与请求不匹配', 400);
    }
    if (body.count !== undefined && (!Number.isInteger(body.count) || Number(body.count) < 1 || Number(body.count) > 8)) {
      throw new AuthError('生成张数无效', 400);
    }

    const tasks = await prisma.imageStudioTask.findMany({
      where: { owner_id: user.id, module_id: unframed ? null : moduleId, batch_id: expectedBatchId, deleted_at: null },
      orderBy: { ordinal: 'asc' },
      select: { id: true, status: true, asset_id: true, error: true, ordinal: true, owner_id: true, snapshot_json: true,
        billing_status: true, actual_amount_micros: true, actual_credits: true, billing_contract_json: true },
    }).then(rows => withLegacyImageReasons(rows));
    if (!tasks.length) {
      return canvasStyleJson({ status: 'not_found', pending: false, assets: [], completedCount: 0, totalCount: 0 });
    }
    if (body.count !== undefined && Number(body.count) !== tasks.length) {
      throw new AuthError('生成批次数量与提交记录不匹配', 409);
    }
    if (body.action === 'cancel-queued') {
      let cancelled = 0;
      for (const task of tasks.filter(task => task.status === 'channel_queued')) {
        try { if (await cancelQueuedChannelTask(user.id, task.id)) cancelled++; }
        catch (error) { if (!(error instanceof StudioError && error.status === 409)) throw error; }
      }
      return canvasStyleJson({ cancelled, retained: tasks.length - cancelled,
        message: '只取消可证明未请求上游的通道排队任务；已受理、已完成或未知结果的任务保留，未停止供应商或重发生成' });
    }
    const billing = tasks.map(task => ({ taskId: task.id, assetId: task.asset_id,
      billing: imageBillingView(task, user.id, user.role === 'admin') }));
    const billingPending = billing.some(item => imageBillingPending(item.billing));
    if (body.action === 'billing') return canvasStyleJson({ billing, billingPending });

    const succeeded = tasks.filter(task => task.status === 'succeeded' && task.asset_id);
    const assetIds = succeeded.map(task => task.asset_id!).filter((id, index, list) => list.indexOf(id) === index);
    const assets = assetIds.length ? await prisma.asset.findMany({
      where: { id: { in: assetIds }, owner_id: user.id, status: 'active', type: 'image' },
    }) : [];
    const assetById = new Map(assets.map(asset => [asset.id, asset]));
    const outputByAsset = new Map<string, {
      assetId: string; referenceImageId: string; workspaceAssetId: string;
      originalUrl: string; thumbnailUrl: string; width: number | null; height: number | null;
      sourceVersion: string;
    }>();
    const outputErrors: string[] = [];

    if (assets.length) {
      for (const task of succeeded) {
        const assetId = task.asset_id!;
        const asset = assetById.get(assetId);
        if (!asset) {
          outputErrors.push('有已完成图片当前不可用，请联系管理员。');
          continue;
        }
        try {
          const attachedResult = await prisma.$transaction(async db => {
          if (!context.documentId || !context.nodeId) throw new AuthError('原结果缺少画布目标，未重新分配工作区', 409);
          await assertCanvasStyleContext(user, context, db);
          const scope = await resolveCanvasWorkspaceScope(user, { projectId: context.projectId, documentId: context.documentId,
            cardId: context.cardId, nodeId: context.nodeId, purpose: 'reference' }, db);
          const freshAsset = await db.asset.findFirst({ where: { id: assetId, owner_id: user.id, status: 'active', type: 'image' } });
          if (!freshAsset || canvasAssetSourceVersion(freshAsset) !== canvasAssetSourceVersion(asset)) throw new AuthError('原结果素材已变化，未重新关联', 409);
          const legacy = await readLegacyCanvasWorkspace(scope, context.nodeId, undefined, db);
          const canonical = await readWorkspaceForTab(scope.workspace_key, user.id, db);
          let referenceImageId = '', workspaceAssetId = '';
          for (const originalWorkspaceId of Array.from(new Set([canonical?.id, legacy?.id].filter((id): id is string => Boolean(id))))) {
          const existingLink = await db.workspaceAsset.findUnique({
            where: { workspace_id_asset_id: { workspace_id: originalWorkspaceId, asset_id: assetId } },
            select: { id: true, reference_image_id: true },
          });
          if (existingLink?.reference_image_id) {
            const existingReference = await db.referenceImage.findFirst({
              where: { id: existingLink.reference_image_id, asset_id: assetId, status: 'active', album: { status: { not: 'deleted' } } },
              select: { id: true, source_content_id: true },
            });
            if (existingReference) {
              if (referenceImageId || existingReference.source_content_id && existingReference.source_content_id !== context.nodeId) throw new AuthError('原结果关联有歧义，未重新绑定', 409);
              referenceImageId = existingReference.id;
              workspaceAssetId = existingLink.id;
            } else throw new AuthError('原结果关联已失效，未重新绑定', 409);
          }
          }
          if (!referenceImageId) {
            const workspaceId = (await writeCanvasWorkspace(scope, db)).id;
            const attached = await attachAssetToSiteReferenceImage({
              db,
              user,
              workspaceId,
              projectId: context.projectId,
              sourceRequestId: context.nodeId,
              sourceLabel: '无限画布风格库生成',
              role: 'reference_image',
              albumName: '无限画布上传素材',
              albumDescription: '无限画布上传并自动归档的参考素材',
              metadataSource: 'ultimate_canvas_style_gallery',
            }, assetId);
            referenceImageId = attached.referenceImageId;
            workspaceAssetId = attached.workspaceAssetId;
          }
          return { referenceImageId, workspaceAssetId };
          });
          outputByAsset.set(assetId, {
            assetId,
            ...attachedResult,
            originalUrl: studioAssetUrl(assetId),
            thumbnailUrl: studioAssetUrl(assetId, true),
            width: asset.width,
            height: asset.height,
            sourceVersion: canvasAssetSourceVersion(asset),
          });
        } catch (error) {
          if (error instanceof AuthError) throw error;
          outputErrors.push('部分成功图片暂时未能加入当前素材区，查询时会继续尝试。');
        }
      }
    }

    const activeTasks = tasks.filter(task => ['queued', 'running'].includes(publicImageTaskStatus(task.status)));
    const unconfirmedTasks = tasks.filter(task => !['queued', 'running', 'succeeded', 'failed', 'cancelled'].includes(publicImageTaskStatus(task.status)));
    const attachmentPending = succeeded.some(task => !outputByAsset.has(task.asset_id!));
    const pending = activeTasks.length > 0 || unconfirmedTasks.length > 0 || attachmentPending;
    const completedCount = tasks.length - activeTasks.length - unconfirmedTasks.length;
    const succeededCount = tasks.filter(task => task.status === 'succeeded').length;
    const missingOutputCount = succeededCount - outputByAsset.size;
    if (missingOutputCount > 0) outputErrors.push('有已完成图片当前不可用或尚未加入素材区。');
    const taskErrors = tasks.flatMap((task, index) => {
      const status = publicImageTaskStatus(task.status);
      const message = imageIssue(status, task.error)?.message ?? task.error;
      if (status === 'succeeded' || !message) return [];
      return [tasks.length > 1 ? `第 ${index + 1} 张：${message}` : message];
    });
    const errors = Array.from(new Set([...taskErrors, ...outputErrors])).join('\n').slice(0, 1200);
    const status = unconfirmedTasks.length > 0 ? 'unconfirmed' : pending
      ? (activeTasks.length > 0 && activeTasks.every(task => publicImageTaskStatus(task.status) === 'queued') ? 'queued' : 'running')
      : outputByAsset.size > 0 ? 'succeeded' : 'failed';
    const orderedAssets = succeeded.flatMap(task => {
      const result = task.asset_id ? outputByAsset.get(task.asset_id) : null;
      return result ? [result] : [];
    });

    return canvasStyleJson({
      status,
      pending,
      submission_unconfirmed: unconfirmedTasks.length > 0,
      activeCount: activeTasks.length,
      assets: orderedAssets,
      snapshot: historicalImageSupplier(tasks[0].snapshot_json),
      ...(errors ? { error: errors } : {}),
      completedCount,
      totalCount: tasks.length,
      billing,
      billingPending,
    });
  } catch (error) {
    return canvasStyleFailure(error, '读取风格生成结果失败，请稍后重试');
  }
}
