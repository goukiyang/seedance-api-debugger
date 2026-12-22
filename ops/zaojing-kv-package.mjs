import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.join(project, 'vendor/zaojing-kv');
async function collect(directory) {
  const result = [];
  for (const entry of (await fs.readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await collect(file));
    else if (entry.isFile() && !entry.name.startsWith('.')) result.push(file);
    else if (entry.isSymbolicLink()) throw Error('造境发行包不允许软链');
  }
  return result;
}
const files = {};
for (const file of await collect(path.join(root, 'web'))) {
  files[path.relative(root, file).split(path.sep).join('/')] = createHash('sha256').update(await fs.readFile(file)).digest('hex');
}
const manifest = { schema: 1, sourceCommit: '164a10eef0', sourceSha256: '4040bdb44eafae4b26a4ed546614426880f280ebfc7bebd15d5a7db4c8020beb', files,
  publicFiles: Object.keys(files), packageSha256: createHash('sha256').update(JSON.stringify(files)).digest('hex') };
const destination = path.join(root, 'manifest.json');
const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (await fs.readFile(destination, 'utf8') !== serialized) throw Error('造境资源清单过期，请重新生成');
} else await fs.writeFile(destination, serialized);
process.stdout.write(`造境 KV ${Object.keys(files).length} 个资源，${manifest.packageSha256}\n`);
