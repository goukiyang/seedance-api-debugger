import { randomUUID } from 'node:crypto';
import { CustomerApiError } from '@/lib/customer-api/auth';

type RequestData = { kind: 'search'; q: string; folder: string; offset: number; limit: number }
  | { kind: 'preview'; id: string };
type Ticket = {
  request: RequestData;
  taken: boolean;
  finish: (result: ArrayBuffer | null) => void;
};

// Next bundles each route separately. The active web process owns both ends of these read-only requests.
const shared = globalThis as typeof globalThis & {
  soundQueue?: Map<string, Ticket>;
  soundWaiters?: Set<() => void>;
};
const queue = shared.soundQueue ??= new Map<string, Ticket>();
const waiters = shared.soundWaiters ??= new Set<() => void>();

export async function requestSound(request: RequestData) {
  if (queue.size >= 40) throw new CustomerApiError('SOUND_BUSY', '试听请求较多，请稍后重试。', 429);
  const job = randomUUID();
  try {
    const result = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const timer = setTimeout(() => reject(new CustomerApiError(
        'SOUND_OFFLINE', '音效库连接超时，请稍后重试。', 503,
      )), request.kind === 'search' ? 8000 : 20000);
      queue.set(job, { request, taken: false, finish(data) { clearTimeout(timer); resolve(data); } });
      waiters.values().next().value?.();
    });
    if (!result?.byteLength) throw new CustomerApiError('SOUND_UNAVAILABLE', '音效暂时无法读取，请刷新列表。', 404);
    return result;
  } finally {
    queue.delete(job);
  }
}

function takeNext() {
  for (const [job, ticket] of Array.from(queue)) {
    if (ticket.taken) continue;
    ticket.taken = true;
    return { job, ...ticket.request };
  }
}

export async function pollSound(signal: AbortSignal) {
  const next = takeNext();
  if (next || signal.aborted) return next;
  await new Promise<void>(resolve => {
    function wake() {
      waiters.delete(wake);
      signal.removeEventListener('abort', wake);
      clearTimeout(timer);
      resolve();
    }
    const timer = setTimeout(wake, 15000);
    waiters.add(wake);
    signal.addEventListener('abort', wake, { once: true });
  });
  if (!signal.aborted) return takeNext();
}

export function finishSound(job: string, data: ArrayBuffer | null) {
  queue.get(job)?.finish(data);
}
