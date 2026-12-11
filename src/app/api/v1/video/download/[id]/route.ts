import type { Prisma } from '@prisma/client';
import { getSession, AuthError } from '@/lib/auth/session';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { privateFileResponse } from '@/lib/customer-api/file-response';
import { apiOutputFile } from '@/lib/customer-api/output';
import { prisma } from '@/lib/prisma';
import { assertCanViewTask } from '@/lib/projects/permissions';
import { isTaskHiddenFromRegularUsers, USER_VISIBLE_TASK_RETENTION_STATUSES } from '@/lib/tasks/retention';
import { savedVideoOriginal } from '@/lib/video/saved-original';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const taskSelect = {
  id: true, user_id: true, owner_user_id: true, project_id: true,
  source_type: true, retention_status: true, generation_mode: true,
  derived_from_task_id: true, source_metadata_json: true,
  local_status: true, local_video_path: true,
} satisfies Prisma.VideoTaskSelect;
type DownloadTask = Prisma.VideoTaskGetPayload<{ select: typeof taskSelect }>;

const findTask = (id: string) => prisma.videoTask.findUnique({ where: { id }, select: taskSelect });
const notFound = () => new CustomerApiError('TASK_NOT_FOUND', '视频不存在或当前账号无权下载。', 404);
const isOwned = (task: DownloadTask, actorId: string) =>
  (task.source_type === 'customer_api' ? task.user_id : task.owner_user_id ?? task.user_id) === actorId;

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await getSession();
    if (!actor) throw new CustomerApiError('LOGIN_REQUIRED', '请先登录 SD2。', 401);
    const variants = new URL(request.url).searchParams.getAll('variant');
    const variant = variants[0] ?? 'upscale';
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(params.id) || variants.length > 1
      || (variant !== 'original' && variant !== 'upscale')) {
      throw new CustomerApiError('INVALID_DOWNLOAD_REQUEST', '编号或 variant 参数无效。');
    }

    const receipt = await prisma.apiRequest.findUnique({ where: { id: params.id }, select: { task_id: true } });
    const source = await findTask(receipt?.task_id ?? params.id);
    if (!source || isTaskHiddenFromRegularUsers(source)) throw notFound();

    let task = source;
    if (source.generation_mode === 'enhance_video') {
      if (!isOwned(source, actor.id)) throw notFound();
      if (variant === 'original') {
        const originalId = upscaleSourceId(source);
        const original = originalId && await findTask(originalId);
        if (!original || original.generation_mode === 'enhance_video') throw notFound();
        task = original;
      }
    } else if (variant === 'upscale') {
      const result = await findOwnedUpscale(source.id, actor.id);
      if (!result) {
        if (!isOwned(source, actor.id)) throw notFound();
        await assertCanViewTask(actor, source);
        throw new CustomerApiError('UPSCALE_NOT_FOUND', '此原片没有当前账号可取件的超分片。', 404);
      }
      task = result;
    }

    if (!isOwned(task, actor.id) || isTaskHiddenFromRegularUsers(task)) throw notFound();
    await assertCanViewTask(actor, task);
    if (task.local_status !== 'succeeded') {
      throw new CustomerApiError('CONTENT_NOT_READY', '指定的视频尚未生成可下载成品。', 409);
    }
    const output = await downloadFile(task);
    if (!output) throw new CustomerApiError('CONTENT_UNAVAILABLE', '指定的视频文件暂不可用。', 409);

    const filename = `${task.id}${variant === 'upscale' ? '_upscale' : ''}.mp4`;
    const response = await privateFileResponse(request, output.file, output.bytes, 'video/mp4', filename, 'Cookie');
    if (variant === 'upscale') {
      response.headers.set('Content-Disposition', `attachment; filename="${filename}"; filename*=UTF-8''${task.id}_%E8%B6%85%E5%88%86.mp4`);
    }
    return response;
  } catch (error) {
    const response = apiError(error instanceof AuthError ? notFound() : error);
    response.headers.set('Vary', 'Cookie');
    return response;
  }
}

export const HEAD = GET;

function upscaleSourceId(task: DownloadTask): string | null {
  if (task.derived_from_task_id) return task.derived_from_task_id;
  if (!task.source_metadata_json) return null;
  try {
    const source = JSON.parse(task.source_metadata_json)?.source_task_id;
    return typeof source === 'string' ? source : null;
  } catch {
    return null;
  }
}

async function findOwnedUpscale(sourceId: string, actorId: string) {
  const candidates = await prisma.videoTask.findMany({
    where: {
      generation_mode: 'enhance_video',
      retention_status: { in: [...USER_VISIBLE_TASK_RETENTION_STATUSES] },
      AND: [
        { OR: [{ owner_user_id: actorId }, { owner_user_id: null, user_id: actorId }] },
        { OR: [
          { derived_from_task_id: sourceId },
          { derived_from_task_id: null, source_metadata_json: { contains: sourceId } },
        ] },
      ],
    },
    select: taskSelect,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  const matches = candidates.filter(candidate => isOwned(candidate, actorId) && upscaleSourceId(candidate) === sourceId);
  return matches.find(candidate => candidate.local_status === 'succeeded') ?? matches[0];
}

async function downloadFile(task: DownloadTask) {
  if (task.source_type === 'customer_api') return apiOutputFile(task.id);
  const saved = await savedVideoOriginal(task.local_video_path);
  return saved && { file: saved.path, bytes: saved.bytes };
}
