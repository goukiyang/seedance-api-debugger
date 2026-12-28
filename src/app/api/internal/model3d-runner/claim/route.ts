import { resolveSitePublicBaseUrl } from '@/lib/assets/site-url';
import { apiJson, apiError, readJson } from '@/lib/customer-api/auth';
import { authenticateModel3DRunner, claimModel3D, requireModel3DClaimRunner } from '@/lib/model3d/runner';
import { heartbeatId, reportModel3DRunnerReadiness } from '@/lib/model3d/settings';
export const dynamic = 'force-dynamic';
export async function PATCH(request: Request) {
  let id: string | null = null;
  try {
    authenticateModel3DRunner(request);
    const body = await readJson(request);
    requireModel3DClaimRunner(body.runnerId);
    id = heartbeatId(body.started, body.sampled);
    const result = await reportModel3DRunnerReadiness(body.runnerId, body.ready, body);
    console.info('model3d.readiness', JSON.stringify({
      heartbeatId: id, committed: true, receivedAt: result.receivedAt, at: new Date().toISOString(),
      ready: body.ready, reason: id ? body.reason : null,
    }));
    return apiJson({ ok: result.ok, sessionChecks: result.sessionChecks });
  } catch (error) {
    const response = apiError(error);
    console.info('model3d.readiness', JSON.stringify({
      heartbeatId: id, committed: false, status: response.status, at: new Date().toISOString(),
    }));
    return response;
  }
}

export async function POST(request: Request) {
  try {
    const secret = authenticateModel3DRunner(request);
    const body = await readJson(request);
    requireModel3DClaimRunner(body.runnerId);
    const url = new URL(request.url);
    const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host).split(',')[0].trim();
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
    const base = local ? url.origin : resolveSitePublicBaseUrl() || url.origin;
    return apiJson(await claimModel3D(body.runnerId, base, secret, body.resumeOnly === true, body.version, body.started, body.preflight === 1));
  } catch (error) { return apiError(error); }
}
