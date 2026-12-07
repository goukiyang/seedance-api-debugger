import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
type Device = { id: string; hash: string; manager: boolean; addedAt: number };
type Ticket = { hash: string; expiresAt: number };
type Config = {
  enabled: boolean; generation: string; clearedAt: string;
  devices: Device[]; invite?: Ticket; recoveryHash?: string;
};

const configKey = (scope: string) => CONFIG_PREFIX + scope;
const prefix = (scope: string) => COVER_PREFIX + scope + ':';
const parseConfig = (value?: string): Config => ({
  enabled: false, generation: '', clearedAt: '', devices: [], ...(value ? JSON.parse(value) : {}),
});
const parseCover = (value?: string): Cover | null => value ? JSON.parse(value) : null;
const invalid = () => new DirectoryError('封面请求无效');
const secretPattern = /^[a-f0-9]{64}$/;
const digest = (secret: string) => createHash('sha256').update(secret).digest('hex');
const issueCode = () => randomBytes(32).toString('hex');
const denied = () => new DirectoryError('请先为这台设备授权当前封面库', 403);

function publicConfig(config: Config, device: Device) {
  return {
    enabled: config.enabled, generation: config.generation, clearedAt: config.clearedAt,
    manager: device.manager, deviceId: device.id,
    devices: device.manager ? config.devices.map(({ id, addedAt, manager }) => ({ id, addedAt, manager })) : [],
  };
}

function authorizedDevice(config: Config, deviceHash: string, manager = false) {
  const device = config.devices.find(row => row.hash === deviceHash);
  if (!device || manager && !device.manager) throw denied();
  return device;
}

function bootstrapHash(userId: string, scope: string) {
  // Only an operator-approved SD2 library can be created. An arbitrary scope
  // supplied by a logged-in browser cannot become an authorized library.
  const entry = (process.env.SD2_GPT_COVER_BOOTSTRAP || '').split(',').find(row => row.startsWith(userId + ':' + scope + ':'));
  return entry?.split(':').at(-1) || '';
}

async function allowedIds(userId: string, scope: string, db?: Pick<typeof prisma, 'userPreference'>) {
  const directory = await readDirectory(userId, scope, '', db);
  if (!directory.directory?.revision) throw new DirectoryError('请先同步当前账号的 GPT 目录', 409);
  return new Set(directory.directory.conversations.map(row => row.id));
}

