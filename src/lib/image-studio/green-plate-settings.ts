import type { Prisma } from '@prisma/client';
import { siteUploadPathFromUrl } from '@/lib/assets/site-url';

type GreenPlateClient = Pick<Prisma.TransactionClient, 'asset' | 'platformSetting'>;
type GreenPlateFiles = { symbolAssetId: string; lockupAssetId: string };
type FrozenLogo = { original_url: string; owner_id: string; hash: string; file_size: number };
export type StudioGreenPlateRecipe = { version: 1; symbol: FrozenLogo; lockup: FrozenLogo };
export class StudioGreenPlateConfigurationError extends Error {}

export const greenPlatePrompt = '画面里所有要放品牌标识的地方（墙面、盒子、招牌），只画纯绿色 #00FF00 的实心平面占位牌：位置、大小、透视角度按标识该有的样子来，被人物或道具挡住的部分照样挡住。绿牌只盖住标识本身，墙和盒子其他部分保持原色。一组标识只用一块牌：单个图形用接近正方形的牌，横排字标用横长牌。绿牌内部单一纯绿，没有文字、图案、渐变、阴影、描边。画面其他地方不出现绿色，不出现任何文字或标识。';

const settingKey = (presetId: string) => `studio_green_plate_v1:${presetId}`;
const assetId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(value);

function parseFiles(value: unknown): GreenPlateFiles | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new StudioGreenPlateConfigurationError('绿牌标识配置无效');
  const input = value as Record<string, unknown>;
  if (input.enabled === false && Object.keys(input).length === 1) return null;
  if (input.enabled !== true || Object.keys(input).length !== 3 || !assetId(input.symbolAssetId) || !assetId(input.lockupAssetId)
    || input.symbolAssetId === input.lockupAssetId) throw new StudioGreenPlateConfigurationError('请配置大 K 原图和横排标识海报');
  return { symbolAssetId: input.symbolAssetId, lockupAssetId: input.lockupAssetId };
}

async function freezeFiles(client: GreenPlateClient, ownerId: string, files: GreenPlateFiles): Promise<StudioGreenPlateRecipe> {
  const items = await client.asset.findMany({
    where: { id: { in: [files.symbolAssetId, files.lockupAssetId] }, owner_id: ownerId, type: 'image', status: 'active' },
    select: { id: true, original_url: true, owner_id: true, hash: true, file_size: true, mime_type: true },
  });
  const fixedLogo = (id: string): FrozenLogo => {
    const item = items.find(asset => asset.id === id);
    const original = siteUploadPathFromUrl(item?.original_url);
    if (!item || !original?.startsWith('/uploads/assets/') || !item.hash || !/^[a-f0-9]{64}$/.test(item.hash)
      || !['image/png', 'image/jpeg', 'image/webp'].includes(item.mime_type)) {
      throw new StudioGreenPlateConfigurationError('绿牌标识素材须为作者可用的原图');
    }
    return { original_url: original, owner_id: item.owner_id, hash: item.hash, file_size: item.file_size };
  };
  return { version: 1, symbol: fixedLogo(files.symbolAssetId), lockup: fixedLogo(files.lockupAssetId) };
}

export async function saveStudioGreenPlateRecipe(client: GreenPlateClient, ownerId: string, presetId: string, input: unknown) {
  const files = parseFiles(input);
  const key = settingKey(presetId);
  if (!files) {
    await client.platformSetting.deleteMany({ where: { key, updated_by: ownerId } });
    return;
  }
  await freezeFiles(client, ownerId, files);
  const value_json = JSON.stringify({ version: 1, ownerId, ...files });
  await client.platformSetting.upsert({ where: { key },
    create: { key, value_json, updated_by: ownerId }, update: { value_json, updated_by: ownerId } });
}

export async function readStudioGreenPlateRecipe(client: GreenPlateClient, ownerId: string, presetId: string) {
  const row = await client.platformSetting.findUnique({ where: { key: settingKey(presetId) }, select: { value_json: true } });
  if (!row) return undefined;
  const value = JSON.parse(row.value_json);
  if (value?.version !== 1 || value.ownerId !== ownerId) throw new StudioGreenPlateConfigurationError('绿牌标识配置无法读取');
  const files = parseFiles({ enabled: true, symbolAssetId: value.symbolAssetId, lockupAssetId: value.lockupAssetId });
  return files ? freezeFiles(client, ownerId, files) : undefined;
}
