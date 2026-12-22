import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { AuthError } from '@/lib/auth/session';
const root = () => path.join(process.cwd(), 'vendor/zaojing-kv');
export async function kvPackageFile(name: string) {
  const manifest = JSON.parse(await fs.readFile(path.join(root(), 'manifest.json'), 'utf8')) as {
    schema: number; sourceCommit: string; files: Record<string, string>; publicFiles: string[];
  };
  const file = `web/${name}`;
  if (manifest.schema !== 1 || manifest.sourceCommit !== '164a10eef0') throw new AuthError('造境资源版本不符', 503);
  if (name.split('/').some(part => !part || part === '.' || part === '..') || name.includes('\\') || !manifest.publicFiles.includes(file) || !Object.hasOwn(manifest.files, file)) throw new AuthError('文件不存在', 404);
  const bytes = await fs.readFile(path.join(root(), file));
  if (createHash('sha256').update(bytes).digest('hex') !== manifest.files[file]) throw new AuthError('造境资源不完整', 503);
  return bytes;
}
