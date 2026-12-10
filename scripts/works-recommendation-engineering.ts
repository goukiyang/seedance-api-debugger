import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { PrismaClient, ImageStudioTask, Asset, Work, WorkMediaVersion } from '@prisma/client';
import type { SessionUser } from '../src/lib/auth/session';
import { appendRecommendationEvent } from '../src/lib/works/recommendation-events';
import { readWorkRankingRows } from '../src/lib/works/recommendation-read';
import { getWorkAccess } from '../src/lib/works/access';
import { mutateWorkPersonalState } from '../src/lib/works/interactions';
import { mutateWorkLifecycle } from '../src/lib/works/lifecycle';
import { readWorkDetail, readWorkPage } from '../src/lib/works/query';
import { mutateProjectWorkAudience, projectBackfillCandidates } from '../src/lib/works/project-audience';
import { freezeWorkSourcePolicy } from '../src/lib/works/source-policy';
import { enqueueWorkPreviewBackfill, WORK_PREVIEW_BACKFILL_KIND } from '../src/lib/works/ingestion';
import type { WorkShareAudience } from '../src/lib/works/types';
import { runAutoReferenceEngineering } from './test-works-auto-reference';
import { workRevalidationParams } from '../src/components/works/work-revalidation';

type Image = { work: Work; media: WorkMediaVersion; task: ImageStudioTask; asset: Asset };
type CreateImage = (key: string, audience?: 'source' | 'team' | 'project' | 'private', completedAt?: Date, creator?: SessionUser, projectId?: string) => Promise<Image>;

