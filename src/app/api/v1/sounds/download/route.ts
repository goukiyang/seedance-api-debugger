import { requireSoundAccess } from '@/lib/tools/sounds/access';
import { apiError, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/queue';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSoundAccess(request);
    const params = new URL(request.url).searchParams;
    const id = params.get('id') ?? '';
    const offset = Number(params.get('offset') ?? 0);
    if (!/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(offset) || offset < 0) {
      throw new CustomerApiError('INVALID_QUERY', '请检查音效编号和起始字节。');
    }
    const data = await requestSound({ kind: 'original', id, offset });
    return new Response(data, { headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) {
    return apiError(error);
  }
}
