import { stat } from 'node:fs/promises';
import { localPublicVideoPath } from './thumbnail';

/** The save path is published after validation. Recheck that the original still exists before serving it. */
export async function savedVideoOriginal(publicPath: string | null) {
  const path = localPublicVideoPath(publicPath);
  if (!path) return null;
  const info = await stat(path).catch(() => null);
  return info?.isFile() && info.size > 0 ? { path, bytes: info.size } : null;
}

export function isTaskOwnedLocalOriginal(task: { id: string; local_video_path: string | null }) {
  const file = task.local_video_path;
  const base = `/videos/${task.id}`;
  return Boolean(file && (file === `${base}.mp4`
    || file.startsWith(`${base}-`) && /^[a-z0-9]+-\d+\.mp4$/.test(file.slice(base.length + 1))));
}
