import { createHash } from 'node:crypto';

const ORIGIN = 'https://api.uselg.top';
const PROOF_TTL_MS = 60_000;
const RETRY_TTL_MS = 10_000;
const modelLists = new Map<string, {
  expiresAt: number;
  lastConfirmed?: Set<string>;
  result: Promise<Set<string> | null>;
}>();

async function fetchModelList(apiKey: string) {
  try {
    const response = await fetch(`${ORIGIN}/v1/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const body: { data?: Array<{ id?: unknown }>; has_more?: boolean } = await response.json();
    if (!Array.isArray(body?.data) || body.has_more === true
      || !body.data.every(entry => typeof entry?.id === 'string')) return null;
    return new Set(body.data.map(entry => entry.id as string));
  } catch {
    return null;
  }
}

export async function fluxPortImageModelAccess(baseUrl: string, apiKey: string | null, model: string) {
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : null;
  if (url?.origin !== ORIGIN || !['/', '/v1', '/v1/'].includes(url.pathname)
    || url.username || url.password || url.search || url.hash) return 'not_applicable';
  if (!apiKey) return 'unverified';

  const fingerprint = createHash('sha256').update(apiKey).digest('hex');
  const now = Date.now();
  let entry = modelLists.get(fingerprint);
  if (!entry || entry.expiresAt <= now) {
    modelLists.forEach((item, key) => { if (item.expiresAt <= now - 10 * PROOF_TTL_MS) modelLists.delete(key); });
    const pending = { expiresAt: now + PROOF_TTL_MS, lastConfirmed: entry?.lastConfirmed, result: fetchModelList(apiKey) };
    void pending.result.then(models => {
      if (models) pending.lastConfirmed = models;
      else pending.expiresAt = Date.now() + RETRY_TTL_MS;
    });
    modelLists.set(fingerprint, pending);
    entry = pending;
  }
  const models = await entry.result;
  if (!models) return entry.lastConfirmed && !entry.lastConfirmed.has(model) ? 'missing' : 'unverified';
  return models.has(model) ? 'available' : 'missing';
}
