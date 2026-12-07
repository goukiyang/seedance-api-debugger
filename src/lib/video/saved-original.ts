import { stat } from 'node:fs/promises';
import { localPublicVideoPath } from './thumbnail';

/** The save path is published after validation. Recheck that the original still exists before serving it. */
export async function savedVideoOriginal(publicPath: string | null) {
  const path = localPublicVideoPath(publicPath);
  if (!path) return null;
  const info = await stat(path).catch(() => null);
  return info?.isFile() && info.size > 0 ? { path, bytes: info.size } : null;
}
