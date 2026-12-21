import type { CreateVideoInput, GenerationMode } from '@/types';
import { getSeedanceArkApiSettings, isSeedanceArkApiReady, seedanceArkConfiguredModel } from '@/lib/integrations/seedance-ark';
import { isSeedance25Model, SEEDANCE_2_5_IP_MODEL_ID, SEEDANCE_ARK_2_0_MODEL_ID } from './seedance-models';
import type { PrivateOrigin } from '@/lib/security/private-prompts.server';
import { buildVolcengineIpCreatePayload, createVolcengineIpVideoTask, getVolcengineIpTaskStatus,
  assertPrivateVolcengineIpDestination, volcengineIpLocalReferenceTransport, VolcengineIpRequestError } from './volcengine-ip';
import type { AuthorizedImage, PrivateInlineReferenceImage } from './reference-image-transport';
import { providerCreateDiagnostic, providerCreateKnownFailure, type ProviderCreateDiagnostic } from './create-diagnostic';

export const SEEDANCE_ARK_SUBMISSIONS_ENABLED = false;
export type SeedanceArkConfig = { apiKey: string; baseUrl: string; model: string };
type ArkInput = CreateVideoInput & { generation_mode: GenerationMode; model?: string };

export async function requireSeedanceArkConfig(modelId?: string | null): Promise<SeedanceArkConfig> {
  if (!SEEDANCE_ARK_SUBMISSIONS_ENABLED) throw new Error('方舟普通视频暂停接收新任务，请保留输入。');
  const settings = await getSeedanceArkApiSettings();
  const selectedModel = modelId || SEEDANCE_ARK_2_0_MODEL_ID;
  if (!isSeedanceArkApiReady(settings, selectedModel)) throw new Error('方舟普通视频接口尚未就绪，请联系管理员。');
  return { apiKey: settings.api_key!, baseUrl: settings.base_url, model: seedanceArkConfiguredModel(settings, selectedModel).default_model };
}

export async function seedanceArkLocalReferenceTransport(input: ArkInput, images: AuthorizedImage[], read?: (url: string) => Promise<Buffer>,
  privateImages: PrivateInlineReferenceImage[] = []) {
  const config = await requireSeedanceArkConfig(input.model);
  return volcengineIpLocalReferenceTransport({ ...input, model: config.model }, images, read, false, arkCapabilityModel(input.model), privateImages);
}

export async function assertPrivateSeedanceArkDestination(origins: PrivateOrigin[], modelId?: string | null) {
  const config = await requireSeedanceArkConfig(modelId);
  await assertPrivateVolcengineIpDestination(config.model, origins, config);
}

function arkCapabilityModel(modelId?: string | null) {
  return isSeedance25Model(modelId) ? SEEDANCE_2_5_IP_MODEL_ID : 'doubao-seedance-2-0-260128';
}

export function seedanceArkPayload(input: ArkInput, config: SeedanceArkConfig) {
  return { ...buildVolcengineIpCreatePayload({ ...input, model: arkCapabilityModel(input.model) }), model: config.model };
}

export async function createSeedanceArkTask(input: ArkInput, config: SeedanceArkConfig, origins: PrivateOrigin[],
  signal?: AbortSignal, onDiagnostic?: (diagnostic: ProviderCreateDiagnostic) => void) {
  const startedAt = Date.now();
  const encodedJsonBytes = Buffer.byteLength(JSON.stringify(seedanceArkPayload(input, config)));
  try {
    return await createVolcengineIpVideoTask({ ...input, model: config.model }, { ...config, capabilityModel: arkCapabilityModel(input.model), privateOrigins: origins, signal });
  } catch (error) {
    const failure = error instanceof VolcengineIpRequestError ? error : null;
    const known = failure ? providerCreateKnownFailure(failure.raw) : undefined;
    const rejected = Boolean(failure && failure.statusCode && failure.statusCode >= 400 && failure.statusCode < 500 && failure.statusCode !== 408 && known);
    const diagnostic = providerCreateDiagnostic({ phase: failure ? 'response_validation' : 'fetch', startedAt,
      encodedJsonBytes, httpStatus: failure?.statusCode || null, error,
      ...(origins.length || !known ? {} : { providerError: known }) });
    onDiagnostic?.(diagnostic);
    throw Object.assign(new Error(rejected ? '方舟未受理本次生成，请核对参数或账号权限。' : '方舟原提交结果待核对，请保留原请求。'),
      { providerCreateDiagnostic: diagnostic, providerCreateRejected: rejected });
  }
}

export async function getSeedanceArkTaskStatus(providerTaskId: string, config: SeedanceArkConfig, signal?: AbortSignal) {
  return getVolcengineIpTaskStatus(providerTaskId, { ...config, signal });
}