export async function readGptCovers(userId: string, scope: string, ids: string[], known: string[], deviceHash: string) {
  if (ids.length > BATCH || ids.some(id => !idPattern.test(id))) throw invalid();
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const row = await tx.userPreference.findUnique({ where: { user_id_key: { user_id: userId, key: configKey(scope) } } });
    const config = parseConfig(row?.value_json);
    const visibleConfig = publicConfig(config, authorizedDevice(config, deviceHash));
    if (!config.enabled || !ids.length) return { ...visibleConfig, covers: [] };
    const allowed = await allowedIds(userId, scope, tx);
    const keys = ids.filter(id => allowed.has(id)).map(id => prefix(scope) + id);
    const covers = await tx.userPreference.findMany({ where: { user_id: userId, key: { in: keys } }, select: { key: true, value_json: true } });
    const records = new Map(covers.map(cover => [cover.key.slice(prefix(scope).length), parseCover(cover.value_json)!]));
    return { ...visibleConfig, covers: ids.map((id, index) => {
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

export async function updateGptCovers(userId: string, scope: string, body: Record<string, unknown>, deviceHash: string) {
  const { op, id, mode, base, generation, change, clearedAt } = body;
  const configWhere = { user_id_key: { user_id: userId, key: configKey(scope) } };
  if (['enroll', 'invite', 'revoke', 'recoveryCode'].includes(String(op))) {
    return retrySqliteBusy(() => prisma.$transaction(async tx => {
      const saved = await tx.userPreference.findUnique({ where: configWhere });
      const config = parseConfig(saved?.value_json);
      let code: string | undefined;
      let device: Device;
      if (op === 'enroll') {
        if (typeof body.code !== 'string' || !secretPattern.test(body.code)) throw denied();
        const hash = digest(body.code);
        const bootstrap = !config.devices.length && bootstrapHash(userId, scope) === hash;
        const recovery = config.recoveryHash === hash;
        const invited = config.invite?.hash === hash && config.invite.expiresAt > Date.now();
        if (!bootstrap && !recovery && !invited) throw denied();
        await allowedIds(userId, scope, tx);
        if (!recovery && (config.devices.length >= 12 || config.devices.some(row => row.hash === deviceHash))) throw invalid();
        device = { id: randomUUID(), hash: deviceHash, manager: bootstrap || recovery, addedAt: Date.now() };
        config.devices = recovery ? [device] : [...config.devices, device];
        delete config.invite;
        if (recovery) {
          delete config.recoveryHash;
          config.generation = randomUUID();
        }
      } else {
        device = authorizedDevice(config, deviceHash, true);
        if (op === 'revoke') {
          if (id === device.id || !config.devices.some(row => row.id === id)) throw invalid();
          config.devices = config.devices.filter(row => row.id !== id);
          delete config.invite;
        } else {
          code = issueCode();
          if (op === 'invite') config.invite = { hash: digest(code), expiresAt: Date.now() + 10 * 60000 };
          else config.recoveryHash = digest(code);
        }
      }
      const value_json = JSON.stringify(config);
      await tx.userPreference.upsert({ where: configWhere, create: { user_id: userId, key: configKey(scope), value_json }, update: { value_json } });
      return { ...publicConfig(config, device), ...(code ? { code } : {}) };
    }));
  }
  if (op === 'configure' || op === 'clear') {
    const enabled = body.enabled;
    if (typeof enabled !== 'boolean' || typeof generation !== 'string') throw invalid();
    return retrySqliteBusy(() => prisma.$transaction(async tx => {
      const old = await tx.userPreference.findUnique({ where: configWhere });
      const current = parseConfig(old?.value_json);
      const device = authorizedDevice(current, deviceHash, true);
      if (generation !== current.generation) throw new DirectoryError('同步设置已变化，请重新读取', 409);
      if (op === 'configure' && current.enabled === enabled) return publicConfig(current, device);
      const next = { ...current, enabled: op === 'configure' && enabled, generation: randomUUID(),
        clearedAt: op === 'clear' ? randomUUID() : current.clearedAt };
      await tx.userPreference.upsert({ where: configWhere, create: { user_id: userId, key: configKey(scope), value_json: JSON.stringify(next) }, update: { value_json: JSON.stringify(next) } });
      if (op === 'clear') await tx.userPreference.deleteMany({ where: { user_id: userId, key: { startsWith: prefix(scope) } } });
      return publicConfig(next, device);
    }));
  }
  if (op !== 'write' || body.intent !== 'edit' || typeof id !== 'string' || !idPattern.test(id) ||
    !modes.some(value => value === mode) || typeof base !== 'string' || base && !changePattern.test(base) ||
    typeof change !== 'string' || !changePattern.test(change) || typeof generation !== 'string' || mode === 'manual' && !body.data ||
    mode === 'removed' && body.data !== '') throw invalid();
  const before = await prisma.userPreference.findUnique({ where: configWhere });
  authorizedDevice(parseConfig(before?.value_json), deviceHash);
  const allowed = await allowedIds(userId, scope);
  if (!allowed.has(id)) throw invalid();
  const picture = body.data ? await normalizeCover(body.data) : { data: '', bytes: 0 };
  const key = prefix(scope) + id;
  const where = { user_id_key: { user_id: userId, key } };
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const config = parseConfig((await tx.userPreference.findUnique({ where: configWhere }))?.value_json);
    authorizedDevice(config, deviceHash);
    if (!config.enabled || generation !== config.generation || clearedAt !== config.clearedAt) throw new DirectoryError('封面同步设置已变化', 409);
    const old = parseCover((await tx.userPreference.findUnique({ where }))?.value_json);
    if (old?.change === change) return { cover: old };
    if (config.clearedAt && !old && body.automatic === true) throw new DirectoryError('旧封面保留在本机，请手动选择后同步', 409);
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
