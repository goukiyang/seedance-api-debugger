import { createReadStream } from 'fs';
import { Readable } from 'stream';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth/session';
import { AuthError } from '@/lib/auth/session';
import { assertCanViewTask } from '@/lib/projects/permissions';
import { cacheTaskVideoToLocal } from '@/lib/video/local-cache';
import { enqueueVideoDeliveryJob, videoDeliveryProjection } from '@/lib/video/delivery-queue';
import { isVideoDeliveryFastPathTask } from '@/lib/video/delivery-policy';
import { hasVerifiedLocalVideoDelivery } from '@/lib/video/delivery-status';
import { startTaskLocalization } from '@/lib/video/task-localization-runner';
import { savedVideoOriginal } from '@/lib/video/saved-original';
import { VIDEO_SAVE_TOTAL_TIMEOUT_MS } from '@/lib/video/save-lock';
import { signPublicVideoDownload } from '@/lib/video/public-delivery';
import { observeVideoTaskDownload, recordVideoTaskTake } from '@/lib/works/recommendation-events';
import { workVideoSourceRevision } from '@/lib/works/source-revision';
import { apiOutputFile, webApiVideoResponse } from '@/lib/customer-api/output';
import { queueApiDeliveryRecovery } from '@/lib/customer-api/tasks';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VIDEO_MIME_TYPE = 'video/mp4';

function downloadFileName(taskId: string) {
  return `seedance-${taskId}.mp4`;
}

function downloadHeaders(taskId: string, contentLength?: string | number | null) {
  const headers: Record<string, string> = {
    'Content-Type': VIDEO_MIME_TYPE,
    'Content-Disposition': `attachment; filename="${downloadFileName(taskId)}"`,
    'Cache-Control': 'no-store',
  };
  if (contentLength !== null && contentLength !== undefined && String(contentLength)) {
    headers['Content-Length'] = String(contentLength);
  }
  return headers;
}

function nodeStreamToWebReadable(nodeStream: NodeJS.ReadableStream) {
  return Readable.toWeb(nodeStream as Readable) as ReadableStream<Uint8Array>;
}

