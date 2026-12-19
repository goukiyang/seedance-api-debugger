import { exceedsGenerationPromptLimit } from '@/lib/prompt/limits';
import {
  IMAGE_STUDIO_MODEL_LABELS, IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS, IMAGE_STUDIO_NEW_REQUEST_MODELS,
  defaultImageStudioQuality, imageStudioNewQualityOptions, type ImageStudioModel,
} from '@/lib/image-studio/model-catalog';
import { STUDIO_RATIOS } from '@/lib/image-studio/ratios';
import { MAX_REFERENCE_IMAGES } from '@/lib/image-studio/limits';
import { defaultImageResolution, supportsStudioFourToOne } from '@/lib/image-generation/resolution';
import { IMAGE_25_QUALITY_MODEL, IMAGE_25_MEDIUM_REFERENCE_LIMIT } from '@/lib/image-studio/quality-routing';
import { imageStudioChannelModels, imageStudioPricingChannelId, imageStudioChannelReadyForModel } from '@/lib/image-studio/channel-selection';
import { canvasImageChannelProjection, sharedImageStudioChannelIssue } from '@/lib/image-studio/shared-capabilities';
import { getPricingModelAvailability } from '@/lib/pricing/policy';
import { pricingModelAvailable } from '@/lib/pricing/model-availability-contract';
import { getPricingImageChannelOptions } from '@/lib/pricing/image';
import { CustomerApiError, digest, stringList, type ApiContext } from './auth';
import { ALL_IMAGE_MODELS } from './account-eligibility';
export const IMAGE_API_MAX_COUNT = 8;

export type ApiImageInput = {
  model: ImageStudioModel; prompt: string; count: number; quality: string; resolution: string; aspect_ratio: string;
  reference_assets: string[];
};

function keyAllows(context: ApiContext, model: string) {
  const allowed = stringList(context.key.models_json);
  return allowed.includes(ALL_IMAGE_MODELS) || allowed.includes(model);
}

export function assertImageModel(context: ApiContext, model: string) {
  if (context.product !== 'image' || !keyAllows(context, model)) throw new CustomerApiError('MODEL_DENIED', '该型号未开放给此 Key。', 403);
}

export function imageModelCapabilities(model: ImageStudioModel) {
  return {
    id: model, label: IMAGE_STUDIO_MODEL_LABELS[model],
    qualities: imageStudioNewQualityOptions(model), default_quality: defaultImageStudioQuality(model),
    resolutions: IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS[model], default_resolution: defaultImageResolution(model),
    aspect_ratios: STUDIO_RATIOS.filter(ratio => ratio !== '4:1' || supportsStudioFourToOne(model)), default_aspect_ratio: 'auto',
    max_count: IMAGE_API_MAX_COUNT, max_reference_images: MAX_REFERENCE_IMAGES,
  };
}

/** Use the web menu's readiness; admission still quotes each concrete specification. */
export async function availableImageModels(context: ApiContext) {
  return availableStudioImageModels(model => keyAllows(context, model));
}

