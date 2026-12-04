import { chmod, link, lstat, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parsePluginDownloads, pluginDownloadCatalog, pluginDownloadRoot } from '../src/app/tools/chrome-extension/plugin-downloads';

async function publish() {
  const [input, mode, ...extra] = process.argv.slice(2);
  if (!input || (mode && mode !== '--initialize') || extra.length) {
    throw new Error('用法：node --import tsx ops/publish-plugin-downloads.ts <清单.json> [--initialize]');
  }

  const entries = parsePluginDownloads(JSON.parse(await readFile(input, 'utf8')));
  for (const { zip } of entries) {
    const file = await lstat(join(pluginDownloadRoot, 'mj/skills', zip));
    if (!file.isFile() || !file.size) throw new Error(`找不到非空的 ZIP：${zip}`);
  }

  const temporary = await mkdtemp(join(pluginDownloadRoot, '.plugin-downloads-'));
  try {
    const staged = join(temporary, 'plugin-downloads.json');
    await writeFile(staged, JSON.stringify(entries, null, 2) + '\n');
    await chmod(staged, 0o644);
    if (mode === '--initialize') {
      await link(staged, pluginDownloadCatalog);
    } else {
      await rename(staged, pluginDownloadCatalog);
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  console.log(`下载目录已发布（${entries.length} 项）`);
}

publish().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
