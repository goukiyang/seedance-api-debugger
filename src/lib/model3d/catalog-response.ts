import { randomUUID } from 'node:crypto';
import { apiError, apiJson } from '@/lib/customer-api/auth';
import { catalog } from './contract';
import { model3dRunnerSnapshot } from './runner';

type Source = 'models' | 'member.catalog';

export async function catalogResponse(source: Source, extra: Record<string, unknown>) {
  const { runner, heartbeatId, receivedAt } = await model3dRunnerSnapshot();
  const trace = { requestId: randomUUID(), serverAt: new Date().toISOString(), heartbeatId, receivedAt };
  const response = apiJson({ ...catalog, ...extra, runner, trace });
  response.headers.set('X-Request-Id', trace.requestId);
  const { online, ready, reason, lastSeenAt } = runner;
  console.info('model3d.catalog', JSON.stringify({
    source, status: response.status, ...trace, online, ready, reason, lastSeenAt,
  }));
  return response;
}

export function catalogError(source: Source, error: unknown) {
  const response = apiError(error);
  const requestId = randomUUID();
  response.headers.set('X-Request-Id', requestId);
  console.info('model3d.catalog', JSON.stringify({
    source, status: response.status, requestId, serverAt: new Date().toISOString(),
  }));
  return response;
}