async function loadAuthorizedTask(taskId: string) {
  const user = await getSession();
  if (!user) {
    return {
      error: NextResponse.json(
        { success: false, error: 'Unauthorized', message: '请先登录后再下载视频' },
        { status: 401 },
      ),
      task: null,
      user: null,
    };
  }

  const task = await prisma.videoTask.findUnique({
    where: { id: taskId },
  });

  if (!task) {
    return {
      error: NextResponse.json(
        { success: false, error: 'Task not found', message: `Task ${taskId} not found` },
        { status: 404 },
      ),
      task: null,
      user: null,
    };
  }

  try {
    await assertCanViewTask(user, task);
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        error: NextResponse.json(
          { success: false, error: 'Forbidden', message: error.message },
          { status: error.status },
        ),
        task: null,
        user: null,
      };
    }
    throw error;
  }

  return { error: null, task, user };
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const taskId = params.id;

  try {
    const { error, task, user } = await loadAuthorizedTask(taskId);
    if (error) return error;
    if (!task || !user) {
      return NextResponse.json(
        { success: false, error: 'Task not found', message: `Task ${taskId} not found` },
        { status: 404 },
      );
    }

    if (task.source_type === 'customer_api') return webApiVideoResponse(request, task.id, downloadFileName(task.id));
    const source = task.local_video_path || task.public_video_url, stamp = task.public_video_cached_at || task.delivery_completed_at;
    const revision = source && stamp ? workVideoSourceRevision(source, stamp, task.public_video_file_size) : null;
    if (task.public_video_url && request.nextUrl.searchParams.get('source') !== 'local') {
      if (revision && request.method === 'GET' && !request.headers.has('range'))
        void recordVideoTaskTake(user, task.id, revision, false).catch(() => console.warn('[works] video download intent deferred'));
      const attachmentUrl = await signPublicVideoDownload(task, downloadHeaders(taskId)['Content-Disposition']).catch(() => null);
      if (attachmentUrl) return NextResponse.redirect(attachmentUrl, { status: 302,
        headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } });
      return NextResponse.redirect(task.public_video_url, 302);
    }

    const original = await savedVideoOriginal(task.local_video_path);
    if (original) {
      const response = new NextResponse(nodeStreamToWebReadable(createReadStream(original.path)), {
        status: 200,
        headers: downloadHeaders(taskId, original.bytes),
      });
      return revision ? observeVideoTaskDownload(request, response, user, task.id, revision) : response;
    }

    return NextResponse.json(
      { success: false, error: 'Video not ready', message: '视频还没有可下载文件，请稍后刷新后重试。' },
      { status: 404 },
    );
  } catch (error) {
    console.error('[Download] GET Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Download failed',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}

/**
 * POST /api/video/download/[id]
 * 
 * 从 result_video_url 下载视频到本地存储
 * 保存路径: public/videos/{task_id}.mp4
 * 更新数据库 local_video_path 字段
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const taskId = params.id;

  try {
    const { error, task, user } = await loadAuthorizedTask(taskId);
    if (error) return error;
    if (!task) {
      return NextResponse.json(
        { success: false, error: 'Task not found', message: `Task ${taskId} not found` },
        { status: 404 },
      );
    }

    if (task.source_type === 'customer_api' && user) {
      try {
        if (await apiOutputFile(task.id)) return NextResponse.json({ success: true, stable_download_ready: true });
        const job = await prisma.videoDeliveryJob.findUnique({ where: { task_id: task.id }, select: { status: true } });
        if (task.local_status !== 'succeeded' || job?.status === 'pending' || job?.status === 'running') {
          return NextResponse.json({ success: true, message: '原视频文件正在准备。' }, { status: 202 });
        }
        const receipt = await prisma.apiRequest.findUnique({ where: { task_id: task.id } });
        if (!job && receipt && (await enqueueVideoDeliveryJob(task.id, { payload: { source: 'private_download' } })).queued) {
          return NextResponse.json({ success: true, message: '原视频文件正在准备。' }, { status: 202 });
        }
        if (receipt && await queueApiDeliveryRecovery(receipt, async tx => {
          const current = await tx.videoTask.findUniqueOrThrow({ where: { id: task.id } });
          await assertCanViewTask(user, current, tx);
        })) {
          return NextResponse.json({ success: true, message: '已安排恢复原视频文件。' }, { status: 202 });
        }
        throw new CustomerApiError('DELIVERY_RECOVERY_UNAVAILABLE', '请联系管理员核对原视频文件。', 409);
      } catch (error) {
        return apiError(error);
      }
    }
    if (hasVerifiedLocalVideoDelivery(task)) {
      const original = await savedVideoOriginal(task.local_video_path);
      if (original) return NextResponse.json({ success: true, stable_download_ready: true,
        download_url: `/api/video/download/${encodeURIComponent(task.id)}`, ...videoDeliveryProjection(task) });
    }
    if (task.public_video_url) {
      return NextResponse.json({
        success: true,
        message: '稳定下载已就绪',
        public_video_url: task.public_video_url,
        stable_download_ready: true,
        ...videoDeliveryProjection(task),
      });
    }

    if (task.local_status !== 'succeeded') {
      return NextResponse.json(
        { success: false, error: 'Task not completed', message: `Task status is ${task.local_status}` },
        { status: 400 }
      );
    }

    if (task.provider === 'volcengine_ark') {
      const durable = await prisma.videoDeliveryJob.findUnique({ where: { task_id: task.id }, select: { status: true } });
      if (durable?.status === 'pending' || durable?.status === 'running') {
        return NextResponse.json({ success: false, message: '正在保存已有视频。', ...videoDeliveryProjection(task) }, { status: 202 });
      }
      if (durable) {
        return NextResponse.json({ success: false, message: '原片交付需核对，请联系管理员。', ...videoDeliveryProjection(task) }, { status: 409 });
      }
      await prisma.videoTask.updateMany({
        where: { id: task.id, OR: [{ delivery_status: null }, { delivery_status: { not: 'running' } }] },
        data: { delivery_status: 'pending', delivery_started_at: null, delivery_error: null },
      });
      startTaskLocalization(task.id, { initialDelayMs: 0, cacheTimeoutMs: VIDEO_SAVE_TOTAL_TIMEOUT_MS });
      const current = await prisma.videoTask.findUnique({ where: { id: task.id } });
      return NextResponse.json({ success: false, error: 'STABLE_DOWNLOAD_PREPARING',
        message: '正在保存已有视频，不会重新生成或再次扣点。', stable_download_ready: false,
        ...videoDeliveryProjection(current || task) }, { status: 202 });
    }

    const wantsStableDelivery = request.nextUrl.searchParams.get('delivery') === 'stable';
    if (isVideoDeliveryFastPathTask(task) && (wantsStableDelivery || !task.local_video_path)) {
      const enqueueResult = await enqueueVideoDeliveryJob(task.id, {
        priority: 20,
        force: true,
        payload: { source: 'download_route' },
      });
      const current = await prisma.videoTask.findUnique({ where: { id: task.id } });
      if (wantsStableDelivery && current?.public_video_url) {
        return NextResponse.json({ success: true, message: '稳定下载已就绪', stable_download_ready: true,
          ...videoDeliveryProjection(current) });
      }
      if (wantsStableDelivery && !enqueueResult.queued) {
        return NextResponse.json({ success: false, message: '当前原片无法安排稳定分发，请核对原任务。',
          delivery_skipped_reason: enqueueResult.skippedReason }, { status: 409 });
      }
      return NextResponse.json(
        {
          success: false,
          error: 'STABLE_DOWNLOAD_PREPARING',
          message: '视频已生成，系统正在准备稳定下载文件，请稍后重试。',
          delivery_queued: enqueueResult.queued,
          delivery_skipped_reason: enqueueResult.skippedReason ?? null,
          stable_download_ready: false,
          ...videoDeliveryProjection(current || task),
        },
        { status: 202 },
      );
    }

    if (!task.result_video_url) {
      return NextResponse.json(
        { success: false, error: 'No video URL', message: 'Task has no result_video_url' },
        { status: 400 }
      );
    }

    const result = await cacheTaskVideoToLocal(task);
    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || 'Download failed',
          message: result.message || '视频保存失败',
          ...videoDeliveryProjection(await prisma.videoTask.findUnique({ where: { id: task.id } }) || task),
        },
        { status: result.status || 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: result.already_exists ? 'Video already downloaded' : 'Video downloaded successfully',
      local_video_path: result.local_video_path,
      file_size: result.file_size,
      already_exists: result.already_exists || false,
      refreshed_url: result.refreshed_url || false,
      ...videoDeliveryProjection(await prisma.videoTask.findUnique({ where: { id: task.id } }) || task),
    });

  } catch (error) {
    console.error('[Download] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { 
        success: false,
        error: 'Download failed', 
        message: errorMessage,
      },
      { status: 500 }
    );
  }
}
