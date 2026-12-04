import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient, ImageStudioTask, Asset, Work, WorkMediaVersion } from '@prisma/client';
import type { SessionUser } from '../src/lib/auth/session';
import { appendRecommendationEvent } from '../src/lib/works/recommendation-events';
import { readWorkRankingRows } from '../src/lib/works/recommendation-read';
import { getWorkAccess } from '../src/lib/works/access';
import { mutateWorkLifecycle } from '../src/lib/works/lifecycle';
import { readWorkDetail, readWorkPage } from '../src/lib/works/query';
import { mutateProjectWorkAudience, projectBackfillCandidates } from '../src/lib/works/project-audience';
import { freezeWorkSourcePolicy } from '../src/lib/works/source-policy';
import { enqueueWorkPreviewBackfill, WORK_PREVIEW_BACKFILL_KIND } from '../src/lib/works/ingestion';
import type { WorkShareAudience } from '../src/lib/works/types';
import { runAutoReferenceEngineering } from './test-works-auto-reference';

type Image = { work: Work; media: WorkMediaVersion; task: ImageStudioTask; asset: Asset };
type CreateImage = (key: string, audience?: 'source' | 'team' | 'project' | 'private', completedAt?: Date, creator?: SessionUser) => Promise<Image>;

export async function runRecommendationEngineering(db: PrismaClient, owner: SessionUser, colleague: SessionUser,
  admin: SessionUser, createImage: CreateImage) {
  const source = await createImage('plaza-signal');
  const projectId = source.work.project_id!;
  const setAudience = async (image: Image, audience: WorkShareAudience, actor = owner) => {
    const current = await db.work.findUniqueOrThrow({ where: { id: image.work.id } });
    return mutateWorkLifecycle(actor, image.work.id, { viewerId: actor.id, requestId: randomUUID(), action: 'set-audience',
      audience, expectedRevision: current.revision, expectedMediaVersion: image.media.id });
  };
  const canView = async (user: SessionUser, image: Image) => Boolean((await getWorkAccess(user, image.work.id, db))?.canPreview);
  assert.equal(await canView(colleague, source), true);
  assert.equal((await getWorkAccess(colleague, source.work.id, db))?.canDownload, false);

  const member = await db.projectMember.upsert({ where: { project_id_user_id: { user_id: colleague.id, project_id: projectId } },
    create: { user_id: colleague.id, project_id: projectId, role: 'member', status: 'active' }, update: { status: 'active' } });
  for (const [i, actor] of Array.from([owner, colleague, colleague, admin].entries())) {
    await appendRecommendationEvent(db, { key: `plaza-input-${i}`, work: source.work.id, version: source.media.id, actor: actor.id,
      purpose: 'fixture', chain: 'fixture', fact: `fact-${i}`, signal: 'input', at: new Date() });
    await appendRecommendationEvent(db, { key: `plaza-download-${i}`, work: source.work.id, version: source.media.id, actor: actor.id,
      purpose: 'fixture', chain: 'fixture', fact: `download-${i}`, signal: 'download', at: new Date() });
    await db.workPersonalState.upsert({ where: { owner_id_work_id: { owner_id: actor.id, work_id: source.work.id } },
      create: { owner_id: actor.id, work_id: source.work.id, liked: true, favorited: true }, update: {} });
  }
  const signal = (await readWorkRankingRows(db, Date.now())).find(row => row.id === source.work.id)!;
  assert.deepEqual([signal.outsideReuses, signal.projectReuses, signal.favorites, signal.likes, signal.downloads], [1, 1, 2, 2, 2]);
  const card = await readWorkDetail(colleague, source.work.id, db);
  assert.deepEqual([card?.likeCount, card?.favoriteCount], [2, 2]);

  const original = await Promise.all((['source', 'private', 'project', 'team'] as const).map(audience => createImage(`plaza-scope-${audience}`, audience)));
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'inactive' } });
  assert.deepEqual(await Promise.all(original.map(item => canView(colleague, item))), [false, false, false, true]);
  for (const image of original) {
    await assert.rejects(setAudience(image, 'private', colleague), /只能管理本人/);
    await setAudience(image, 'team');
    assert.equal(await canView(colleague, image), true);
    await setAudience(image, 'private');
    assert.equal(await canView(colleague, image), false);
    assert.equal(await canView(owner, image), true);
    await setAudience(image, 'project');
  }
  assert.deepEqual(await Promise.all(original.map(item => canView(colleague, item))), [false, false, false, false]);
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'active' } });
  assert.deepEqual(await Promise.all(original.map(item => canView(colleague, item))), [true, true, true, true]);
  for (const image of original) await setAudience(image, 'team');
  await db.project.update({ where: { id: projectId }, data: { work_audience: 'private' } });
  for (const image of original) {
    assert.equal(await canView(colleague, image), false);
    await assert.rejects(setAudience(image, 'team'), /不允许/);
  }
  const projectVersion = async () => (await db.project.findUniqueOrThrow({ where: { id: projectId } })).updated_at.toISOString();
  const widen = { projectId, requestId: randomUUID(), audience: 'team' as const, expectedUpdatedAt: await projectVersion() };
  await assert.rejects(mutateProjectWorkAudience(colleague, widen), /仅项目所有者/);
  await mutateProjectWorkAudience(owner, widen);
  for (const image of original) assert.equal(await canView(colleague, image), false, 'Widening alone does not publish older work');
  const privateChoice = original[0], earlier = original[1];
  await setAudience(privateChoice, 'private');
  const eligible = await projectBackfillCandidates(db, owner, projectId);
  assert.equal(Boolean(eligible.find(row => row.id === privateChoice.work.id)?.private_by_author), true);
  const openEarlier = { ...widen, requestId: randomUUID(), expectedUpdatedAt: await projectVersion(), backfill: true };
  const opened = await mutateProjectWorkAudience(owner, openEarlier);
  assert.deepEqual(await mutateProjectWorkAudience(owner, openEarlier), opened);
  assert.equal(await canView(colleague, earlier), true);
  assert.equal(await canView(colleague, privateChoice), false);
  const audit = await db.operationLog.findMany({ where: { action: 'works_project_audience_backfill', target_id: projectId } });
  assert.equal(audit.length, 1);
  assert.ok(JSON.parse(audit[0].detail!).workIds.includes(earlier.work.id));
  assert.ok(!JSON.parse(audit[0].detail!).workIds.includes(privateChoice.work.id));
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'inactive' } });

  const single = await createImage('plaza-independent');
  await db.usageAttribution.update({ where: { source_kind_source_id: { source_kind: 'image_task', source_id: single.task.id } }, data: { project_id: null } });
  await db.work.update({ where: { id: single.work.id }, data: { project_id: null, audience: 'source', discoverable: false } });
  assert.equal(await canView(colleague, single), false);
  await setAudience(single, 'team');
  assert.equal(await canView(colleague, single), true);
  assert.equal((await readWorkDetail(owner, single.work.id, db))?.sharing?.excluded, true, 'A former plaza exclusion carries over when the author explicitly shares');
  const current = await db.work.findUniqueOrThrow({ where: { id: single.work.id } });
  await mutateWorkLifecycle(owner, current.id, { viewerId: owner.id, requestId: randomUUID(), action: 'exclude-recommendation',
    expectedRevision: current.revision, expectedMediaVersion: single.media.id });
  assert.equal(await canView(colleague, single), true);
  assert.equal((await readWorkPage(colleague, new URLSearchParams({ scope: 'all', q: 'plaza-independent' }), db)).items.length, 1);
  assert.equal((await readWorkPage(colleague, new URLSearchParams({ scope: 'recommended', q: 'plaza-independent' }), db)).items.length, 0);

  const activation = await db.platformSetting.findUnique({ where: { key: 'works_source_policy_v1:activation' } });
  assert.ok(activation);
  await db.project.update({ where: { id: projectId }, data: { work_audience: null } });
  const readyAt = new Date();
  const video = await db.videoTask.create({ data: { provider: 'synthetic', model: 'synthetic', generation_mode: 'text-to-video',
    project_id: projectId, user_id: owner.id, owner_user_id: owner.id, prompt: 'fixture', local_status: 'succeeded',
    local_video_path: '/videos/plaza-historical.mp4', delivery_completed_at: readyAt, retention_status: 'active' } });
  await db.videoTask.update({ where: { id: video.id }, data: { derived_from_task_id: video.id, source_draft_task_id: video.id } });
  await freezeWorkSourcePolicy(db, { sourceKind: 'video_task', sourceId: video.id, ownerId: owner.id, projectId, occurredAt: readyAt });
  assert.equal((await db.workSourcePolicy.findFirstOrThrow({ where: { source_kind: 'video_task', source_id: video.id } })).audience, 'team');
  await db.project.update({ where: { id: projectId }, data: { work_audience: 'team' } });
  const legacy = await db.work.create({ data: { source_kind: 'video_task', source_id: video.id, author_id: owner.id, project_id: projectId,
    medium: 'video', title: 'Synthetic old media', completed_at: readyAt } });
  const legacyMedia = await db.workMediaVersion.create({ data: { work_id: legacy.id, source_revision: 'legacy-preview',
    video_task_id: video.id, source_url: video.local_video_path, source_updated_at: readyAt, preview_status: 'pending' } });
  await db.work.update({ where: { id: legacy.id }, data: { current_version_id: legacyMedia.id } });
  assert.equal(await enqueueWorkPreviewBackfill(db), 1);
  assert.equal(await enqueueWorkPreviewBackfill(db), 0);
  assert.equal(await db.workRegistrationJob.count({ where: { source_kind: WORK_PREVIEW_BACKFILL_KIND } }), 1);

  const many: Image[] = [];
  for (let i = 0; i < 10; i++) {
    const id = `plaza-page-author-${i}`;
    await db.user.create({ data: { id, name: id, username: id, email: `${id}@example.invalid`, password_hash: 'synthetic' } });
    for (let j = 0; j < 5; j++) many.push(await createImage(`plaza-page-${i}-${j}`, 'team', undefined, { ...owner, id }));
  }
  const params = new URLSearchParams({ scope: 'recommended', q: 'plaza-page-' });
  const first = await readWorkPage(colleague, params, db);
  assert.equal(first.items.length, 24);
  assert.ok(first.nextCursor && !first.previousCursor);
  const revoked = many.find(image => !first.items.some(item => item.id === image.work.id))!;
  await db.workVisibility.create({ data: { work_id: revoked.work.id, audience: 'private', audience_changed_at: new Date() } });
  await createImage('plaza-page-later');
  const seen = first.items.map(item => item.id);
  let page = first;
  while (page.nextCursor) {
    const nextParams = new URLSearchParams(params);
    nextParams.set('after', page.nextCursor);
    nextParams.set('window', first.window);
    page = await readWorkPage(colleague, nextParams, db);
    assert.equal(new Set(page.items.map(item => item.author.id)).size >= Math.ceil(page.items.length / 3), true);
    seen.push(...page.items.map(item => item.id));
  }
  assert.deepEqual(new Set(seen), new Set(many.map(item => item.work.id).filter(id => id !== revoked.work.id)));
  assert.equal(seen.length, 49);
  const method = await runAutoReferenceEngineering(db, owner, colleague, createImage);
  return { visibleWorks: seen.length, authorCap: 3, selfSignalsExcluded: true, duplicateSignalsDeduped: true,
    immediateRevocation: true, legacyPreviewsThrottled: true, ...method };
}
