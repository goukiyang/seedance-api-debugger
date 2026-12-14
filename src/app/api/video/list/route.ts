import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth/session';
import { AuthError } from '@/lib/auth/session';
import { assertInternalOnly } from '@/lib/access/feature-guard';
import { VOLCENGINE_IP_VIDEO_PROVIDER } from '@/lib/provider/volcengine-ip';
import { getTaskWhereForUser } from '@/lib/projects/permissions';
import { assertCanViewVideoCard } from '@/lib/video-cards/permissions';
import { taskThumbnailProjection } from '@/lib/video/task-thumbnail-projection';
import { readPrivateApiVideoDelivery } from '@/lib/customer-api/output';
import { visibleProviderErrorMessage } from '@/lib/provider/error-message';
import { ordinaryVideoTaskWhere, projectSelectedMultiviewTask, type TaskProtectionSource } from '@/lib/video/multiview-task-privacy';

import { CatalogSqlCompatibilityError } from '@/lib/assets/catalog-visibility-sql';
import { StudioSharingError } from '@/lib/image-studio/shared-contract';
import { canFilterByReferenceImages, readRecentTaskFilter, readRecentTaskFilterPage, recentTaskOrder } from '@/lib/video/recent-task-filters';

export const dynamic = 'force-dynamic';

async function serializeTaskListItem<T extends {
  id: string;
  local_status: string | null;
  source_type?: string | null;
  user_id?: string | null;
  owner_user_id?: string | null;
  retention_status?: string | null;
  public_video_url?: string | null;
  local_video_path?: string | null;
  result_video_url?: string | null;
  result_last_frame_url?: string | null;
  delivery_status?: string | null;
  error_message?: string | null;
} & TaskProtectionSource>(task: T, currentUserId: string) {
  const ownerId = task.owner_user_id || task.user_id || null;
  const privateDelivery = await readPrivateApiVideoDelivery(task);

  return projectSelectedMultiviewTask({
    ...task,
    can_delete: Boolean(ownerId && ownerId === currentUserId && task.retention_status !== 'admin_hidden'),
    error_message: task.local_status === 'failed'
      ? visibleProviderErrorMessage(task.error_message)
      : task.error_message,
    ...taskThumbnailProjection(task, privateDelivery),
  });
}

export function GET(request: NextRequest) {
  return listRecentTasks(request, false);
}

export function POST(request: NextRequest) {
  return listRecentTasks(request, true);
}

async function listRecentTasks(request: NextRequest, filtered: boolean) {
  try {
    const user = await getSession();
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized', message: '请先登录后再查看任务列表' },
        { status: 401 },
      );
    }
    assertInternalOnly(user, '外部账号请使用 IP 任务列表。');

    const searchParams = request.nextUrl.searchParams;
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const skip = (page - 1) * limit;
    const projectId = searchParams.get('project_id');
    const videoCardId = searchParams.get('video_card_id');
    const includeAll = user.role === 'admin' && searchParams.get('include_all') === 'true';
    const includeDeleted = user.role === 'admin' && searchParams.get('include_deleted') === 'true';
    const baseWhere = await getTaskWhereForUser(user, projectId, {
      includeAdminAll: includeAll,
      includeDeleted,
    });
    if (videoCardId) await assertCanViewVideoCard(user, videoCardId);
    const where: { AND: Prisma.VideoTaskWhereInput[] } = {
      AND: [
        baseWhere,
        { provider: { not: VOLCENGINE_IP_VIDEO_PROVIDER } },
        ...(videoCardId ? [{ video_card_id: videoCardId }] : []),
      ],
    };

    const filter = filtered ? readRecentTaskFilter(await request.json().catch(() => null)) : null;
    if (filtered && (!filter || !Number.isSafeInteger(skip) || page < 1 || limit < 1 || limit > 100)) {
      return NextResponse.json({ error: 'INVALID_RECENT_TASK_FILTER', message: '筛选条件或分页参数无效' }, { status: 400 });
    }
    if (filter?.mode === 'references' && !await canFilterByReferenceImages(user, filter.keys)) {
      return NextResponse.json({ error: 'FILTER_REFERENCE_UNAVAILABLE', message: '部分参考图已不可访问，请重新选择' }, { status: 403 });
    }

    if (filter?.mode === 'prompt') {
      where.AND.push(ordinaryVideoTaskWhere(), { prompt: { equals: filter.prompt } });
    }
    if (filter?.mode === 'references') {
      where.AND.push(ordinaryVideoTaskWhere(), { reference_image_ids: { not: null } });
    }
    const matchedPage = filter && filter.mode !== 'prompt'
      ? await readRecentTaskFilterPage(where, filter, user.id, skip, limit)
      : null;
    const total = matchedPage?.total ?? await prisma.videoTask.count({ where });

    const tasks = await prisma.videoTask.findMany({
      where: matchedPage ? { AND: [where, { id: { in: matchedPage.ids } }] } : where,
      orderBy: recentTaskOrder,
      skip: matchedPage ? 0 : skip,
      take: limit,
      select: {
        id: true,
        source_type: true,
        source_metadata_json: true,
        provider: true,
        model: true,
        provider_task_id: true,
        is_draft: true,
        provider_draft_task_id: true,
        draft_upgrade_mode: true,
        source_draft_task_id: true,
        draft_contract_version: true,
        prompt: true,
        generation_mode: true,
        ratio: true,
        duration: true,
        resolution: true,
        local_status: true,
        public_video_url: true,
        public_video_storage_provider: true,
        public_video_cached_at: true,
        delivery_status: true,
        result_video_url: true,
        result_last_frame_url: true,
        local_video_path: true,
        error_message: true,
        estimated_cost: true,
        actual_cost: true,
        frozen_cost: true,
        refund_amount: true,
        provider_cost_currency: true,
        provider_official_amount_minor: true,
        provider_final_amount_minor: true,
        provider_official_amount_micros: true,
        provider_final_amount_micros: true,
        reference_image_ids: true,
        reference_image_urls: true,
        created_at: true,
        completed_at: true,
        retention_status: true,
        user_deleted_at: true,
        user_deleted_by: true,
        admin_hidden_at: true,
        admin_hidden_by: true,
        restored_at: true,
        restored_by: true,
        delete_reason: true,
        user_id: true,
        owner_user_id: true,
        project_id: true,
        video_card_id: true,
        template_id: true,
        agent_run_id: true,
        selected_agent_plan_key: true,
        prompt_user_edited: true,
        project: {
          select: { id: true, name: true, type: true },
        },
        video_card: {
          select: { id: true, title: true, objective: true, status: true, project_id: true },
        },
        generation_template: {
          select: { id: true, name: true, template_key: true, version: true },
        },
      },
    });

    return NextResponse.json({
      tasks: await Promise.all(tasks.map((task) => serializeTaskListItem(task, user.id))),
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit),
      },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json(
        { error: 'Forbidden', message: error.message },
        { status: error.status },
      );
    }
    if (error instanceof CatalogSqlCompatibilityError || error instanceof StudioSharingError) {
      return NextResponse.json({ error: 'FILTER_REFERENCE_UNAVAILABLE', message: '参考图目录暂不可用，请重新选择或重试' },
        { status: error instanceof StudioSharingError ? error.status : 503 });
    }
    console.error('List tasks error:', error);
    return NextResponse.json(
      { error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
