import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { SessionUser } from '@/lib/auth/session';
import { workAccessSql, type WorkPermissionRow } from './access';
import { WORKS_PROTOCOL, WorkError, type WorkAudience, type WorkCard, type WorkPage, type WorkQuery } from './types';
import { projectWorkProvenance } from './provenance';
import { readWorkActivity } from './activity';
import { sharedWorkRankingRows, workReactionTotalsSql } from './recommendation-read';
import { isWorkFeatured, makeWorkRecommendationPages, scoreWorkBase, WORK_DAY_MS, WORK_FRESHNESS_DAYS, WORK_RECOMMENDATION_PAGE_SIZE } from './recommendation-score';
import { WORK_EDITORIAL_PREFIX, readWorkEditorial } from './editorial';
import type { WorkShareAudience } from './types';
import { sessionSecret } from '@/lib/security/session-secret';
import { WORKS_PLAZA_RANKING_ENABLED } from './build-mode';

type PageKey = WorkPermissionRow & { completed_at: Date; project_visible: number | bigint;
  effective_audience?: WorkAudience; selected_audience?: WorkShareAudience | null; max_audience?: WorkShareAudience; team_project?: number | bigint; excluded_recommendation?: number | bigint };
type Position = { time: string; id: string };
type WindowToken = { v: 1; owner: string; query: string; upper: string; position?: Position; snapshot?: string; page?: number };
const snapshotLifetime = 2 * 60 * 60_000;
const sign = (body: string) => createHmac('sha256', sessionSecret()).update(body).digest('base64url');
function encode(value: WindowToken) { const body = Buffer.from(JSON.stringify(value)).toString('base64url'); return `${body}.${sign(body)}`; }
function decode(value: string, owner: string, query: string): WindowToken {
  try {
    if (value.length > 1800) throw new Error();
    const [body, signature, extra] = value.split('.');
    const expected = Buffer.from(sign(body)), actual = Buffer.from(signature || '');
    if (extra !== undefined || expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Error();
    const token = JSON.parse(Buffer.from(body, 'base64url').toString()) as WindowToken;
    if (token.v !== 1 || token.owner !== owner || token.query !== query || !Number.isFinite(Date.parse(token.upper))
      || token.position && (typeof token.position.id !== 'string' || !Number.isFinite(Date.parse(token.position.time))) || token.snapshot !== undefined && (typeof token.snapshot !== 'string' ||
        token.page !== undefined && (!Number.isSafeInteger(token.page) || token.page < 0))) throw new Error();
    return token;
  } catch { throw new WorkError('浏览位置已失效，请刷新作品列表', 409, 'WORKS_WINDOW_CHANGED'); }
}
const idValue = (value: string | null) => {
  if (!value) return undefined;
  if (!/^[a-zA-Z0-9_:-]{1,180}$/.test(value)) throw new WorkError('筛选条件无效');
  return value;
};
export function parseWorkQuery(params: URLSearchParams): WorkQuery {
  const medium = params.get('medium') || 'all', scope = params.get('scope') || 'all';
  if (!['all', 'image', 'video', 'model3d'].includes(medium) || !['all', 'recommended', 'discoveries', 'mine', 'favorites', 'hidden', 'managed'].includes(scope)) throw new WorkError('筛选条件无效');
  return { medium: medium as WorkQuery['medium'], scope: scope as WorkQuery['scope'], q: (params.get('q') || '').trim().slice(0, 120),
    author: idValue(params.get('author')), project: idValue(params.get('project')), collection: idValue(params.get('collection')) };
}
const point = (key: PageKey): Position => ({ time: new Date(key.completed_at).toISOString(), id: key.id });
function boundary(position: Position, direction: 'older' | 'newer', inclusive = false) {
  const time = new Date(position.time);
  return direction === 'older' ? Prisma.sql`(w.completed_at < ${time} OR (w.completed_at = ${time} AND w.id ${inclusive ? Prisma.raw('<=') : Prisma.raw('<')} ${position.id}))`
    : Prisma.sql`(w.completed_at > ${time} OR (w.completed_at = ${time} AND w.id > ${position.id}))`;
}
export function workMediaUrl(id: string, version: string, variant: string) {
  return `/api/works/${encodeURIComponent(id)}/media?${new URLSearchParams({ version, variant })}`;
}

/** Page projection is bounded by the selected IDs, including state, counts and collection joins. */
export async function projectWorkCards(user: SessionUser, keys: PageKey[], db: Prisma.TransactionClient = prisma, includeImageReference = false): Promise<WorkCard[]> {
  if (!keys.length) return [];
  const ids = keys.map(key => key.id);
  const mediaIds = keys.map(key => key.media_id);
  const [works, versions, states, memberships, likes, activity, editorialRows] = await Promise.all([
    db.work.findMany({ where: { id: { in: ids } } }),
    db.workMediaVersion.findMany({ where: { id: { in: mediaIds } } }),
    db.workPersonalState.findMany({ where: { owner_id: user.id, work_id: { in: ids } } }),
    db.workCollectionItem.findMany({ where: { work_id: { in: ids }, collection: { owner_id: user.id, removed_at: null } }, select: { work_id: true, collection_id: true } }),
    db.$queryRaw<Array<{ work_id: string; likes: bigint; favorites: bigint }>>(Prisma.sql`${workReactionTotalsSql}
      WHERE w.id IN (${Prisma.join(ids)}) GROUP BY w.id`),
    readWorkActivity(db, keys.filter(key => key.can_preview).map(key => key.id)),
    db.platformSetting.findMany({ where: { key: { in: keys.map(key => WORK_EDITORIAL_PREFIX + key.id) } }, select: { key: true, value_json: true } }),
  ]);
  const pending = versions.filter(version => version.preview_status !== 'ready').map(version => version.id);
  const [authors, projects, provenance, jobs] = await Promise.all([
    db.user.findMany({ where: { id: { in: Array.from(new Set(works.map(work => work.author_id))) } }, select: { id: true, name: true, avatar_url: true } }),
    db.project.findMany({ where: { id: { in: Array.from(new Set(works.flatMap(work => work.project_id ? [work.project_id] : []))) } }, select: { id: true, name: true } }),
    projectWorkProvenance(user, works, db, new Set(keys.filter(key => key.can_preview && key.native_preview).map(key => key.id)), includeImageReference),
    pending.length ? db.workRegistrationJob.findMany({ where: { source_kind: { in: ['media_preview', 'media_preview_backfill'] }, source_id: { in: pending },
      status: { in: ['pending', 'running'] } }, select: { source_id: true } }) : [],
  ]);
  const workById = new Map(works.map(work => [work.id, work])), versionById = new Map(versions.map(version => [version.id, version]));
  const model3dIds = works.filter(work => work.source_kind === 'model3d_task').map(work => work.source_id);
  const model3dTasks = model3dIds.length ? await db.model3DTask.findMany({ where: { id: { in: model3dIds } }, select: { id: true, actual_cost: true, tripo_credits: true, dry_run: true } }) : [];
  const model3dById = new Map(model3dTasks.map(task => [task.id, task]));
  const stateById = new Map(states.map(state => [state.work_id, state])), authorById = new Map(authors.map(author => [author.id, author]));
  const projectById = new Map(projects.map(project => [project.id, project])), countById = new Map(likes.map(row => [row.work_id, row]));
  const preparing = new Set(jobs.map(job => job.source_id));
  const editorialByKey = new Map(editorialRows.map(row => [row.key, row]));
  return keys.flatMap(key => {
    const work = workById.get(key.id), media = versionById.get(key.media_id);
    // A concurrent replacement never pairs the old authorization result with a newer file.
    if (!work || !media || work.current_version_id !== key.media_id || work.revision !== Number(key.work_revision)) return [];
    const state = stateById.get(work.id), author = authorById.get(work.author_id), project = work.project_id ? projectById.get(work.project_id) : null;
    const canPreview = Boolean(key.can_preview), canDownload = Boolean(key.can_download);
    const nativePreview = Boolean(key.native_preview), owned = work.author_id === user.id;
    const hasPreview = canPreview && media.preview_status === 'ready' && (work.medium === 'image' ? Boolean(media.thumbnail_url) : Boolean(media.preview_url));
    const hasDetail = hasPreview || canPreview && Boolean(media.source_url) && (canDownload || work.medium === 'image' && Boolean(key.can_reuse));
    const name = author?.name?.trim();
    const safeName = name && !name.includes('@') && !/^\+?[\d\s-]{7,}$/.test(name) ? name : '同事';
    const reuse = key.can_reuse ? key.reference_id ? { referenceImageId: key.reference_id } : media.asset_id ? { assetId: media.asset_id } : null : null;
    const editorial = readWorkEditorial(editorialByKey.get(WORK_EDITORIAL_PREFIX + work.id), media.id, work.author_id);
    const effective = key.effective_audience === 'source' ? key.team_project && work.medium === 'video' ? 'project' : 'private' : key.effective_audience;
    const sharing = owned && effective && key.max_audience ? {
      audience: effective, selection: key.selected_audience, maximum: key.max_audience, teamProject: Boolean(key.team_project),
      excluded: Boolean(key.excluded_recommendation) || !work.discoverable,
    } : undefined;
    const canRecommend = canPreview && work.discoverable && !key.excluded_recommendation && !work.withdrawn_at;
    const model3d = model3dById.get(work.source_id);
    return [{ ...(model3d ? { model3d: { chargedPoints: model3d.actual_cost, tripoCredits: model3d.tripo_credits, dryRun: model3d.dry_run } } : {}), id: work.id, title: work.title, medium: work.medium as WorkCard['medium'], mediaVersion: media.id, revision: work.revision,
      width: media.width, height: media.height, duration: media.duration, completedAt: work.completed_at.toISOString(),
      author: { id: work.author_id, name: safeName, avatarUrl: author?.avatar_url || null }, provenance: provenance.get(work.id),
      project: key.project_visible && project ? { id: project.id, name: project.name } : null,
      thumbnailUrl: canPreview && media.thumbnail_url ? workMediaUrl(work.id, media.id, 'thumbnail')
        : canPreview && work.medium === 'video' && media.video_task_id && media.source_url?.startsWith('/videos/')
          ? workMediaUrl(work.id, media.id, 'thumbnail') + '&cached=1' : null,
      previewUrl: hasPreview ? workMediaUrl(work.id, media.id, 'preview') : null,
      detailPreviewUrl: hasDetail ? workMediaUrl(work.id, media.id, 'detail') : null,
      downloadUrl: canDownload ? workMediaUrl(work.id, media.id, 'download') : null,
      previewStatus: hasPreview ? 'ready' : preparing.has(media.id) ? 'preparing'
        : media.preview_status === 'pending' && canPreview ? 'not-prepared' : 'unavailable',
      reuse, sourceHref: nativePreview ? work.source_kind === 'model3d_task' ? `/works?medium=model3d&work=${encodeURIComponent(work.id)}` : work.source_kind === 'video_task' ? `/tasks/${encodeURIComponent(work.source_id)}`
        : work.source_kind === 'multiview_work' && owned ? `/multiview?work=${encodeURIComponent(work.source_id)}`
          : media.asset_id ? `/assets?content=${encodeURIComponent(`asset:${media.asset_id}`)}` : null : null,
      sharing, audience: key.effective_audience || work.audience as WorkAudience, canManage: owned, discoverable: work.discoverable, withdrawn: Boolean(work.withdrawn_at),
      editorial: { version: editorial.version, featured: editorial.featured && isWorkFeatured(editorial.featuredAt, Date.now()), nominated: editorial.nominated,
        nominationExpired: Boolean(editorial.nominatedAt && editorial.nominatedAt + WORK_FRESHNESS_DAYS * WORK_DAY_MS <= Date.now()),
        canFeature: canRecommend && user.role === 'admin' && user.account_type === 'internal', canNominate: false },
      personal: { liked: state?.liked || false, favorited: state?.favorited || false, hidden: state?.hidden || false, version: state?.version || 0 },
      likeCount: Number(countById.get(work.id)?.likes || 0), favoriteCount: Number(countById.get(work.id)?.favorites || 0), collectionIds: memberships.filter(item => item.work_id === work.id).map(item => item.collection_id),
      activity: canPreview ? activity.get(work.id) || { views: 0, reuses: 0 } : undefined,
    } satisfies WorkCard];
  });
}

function workQueryWhere(query: WorkQuery, access: Awaited<ReturnType<typeof workAccessSql>>, upper: Date) {
  const user = access.user;
  const ranked = query.scope === 'recommended' || query.scope === 'discoveries';
  const filters: Prisma.Sql[] = [Prisma.sql`w.admitted_at <= ${upper}`];
  if (ranked) filters.push(Prisma.sql`w.discoverable=1 AND COALESCE(visibility.recommendation_excluded,0)=0`);
  if (query.scope === 'discoveries') filters.push(Prisma.sql`w.completed_at >= ${new Date(upper.getTime() - WORK_FRESHNESS_DAYS * WORK_DAY_MS)}`);
  filters.push(query.scope === 'managed' ? Prisma.sql`${access.owner}` : Prisma.sql`(${access.canPreview})`);
  if (query.scope !== 'managed' && query.scope !== 'favorites' && !query.collection) filters.push(Prisma.sql`w.discoverable = 1`);
  if (query.scope === 'mine') filters.push(access.owner);
  if (query.scope === 'favorites') filters.push(Prisma.sql`personal.favorited = 1`);
  if (query.scope === 'hidden') filters.push(Prisma.sql`personal.hidden = 1`);
  else if (query.scope !== 'managed') filters.push(Prisma.sql`COALESCE(personal.hidden,0) = 0`);
  if (query.medium !== 'all') filters.push(Prisma.sql`w.medium = ${query.medium}`);
  if (query.author) filters.push(Prisma.sql`w.author_id = ${query.author}`);
  if (query.project) filters.push(Prisma.sql`w.project_id = ${query.project} AND ${access.projectView(Prisma.sql`w.project_id`)}`);
  if (query.collection) filters.push(Prisma.sql`EXISTS (SELECT 1 FROM WorkCollectionItem ci WHERE ci.collection_id = ${query.collection} AND ci.work_id = w.id)`);
  if (query.q) filters.push(Prisma.sql`w.title LIKE ${'%' + query.q.replace(/[\\%_]/g, '\\$&') + '%'} ESCAPE ${'\\'}`);
  return Prisma.join(filters.map(filter => Prisma.sql`(${filter})`), ' AND ');
}

function cardProjection(access: Awaited<ReturnType<typeof workAccessSql>>) {
  return Prisma.sql`w.id,v.id AS media_id,w.revision AS work_revision,w.completed_at,
    (${access.canPreview}) AS can_preview,(${access.canDownload}) AS can_download,(${access.canReuse}) AS can_reuse,
    (${access.nativePreview}) AS native_preview,${access.referenceId} AS reference_id,
    (${access.projectView(Prisma.sql`w.project_id`)}) AS project_visible,
    (${access.visibility.effective}) AS effective_audience, visibility.audience AS selected_audience,
    (${access.visibility.maximum}) AS max_audience,
    (project_source.type='team') AS team_project, visibility.recommendation_excluded AS excluded_recommendation`;
}

export async function buildWorkRecommendationSnapshot(user: SessionUser, query: WorkQuery, upper: Date,
  db: Prisma.TransactionClient = prisma, access?: Awaited<ReturnType<typeof workAccessSql>>) {
  const permissions = access || await workAccessSql(db, user);
  const where = workQueryWhere(query, permissions, upper);
  const [ranked, allowed] = await Promise.all([
    WORKS_PLAZA_RANKING_ENABLED ? sharedWorkRankingRows(db, upper.getTime()) : Promise.resolve([]),
    db.$queryRaw<Array<{ id: string; author_id: string; completed_at: Date }>>(Prisma.sql`WITH ${permissions.ctes}
      SELECT w.id,w.author_id,w.completed_at FROM Work w ${permissions.joins}
      LEFT JOIN WorkPersonalState personal ON personal.work_id=w.id AND personal.owner_id=${user.id}
      WHERE ${where} ORDER BY w.completed_at DESC,w.id DESC`),
  ]);
  if (!WORKS_PLAZA_RANKING_ENABLED) {
    const ids = allowed.map(work => work.id);
    const pages = [];
    for (let offset = 0; offset < ids.length; offset += WORK_RECOMMENDATION_PAGE_SIZE) {
      pages.push(ids.slice(offset, offset + WORK_RECOMMENDATION_PAGE_SIZE));
    }
    return pages;
  }
  const byId = new Map(ranked.map(work => [work.id, work]));
  return makeWorkRecommendationPages(allowed.map(work => {
    const cached = byId.get(work.id);
    if (cached) return cached;
    const row = { id: work.id, authorId: work.author_id, completedAt: new Date(work.completed_at).getTime(),
      featuredAt: null, outsideReuses: 0, projectReuses: 0, favorites: 0, likes: 0, downloads: 0 };
    return { ...row, score: scoreWorkBase(row, upper.getTime()) };
  }), upper.getTime());
}

async function readRankedPage(user: SessionUser, query: WorkQuery, params: URLSearchParams, db: Prisma.TransactionClient,
  access: Awaited<ReturnType<typeof workAccessSql>>, window: WindowToken, cursor: WindowToken | null, anchor: string | undefined) {
  const now = new Date(), upper = new Date(window.upper), where = workQueryWhere(query, access, upper);
  const base = { v: 1 as const, owner: user.id, query: window.query, upper: window.upper };
  const checked = params.get('check')?.split(',').filter(Boolean);
  if (checked && (checked.length > 48 || checked.some(id => !idValue(id)))) throw new WorkError('作品核对范围无效');
  const existing = window.snapshot ? await db.workFeedSnapshot.findFirst({ where: {
    id: window.snapshot, owner_id: user.id, query_hash: window.query, expires_at: { gt: now },
  } }) : null;
  if (window.snapshot && !existing || cursor && (!existing || cursor.snapshot !== window.snapshot || cursor.page === undefined))
    throw new WorkError('推荐列表已刷新，请重新打开当前列表', 409, 'WORKS_WINDOW_CHANGED');
  const pages: string[][] = existing ? JSON.parse(existing.pages_json) : await buildWorkRecommendationSnapshot(user, query, upper, db, access);
  const snapshot = existing?.id || (await db.workFeedSnapshot.create({ data: {
    owner_id: user.id, query_hash: window.query, pages_json: JSON.stringify(pages), expires_at: new Date(now.getTime() + snapshotLifetime),
  } })).id;
  const anchorPage = anchor ? pages.findIndex(page => page.includes(anchor)) : -1;
  const select = (ids: string[]) => ids.length ? db.$queryRaw<PageKey[]>(Prisma.sql`WITH ${access.ctes}
    SELECT ${cardProjection(access)} FROM json_each(${JSON.stringify(ids)}) requested
    JOIN Work w ON w.id=requested.value ${access.joins}
    LEFT JOIN WorkPersonalState personal ON personal.work_id=w.id AND personal.owner_id=${user.id}
    WHERE ${where} ORDER BY requested.key`) : Promise.resolve([]);
  let position = cursor?.page ?? Math.max(0, anchorPage);
  let keys = await select(pages[position] || []);
  const step = params.has('before') ? -1 : 1;
  while (!keys.length && position + step >= 0 && position + step < pages.length) {
    position += step;
    keys = await select(pages[position]);
  }
  const token = { ...base, snapshot };
  const membership = checked ? new Set(pages.flat()) : null;
  const current = new Set(checked ? (await select(Array.from(new Set(checked)).filter(id => membership!.has(id)))).map(key => key.id) : []);
  const anchorId = anchor && keys.some(key => key.id === anchor) ? anchor : null;
  return { protocol: WORKS_PROTOCOL, viewerId: user.id, items: await projectWorkCards(access.user, keys, db), window: encode(token),
    previousCursor: position > 0 ? encode({ ...token, page: position - 1 }) : null,
    nextCursor: position + 1 < pages.length ? encode({ ...token, page: position + 1 }) : null,
    anchorId, anchorUnavailable: Boolean(anchor && !anchorId), ...(checked ? { omittedIds: checked.filter(id => !current.has(id)) } : {}),
  };
}

export async function readWorkPage(user: SessionUser, params: URLSearchParams, db: Prisma.TransactionClient = prisma): Promise<WorkPage> {
  const query = parseWorkQuery(params);
  const ranked = query.scope === 'recommended' || query.scope === 'discoveries';
  const queryHash = createHash('sha256').update(JSON.stringify(ranked ? { ...query, rankingRule: 'plaza-v1' } : query)).digest('hex');
  const after = params.get('after'), before = params.get('before'), requestedAnchor = idValue(params.get('anchor'));
  if (after && before || requestedAnchor && (after || before)) throw new WorkError('浏览位置参数无效');
  const cursor = after || before ? decode((after || before)!, user.id, queryHash) : null;
  const window = params.get('window') ? decode(params.get('window')!, user.id, queryHash) : cursor || { v: 1 as const, owner: user.id, query: queryHash, upper: new Date().toISOString() };
  if (cursor && cursor.upper !== window.upper) throw new WorkError('浏览位置已变化，请刷新列表', 409);
  const access = await workAccessSql(db, user);
  if (query.collection && !await db.workCollection.findFirst({ where: { id: query.collection, owner_id: user.id, removed_at: null }, select: { id: true } })) throw new WorkError('收藏集不存在或不属于当前账号', 404);
  if (ranked) return readRankedPage(user, query, params, db, access, window, cursor, requestedAnchor);
  if (cursor && !cursor.position) throw new WorkError('浏览位置已变化，请刷新列表', 409);
  const requestedLimit = Number(params.get('limit'));
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(24, requestedLimit) : 24;
  const where = workQueryWhere(query, access, new Date(window.upper));
  const select = (extra: Prisma.Sql, ascending = false, amount = limit + 1) => {
    const direction = ascending ? Prisma.raw('ASC') : Prisma.raw('DESC');
    return db.$queryRaw<PageKey[]>(Prisma.sql`WITH ${access.ctes}
      SELECT ${cardProjection(access)} FROM Work w ${access.joins}
      LEFT JOIN WorkPersonalState personal ON personal.work_id=w.id AND personal.owner_id=${user.id}
      WHERE ${where} ${extra} ORDER BY w.completed_at ${direction},w.id ${direction} LIMIT ${amount}`);
  };
  let keys: PageKey[], hasPrevious = false, hasNext = false, anchorUnavailable = false, anchorId: string | null = null;
  if (requestedAnchor) {
    const anchor = (await select(Prisma.sql`AND w.id = ${requestedAnchor}`, false, 1))[0];
    if (anchor) {
      anchorId = anchor.id;
      const half = Math.floor(limit / 2);
      const [newer, older] = await Promise.all([select(Prisma.sql`AND ${boundary(point(anchor), 'newer')}`, true, half + 1),
        select(Prisma.sql`AND ${boundary(point(anchor), 'older', true)}`, false, limit - half + 1)]);
      hasPrevious = newer.length > half; hasNext = older.length > limit - half;
      keys = [...newer.slice(0, half).reverse(), ...older.slice(0, limit - half)];
    } else { anchorUnavailable = true; const rows = await select(Prisma.empty); hasNext = rows.length > limit; keys = rows.slice(0, limit); }
  } else {
    const rows = await select(cursor?.position ? Prisma.sql`AND ${boundary(cursor.position, before ? 'newer' : 'older')}` : Prisma.empty, Boolean(before));
    if (before) { hasPrevious = rows.length > limit; keys = rows.slice(0, limit).reverse(); }
    else { hasNext = rows.length > limit; keys = rows.slice(0, limit); }
    if (keys.length && (before || after)) {
      if (before) hasNext = (await select(Prisma.sql`AND ${boundary(point(keys[keys.length - 1]), 'older')}`, false, 1)).length > 0;
      else hasPrevious = (await select(Prisma.sql`AND ${boundary(point(keys[0]), 'newer')}`, true, 1)).length > 0;
    }
  }
  const base: WindowToken = { v: 1, owner: user.id, query: queryHash, upper: window.upper };
  return { protocol: WORKS_PROTOCOL, viewerId: user.id, items: await projectWorkCards(access.user, keys, db), window: encode(base),
    previousCursor: hasPrevious && keys.length ? encode({ ...base, position: point(keys[0]) }) : null,
    nextCursor: hasNext && keys.length ? encode({ ...base, position: point(keys[keys.length - 1]) }) : null,
    anchorId, anchorUnavailable };
}

export async function readWorkDetail(user: SessionUser, id: string, db: Prisma.TransactionClient = prisma) {
  const access = await workAccessSql(db, user);
  const keys = await db.$queryRaw<PageKey[]>(Prisma.sql`WITH ${access.ctes}
    SELECT ${cardProjection(access)} FROM Work w ${access.joins}
    WHERE w.id = ${id} AND ((${access.canPreview}) OR ${access.owner}) LIMIT 1`);
  const card = (await projectWorkCards(access.user, keys, db, true))[0] || null;
  return card;
}
