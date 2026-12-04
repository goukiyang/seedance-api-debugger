import assert from 'node:assert/strict';
import { type PrismaClient, type Work, type WorkMediaVersion, type ImageStudioTask, type Asset } from '@prisma/client';
import type { SessionUser } from '../src/lib/auth/session';
import { bindWorkMethodOrigin, freezeImageWorkMethodUse, freezeWorkMethodUse, workMethodOriginKey, workMethodUseKey } from '../src/lib/works/method-reference';
import { indexWorkContext } from '../src/lib/works/context-index';
import { collectRecommendationSourcePass } from '../src/lib/works/recommendation-sources';
import { readWorkRankingRows } from '../src/lib/works/recommendation-read';
import { readWorkPage } from '../src/lib/works/query';
import { workVideoSourceRevision } from '../src/lib/works/source-revision';

type Image = { work: Work; media: WorkMediaVersion; task: ImageStudioTask; asset: Asset };

/** Extends the existing isolated, network-denied Works fixture. No real account or task is touched. */
export async function runAutoReferenceEngineering(db: PrismaClient, owner: SessionUser, colleague: SessionUser,
  createImage: (suffix: string, audience?: 'source' | 'team' | 'project' | 'private', completedAt?: Date, creator?: SessionUser) => Promise<Image>) {
  const source = await createImage('method-learning-source'), output = await createImage('method-learning-output', 'team', undefined, colleague);
  const origin = { ownerId: colleague.id, kind: 'image' as const, scopeId: 'synthetic-method-workspace', workId: source.work.id,
    mediaVersion: source.media.id, templateId: 'synthetic-learning-template', templateVersion: 'v1', templateToken: 'synthetic-definition-token' };
  await bindWorkMethodOrigin(db, origin);
  const task = await db.imageStudioTask.update({ where: { id: output.task.id }, data: { module_id: origin.scopeId,
    source_preset_id: origin.templateId, reference_ids: '[]', snapshot_json: JSON.stringify({ sourcePresetId: origin.templateId,
      sharedSourceRevision: origin.templateVersion, sharedLive: { definitionToken: origin.templateToken } }) } });
  await assert.rejects(db.$transaction(async tx => { await freezeImageWorkMethodUse(tx, task); throw new Error('synthetic rollback'); }), /synthetic rollback/);
  assert.equal(await db.platformSetting.count({ where: { key: workMethodUseKey('image', task.batch_id) } }), 0);
  await db.$transaction(tx => freezeImageWorkMethodUse(tx, task));
  assert.equal(await db.workRecommendationEvent.count({ where: { work_id: source.work.id, signal: 'method' } }), 0,
    'Clicking or accepting is not yet a successful adoption');
  await db.$transaction(tx => indexWorkContext(tx, output.work, output.media.id));
  const collect = async () => {
    for (let index = 0; index < 60; index++) {
      await collectRecommendationSourcePass(() => false, db);
      if (await db.workRecommendationEvent.findFirst({ where: { work_id: source.work.id, signal: 'method' } })) return;
    }
    assert.fail('Successful method use did not reach the shared evidence');
  };
  await collect();
  assert.equal(await db.workRecommendationEvent.count({ where: { work_id: source.work.id, signal: 'method' } }), 1);
  await collectRecommendationSourcePass(() => false, db);
  assert.equal(await db.workRecommendationEvent.count({ where: { work_id: source.work.id, signal: 'method' } }), 1, 'Background replay deduplicates an adoption');
  const later = { ...task, batch_id: 'unrelated-later-batch' };
  await db.$transaction(tx => freezeImageWorkMethodUse(tx, later));
  assert.equal(await db.platformSetting.count({ where: { key: workMethodUseKey('image', later.batch_id) } }), 0, 'A successful first use does not credit later unrelated generations');

  const retryOrigin = { ...origin, scopeId: 'synthetic-retry-workspace' };
  await bindWorkMethodOrigin(db, retryOrigin);
  const failed = await db.imageStudioTask.create({ data: { ...task, id: 'synthetic-reference-failed', module_id: retryOrigin.scopeId,
    batch_id: 'synthetic-reference-failed-batch', asset_id: null, status: 'uncertain' } });
  await db.$transaction(tx => freezeImageWorkMethodUse(tx, failed));
  const retry = { ...failed, batch_id: 'synthetic-reference-retry-batch' };
  await db.$transaction(tx => freezeImageWorkMethodUse(tx, retry));
  assert.equal(await db.platformSetting.count({ where: { key: workMethodUseKey('image', retry.batch_id) } }), 0);
  await db.imageStudioTask.update({ where: { id: failed.id }, data: { status: 'failed' } });
  await db.$transaction(tx => freezeImageWorkMethodUse(tx, retry));
  assert.equal(await db.platformSetting.count({ where: { key: workMethodUseKey('image', retry.batch_id) } }), 1, 'A known unsuccessful attempt can retry without another reference click');
  const before = (await db.platformSetting.findUniqueOrThrow({ where: { key: workMethodOriginKey('image', retryOrigin.scopeId) } })).value_json;
  await freezeWorkMethodUse(db, { ownerId: owner.id, kind: 'image', scopeId: retryOrigin.scopeId, requestId: 'wrong-actor',
    templateId: origin.templateId, templateVersion: origin.templateVersion, templateToken: origin.templateToken });
  assert.equal((await db.platformSetting.findUniqueOrThrow({ where: { key: workMethodOriginKey('image', retryOrigin.scopeId) } })).value_json, before);
  const parentOrigin = { ...origin, scopeId: 'synthetic-parent-workspace' };
  await bindWorkMethodOrigin(db, parentOrigin);
  await db.$transaction(async tx => {
    await freezeImageWorkMethodUse(tx, { ...task, module_id: parentOrigin.scopeId, batch_id: 'synthetic-child-a' }, 'synthetic-parent-batch');
    await freezeImageWorkMethodUse(tx, { ...task, module_id: parentOrigin.scopeId, batch_id: 'synthetic-child-b' }, 'synthetic-parent-batch');
  });
  assert.equal(await db.platformSetting.count({ where: { key: { in: [workMethodUseKey('image', 'synthetic-child-a'), workMethodUseKey('image', 'synthetic-child-b')] } } }), 2);
  const changedOrigin = { ...origin, scopeId: 'synthetic-changed-template' };
  await bindWorkMethodOrigin(db, changedOrigin);
  await freezeWorkMethodUse(db, { ownerId: colleague.id, kind: 'image', scopeId: changedOrigin.scopeId, requestId: 'changed-template-request',
    templateId: origin.templateId, templateVersion: origin.templateVersion, templateToken: 'different-definition' });
  assert.equal(await db.platformSetting.count({ where: { key: workMethodUseKey('image', 'changed-template-request') } }), 0);

  const videoOrigin = { ...origin, kind: 'video' as const, scopeId: 'synthetic-video-method-draft', templateToken: null };
  await bindWorkMethodOrigin(db, videoOrigin);
  const completedAt = new Date();
  const video = await db.videoTask.create({ data: { id: 'synthetic-method-video-output', provider: 'synthetic', model: 'synthetic', generation_mode: 'text-to-video',
    prompt: 'Synthetic', user_id: colleague.id, owner_user_id: colleague.id, project_id: output.work.project_id, local_status: 'succeeded',
    local_video_path: '/videos/synthetic-method-output.mp4', delivery_completed_at: completedAt,
    template_studio_snapshot_json: JSON.stringify({ sourceSnapshot: { templateVersion: { templateSource: 'studio',
      templateId: origin.templateId, sourceRevision: origin.templateVersion } } }) } });
  const policy = await db.workSourcePolicy.create({ data: { source_kind: 'video_task', source_id: video.id,
    owner_id: colleague.id, project_id: output.work.project_id, audience: 'team' } });
  const videoWork = await db.work.create({ data: { source_kind: 'video_task', source_id: video.id, author_id: colleague.id,
    project_id: output.work.project_id, medium: 'video', title: 'Synthetic method video', audience: 'team', completed_at: completedAt } });
  const videoMedia = await db.workMediaVersion.create({ data: { work_id: videoWork.id,
    source_revision: workVideoSourceRevision(video.local_video_path!, completedAt, video.public_video_file_size), policy_id: policy.id,
    video_task_id: video.id, source_url: video.local_video_path, source_updated_at: completedAt } });
  await db.work.update({ where: { id: videoWork.id }, data: { current_version_id: videoMedia.id } });
  await db.$transaction(async tx => {
    await freezeWorkMethodUse(tx, { ownerId: colleague.id, kind: 'video', scopeId: videoOrigin.scopeId,
      requestId: video.id, templateId: origin.templateId, templateVersion: origin.templateVersion });
    await indexWorkContext(tx, videoWork, videoMedia.id);
  });
  for (let index = 0; index < 40; index++) {
    await collectRecommendationSourcePass(() => false, db);
    if (await db.workRecommendationEvent.findFirst({ where: { evidence_work_id: videoWork.id, signal: 'method' } })) break;
  }
  assert.equal(await db.workRecommendationEvent.count({ where: { evidence_work_id: videoWork.id, signal: 'method' } }), 1,
    'A real successful video, rather than a prompt-only run, supplies method evidence');
  const score = (await readWorkRankingRows(db, Date.now())).find(row => row.id === source.work.id);
  assert.equal((score?.outsideReuses || 0) + (score?.projectReuses || 0), 1);
  const visible = await readWorkPage(colleague, new URLSearchParams({ scope: 'recommended', q: 'method-learning-source' }), db);
  assert.ok(visible.items.some(item => item.id === source.work.id));
  assert.equal(visible.items[0].reuse, null, 'A learning endorsement grants no original-image use permission');
  await db.work.update({ where: { id: source.work.id }, data: { withdrawn_at: new Date() } });
  assert.equal((await readWorkPage(colleague, new URLSearchParams({ scope: 'recommended', q: 'method-learning-source' }), db)).items.length, 0);
  return { withdrawalPreserved: true, sourceAclPreserved: true,
    atomicClaimRollback: true, imageAndVideoSuccessfulMethodUse: true, sameActorCountedOnce: true,
    noOriginalInputRequired: true, unknownRequestNotReassigned: true, failedRetryWithoutExtraClick: true, laterUnrelatedRequestExcluded: true,
    preparedParentChildrenPreserved: true, changedTemplateNotAttributed: true };
}
