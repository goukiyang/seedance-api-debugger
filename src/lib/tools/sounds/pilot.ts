import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// One server-side account digest. Removing the file also disables previously opened clients.
export async function usesSoundPilot(userId: string) {
  const digest = createHash('sha256').update(userId).digest('hex');
  const enabled = await readFile('/data/video-api-debugger/sound-library/pilot-user.sha256', 'utf8').catch(() => '');
  return enabled.trim() === digest;
}
