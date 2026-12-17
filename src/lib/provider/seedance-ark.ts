import type { CreateVideoInput, GenerationMode } from '@/types';
import { getSeedanceArkApiSettings, isSeedanceArkApiReady } from '@/lib/integrations/seedance-ark';
import type { PrivateOrigin } from '@/lib/security/private-prompts.server';
import { buildVolcengineIpCreatePayload, createVolcengineIpVideoTask, getVolcengineIpTaskStatus,
  assertPrivateVolcengineIpDestination, volcengineIpLocalReferenceTransport, VolcengineIpRequestError } from './volcengine-ip';
import type { AuthorizedImage } from './reference-image-transport';
import { providerCreateDiagnostic, providerCreateKnownFailure, type ProviderCreateDiagnostic } from './create-diagnostic';

export const SEEDANCE_ARK_SUBMISSIONS_ENABLED = false;
export type SeedanceArkConfig = { apiKey: string; baseUrl: string; model: string };
type ArkInput = CreateVideoInput & { generation_mode: GenerationMode; model?: string };

export async function requireSeedanceArkConfig(): Promise<SeedanceArkConfig> {
  if (!SEEDANCE_ARK_SUBMISSIONS_ENABLED) throw new Error('方舟普通视频暂停接收新任务，请保留输入。');
  const settings = await getSeedanceArkApiSettings();
  if (!isSeedanceArkApiReady(settings)) throw new Error('方舟普通视频接口尚未就绪，请联系管理员。');
  return { apiKey: settings.api_key!, baseUrl: settings.base_url, model: settings.default_model };
}

export async function seedanceArkLocalReferenceTransport(input: ArkInput, images: AuthorizedImage[], read?: (url: string) => Promise<Buffer>) {
  const config = await requireSeedanceArkConfig();
  return volcengineIpLocalReferenceTransport({ ...input, model: config.model }, images, read, false);
}

export async function assertPrivateSeedanceArkDestination(origins: PrivateOrigin[]) {
  const config = await requireSeedanceArkConfig();
  await assertPrivateVolcengineIpDestination(config.model, origins, config);
}

export function seedanceArkPayload(input: ArkInput, config: SeedanceArkConfig) {
  return buildVolcengineIpCreatePayload({ ...input, model: config.model });
}

export async function createSeedanceArkTask(input: ArkInput, config: SeedanceArkConfig, origins: PrivateOrigin[],
  signal?: AbortSignal, onDiagnostic?: (diagnostic: ProviderCreateDiagnostic) => void) {
  const startedAt = Date.now();
  const encodedJsonBytes = Buffer.byteLength(JSON.stringify(seedanceArkPayload(input, config)));
  try {
    return await createVolcengineIpVideoTask({ ...input, model: config.model }, { ...config, privateOrigins: origins, signal });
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
