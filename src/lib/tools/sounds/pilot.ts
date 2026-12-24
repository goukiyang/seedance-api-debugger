import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// Call only after checking the site's existing session and member access.
export async function usesSoundWorkbench(userId: string) {
  const rollout = await readFile('/data/video-api-debugger/sound-library/members.enabled', 'utf8').catch(() => '');
  return rollout.trim() === 'web-v1' || usesSoundPilot(userId);
}

// Bearer API requests keep the original account rollout.
export async function usesSoundPilot(userId: string) {
  const digest = createHash('sha256').update(userId).digest('hex');
  const enabled = await readFile('/data/video-api-debugger/sound-library/pilot-user.sha256', 'utf8').catch(() => '');
  return enabled.trim() === digest;
}
