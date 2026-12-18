import { isGeminiImageModel } from '@/lib/image-generation/resolution';
import { IMAGE_STUDIO_MODELS, IMAGE_STUDIO_NEW_REQUEST_MODELS } from '@/lib/image-studio/model-catalog';
import { IMAGE_25_QUALITY_MODEL, isImage25Quality } from './quality-routing';
import type { ImageGenerationChannelDto, ImageGenerationChannelsDto, ImageGenerationModelCapabilityDto } from '@/lib/integrations/image-generation-channel';

export const ORIGINAL_IMAGE_CHANNEL_ID = 'original';

export type ImageStudioChannelModel = ImageGenerationModelCapabilityDto;

export type ImageStudioChannel = Omit<ImageGenerationChannelDto, 'models'> & {
  models: Partial<Record<string, ImageStudioChannelModel>>;
};

export type ImageStudioChannels = ImageGenerationChannelsDto & { items: ImageStudioChannel[] };

export function imageStudioDefaultChannelId(channels: ImageStudioChannels, model: string) {
  return channels.defaultRoutes?.models[model as (typeof IMAGE_STUDIO_MODELS)[number]]
    || (isGeminiImageModel(model) ? 'banana' : 'shared');
}

export function imageStudioUsesLegacyRoute(channels: ImageStudioChannels, model: string, selectedId: string) {
  if (model === IMAGE_25_QUALITY_MODEL) return false;
  return selectedId === ORIGINAL_IMAGE_CHANNEL_ID
    && !channels.defaultRoutes?.models[model as (typeof IMAGE_STUDIO_MODELS)[number]];
}

export function imageStudioEffectiveChannelId(channels: ImageStudioChannels, model: string, selectedId: string, quality?: string) {
  if (model === IMAGE_25_QUALITY_MODEL) return isImage25Quality(quality)
    ? channels.defaultRoutes?.qualityRoutes?.[IMAGE_25_QUALITY_MODEL]?.[quality] || 'quality-unconfigured' : 'quality-unselected';
  return selectedId === ORIGINAL_IMAGE_CHANNEL_ID && !imageStudioUsesLegacyRoute(channels, model, selectedId)
    ? imageStudioDefaultChannelId(channels, model) : selectedId;
}

export function imageStudioPricingChannelId(channels: ImageStudioChannels, model: string, selectedId: string, quality?: string) {
  const id = imageStudioEffectiveChannelId(channels, model, selectedId, quality);
  return id === ORIGINAL_IMAGE_CHANNEL_ID ? imageStudioDefaultChannelId(channels, model) : id;
}

export function imageStudioChannelModel(channel: ImageStudioChannel | undefined, model: string) {
  return channel?.models[model];
}

export function imageStudioChannelModels(channelOrChannels: ImageStudioChannel | ImageStudioChannels, legacyModels: readonly string[]) {
  const channels: ImageStudioChannel[] = 'items' in channelOrChannels ? channelOrChannels.items : [channelOrChannels];
  return legacyModels.filter(model => IMAGE_STUDIO_NEW_REQUEST_MODELS.some(item => item === model)
    && channels.some(channel => channel.enabled && channel.configured
    && channel.models[model]?.ready === true));
}

export function imageStudioChannelReadyForModel(channel: ImageStudioChannel | undefined, model: string, legacyReady?: boolean) {
  if (!channel || !channel.enabled || !channel.configured) return false;
  if (channel.id === ORIGINAL_IMAGE_CHANNEL_ID) return legacyReady !== false && channel.models[model]?.ready !== false;
  if (!channel.ready) return false;
  const capability = imageStudioChannelModel(channel, model);
  return Boolean(capability?.ready && capability.billingMode && (capability.billingMode !== 'fixed'
    || capability.pricingBySpecification || capability.fixedPoints != null || ['shared', 'banana'].includes(channel.id)));
}
