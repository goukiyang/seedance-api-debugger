import 'server-only';
import type { Prisma } from '@prisma/client';
import { canViewStudioPreset, isExternalImageStudioActor, type ImageStudioIdentity } from './access';
import { studioPresetArchived } from './preset-lifecycle';
import { decodeQuickPresetIds, quickPresetKey } from './quick-preset-links';
import { assertRestoredStudioSourceRelation, hasSharedStudioPrompt, RestoredStudioSettingsError } from './restored-settings';

type PresetClient = Pick<Prisma.TransactionClient, 'imageStudioPreset' | 'platformSetting'>;

export async function assertStudioHistoricalTaskRelation(
  client: PresetClient, actor: ImageStudioIdentity,
  source: { module_id: string | null; source_preset_id: string | null },
  snapshot: Record<string, unknown>,
  current: { moduleId: string; presetId: string | null; ownedWorkspace: boolean; allowPromotion?: boolean },
) {
  const storedPresetId = source.source_preset_id || (typeof snapshot.sourcePresetId === 'string' ? snapshot.sourcePresetId : null);
  const historicalPreset = storedPresetId ? await readRestorePreset(client, actor, storedPresetId) : null;
  let linkedOrdinaryPreset = false;
  if (current.ownedWorkspace && !isExternalImageStudioActor(actor) && !hasSharedStudioPrompt(snapshot)
    && source.module_id === current.moduleId && current.presetId && storedPresetId && storedPresetId !== current.presetId
    && historicalPreset?.owner_id === actor.id) {
    if (current.allowPromotion && current.presetId === `module-source:${current.moduleId}`) {
      linkedOrdinaryPreset = true;
    } else {
      const selected = await readRestorePreset(client, actor, current.presetId);
      if (selected.owner_id === actor.id) {
        const links = await client.platformSetting.findUnique({
          where: { key: quickPresetKey(current.moduleId) }, select: { value_json: true },
        });
        linkedOrdinaryPreset = decodeQuickPresetIds(links?.value_json, actor.id)?.includes(storedPresetId) === true;
      }
    }
  }
  assertRestoredStudioSourceRelation(source, snapshot, { ...current, allowOwnedOrdinaryPresetChange: linkedOrdinaryPreset });
}

async function readRestorePreset(client: PresetClient, actor: ImageStudioIdentity, id: string) {
  const preset = await client.imageStudioPreset.findUnique({
    where: { id }, select: { id: true, owner_id: true, scope: true, is_shared: true },
  });
  if (!preset || !canViewStudioPreset(actor, preset) || await studioPresetArchived(id, client)) {
    throw new RestoredStudioSettingsError('原模板已不可用或无权使用，请重新选择模板', 403);
  }
  return preset;
}
