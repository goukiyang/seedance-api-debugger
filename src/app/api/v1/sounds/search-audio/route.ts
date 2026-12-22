import { requireSoundAccess, similarResult } from '@/lib/tools/sounds/access';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/queue';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await requireSoundAccess(request);
    const params = new URL(request.url).searchParams;
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    const size = Number(request.headers.get('content-length'));
    if (request.headers.get('content-type') !== 'application/octet-stream'
        || !Number.isSafeInteger(size) || size < 2 || size > 960000 || size % 2
        || !Number.isInteger(offset) || offset < 0 || offset > 1000
        || !Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new CustomerApiError('INVALID_QUERY', '请发送最多 10 秒的单声道 48 kHz PCM16LE 音频，检查长度及分页条件。', 400);
    }
    const bytes = Buffer.from(await request.arrayBuffer());
    if (bytes.length !== size) throw new CustomerApiError('INVALID_REFERENCE', '音频长度不符。', 400);
    const data = await requestSound({ kind: 'similar', pcm: bytes.toString('base64'), offset, limit });
    return similarResult(data);
  } catch (error) {
    return apiError(error);
  }
}
