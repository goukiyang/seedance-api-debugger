import { prisma } from '@/lib/prisma';
import { model3DThumbnailResponse } from '@/lib/model3d/thumbnail';
import { getWorkAccess } from '@/lib/works/access';
import { workRouteError } from '@/lib/works/http';
import { workApiUser } from '@/lib/works/operations';
import { WorkError } from '@/lib/works/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const user = await workApiUser(request);
    const access = await getWorkAccess(user, params.id);
    if (!access?.canPreview || !access.canDownload || access.work.medium !== 'model3d') {
      throw new WorkError('成品已不可用或当前无权查看', 404);
    }
    const { work, media } = access;
    if (new URL(request.url).searchParams.get('version') !== media.id) {
      throw new WorkError('成品版本已变化，请重新打开当前作品', 409, 'WORKS_VERSION_CHANGED');
    }
    const version = await prisma.model3DVersion.findUnique({ where: { id: media.source_revision } });
    if (!version || version.task_id !== work.source_id || version.owner_id !== work.author_id || version.sha256 !== media.content_hash) {
      throw new WorkError('3D 原件不可用', 409);
    }
    return model3DThumbnailResponse(version);
  } catch (error) { return workRouteError(error); }
}
