import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { SEEDANCE_ARK_2_0_MODEL_ID, SEEDANCE_ARK_2_5_MODEL_ID } from '@/lib/provider/seedance-models';

export const SEEDANCE_ARK_API_SETTING_KEY = 'seedance_ark_api_v1';
export const SEEDANCE_ARK_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
export const SEEDANCE_ARK_UPSTREAM_MODEL = 'doubao-seedance-2-0-260128';
export const SEEDANCE_ARK_25_UPSTREAM_MODEL = 'doubao-seedance-2-5-260628';
export type SeedanceArkApiSettings = {
  enabled: boolean;
  base_url: string;
  default_model: string;
  api_key: string | null;
  model_25: string;
  enabled_25: boolean;
};
export type SeedanceArkSettingsInput = Partial<SeedanceArkApiSettings> & { clear_api_key?: unknown };
export const DEFAULT_SEEDANCE_ARK_SETTINGS: SeedanceArkApiSettings = {
  enabled: false, base_url: SEEDANCE_ARK_BASE_URL, default_model: SEEDANCE_ARK_UPSTREAM_MODEL, api_key: null,
  model_25: SEEDANCE_ARK_25_UPSTREAM_MODEL, enabled_25: false,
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
  if (input.enabled_25 !== undefined && typeof input.enabled_25 !== 'boolean'
    || input.model_25 !== undefined && typeof input.model_25 !== 'string') throw new Error('方舟普通视频 2.5 配置字段无效');
  const model25 = input.model_25 === undefined ? SEEDANCE_ARK_25_UPSTREAM_MODEL : input.model_25.trim();
  if (model25 !== SEEDANCE_ARK_25_UPSTREAM_MODEL && !/^ep-[A-Za-z0-9-]{1,100}$/.test(model25)) {
    throw new Error('方舟普通视频 2.5 Model ID 须为 Seedance 2.5 标准型号或专用接入点');
  }
  const apiKey = typeof input.api_key === 'string' ? input.api_key.trim() : '';
  if (apiKey.length > 1000) throw new Error('方舟普通视频 API Key 格式无效');
  return { enabled: input.enabled === true, base_url: baseUrl, default_model: model, api_key: apiKey || null,
    model_25: model25, enabled_25: input.enabled_25 === true };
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
    model_25: input.model_25 ?? current.model_25,
    enabled_25: input.clear_api_key === true ? false : input.enabled_25 ?? current.enabled_25,
    api_key: input.clear_api_key === true ? null : incomingKey || current.api_key,
  });
}

export function seedanceArkConfiguredModel(settings: SeedanceArkApiSettings, modelId: string) {
  if (modelId !== SEEDANCE_ARK_2_0_MODEL_ID && modelId !== SEEDANCE_ARK_2_5_MODEL_ID) throw new Error('方舟普通视频型号无效');
  return { enabled: modelId === SEEDANCE_ARK_2_5_MODEL_ID ? settings.enabled_25 : settings.enabled,
    base_url: settings.base_url, default_model: modelId === SEEDANCE_ARK_2_5_MODEL_ID ? settings.model_25 : settings.default_model,
    api_key: settings.api_key };
}

export function isSeedanceArkApiReady(settings: SeedanceArkApiSettings, modelId = SEEDANCE_ARK_2_0_MODEL_ID) {
  if (modelId !== SEEDANCE_ARK_2_0_MODEL_ID && modelId !== SEEDANCE_ARK_2_5_MODEL_ID) return false;
  const configured = seedanceArkConfiguredModel(settings, modelId);
  return configured.enabled && Boolean(configured.api_key && configured.base_url && configured.default_model);
}

export function safeSeedanceArkConfigDto(settings: SeedanceArkApiSettings) {
  return { enabled: settings.enabled, ready: isSeedanceArkApiReady(settings), base_url: settings.base_url,
    default_model: settings.default_model, api_key_configured: Boolean(settings.api_key),
    model_25: settings.model_25, enabled_25: settings.enabled_25, ready_25: isSeedanceArkApiReady(settings, SEEDANCE_ARK_2_5_MODEL_ID) };
}
