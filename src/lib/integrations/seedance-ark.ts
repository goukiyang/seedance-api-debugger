import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export const SEEDANCE_ARK_API_SETTING_KEY = 'seedance_ark_api_v1';
export const SEEDANCE_ARK_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
export const SEEDANCE_ARK_UPSTREAM_MODEL = 'doubao-seedance-2-0-260128';
export type SeedanceArkApiSettings = {
  enabled: boolean;
  base_url: string;
  default_model: string;
  api_key: string | null;
};
export type SeedanceArkSettingsInput = Partial<SeedanceArkApiSettings> & { clear_api_key?: unknown };
export const DEFAULT_SEEDANCE_ARK_SETTINGS: SeedanceArkApiSettings = {
  enabled: false, base_url: SEEDANCE_ARK_BASE_URL, default_model: SEEDANCE_ARK_UPSTREAM_MODEL, api_key: null,
};

export function normalizeSeedanceArkApiSettings(value: unknown): SeedanceArkApiSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('方舟普通视频配置格式无效');
  const input = value as SeedanceArkApiSettings;
  if (typeof input.enabled !== 'boolean' || typeof input.base_url !== 'string' || typeof input.default_model !== 'string'
    || input.api_key !== null && typeof input.api_key !== 'string') throw new Error('方舟普通视频配置字段无效');
  const baseUrl = typeof input.base_url === 'string' ? input.base_url.trim().replace(/\/+$/, '') : SEEDANCE_ARK_BASE_URL;
  if (baseUrl !== SEEDANCE_ARK_BASE_URL) throw new Error('方舟普通视频 API 地址必须为标准北京接口');
  const model = typeof input.default_model === 'string' ? input.default_model.trim() : SEEDANCE_ARK_UPSTREAM_MODEL;
  if (model !== SEEDANCE_ARK_UPSTREAM_MODEL && !/^ep-[A-Za-z0-9-]{1,100}$/.test(model)) {
    throw new Error('方舟普通视频 Model ID 须为 Seedance 2.0 标准型号或专用接入点');
  }
  const apiKey = typeof input.api_key === 'string' ? input.api_key.trim() : '';
  if (apiKey.length > 1000) throw new Error('方舟普通视频 API Key 格式无效');
  return { enabled: input.enabled === true, base_url: baseUrl, default_model: model, api_key: apiKey || null };
}

export async function getSeedanceArkApiSettings(
  client: Prisma.TransactionClient | typeof prisma = prisma,
  raw?: string | null,
): Promise<SeedanceArkApiSettings> {
  const stored = raw === undefined
    ? await client.platformSetting.findUnique({ where: { key: SEEDANCE_ARK_API_SETTING_KEY } })
    : raw === null ? null : { value_json: raw };
  return stored ? normalizeSeedanceArkApiSettings(JSON.parse(stored.value_json)) : { ...DEFAULT_SEEDANCE_ARK_SETTINGS };
}

export function buildSeedanceArkSettingsPatch(current: SeedanceArkApiSettings, input: SeedanceArkSettingsInput) {
  const incomingKey = typeof input.api_key === 'string' ? input.api_key.trim() : '';
  return normalizeSeedanceArkApiSettings({
    enabled: input.clear_api_key === true ? false : input.enabled ?? current.enabled,
    base_url: input.base_url ?? current.base_url,
    default_model: input.default_model ?? current.default_model,
    api_key: input.clear_api_key === true ? null : incomingKey || current.api_key,
  });
}

export function isSeedanceArkApiReady(settings: SeedanceArkApiSettings) {
  return settings.enabled && Boolean(settings.api_key && settings.default_model && settings.base_url);
}

export function safeSeedanceArkConfigDto(settings: SeedanceArkApiSettings) {
  return { enabled: settings.enabled, ready: isSeedanceArkApiReady(settings), base_url: settings.base_url,
    default_model: settings.default_model, api_key_configured: Boolean(settings.api_key) };
}
