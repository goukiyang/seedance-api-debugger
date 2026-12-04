import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import initial from '../ops/plugin-downloads.initial.json';

test('publishes, updates and delists ZIP entries without changing the running reader', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sd2-plugin-downloads-'));
  const previousRoot = process.env.SD2_PLUGIN_DOWNLOAD_ROOT;
  process.env.SD2_PLUGIN_DOWNLOAD_ROOT = root;
  try {
    // Load the reader once. Subsequent calls must see the changes on disk.
    const { readPluginDownloads, pluginDownloadCatalog, parsePluginDownloads } = await import('../src/app/tools/chrome-extension/plugin-downloads');
    const base = initial[0];
    const extra = { ...base, id: 'example', name: '目录测试插件', zip: 'example.zip' };
    const updated = { ...extra, subtitle: 'v2', zip: 'example-v2.zip' };
    const zipDirectory = join(root, 'mj/skills');
    const input = join(root, 'draft.json');
    await mkdir(zipDirectory, { recursive: true });
    for (const { zip } of [base, extra, updated]) await writeFile(join(zipDirectory, zip), 'package fixture');

    const command = ['--import', 'tsx', 'ops/publish-plugin-downloads.ts', input];
    const normalized = (entries: unknown) => JSON.parse(JSON.stringify(entries));
    const saveAndRead = async (entries: unknown, options: string[] = []) => {
      await writeFile(input, JSON.stringify(entries));
      execFileSync(process.execPath, [...command, ...options]);
      assert.deepEqual(normalized(await readPluginDownloads()), entries);
    };

    await saveAndRead(initial, ['--initialize']);
    await saveAndRead([base, extra]);
    await saveAndRead([base, updated]);

    const current = await readFile(pluginDownloadCatalog, 'utf8');
    for (const invalid of [[base, base], [{ ...extra, zip: '../example.zip' }], [{ ...extra, zip: 'absent.zip' }]]) {
      await writeFile(input, JSON.stringify(invalid));
      assert.equal(spawnSync(process.execPath, command).status, 1);
      assert.equal(await readFile(pluginDownloadCatalog, 'utf8'), current);
    }
    assert.throws(() => parsePluginDownloads([{ ...extra, zip: 'https://example.test/example.zip' }]));
    await writeFile(input, '[]');
    assert.equal(spawnSync(process.execPath, [...command, '--initialize']).status, 1);
    assert.equal(await readFile(pluginDownloadCatalog, 'utf8'), current);

    await saveAndRead([base]);
    await saveAndRead([]);
  } finally {
    if (previousRoot === undefined) delete process.env.SD2_PLUGIN_DOWNLOAD_ROOT;
    else process.env.SD2_PLUGIN_DOWNLOAD_ROOT = previousRoot;
    await rm(root, { recursive: true, force: true });
  }
});
