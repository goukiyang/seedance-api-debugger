import type { Reference } from './reference';
import { randomUUID } from 'node:crypto';
import { CustomerApiError } from '@/lib/customer-api/auth';

type RequestData = { kind: 'search'; q: string; folder: string; category?: string; offset: number; limit: number }
  | { kind: 'ai'; q: string; offset: number; limit: number }
  | { kind: 'similar'; id: string; offset: number; limit: number; start?: number; end?: number }
  | ({ kind: 'similar'; offset: number; limit: number } & Reference)
  | { kind: 'original'; id: string; offset: number }
  | { kind: 'preview'; id: string; start?: number };
type Ticket = {
  request: RequestData;
  taken: boolean;
  finish: (result: ArrayBuffer | null) => void;
};

// Next bundles each route separately. The active web process owns both ends of these read-only requests.
const shared = globalThis as typeof globalThis & {
  soundQueue?: Map<string, Ticket>;
  aiWaiters?: Set<() => void>;
  soundWaiters?: Set<() => void>;
};
const queue = shared.soundQueue ??= new Map<string, Ticket>();
const waiters = shared.soundWaiters ??= new Set<() => void>();

const aiWaiters = shared.aiWaiters ??= new Set<() => void>();

function usesYouDoo(request: RequestData) {
  return request.kind === 'ai' || request.kind === 'similar';
}

export async function requestSound(request: RequestData) {
  const ai = usesYouDoo(request);
  if (ai && Array.from(queue.values()).some(ticket => usesYouDoo(ticket.request))) {
    throw new CustomerApiError('SOUND_AI_BUSY', 'AI 正在处理另一条查询，请稍后重试。', 429);
  }
  if (queue.size >= 40) throw new CustomerApiError('SOUND_BUSY', '试听请求较多，请稍后重试。', 429);
  const job = randomUUID();
  try {
    const result = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const timer = setTimeout(() => reject(new CustomerApiError(
        'SOUND_OFFLINE', '音效库连接超时，请稍后重试。', 503,
      )), ai ? 55000 : request.kind === 'search' ? 8000 : 20000);
      queue.set(job, { request, taken: false, finish(data) { clearTimeout(timer); resolve(data); } });
      (ai ? aiWaiters : waiters).values().next().value?.();
    });
    if (ai && !result?.byteLength) throw new CustomerApiError('SOUND_AI_OFFLINE', 'YouDoo Sound 暂不可用，请使用关键词搜索。', 503);
    if (!result?.byteLength) throw new CustomerApiError('SOUND_UNAVAILABLE', '音效暂时无法读取，请刷新列表。', 404);
    return result;
  } finally {
    queue.delete(job);
  }
}

function takeNext(ai: boolean) {
  for (const [job, ticket] of Array.from(queue)) {
    if (ticket.taken || (usesYouDoo(ticket.request)) !== ai) continue;
    ticket.taken = true;
    return { job, ...ticket.request };
  }
}

export async function pollSound(signal: AbortSignal, ai: boolean) {
  const lane = ai ? aiWaiters : waiters;
  const next = takeNext(ai);
  if (next || signal.aborted) return next;
  await new Promise<void>(resolve => {
    function wake() {
      lane.delete(wake);
      signal.removeEventListener('abort', wake);
      clearTimeout(timer);
      resolve();
    }
    const timer = setTimeout(wake, 15000);
    lane.add(wake);
    signal.addEventListener('abort', wake, { once: true });
  });
  if (!signal.aborted) return takeNext(ai);
}

export function finishSound(job: string, data: ArrayBuffer | null) {
  queue.get(job)?.finish(data);
}
