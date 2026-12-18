import type { SessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/prisma';
import { availableStudioImageModels, normalizeImageInput } from '@/lib/customer-api/image-contracts';
import { prepareImageBillingQuote } from '@/lib/image-studio/billing-quote-service';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { studioAssetUrl } from '@/lib/image-studio/media';
import { canReadStudioAsset } from '@/lib/image-studio/protected-assets';
import { defaultStudioReferencePolicy } from '@/lib/image-studio/reference-policy';
import { getImageStudioSettings } from '@/lib/image-studio/settings';
import { safeImageChannelSnapshot, StudioError, studioTaskDTOs, submitStudioBatch } from '@/lib/image-studio/tasks';
import { captureImageGenerationRequestChannel } from '@/lib/integrations/image-generation';
import { resolveImageGenerationRequestChannel } from '@/lib/integrations/image-generation-defaults';
import { editPrompt } from './prompts';

export function imageModels(user: SessionUser) {
  return availableStudioImageModels(() => canUseCompanyTemplates(user));
}

export async function ownedImages(user: SessionUser, ids: string[]) {
  if (!ids.length) return [];
  if (ids.length > 16 || ids.some(id => typeof id !== 'string' || id.length > 128)) throw new StudioError('参考图编号无效', 400);
  const assets = await prisma.asset.findMany({
    where: { owner_id: user.id, type: 'image', status: 'active', id: { in: ids } },
    select: { id: true, original_url: true, file_name: true },
  });
  return Promise.all(ids.map(async id => {
    const asset = assets.find(item => item.id === id);
    if (!asset || !await canReadStudioAsset(user, asset)) throw new StudioError('请选择本人可用的参考图', 404);
    return { id, original: asset.original_url, name: asset.file_name, src: studioAssetUrl(id) };
  }));
}

export async function listWorks(owner: string) {
  const rows = await prisma.imageStudioTask.findMany({
    where: { owner_id: owner, deleted_at: null, asset_id: { not: null }, snapshot_json: { contains: '"youdooart":{"requestId":' } },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 24,
  });
  const tasks = await studioTaskDTOs(owner, false, rows);
  return tasks.flatMap((task, index) => task.asset ? [{
    taskId: task.id, assetId: task.asset.id, image: task.asset.original_url, model: task.model,
    title: task.prompt.slice(0, 48), updatedAt: rows[index].created_at.getTime(),
  }] : []);
}

export async function submitImage(user: SessionUser, requestId: string, edit: boolean, body: Record<string, unknown>) {
  const spec = normalizeImageInput({
    model: body.model, quality: body.quality, resolution: body.resolution,
    aspect_ratio: body.aspect_ratio ?? (body.size === '1024x1536' ? '2:3' : body.size === '1536x1024' ? '3:2' : '1:1'),
    prompt: edit ? editPrompt(body) : body.prompt, reference_assets: body.referenceIds,
  });
  const { model, quality, resolution, prompt, aspect_ratio: aspectRatio, reference_assets: referenceIds } = spec;
  const selected = (await imageModels(user)).find(item => item.id === model);
  const option = selected?.quality_options.find(item => item.quality === quality);
  if (!option || !option.resolutions.some(value => value === resolution)) throw new StudioError('型号、画质或分辨率不可用，请刷新后重新选择', 409);
  if (referenceIds.length > option.max_reference_images) throw new StudioError(`当前规格最多支持 ${option.max_reference_images} 张参考图`, 400);
  if (edit && !referenceIds.length) throw new StudioError('请先选择原图', 400);
  await ownedImages(user, referenceIds);
  const channelId = await resolveImageGenerationRequestChannel(model, undefined, prisma, quality) || 'original';
  const { revision } = await getImageStudioSettings();
  const confirmed = body.confirm as Record<string, unknown> | undefined;
  if (confirmed && (confirmed.channelId !== channelId || confirmed.revision !== revision
      || typeof confirmed.amount !== 'number' || confirmed.amount < 0)) throw new StudioError('报价已变化，请重新确认', 409);
  // Recover the quoted snapshot including quality routing. A second capture would mint a different revision.
  const imageChannel = channelId === 'original' ? undefined : confirmed
    ? safeImageChannelSnapshot(confirmed.imageChannel) : await captureImageGenerationRequestChannel(model, quality, channelId);
  if (channelId !== 'original' && imageChannel?.channelId !== channelId) throw new StudioError('图片通道已变化，请重新报价', 409);
  const input = { requestId, prompt, count: 1, model, quality, resolution, aspectRatio, revision,
    channelId, ...(imageChannel ? { imageChannel } : {}), referenceIds, draft: { styleGroupIds: [], skillIds: [],
      referencePolicy: { ...defaultStudioReferencePolicy(referenceIds), primaryIds: referenceIds, useFixedReferences: false } } };
  const source = { kind: 'youdooart' as const, requestId };
  if (!confirmed) {
    const quote = await prepareImageBillingQuote(user.id, input, undefined, undefined, undefined, 0, undefined, source);
    return { model, confirm: { id: quote.billingQuoteId, revision, pricingRevision: quote.pricingRevision,
      amount: quote.estimatedCredits, imageChannel, channelId } };
  }
  await submitStudioBatch(user.id, { ...input, billingQuoteId: confirmed.id ?? undefined, pricingRevision: confirmed.pricingRevision,
    maxEstimatedCost: confirmed.amount }, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source);
  return { requestId };
}
