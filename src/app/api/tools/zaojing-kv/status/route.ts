import { NextRequest } from 'next/server';
import { kvUser, kvJson, kvFailure } from '@/lib/zaojing-kv/access';
import { getPricingImageChannelOptions } from '@/lib/pricing/image';
import { IMAGE_STUDIO_NEW_REQUEST_MODELS, IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS, imageStudioNewQualityOptions, isGptImageStudioModel } from '@/lib/image-studio/model-catalog';
import { STUDIO_RATIOS } from '@/lib/image-studio/ratios';
import { getAccessibleProjectIds } from '@/lib/projects/permissions';
import { prisma } from '@/lib/prisma';
import { projectDisplayName } from '@/lib/projects/display';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  try {
    const user = await kvUser(request);
    const [options, ids] = await Promise.all([getPricingImageChannelOptions(), getAccessibleProjectIds(user)]);
    const projects = await prisma.project.findMany({ where: { id: { in: ids }, status: 'active', type: { not: 'system' } },
      select: { id: true, name: true, type: true, owner_user_id: true, owner: { select: { name: true, email: true } } }, orderBy: { updated_at: 'desc' } });
    const routes = options.items.filter(channel => channel.ready && channel.enabled).flatMap(channel => IMAGE_STUDIO_NEW_REQUEST_MODELS.flatMap(model => {
      const capability = channel.models[model];
      if (!capability?.ready) return [];
      const qualities = capability.qualities || imageStudioNewQualityOptions(model);
      const resolutions = isGptImageStudioModel(model) || !capability.resolutions
        ? IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS[model]
        : capability.resolutions;
      const aspectRatios = capability.ratios || [...STUDIO_RATIOS];
      return [{ id: `${channel.id}:${model}`, label: `${model} · ${channel.label}`, model, channelId: channel.id, verified: true,
        qualities, resolutions, aspectRatios, quality: qualities[0], resolution: resolutions[0], aspectRatio: aspectRatios.includes('16:9') ? '16:9' : aspectRatios[0],
        maxReferenceImages: capability.maxReferences }];
    }));
    return kvJson({ accountId: user.id, userId: user.id, library: 1, admin: false, share: 0, routes,
      projects: projects.map(project => ({ id: project.id, name: `${projectDisplayName(project)}${project.owner_user_id === user.id ? '（本人项目）' : ''}` })) });
  } catch (error) { return kvFailure(error); }
}
