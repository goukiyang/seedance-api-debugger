import { createHash } from 'node:crypto';

export const WORK_DAY_MS = 86_400_000;
export const WORK_FRESHNESS_DAYS = 7;
export const WORK_FEATURE_DAYS = 14;
export const WORK_RECOMMENDATION_PAGE_SIZE = 24;
const authorLimit = 3;

export type WorkRankingRow = {
  id: string; authorId: string; completedAt: number; featuredAt: number | null;
  outsideReuses: number; projectReuses: number; favorites: number; likes: number; downloads: number;
};
export type ScoredWork = WorkRankingRow & { score: number };

export function isWorkFeatured(featuredAt: number | null, now: number) {
  return featuredAt !== null && featuredAt <= now && now - featuredAt < WORK_FEATURE_DAYS * WORK_DAY_MS;
}

export function scoreWorkBase(row: WorkRankingRow, now: number) {
  const freshness = 2 ** (-Math.max(0, now - row.completedAt) / (WORK_FRESHNESS_DAYS * WORK_DAY_MS));
  // Both media types use the same freshness scale and normalized engagement allowance.
  const engagement = Math.min(0.36, 0.10 * (row.outsideReuses + 0.5 * row.projectReuses) +
    0.055 * row.favorites + 0.03 * row.likes + 0.012 * row.downloads);
  return freshness * (1 + engagement);
}

const featureBoost = (featuredAt: number | null, now: number) => isWorkFeatured(featuredAt, now) ? 0.25 : 0;
export function scoreWork(row: WorkRankingRow, now: number) {
  return scoreWorkBase(row, now) + featureBoost(row.featuredAt, now);
}

export function makeWorkRecommendationPages(rows: readonly ScoredWork[], now: number): string[][] {
  const ranked = rows.map(row => ({ ...row, rank: row.score + featureBoost(row.featuredAt, now) }))
    .sort((a, b) => b.rank - a.rank || b.completedAt - a.completedAt || a.id.localeCompare(b.id));
  const day = Math.floor(now / WORK_DAY_MS);
  const rotation = ranked.filter(row => now - row.completedAt <= WORK_FRESHNESS_DAYS * WORK_DAY_MS &&
    row.completedAt <= now && !isWorkFeatured(row.featuredAt, now))
    .map(row => ({ ...row, order: createHash('sha256').update(`${day}:${row.id}`).digest('hex') }))
    .sort((a, b) => a.order.localeCompare(b.order));
  const placed = new Set<string>();
  const pages: string[][] = [];
  let remaining = ranked;
  while (remaining.length) {
    const page: string[] = [];
    const counts = new Map<string, number>();
    let nextRanked = 0, nextFresh = 0;
    let lastAuthor: string | undefined;
    const eligible = (row: ScoredWork) => !placed.has(row.id) && (counts.get(row.authorId) || 0) < authorLimit;
    while (page.length < WORK_RECOMMENDATION_PAGE_SIZE) {
      let picked: ScoredWork | undefined;
      if ((page.length + 1) % 6 === 0) {
        while (nextFresh < rotation.length && !eligible(rotation[nextFresh])) nextFresh++;
        picked = rotation[nextFresh++];
      }
      if (!picked) {
        while (nextRanked < remaining.length && !eligible(remaining[nextRanked])) nextRanked++;
        picked = remaining[nextRanked++];
      }
      if (!picked) break;
      placed.add(picked.id);
      counts.set(picked.authorId, (counts.get(picked.authorId) || 0) + 1);
      page.push(picked.id);
      lastAuthor = picked.authorId;
    }
    remaining = remaining.filter(row => !placed.has(row.id));
    // Keep ranked order among the eligible alternatives, even after the cap is exhausted.
    while (page.length < WORK_RECOMMENDATION_PAGE_SIZE && remaining.length) {
      const differentAuthor = remaining.findIndex(row => row.authorId !== lastAuthor);
      const [picked] = remaining.splice(Math.max(0, differentAuthor), 1);
      placed.add(picked.id);
      page.push(picked.id);
      lastAuthor = picked.authorId;
    }
    pages.push(page);
  }
  return pages;
}