export async function runRecommendationEngineering(db: PrismaClient, owner: SessionUser, colleague: SessionUser,
  admin: SessionUser, external: SessionUser, createImage: CreateImage) {
  const source = await createImage('plaza-signal');
  const projectId = source.work.project_id!;
  const setAudience = async (image: Image, audience: WorkShareAudience, actor = owner) => {
    const current = await db.work.findUniqueOrThrow({ where: { id: image.work.id } });
    return mutateWorkLifecycle(actor, image.work.id, { viewerId: actor.id, requestId: randomUUID(), action: 'set-audience',
      audience, expectedRevision: current.revision, expectedMediaVersion: image.media.id });
  };
  const canView = async (user: SessionUser, image: Image) => Boolean((await getWorkAccess(user, image.work.id, db))?.canPreview);
  const savedPages = async (window: string): Promise<string[][]> => {
    const { snapshot } = JSON.parse(Buffer.from(window.split('.')[0], 'base64url').toString());
    const stored = await db.workFeedSnapshot.findUniqueOrThrow({ where: { id: snapshot } });
    return JSON.parse(stored.pages_json);
  };
  const assertRankedScope = async (q: string, expected: Image[]) => {
    const response = await readWorkPage(colleague, new URLSearchParams({ scope: 'recommended', q }), db);
    const ids = expected.map(image => image.work.id).sort();
    assert.deepEqual(response.items.map(item => item.id).sort(), ids);
    assert.deepEqual((await savedPages(response.window)).flat().sort(), ids);
  };
  assert.equal(await canView(colleague, source), true);
  assert.equal((await getWorkAccess(colleague, source.work.id, db))?.canDownload, false);
  const shadow = process.env.SD2_SEAMLESS_RUN_ID;
  process.env.SD2_SEAMLESS_RUN_ID = 'synthetic-overlap';
  try {
    await assert.rejects(setAudience(source, 'private'), { code: 'WORKS_AUDIENCE_SWITCHING' });
    const project = await db.project.findUniqueOrThrow({ where: { id: projectId } });
    await assert.rejects(mutateProjectWorkAudience(owner, { projectId, requestId: randomUUID(),
      audience: 'team', expectedUpdatedAt: project.updated_at.toISOString(), backfill: true }),
    { code: 'WORKS_AUDIENCE_SWITCHING' });
    assert.equal(await canView(colleague, source), true);
    assert.equal(await db.workVisibility.findUnique({ where: { work_id: source.work.id } }), null);
  } finally {
    if (shadow === undefined) delete process.env.SD2_SEAMLESS_RUN_ID;
    else process.env.SD2_SEAMLESS_RUN_ID = shadow;
  }

  const member = await db.projectMember.upsert({ where: { project_id_user_id: { user_id: colleague.id, project_id: projectId } },
    create: { user_id: colleague.id, project_id: projectId, role: 'member', status: 'active' }, update: { status: 'active' } });
  const scoringTime = Date.now();
  const signals = async () => {
    const row = (await readWorkRankingRows(db, scoringTime)).find(item => item.id === source.work.id)!;
    return [row.outsideReuses, row.projectReuses, row.favorites, row.likes, row.downloads];
  };
  for (const [i, actor] of Array.from([owner, colleague, colleague, admin].entries())) {
    await appendRecommendationEvent(db, { key: `plaza-input-${i}`, work: source.work.id, version: source.media.id, actor: actor.id,
      purpose: 'fixture', chain: 'fixture', fact: `fact-${i}`, signal: 'input', at: new Date() });
    await appendRecommendationEvent(db, { key: `plaza-download-${i}`, work: source.work.id, version: source.media.id, actor: actor.id,
      purpose: 'fixture', chain: 'fixture', fact: `download-${i}`, signal: 'download', at: new Date() });
    await db.workPersonalState.upsert({ where: { owner_id_work_id: { owner_id: actor.id, work_id: source.work.id } },
      create: { owner_id: actor.id, work_id: source.work.id, liked: true, favorited: true }, update: { liked: true, favorited: true } });
    if (i === 0) assert.deepEqual(await signals(), [0, 0, 0, 0, 0], 'Self activity adds no signals');
    if (i === 2) {
      await db.workOperation.create({ data: { owner_id: colleague.id, request_id: randomUUID(), fingerprint: 'fixture',
        result_json: JSON.stringify({ kind: 'image-template', workId: source.work.id }) } });
      assert.deepEqual(await signals(), [0, 1, 1, 1, 1], 'An actor counts once per category, even across reuse sources');
    }
  }
  assert.deepEqual(await signals(), [1, 1, 2, 2, 2]);
  const card = await readWorkDetail(colleague, source.work.id, db);
  assert.deepEqual([card?.likeCount, card?.favoriteCount], [2, 2]);

  const original = await Promise.all((['source', 'private', 'project', 'team'] as const).map(audience => createImage(`plaza-scope-${audience}`, audience)));
  const [privateChoice, earlier, projectOnly, teamVisible] = original;
  const externalWork = await createImage('plaza-scope-external', 'team', undefined, external);
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'inactive' } });
  assert.deepEqual(await Promise.all(original.map(item => canView(colleague, item))), [false, false, false, true]);
  await assertRankedScope('plaza-scope-', [teamVisible]);
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'active' } });
  await assertRankedScope('plaza-scope-', [projectOnly, teamVisible]);
  assert.equal(await canView(colleague, externalWork), false);
  await setAudience(teamVisible, 'private');
  await assertRankedScope('plaza-scope-', [projectOnly]);
  await db.projectMember.update({ where: { id: member.id }, data: { status: 'inactive' } });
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
  await setAudience(privateChoice, 'private');
  await assertRankedScope('plaza-scope-', []);
  const other = await db.project.create({ data: { name: 'Other backfill project',
    owner_user_id: owner.id, created_by: owner.id, type: 'team', work_audience: 'private' } });
  const otherWork = await createImage('plaza-scope-other-project', 'private', undefined, owner, other.id);
  const projectVersion = async () => (await db.project.findUniqueOrThrow({ where: { id: projectId } })).updated_at.toISOString();
  const widen = { projectId, requestId: randomUUID(), audience: 'team' as const, expectedUpdatedAt: await projectVersion() };
  await assert.rejects(mutateProjectWorkAudience(colleague, widen), /仅项目所有者/);
  await mutateProjectWorkAudience(owner, widen);
  for (const image of original) assert.equal(await canView(colleague, image), false, 'Widening alone does not publish older work');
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
  const openedIds: string[] = JSON.parse(audit[0].detail!).workIds;
  assert.ok(!openedIds.includes(privateChoice.work.id));
  assert.ok(!openedIds.includes(otherWork.work.id));
  assert.equal(await db.workVisibility.findUnique({ where: { work_id: otherWork.work.id } }), null);
  assert.equal(await canView(colleague, otherWork), false);
  await assertRankedScope('plaza-scope-', [earlier, projectOnly, teamVisible]);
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

  const apiVideo = await db.videoTask.create({ data: { provider: 'synthetic', model: 'synthetic', generation_mode: 'text-to-video',
    project_id: projectId, user_id: owner.id, owner_user_id: owner.id, prompt: 'fixture', local_status: 'succeeded',
    source_type: 'customer_api', local_video_path: `api-private://videos/${'a'.repeat(64)}/${'b'.repeat(64)}.mp4`,
    delivery_completed_at: readyAt, retention_status: 'active' } });
  await freezeWorkSourcePolicy(db, { sourceKind: 'video_task', sourceId: apiVideo.id, ownerId: owner.id, projectId, occurredAt: readyAt });
  const apiWork = await db.work.create({ data: { source_kind: 'video_task', source_id: apiVideo.id, author_id: owner.id, project_id: projectId,
    medium: 'video', title: 'Synthetic API media', completed_at: readyAt } });
  const apiMedia = await db.workMediaVersion.create({ data: { work_id: apiWork.id, source_revision: 'legacy-api-preview',
    video_task_id: apiVideo.id, source_url: apiVideo.local_video_path, source_updated_at: readyAt, preview_status: 'unavailable' } });
  await db.work.update({ where: { id: apiWork.id }, data: { current_version_id: apiMedia.id } });
  await db.workRegistrationJob.create({ data: { source_kind: 'media_preview', source_id: apiMedia.id, source_revision: apiMedia.id,
    source_updated_at: readyAt, status: 'unavailable', attempts: 6, error_code: 'WORKS_PREVIEW_SOURCE_CHANGED' } });
  assert.equal((await getWorkAccess(owner, apiWork.id, db))?.canDownload, true);
  assert.equal(Boolean(await getWorkAccess(colleague, apiWork.id, db)), Boolean(await getWorkAccess(colleague, legacy.id, db)), 'API videos keep project visibility');
  await db.workRegistrationJob.updateMany({ where: { source_kind: WORK_PREVIEW_BACKFILL_KIND }, data: { status: 'done', updated_at: readyAt } });
  const nextSlot = new Date(readyAt.getTime() + 60_000);
  assert.equal(await enqueueWorkPreviewBackfill(db, nextSlot), 1);
  assert.equal(await enqueueWorkPreviewBackfill(db, nextSlot), 0);
  assert.equal(await db.workRegistrationJob.count({ where: { source_kind: WORK_PREVIEW_BACKFILL_KIND, source_id: apiMedia.id, status: 'pending' } }), 1);

  const many: Image[] = [];
  const pageAuthors = new Map<string, SessionUser>();
  const rankedAt = new Date(Date.now() - 60_000);
  for (let i = 0; i < 3; i++) {
    const id = `plaza-page-author-${i}`;
    await db.user.create({ data: { id, name: id, username: id, email: `${id}@example.invalid`, password_hash: 'synthetic' } });
    const author = { ...owner, id };
    pageAuthors.set(id, author);
    for (let j = 0; j < 17; j++) many.push(await createImage(`plaza-page-${i}-${j}`, 'team', rankedAt, author));
  }
  const params = new URLSearchParams({ scope: 'recommended', q: 'plaza-page-' });
  const first = await readWorkPage(colleague, params, db);
  const frozen = await savedPages(first.window);
  assert.deepEqual(frozen.map(page => page.length), [24, 24, 3]);
  assert.deepEqual(new Set(frozen.flat()), new Set(many.map(item => item.work.id)));
  assert.deepEqual(first.items.map(item => item.id), frozen[0]);
  assert.ok(first.nextCursor && !first.previousCursor);
  const byId = new Map(many.map(image => [image.work.id, image]));
  const [hidden, revoked, repriced] = [frozen[1][0], frozen[1][1], frozen[2][2]].map(id => byId.get(id)!);
  await mutateWorkPersonalState(colleague, hidden.work.id, { viewerId: colleague.id, requestId: randomUUID(),
    action: 'hide', active: true, expectedVersion: 0, expectedMediaVersion: hidden.media.id });
  await setAudience(revoked, 'private', pageAuthors.get(revoked.work.author_id)!);
  const scoreAt = Date.now();
  const score = async () => (await readWorkRankingRows(db, scoreAt)).find(row => row.id === repriced.work.id)!.score;
  const oldScore = await score();
  await appendRecommendationEvent(db, { key: 'plaza-reprice', work: repriced.work.id, version: repriced.media.id, actor: admin.id,
    purpose: 'fixture', chain: 'fixture', fact: 'score-change', signal: 'input', at: new Date() });
  assert.ok(await score() > oldScore, 'The remaining work actually changed score');
  const later = await createImage('plaza-page-later', 'team');
  const refreshHead = workRevalidationParams(params.toString(), true, first.window, first.items[0].id);
  const refreshed = await readWorkPage(colleague, refreshHead, db);
  assert.notEqual(refreshed.window, first.window, 'Refreshing the head must open a fresh snapshot');
  assert.ok((await savedPages(refreshed.window)).flat().includes(later.work.id), 'Newly visible work must join the refreshed snapshot');

  const browsing = workRevalidationParams(params.toString(), false, first.window, repriced.work.id);
  const retained = await readWorkPage(colleague, browsing, db);
  assert.equal(retained.window, first.window, 'Refreshing a scrolled page preserves its snapshot');
  assert.equal(retained.anchorId, repriced.work.id);
  const after = (cursor: string, check?: string) => readWorkPage(colleague, new URLSearchParams({
    ...Object.fromEntries(params), window: first.window, after: cursor, ...(check ? { check } : {}),
  }), db);
  const second = await after(first.nextCursor!, [hidden.work.id, revoked.work.id, repriced.work.id].join(','));
  assert.deepEqual(second.omittedIds, [hidden.work.id, revoked.work.id]);
  assert.deepEqual(second.items.map(item => item.id), frozen[1].slice(2));
  assert.ok(second.nextCursor && second.previousCursor);
  const third = await after(second.nextCursor!);
  assert.deepEqual(third.items.map(item => item.id), frozen[2]);
  assert.equal(third.nextCursor, null);
  const seen = [...first.items, ...second.items, ...third.items].map(item => item.id);
  assert.equal(new Set(seen).size, 49);
  assert.deepEqual(seen, frozen.flat().filter(id => id !== hidden.work.id && id !== revoked.work.id));
  assert.deepEqual(await savedPages(first.window), frozen);
  const method = await runAutoReferenceEngineering(db, owner, colleague, createImage);
  return { visibleWorks: seen.length, snapshotSizes: frozen.map(page => page.length),
    scoring: { selfSignalsExcluded: true, duplicateSignalsDeduped: true },
    snapshotChanges: { hiddenFiltered: true, revokedFiltered: true, scoreChangeKeepsOrder: true },
    permissions: { projectRequiresMembership: true, privateExcluded: true, externalExcluded: true,
      perWorkOverride: true, authorRevocationAfterProjectTightening: true, backfillProjectIsolation: true },
    legacyPreviewsThrottled: true, ...method };
}
