import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { DirectoryError, readDirectory } from './gpt-directory';

export const COVER_PREFIX = 'bridge_gpt_cover_v1:';
const CONFIG_PREFIX = 'bridge_gpt_cover_config_v1:';
const BATCH = 15;
const IMAGE_BYTES = 75 * 1024;
const ACCOUNT_BYTES = 48 * 1024 * 1024;
const idPattern = /^[\w~-]{1,200}$/;
const changePattern = /^[a-f\d-]{36}$/;
const modes = ['auto', 'manual', 'removed'] as const;
type Cover = { revision: string; change: string; mode: typeof modes[number]; data: string; bytes: number };
type Config = { enabled: boolean; generation: string };

const configKey = (scope: string) => CONFIG_PREFIX + scope;
const prefix = (scope: string) => COVER_PREFIX + scope + ':';
const parseConfig = (value?: string): Config => value ? JSON.parse(value) : { enabled: false, generation: '' };
const parseCover = (value?: string): Cover | null => value ? JSON.parse(value) : null;
const invalid = () => new DirectoryError('封面请求无效');

async function allowedIds(userId: string, scope: string) {
  const directory = await readDirectory(userId, scope, '');
  if (!directory.directory?.revision) throw new DirectoryError('请先同步当前账号的 GPT 目录', 409);
  return new Set(directory.directory.conversations.map(row => row.id));
}

export async function readGptCovers(userId: string, scope: string, ids: string[], known: string[]) {
  const allowed = await allowedIds(userId, scope);
  if (ids.length > BATCH || ids.some(id => !idPattern.test(id))) throw invalid();
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const row = await tx.userPreference.findUnique({ where: { user_id_key: { user_id: userId, key: configKey(scope) } } });
    const config = parseConfig(row?.value_json);
    if (!config.enabled || !ids.length) return { ...config, covers: [] };
    const keys = ids.filter(id => allowed.has(id)).map(id => prefix(scope) + id);
    const covers = await tx.userPreference.findMany({ where: { user_id: userId, key: { in: keys } }, select: { key: true, value_json: true } });
    const records = new Map(covers.map(cover => [cover.key.slice(prefix(scope).length), parseCover(cover.value_json)!]));
    return { ...config, covers: ids.map((id, index) => {
      if (!allowed.has(id)) return null;
      const record = records.get(id);
      if (!record) return { id, revision: '' };
      if (record.revision === known[index]) return { id, revision: record.revision };
      return { id, revision: record.revision, mode: record.mode, data: record.data };
    }).filter(row => row !== null) };
  }));
}

async function normalizeCover(data: unknown) {
  if (typeof data !== 'string' || data.length > 135000 || !/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(data)) throw invalid();
  try {
    const input = Buffer.from(data.split(',')[1], 'base64');
    const bitmap = sharp(input, { limitInputPixels: 640 * 640, failOn: 'error' });
    const properties = await bitmap.metadata();
    if (!properties.width || !properties.height || properties.width > 640 || properties.height > 640 || !['webp', 'png', 'jpeg'].includes(properties.format || '') || (properties.pages || 1) > 1) throw invalid();
    const unchanged = properties.format === 'webp' && !properties.exif && !properties.xmp && !properties.iptc && !properties.icc;
    const image = unchanged ? await bitmap.raw().toBuffer().then(() => input) : await bitmap.rotate().webp({ quality: 82 }).toBuffer();
    if (image.byteLength > IMAGE_BYTES) throw invalid();
    return { data: 'data:image/webp;base64,' + image.toString('base64'), bytes: image.byteLength };
  } catch {
    throw new DirectoryError('请使用可读取、最长边不超过 640 像素的封面小图', 422);
  }
}

export async function updateGptCovers(userId: string, scope: string, body: Record<string, unknown>) {
  const allowed = await allowedIds(userId, scope);
  const { op, id, mode, base, generation, change } = body;
  const configWhere = { user_id_key: { user_id: userId, key: configKey(scope) } };
  if (op === 'configure' || op === 'clear') {
    if (typeof body.enabled !== 'boolean' || typeof generation !== 'string') throw invalid();
    return retrySqliteBusy(() => prisma.$transaction(async tx => {
      const old = await tx.userPreference.findUnique({ where: configWhere });
      const current = parseConfig(old?.value_json);
      if (generation !== current.generation) throw new DirectoryError('同步设置已变化，请重新读取', 409);
      if (op === 'configure' && current.enabled === body.enabled) return current;
      const next = { enabled: op === 'configure' && body.enabled, generation: randomUUID() };
      await tx.userPreference.upsert({ where: configWhere, create: { user_id: userId, key: configKey(scope), value_json: JSON.stringify(next) }, update: { value_json: JSON.stringify(next) } });
      if (op === 'clear') await tx.userPreference.deleteMany({ where: { user_id: userId, key: { startsWith: prefix(scope) } } });
      return next;
    }));
  }
  if (op !== 'write' || typeof id !== 'string' || !allowed.has(id) || !idPattern.test(id) ||
    !modes.some(value => value === mode) || typeof base !== 'string' || base && !changePattern.test(base) ||
    typeof change !== 'string' || !changePattern.test(change) || typeof generation !== 'string' || mode === 'manual' && !body.data ||
    mode === 'removed' && body.data !== '') throw invalid();
  const picture = body.data ? await normalizeCover(body.data) : { data: '', bytes: 0 };
  const key = prefix(scope) + id;
  const where = { user_id_key: { user_id: userId, key } };
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const config = parseConfig((await tx.userPreference.findUnique({ where: configWhere }))?.value_json);
    if (!config.enabled || generation !== config.generation) throw new DirectoryError('封面同步设置已变化', 409);
    const old = parseCover((await tx.userPreference.findUnique({ where }))?.value_json);
    if (old?.change === change) return { cover: old };
    if ((old?.revision || '') !== base || body.automatic === true && old && old.mode !== 'auto') return { conflict: true, cover: old };
    if (old && old.mode === mode && old.data === picture.data) return { cover: old };
    const totals = await tx.$queryRaw<Array<{ bytes: bigint | number }>>`
      SELECT COALESCE(SUM(CAST(json_extract(value_json, '$.bytes') AS INTEGER)),0) AS bytes
      FROM "UserPreference" WHERE user_id = ${userId} AND substr(key,1,${COVER_PREFIX.length}) = ${COVER_PREFIX}
    `;
    if (Number(totals[0]?.bytes || 0) - (old?.bytes || 0) + picture.bytes > ACCOUNT_BYTES) throw new DirectoryError('账号封面空间已满，图片仍保存在本机', 413);
    const cover: Cover = { ...picture, mode: mode as Cover['mode'], revision: randomUUID(), change };
    const value_json = JSON.stringify(cover);
    await tx.userPreference.upsert({ where, create: { user_id: userId, key, value_json }, update: { value_json } });
    return { cover };
  }));
}
