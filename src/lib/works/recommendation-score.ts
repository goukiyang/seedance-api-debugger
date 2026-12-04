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
  let lastAuthor: string | undefined, consecutive = 0;
  const followsRunLimit = (row: ScoredWork) => row.authorId !== lastAuthor || consecutive < 2;
  while (remaining.length) {
    const page: string[] = [];
    const counts = new Map<string, number>();
    const take = (row: ScoredWork) => {
      placed.add(row.id);
      page.push(row.id);
      consecutive = row.authorId === lastAuthor ? consecutive + 1 : 1;
      lastAuthor = row.authorId;
    };
    const pick = (candidates: ScoredWork[], eligible: (row: ScoredWork) => boolean) =>
      (page.length % 6 === 5 ? rotation.find(eligible) : undefined) ?? candidates.find(eligible);
    const capped = (row: ScoredWork) => !placed.has(row.id) && (counts.get(row.authorId) || 0) < authorLimit && followsRunLimit(row);
    while (page.length < WORK_RECOMMENDATION_PAGE_SIZE) {
      const picked = pick(remaining, capped);
      if (!picked) break;
      take(picked);
      counts.set(picked.authorId, (counts.get(picked.authorId) || 0) + 1);
    }
    remaining = remaining.filter(row => !placed.has(row.id));
    while (page.length < WORK_RECOMMENDATION_PAGE_SIZE && remaining.length) {
      // The remaining list is still in score order, so the first work per author is their best.
      const round = new Map<string, ScoredWork>();
      for (const row of remaining) if (!round.has(row.authorId)) round.set(row.authorId, row);
      const eligible = (row: ScoredWork) => round.get(row.authorId)?.id === row.id && followsRunLimit(row);
      while (page.length < WORK_RECOMMENDATION_PAGE_SIZE && round.size) {
        // A blocked author can be the only choice at the start of a round with just one author left.
        const picked = pick(Array.from(round.values()), eligible) ?? round.values().next().value!;
        take(picked);
        round.delete(picked.authorId);
      }
      remaining = remaining.filter(row => !placed.has(row.id));
    }
    pages.push(page);
  }
  return pages;
}
