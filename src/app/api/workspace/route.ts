/**
 * GET  /api/workspace
 * 获取当前工作区（含素材列表）
 *
 * POST /api/workspace
 * 初始化/获取工作区（tabId 在 body 中传递）
 */

import { NextRequest, NextResponse } from 'next/server';
import { getOrCreateWorkspace, getWorkspaceWithAssets, readWorkspaceForTab } from '@/lib/assets/workspace';
import { getSession, AuthError } from '@/lib/auth/session';
import { canvasWorkspaceFromHeaders, writeCanvasWorkspace } from '@/lib/canvas-workspace';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const privateHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };

export async function GET(request: NextRequest) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ error: '未登录' }, { status: 401, headers: privateHeaders });
    const expectedOwner = request.headers.get('x-upload-owner-id');
    if (expectedOwner && expectedOwner !== user.id) return NextResponse.json({ error: '当前登录账号已变化，请重新读取工作区' }, { status: 409, headers: privateHeaders });

    // 从 header 获取 tabId（前端设置）
    const tabId = request.headers.get('x-tab-id') || 'default';

    const scope = await canvasWorkspaceFromHeaders(user, request.headers, 'read');
    if (request.nextUrl.searchParams.get('view') === 'canvas-media') {
      if (!scope) throw new AuthError('缺少当前画布的工作区', 409);
      const binding = await readWorkspaceForTab(scope.workspace_key, user.id);
      const assets = binding ? await prisma.asset.findMany({
        where: { owner_id: user.id, status: 'active', type: { in: ['video', 'audio'] },
          workspace_assets: { some: { workspace_id: binding.id } } },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }], take: 24,
        select: { id: true, type: true, file_name: true, width: true, height: true, thumbnail_url: true },
      }) : [];
      return NextResponse.json({ items: assets.map(asset => {
        const media = `/api/content-reactions/media?key=${encodeURIComponent(`asset:${asset.id}`)}`;
        return { id: `asset:${asset.id}`, assetId: asset.id, kind: asset.type,
          title: asset.file_name || `${asset.type === 'audio' ? '音频' : '视频'} ${asset.id.slice(0, 8)}`, source: 'asset',
          width: asset.width, height: asset.height, thumbnailUrl: asset.thumbnail_url ? `${media}&variant=thumbnail` : null,
          previewUrl: `${media}&variant=preview`, downloadUrl: `${media}&variant=download` };
      }) }, { headers: privateHeaders });
    }
    const binding = scope ? await readWorkspaceForTab(scope.workspace_key, user.id) : await getOrCreateWorkspace(tabId, user.id);
    if (!binding) return NextResponse.json({ workspace: null, tabId }, { headers: privateHeaders });
    const workspaceId = binding.id;
    const workspace = await getWorkspaceWithAssets(workspaceId);

    if (!workspace) {
      return NextResponse.json({ error: 'Workspace not found' }, { status: 404, headers: privateHeaders });
    }

    return NextResponse.json({ workspace, tabId }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers: privateHeaders });
    console.error('[GetWorkspace] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed' },
      { status: 500, headers: privateHeaders }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSession();
    if (!user) return NextResponse.json({ error: '未登录' }, { status: 401, headers: privateHeaders });
    const expectedOwner = request.headers.get('x-upload-owner-id');
    if (expectedOwner && expectedOwner !== user.id) return NextResponse.json({ error: '当前登录账号已变化，请重新读取工作区' }, { status: 409, headers: privateHeaders });

    const body = await request.json().catch(() => ({}));
    const tabId = body.tabId || request.headers.get('x-tab-id') || 'default';

    const scope = await canvasWorkspaceFromHeaders(user, request.headers);
    if (String(tabId).startsWith('uc2_') && !scope) throw new AuthError('缺少原画布工作区上下文', 409);
    if (scope && body.tabId && body.tabId !== scope.workspace_key) throw new AuthError('工作区与当前画布不一致', 409);
    const { id: workspaceId } = scope ? await writeCanvasWorkspace(scope) : await getOrCreateWorkspace(tabId, user.id);
    const workspace = await getWorkspaceWithAssets(workspaceId);

    return NextResponse.json({ workspace, tabId }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers: privateHeaders });
    console.error('[InitWorkspace] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed' },
      { status: 500, headers: privateHeaders }
    );
  }
}
