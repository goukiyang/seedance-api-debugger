import { requireSoundAccess, similarResult } from '@/lib/tools/sounds/access';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/pilot-queue';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    if (!await requireSoundAccess(request)) throw new CustomerApiError('NOT_FOUND', '未开放此功能。', 404);
    const params = new URL(request.url).searchParams;
    const id = params.get('id') ?? '';
    const segment = params.has('start') || params.has('end');
    const start = Number(params.get('start')?.trim() || NaN);
    const end = Number(params.get('end')?.trim() || NaN);
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    if (!/^[a-f0-9]{32}$/.test(id) || !Number.isInteger(offset) || offset < 0 || offset > 1000
        || !Number.isInteger(limit) || limit < 1 || limit > 50
        || (segment && !(start >= 0 && start < end && end <= 86400))) {
      throw new CustomerApiError('INVALID_QUERY', '请提供音效编号，选区需同时提供递增的起止秒数。每页最多 50 条，偏移不超过 1000。');
    }
    const data = await requestSound({ kind: 'similar', id, offset, limit, ...(segment ? { start, end } : {}) });
    return similarResult(data);
  } catch (error) {
    return apiError(error);
  }
}
