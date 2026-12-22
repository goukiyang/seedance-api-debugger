import { requireSoundAccess, similarResult } from '@/lib/tools/sounds/access';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { parseReference, referenceLimit } from '@/lib/tools/sounds/reference';
import { requestSound } from '@/lib/tools/sounds/pilot-queue';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    if (!await requireSoundAccess(request)) throw new CustomerApiError('NOT_FOUND', '未开放此功能。', 404);
    const params = new URL(request.url).searchParams;
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    const size = Number(request.headers.get('content-length'));
    const type = request.headers.get('content-type') ?? '';
    if (!Number.isSafeInteger(size) || size < 2 || size > referenceLimit(type)
        || !Number.isInteger(offset) || offset < 0 || offset > 1000
        || !Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new CustomerApiError('INVALID_QUERY', '请检查音频类型、文件大小和分页条件。', 400);
    }
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length !== size) throw new CustomerApiError('INVALID_REFERENCE', '音频长度不符。', 400);
    const reference = parseReference(bytes, type, params);
    if (!reference) throw new CustomerApiError('INVALID_REFERENCE', '请检查 PCM16 WAV、时长和选区起止秒数。', 400);
    const data = await requestSound({ kind: 'similar', ...reference, offset, limit });
    return similarResult(data);
  } catch (error) {
    return apiError(error);
  }
}
