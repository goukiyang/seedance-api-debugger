import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const pluginDownloadRoot = process.env.SD2_PLUGIN_DOWNLOAD_ROOT || '/data/sd2-ext';
export const pluginDownloadCatalog = join(pluginDownloadRoot, 'plugin-downloads.json');
export const pluginDownloadZipPath = '/ext/mj/skills/';

type PluginDownload = {
  id: string;
  name: string;
  subtitle?: string;
  description: string;
  zip: string;
};

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

export function parsePluginDownloads(input: unknown): PluginDownload[] {
  if (!Array.isArray(input)) throw new Error('下载目录必须是 JSON 数组');
  const ids = new Set<string>();
  return input.map((entry, index) => {
    const invalid = () => new Error(`下载目录第 ${index + 1} 项有无效字段或重复 ID`);
    if (!entry || typeof entry !== 'object') throw invalid();
    const { id, name, subtitle, description, zip } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 80 || ids.has(id)
      || !isText(name, 80) || !isText(description, 500)
      || (subtitle !== undefined && !isText(subtitle, 80))
      || typeof zip !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(zip) || zip.length > 200) {
      throw invalid();
    }
    ids.add(id);
    return { id, name, subtitle, description, zip };
  });
}

export async function readPluginDownloads() {
  return parsePluginDownloads(JSON.parse(await readFile(pluginDownloadCatalog, 'utf8')));
}
