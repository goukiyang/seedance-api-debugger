// Use the response already being consumed. Never read request headers, URLs or the raw body here.
const reasons = new Set(['ready', 'busy', 'checking', 'network', 'browser', 'login', 'identity',
  'paused', 'unknown', 'offline', 'expired']);
const timestamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) ? value : null;
const flag = value => typeof value === 'boolean' ? value : null;

export function logCatalogReceipt(response, data) {
  const trace = data?.trace;
  const runner = data?.runner;
  const id = trace?.requestId ?? response?.headers.get('x-request-id');
  const record = {
    clientAt: new Date().toISOString(), status: response?.status ?? null,
    requestId: typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ? id : null,
    serverAt: timestamp(trace?.serverAt), receivedAt: timestamp(trace?.receivedAt),
    heartbeatId: typeof trace?.heartbeatId === 'string' && /^\d{1,16}-\d{1,16}$/.test(trace.heartbeatId) ? trace.heartbeatId : null,
    online: flag(runner?.online), ready: flag(runner?.ready), lastSeenAt: timestamp(runner?.lastSeenAt),
    reason: reasons.has(runner?.reason) ? runner.reason : null,
    result: !response ? 'network_error' : !response.ok || data?.error ? 'api_error'
      : !runner || typeof runner.online !== 'boolean' || typeof runner.ready !== 'boolean' ? 'invalid_response'
      : runner.online && runner.ready ? 'ready' : 'blocked',
  };
  console.info('formlab.catalog', JSON.stringify(record));
}
