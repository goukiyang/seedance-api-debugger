import { prisma } from '@/lib/prisma';
import { uploadSiteAsset, validateSiteUploadMetadata } from '@/lib/assets/site-upload';
import { prepareImageBillingQuote } from '@/lib/image-studio/billing-quote-service';
import { defaultStudioReferencePolicy } from '@/lib/image-studio/reference-policy';
import { getImageStudioSettings } from '@/lib/image-studio/settings';
import { StudioError, submitStudioBatch } from '@/lib/image-studio/tasks';
import {
  captureImageGenerationRequestChannel, getImageGenerationChannels, isMuskImageGenerationChannel,
  resolveImageGenerationChannelSnapshot, selectImageGenerationSettings, validateImageGenerationChannel,
} from '@/lib/integrations/image-generation';
import { resolveImageModel } from '../../../resources/youdooart/lib/models';
import { editPrompt } from './prompts';

export async function submitImage(owner: string, requestId: string, edit: boolean, body: Record<string, unknown>) {
  const quality = ['low', 'medium', 'high'].includes(String(body.quality)) ? String(body.quality) : edit ? 'medium' : 'high';
  const model = resolveImageModel(body.mode, quality);
  const aspectRatio = body.size === '1024x1536' ? '2:3' : body.size === '1536x1024' ? '3:2' : '1:1';
  const prompt = edit ? editPrompt(body) : String(body.prompt || '').trim().slice(0, 2000);
  if (!prompt) throw new StudioError('请先描述画面需求', 400);

  const selected = await imageChannelFor(model, quality, aspectRatio, edit);
  if (!selected) throw new StudioError('SD2 暂未开放该规格的 Musk 图片通道，未提交或扣分。', 409);
  const channelId = selected.channelId;
  const { revision } = await getImageStudioSettings();
  const confirmed = body.confirm as Record<string, unknown> | undefined;
  if (confirmed && (confirmed.channelId !== channelId || confirmed.revision !== revision
      || typeof confirmed.amount !== 'number' || confirmed.amount < 0)) {
    throw new StudioError('报价已变化，请重新确认', 409);
  }
  // 共享通道每次捕获都会生成新编号。确认时校验报价原快照，不能再捕获一次。
  const imageChannel = confirmed
    ? { channelId, configRevision: String(confirmed.config ?? '') }
    : await captureImageGenerationRequestChannel(model, quality, channelId);
  if (!imageChannel || !isMuskImageGenerationChannel(await resolveImageGenerationChannelSnapshot(imageChannel, prisma, true, model))) {
    throw new StudioError('图片通道已变化，请重新获取报价', 409);
  }
  const referenceIds = edit ? [await saveReference(body.image, owner, requestId)] : [];
  const input = { requestId, prompt, count: 1, model, quality, resolution: '1K', aspectRatio, revision,
    channelId, imageChannel, referenceIds, draft: { styleGroupIds: [], skillIds: [],
      referencePolicy: { ...defaultStudioReferencePolicy(referenceIds), primaryIds: referenceIds, useFixedReferences: false } } };
  const source = { kind: 'youdooart' as const, requestId };
  if (!confirmed) {
    const quote = await prepareImageBillingQuote(owner, input, undefined, undefined, undefined, 0, undefined, source);
    return { model, confirm: { id: quote.billingQuoteId, revision, pricingRevision: quote.pricingRevision,
      amount: quote.estimatedCredits, config: imageChannel.configRevision, channelId } };
  }
  await submitStudioBatch(owner, { ...input, billingQuoteId: confirmed.id ?? undefined, pricingRevision: confirmed.pricingRevision,
    maxEstimatedCost: confirmed.amount }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source);
  return { requestId };
}

async function saveReference(image: unknown, owner: string, requestId: string) {
  const match = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(String(image));
  if (!match) throw new StudioError('请先上传 PNG、JPEG 或 WebP 图片', 400);
  const bytes = Buffer.from(match[2], 'base64');
  const ext = match[1].toLowerCase().replace('jpg', 'jpeg');
  const mimeType = 'image/' + ext;
  const issue = validateSiteUploadMetadata({ mimeType, fileSize: bytes.length });
  if (issue || !bytes.length || bytes.length > 16 * 1024 * 1024) throw new StudioError(issue || '图片为空或超过 16 MB', 400);
  const upload = await uploadSiteAsset(bytes, 'youdooart.' + ext, mimeType, bytes.length, owner, null, requestId);
  return upload.assetId;
}

export async function imageChannelFor(model: string, quality: string, ratio: string, edit: boolean) {
  const channels = await getImageGenerationChannels();
  const available = [selectImageGenerationSettings(channels, model, 'shared'),
    ...channels.managed.filter(item => !item.deleted).map(item => selectImageGenerationSettings(channels, model, item.channelId))];
  return available.find(item => item.enabled && isMuskImageGenerationChannel(item)
    && validateImageGenerationChannel(item, { model, quality, resolution: '1K', ratio, referenceCount: edit ? 1 : 0 }).ok);
}
