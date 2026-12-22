import { requestSound as requestPilot } from '@/lib/tools/sounds/pilot-queue';
import { requireSoundAccess } from '@/lib/tools/sounds/access';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/queue';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const pilot = await requireSoundAccess(request);
    const params = new URL(request.url).searchParams;
    if (params.has('mode') && params.get('mode') !== 'keyword') {
      throw new CustomerApiError('INVALID_QUERY', 'AI 搜索请使用 /api/v1/sounds/ai。');
    }
    const id = params.get('preview');
    const start = pilot ? Number(params.get('start') ?? 0) : 0;
    if (!Number.isFinite(start) || start < 0 || start > 86400 || (pilot && !id && params.has('start'))) {
      throw new CustomerApiError('INVALID_QUERY', '请核对试听起点。');
    }
    const q = params.get('q')?.trim() ?? '';
    const category = pilot ? params.get('category') || undefined : undefined;
    const folder = params.get('folder') ?? '';
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    if ((id !== null && !/^[a-f0-9]{32}$/.test(id)) || (category && (id || category.length > 128)) || q.length > 128 || folder.length > 2048
        || !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new CustomerApiError('INVALID_QUERY', '请检查搜索条件、分页参数或音效编号。');
    }
    const data = !pilot
      ? await requestSound(id ? { kind: 'preview', id } : { kind: 'search', q, folder, offset, limit })
      : await requestPilot(id ? { kind: 'preview', id, start } : { kind: 'search', q, folder, category, offset, limit });
    if (category && JSON.parse(new TextDecoder().decode(data)).category !== category) {
      throw new CustomerApiError('SOUND_CATEGORY_OFFLINE', '当前音效库暂不支持分类筛选。', 503);
    }
    return new Response(data, { headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': id ? 'audio/mpeg' : 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    return apiError(error);
  }
}
