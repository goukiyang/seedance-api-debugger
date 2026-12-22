import { readFile } from 'node:fs/promises';
import { apiError, apiJson, CustomerApiError, digest } from '@/lib/customer-api/auth';
import { finishSound, pollSound } from '@/lib/tools/sounds/pilot-queue';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token || digest(token) !== (await readFile('/data/video-api-debugger/sound-library/worker.sha256', 'utf8')).trim()) {
      throw new CustomerApiError('WORKER_REQUIRED', '需要音效库接入凭据。', 401);
    }
    const job = request.headers.get('x-sound-job');
    if (job) {
      finishSound(job, request.headers.get('x-sound-result') === 'ok' ? await request.arrayBuffer() : null);
    } else {
      const task = await pollSound(request.signal, request.headers.get('x-sound-lane') === 'youdoo');
      if (task) return apiJson(task);
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