export async function availableStudioImageModels(allowed: (model: ImageStudioModel) => boolean) {
  const [options, prices] = await Promise.all([getPricingImageChannelOptions(), getPricingModelAvailability()]);
  const selectable = new Set(imageStudioChannelModels(options, IMAGE_STUDIO_NEW_REQUEST_MODELS));
  return IMAGE_STUDIO_NEW_REQUEST_MODELS.filter(allowed).flatMap(model => {
    if (!selectable.has(model) || !pricingModelAvailable(prices, 'image', model)) return [];
    const capabilities = imageModelCapabilities(model);
    // Pricing already resolves original via resolveImageGenerationRequestChannel.
    // Use the template's concrete pricing channel, including separate quality routes.
    const quality_options = capabilities.qualities.flatMap(quality => {
      const id = imageStudioPricingChannelId(options, model, 'original', quality);
      const channel = options.items.find(item => item.id === id);
      if (!channel || !imageStudioChannelReadyForModel(channel, model)) return [];
      const { referenceLimit } = canvasImageChannelProjection(channel, model);
      if (referenceLimit === null) return [];
      const resolutions = capabilities.resolutions.filter(resolution =>
        pricingModelAvailable(prices, 'image', model, { quality, resolution }, id)
        && !sharedImageStudioChannelIssue(channel, model, { quality, resolution }));
      if (!resolutions.length) return [];
      const limit = model === IMAGE_25_QUALITY_MODEL && quality === 'medium'
        ? Math.min(referenceLimit, IMAGE_25_MEDIUM_REFERENCE_LIMIT) : referenceLimit;
      return [{ quality, resolutions, max_reference_images: limit }];
    });
    if (!quality_options.length) return [];
    const qualities = quality_options.map(item => item.quality);
    const resolutions = capabilities.resolutions.filter(r => quality_options.some(item => item.resolutions.includes(r)));
    return [{ ...capabilities, qualities, resolutions, quality_options,
      default_quality: qualities.includes(capabilities.default_quality) ? capabilities.default_quality : undefined,
      default_resolution: resolutions.includes(capabilities.default_resolution) ? capabilities.default_resolution : undefined,
      max_reference_images: Math.max(...quality_options.map(item => item.max_reference_images)) }];
  });
}

export function normalizeImageInput(value: unknown): ApiImageInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new CustomerApiError('INVALID_INPUT', '需要 input 对象。');
  const v = value as Record<string, unknown>;
  const allowed = ['model', 'prompt', 'count', 'quality', 'resolution', 'aspect_ratio', 'reference_assets'];
  if (Object.keys(v).some(k => !allowed.includes(k))) throw new CustomerApiError('UNKNOWN_FIELD', 'input 包含不支持的字段；请仅使用协议中的参数。');
  const model = IMAGE_STUDIO_NEW_REQUEST_MODELS.find(item => item === v.model);
  if (!model) throw new CustomerApiError('INVALID_MODEL', '型号无效；请以 GET /api/v1/images/models 为准。');
  if (typeof v.prompt !== 'string' || !v.prompt.trim() || v.prompt.length > 20000 || Boolean(exceedsGenerationPromptLimit(v.prompt))) {
    throw new CustomerApiError('INVALID_INPUT', '提示词不能为空且不能超过 20000 字。');
  }
  const capabilities = imageModelCapabilities(model);
  const count = v.count ?? 1;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > IMAGE_API_MAX_COUNT) throw new CustomerApiError('INVALID_COUNT', `count 需为 1 到 ${IMAGE_API_MAX_COUNT} 的整数。`);
  const quality = v.quality ?? capabilities.default_quality;
  const resolution = v.resolution ?? capabilities.default_resolution;
  const ratio = v.aspect_ratio ?? 'auto';
  if (typeof quality !== 'string' || !(capabilities.qualities as string[]).includes(quality)
    || typeof resolution !== 'string' || !(capabilities.resolutions as string[]).includes(resolution)
    || typeof ratio !== 'string' || ratio !== 'auto' && !capabilities.aspect_ratios.includes(ratio)) {
    throw new CustomerApiError('INVALID_SPECIFICATION', '质量、分辨率或比例不受此型号支持。');
  }
  const refs = v.reference_assets ?? [];
  if (Array.isArray(refs) && refs.length > MAX_REFERENCE_IMAGES) throw new CustomerApiError('REFERENCE_LIMIT', `参考图过多，最多 ${MAX_REFERENCE_IMAGES} 张`);
  if (!Array.isArray(refs)
    || refs.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(id)) || new Set(refs).size !== refs.length) {
    throw new CustomerApiError('INVALID_ASSET', `参考图最多 ${MAX_REFERENCE_IMAGES} 张，且编号不能重复。`);
  }
  return { model, prompt: v.prompt.trim(), count, quality, resolution, aspect_ratio: ratio, reference_assets: refs as string[] };
}

export function imageInputHash(input: ApiImageInput) { return digest(JSON.stringify(input)); }
export function imageRequestFingerprint(input: ApiImageInput) { return `customer-image-api:${imageInputHash(input)}`; }
