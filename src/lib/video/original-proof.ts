import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { uploadFileHash, uploadFileVersion } from '@/lib/assets/verified-upload';

export async function verifyDeliveryOriginal(file: string, expected?: { bytes: number; sha256?: string }, signal?: AbortSignal) {
  const version = await uploadFileVersion(file);
  const bytes = (await stat(file)).size;
  const sha256 = await uploadFileHash(file);
  if (!bytes || expected && (bytes !== expected.bytes || expected.sha256 && sha256 !== expected.sha256)) {
    throw new Error('视频原片与回执字节不一致');
  }
  await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg',
    ['-nostdin', '-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-map', '0:a?', '-f', 'null', '-'],
    { timeout: 90_000, maxBuffer: 256 * 1024, signal });
  if (version !== await uploadFileVersion(file)) throw new Error('核对期间原片文件发生变化');
  return { sha256, bytes, version };
}
