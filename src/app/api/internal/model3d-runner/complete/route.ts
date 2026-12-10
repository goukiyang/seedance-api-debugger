import { apiJson, apiError, readJson, CustomerApiError } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, claimModel3D, heartbeatModel3D, failModel3D, completeModel3D } from '@/lib/model3d/runner';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  try {
    const secret = authenticateModel3DRunner(request);
    const length = Number(request.headers.get('content-length'));
    if (!Number.isSafeInteger(length) || length <= 0 || length > 513 * 1024 * 1024) throw new CustomerApiError('BODY_TOO_LARGE', '需要 513MB 内的明确请求长度。', 413);
    const form = await request.formData();
    const raw = form.get('meta');
    if (typeof raw !== 'string' || raw.length > 32000) throw new CustomerApiError('INVALID_META', 'meta 无效。');
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw); } catch { throw new CustomerApiError('INVALID_META', 'meta 无效。'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CustomerApiError('INVALID_META', 'meta 无效。');
    const item = form.get('file');
    const file = item && typeof item !== 'string' ? item : null;
    return apiJson(await completeModel3D(body, file));
  } catch (error) { return apiError(error); }
}
