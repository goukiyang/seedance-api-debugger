import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { studioViewableOutputSql } from '@/lib/image-studio/output-task-sql';
import { jsonField } from './directory-permissions-sql';
import { canViewStudioPreset } from '@/lib/image-studio/access';
import { archivedPresetKey } from '@/lib/image-studio/preset-lifecycle';
import type { SessionUser } from '@/lib/auth/session';
import { studioOutputTaskWhere, studioTaskHasViewableOutput } from '@/lib/image-studio/dimension-mismatch';
import { apiFolderAssignmentKey, resolveApiAssetFolders, type ApiAssetFolder } from '@/lib/customer-api/asset-folders';
import { IMAGE_STUDIO_MODELS, type ImageStudioModel } from '@/lib/image-studio/model-catalog';
export type GenerationOrigin = { kind: 'template-image' | 'random-person' | 'other-generated' | 'video-generated' | 'multiview-output' | 'unknown';
  label: string; templateId?: string; templateName?: string; templateAliases?: string[]; viaApi?: true; apiFolder?: ApiAssetFolder; model?: ImageStudioModel };
export function assetGenerationOrigin(asset: { id: string; metadata_json: string | null }, origins: Map<string, GenerationOrigin>) {
  if (origins.has(asset.id)) return origins.get(asset.id);
  try { const meta = JSON.parse(asset.metadata_json || '{}');
    if (meta?.multiviewOutput?.schema === 1) return { kind: 'multiview-output' as const, label: '3D多视图' };
    if (typeof meta.studioTaskId === 'string' || ['image_generation_api', 'workspace_generation'].includes(meta.source)) return { kind: 'unknown' as const, label: '来源待识别' };
  } catch { /* No filename-based provenance. */ }
  return undefined;
}
function readOriginTasks(condition: { asset_id: { in: string[] } } | { id: { in: string[] } }) {
  return prisma.imageStudioTask.findMany({ where: { AND: [studioOutputTaskWhere], deleted_at: null, ...condition },
    select: { id: true, asset_id: true, owner_id: true, batch_id: true, model: true, source_preset_id: true,
      module_id: true, snapshot_json: true, status: true, usage_json: true } });
}
export async function generationOrigins(user: SessionUser, assets: Array<{ id: string; owner_id: string; metadata_json: string | null }>, bounded = false) {
  const metadataTasks = new Map<string, string>();
  for (const asset of assets) {
    try { const meta = JSON.parse(asset.metadata_json || '{}'); if (typeof meta.studioTaskId === 'string') metadataTasks.set(asset.id, meta.studioTaskId); } catch { /* Invalid metadata stays unknown. */ }
  }
  // Prisma cannot split an IN list combined with the negation inside studioOutputTaskWhere, so a library past
  // SQLite's 999-parameter limit failed with P2029. Query in bounded chunks and merge.
  const chunks = <T,>(values: T[]) => Array.from({ length: Math.ceil(values.length / 400) }, (_, index) => values.slice(index * 400, index * 400 + 400));
  const provenByAsset = new Map<string, string>();
  if (bounded) for (const ids of chunks(assets.map(asset => asset.id))) {
    const matches = await prisma.$queryRaw<Array<{ assetId: string; taskId: string }>>(Prisma.sql`WITH wanted AS MATERIALIZED
      (SELECT "id", "owner_id", "metadata_json" FROM "Asset" WHERE "id" IN (${Prisma.join(ids)})), links AS (
        SELECT a."id" AS assetId, t."id" AS taskId FROM "ImageStudioTask" t JOIN wanted a ON a."id" = t."asset_id"
          WHERE t."owner_id" = a."owner_id" AND t."deleted_at" IS NULL AND ${studioViewableOutputSql('t')}
        UNION SELECT a."id", t."id" FROM wanted a JOIN "ImageStudioTask" t ON t."id" = ${jsonField(Prisma.sql`a."metadata_json"`, '$.studioTaskId')}
          WHERE json_type(CASE WHEN json_valid(a."metadata_json") THEN a."metadata_json" ELSE '{}' END, '$.studioTaskId') = 'text'
            AND t."owner_id" = a."owner_id" AND t."deleted_at" IS NULL AND ${studioViewableOutputSql('t')})
      SELECT assetId, min(taskId) AS taskId FROM links GROUP BY assetId HAVING count(*) = 1`);
    for (const row of matches) provenByAsset.set(row.assetId, row.taskId);
  }
  const conditions = bounded ? chunks(Array.from(new Set(provenByAsset.values()))).map(ids => ({ id: { in: ids } }))
    : [...chunks(assets.map(a => a.id)).map(ids => ({ asset_id: { in: ids } })), ...chunks(Array.from(metadataTasks.values())).map(ids => ({ id: { in: ids } }))];
  const found = new Map<string, Awaited<ReturnType<typeof readOriginTasks>>[number]>();
  for (const condition of conditions) for (const task of await readOriginTasks(condition)) found.set(task.id, task);
  const tasks = Array.from(found.values()).filter(studioTaskHasViewableOutput);
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const apiOwners = new Map<string, string>();
  for (const batchIds of chunks(Array.from(new Set(tasks.map(task => task.batch_id))))) {
    const requests = await prisma.apiImageRequest.findMany({
      where: { batch_id: { in: batchIds } }, select: { batch_id: true, customer: { select: { user_id: true } } },
    });
    for (const request of requests) apiOwners.set(request.batch_id, request.customer.user_id);
  }
  const apiFolders = await resolveApiAssetFolders(tasks
    .filter(task => apiOwners.get(task.batch_id) === task.owner_id && (user.role === 'admin' || task.owner_id === user.id))
    .map(task => ({ ownerId: task.owner_id, product: 'image', id: task.batch_id })));
  const tasksByAsset = new Map<string, typeof tasks>();
  const snapshots = new Map<string, Record<string, unknown>>();
  const presetIds = new Set<string>();
  for (const task of tasks) {
    if (task.asset_id) tasksByAsset.set(task.asset_id, [...(tasksByAsset.get(task.asset_id) || []), task]);
    try {
      const snapshot = JSON.parse(task.snapshot_json || '{}');
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) continue;
      snapshots.set(task.id, snapshot);
      const id = task.source_preset_id || (typeof snapshot.sourcePresetId === 'string' ? snapshot.sourcePresetId : null);
      if (id) presetIds.add(id);
    } catch { /* Keep malformed historical snapshots unknown. */ }
  }
  const modules = await prisma.imageStudioModule.findMany({ where: { id: { in: tasks.flatMap(task => task.module_id ? [task.module_id] : []) }, owner_id: user.id },
    select: { id: true, owner_id: true, name: true, source_preset_id: true } });
  const moduleById = new Map(modules.map(workspaceRow => [workspaceRow.id, workspaceRow]));
  // A workspace can acquire a published source after its earliest tasks. Use the recorded relation,
  // never its display name, and apply the same source visibility checks as a task's frozen source.
  for (const workspaceRow of modules) if (workspaceRow.source_preset_id) presetIds.add(workspaceRow.source_preset_id);
  const presets = await prisma.imageStudioPreset.findMany({ where: { id: { in: Array.from(presetIds) } }, select: { id: true, name: true, owner_id: true, scope: true, is_shared: true } });
  const archived = new Set((await prisma.platformSetting.findMany({ where: { key: { in: Array.from(presetIds, archivedPresetKey) } }, select: { key: true } })).map(row => row.key));
  const presetById = new Map(presets.filter(preset => !archived.has(archivedPresetKey(preset.id))).map(preset => [preset.id, preset]));
  const result = new Map<string, GenerationOrigin>();
  for (const asset of assets) {
    const safeOrigin = assetGenerationOrigin(asset, new Map());
    if (safeOrigin?.kind === 'multiview-output') { result.set(asset.id, safeOrigin); continue; }
    const linked = taskById.get(metadataTasks.get(asset.id) || '');
    const proven = taskById.get(provenByAsset.get(asset.id) || '');
    const candidates = bounded ? proven ? [proven] : [] : [...(tasksByAsset.get(asset.id) || []), ...(linked ? [linked] : [])];
    const matches = Array.from(new Map(candidates.filter(task => task.owner_id === asset.owner_id).map(task => [task.id, task])).values());
    if (matches.length !== 1) continue;
    const task = matches[0];
    const model = task.model as ImageStudioModel;
    const modelInfo = (user.id === task.owner_id || user.role === 'admin') && IMAGE_STUDIO_MODELS.includes(model) ? { model } : {};
    if (apiOwners.get(task.batch_id) === asset.owner_id) {
      const folder = apiFolders.get(apiFolderAssignmentKey({ ownerId: asset.owner_id, product: 'image', id: task.batch_id }));
      result.set(asset.id, { kind: 'other-generated', label: 'API', viaApi: true, ...modelInfo, ...(folder ? { apiFolder: folder } : {}) });
      continue;
    }
    const snapshot = snapshots.get(task.id);
    if (!snapshot) continue;
    if ('avatar' in snapshot) {
      if (!snapshot.avatar || typeof snapshot.avatar !== 'object' || Array.isArray(snapshot.avatar)) continue;
      const layout = snapshot.avatarLayout;
      result.set(asset.id, { kind: 'random-person', label: `随机人物${layout === 'contact-sheet-9' ? ' · 九宫格' : layout === 'contact-sheet' ? ' · 四宫格' : ''}`, ...modelInfo }); continue;
    }
    const workspaceRow = task.module_id ? moduleById.get(task.module_id) : undefined;
    const workspace = workspaceRow?.owner_id === task.owner_id ? workspaceRow : undefined;
    const presetId = task.source_preset_id || (typeof snapshot.sourcePresetId === 'string' ? snapshot.sourcePresetId : null)
      || workspace?.source_preset_id;
    if (presetId) {
      const preset = presetById.get(presetId);
      result.set(asset.id, { kind: 'template-image', label: '模板生图', ...modelInfo,
        ...(preset && canViewStudioPreset(user, preset) ? { templateId: preset.id, templateName: preset.name,
          ...(workspace?.source_preset_id === preset.id ? { templateAliases: [workspace.id] } : {}) }
          : workspace ? { templateId: workspace.id, templateName: workspace.name } : {}) });
    } else if (task.module_id) {
      result.set(asset.id, { kind: 'template-image', label: '模板生图', ...modelInfo, ...(workspace ? { templateId: workspace.id, templateName: workspace.name } : {}) });
    } else result.set(asset.id, { kind: 'other-generated', label: '其他生成', ...modelInfo });
  }
  return result;
}
