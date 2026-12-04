import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkFeatured, makeWorkRecommendationPages, scoreWork, scoreWorkBase, WORK_DAY_MS, type WorkRankingRow } from '../src/lib/works/recommendation-score';

const now = Date.UTC(2026, 11, 4);
const base: WorkRankingRow = { id: 'a', authorId: 'a', completedAt: now, featuredAt: null, outsideReuses: 0, projectReuses: 0, downloads: 0, likes: 0, favorites: 0 };

test('freshness halves every seven days', () => {
  assert.equal(scoreWork(base, now), 1);
  assert.equal(scoreWork(base, now + WORK_DAY_MS * 7), 0.5);
  assert.equal(scoreWork(base, now + WORK_DAY_MS * 14), 0.25);
  assert.equal(scoreWork(base, now - 1), 1);
});

test('engagement weights follow reuse, favorite, like, download order and have a cap', () => {
  const weight = (key: 'outsideReuses' | 'favorites' | 'likes' | 'downloads') => scoreWork({ ...base, [key]: 1 }, now);
  assert.ok(weight('outsideReuses') > weight('favorites') && weight('favorites') > weight('likes') && weight('likes') > weight('downloads'));
  assert.ok(Math.abs(scoreWork({ ...base, outsideReuses: 100, likes: 1_000 }, now) - 1.36) < 1e-10);
});

test('a project member’s reuse contributes half of an outside reuse', () => {
  const outside = scoreWork({ ...base, outsideReuses: 1 }, now) - 1;
  const project = scoreWork({ ...base, projectReuses: 1 }, now) - 1;
  assert.ok(Math.abs(outside / 2 - project) < 1e-10);
});

test('a feature adds points until its exact 14-day expiry', () => {
  const live = now - 14 * WORK_DAY_MS + 1;
  const expired = live - 1;
  assert.ok(isWorkFeatured(live, now));
  assert.ok(!isWorkFeatured(expired, now));
  assert.equal(scoreWork({ ...base, featuredAt: live }, now), 1.25);
  assert.equal(scoreWork({ ...base, featuredAt: expired }, now), 1);
});

test('with enough authors, the first pass honors the cap and rotates recent works', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ ...base, id: String(i), authorId: i < 28 ? 'frequent' : String(i % 24),
    completedAt: now - (i < 55 ? 8 : 3) * WORK_DAY_MS, featuredAt: i < 55 ? now : null }));
  const scored = rows.map(row => ({ ...row, score: scoreWorkBase(row, now) }));
  const pages = makeWorkRecommendationPages(scored, now);
  assert.deepEqual(pages.map(page => page.length), [24, 24, 24, 24, 4]);
  for (const page of pages.slice(0, 2)) for (const author of Array.from(new Set(rows.map(row => row.authorId)))) {
    assert.ok(page.filter(id => rows[Number(id)].authorId === author).length <= 3);
  }
  for (const at of [5, 11, 17, 23]) assert.ok(Number(pages[0][at]) >= 55);
  assert.notDeepEqual(makeWorkRecommendationPages(scored, now + WORK_DAY_MS)[0], pages[0]);
});

const rankedAuthor = (authorId: string, count: number, score: number) => Array.from({ length: count }, (_, i) => ({
  ...base, authorId, id: `${authorId}-${i}`, score: score - i / 100, completedAt: now - 8 * WORK_DAY_MS,
}));

test('a single author fills every non-final page without omissions or repeats', () => {
  const rows = rankedAuthor('a', 51, 2);
  const pages = makeWorkRecommendationPages(rows, now);
  assert.deepEqual(pages.map(page => page.length), [24, 24, 3]);
  assert.deepEqual(pages.flat(), rows.map(row => row.id));
});

test('overflow takes one highest-scoring remaining work from each author per round', () => {
  const rows = [...rankedAuthor('a', 23, 3), ...rankedAuthor('b', 8, 2), ...rankedAuthor('c', 5, 1)];
  const [first] = makeWorkRecommendationPages(rows, now);
  assert.deepEqual(first.slice(0, 8), ['a-0', 'a-1', 'b-0', 'a-2', 'b-1', 'b-2', 'c-0', 'c-1']);
  assert.deepEqual(first.slice(8, 17), ['a-3', 'b-3', 'c-2', 'a-4', 'b-4', 'c-3', 'a-5', 'b-5', 'c-4']);
});

test('there is no third consecutive work across stages or pages while another author remains', () => {
  const rows = [...rankedAuthor('a', 35, 3), ...rankedAuthor('b', 18, 2), ...rankedAuthor('c', 6, 1)];
  const authorsById = new Map(rows.map(row => [row.id, row.authorId]));
  const authors = makeWorkRecommendationPages(rows, now).flat().map(id => authorsById.get(id));
  for (let i = 2; i < authors.length; i++) {
    if (authors[i] === authors[i - 1] && authors[i] === authors[i - 2]) {
      assert.ok(authors.slice(i).every(author => author === authors[i]), `Third consecutive work at position ${i + 1}`);
    }
  }
});

test('full pages and the final partial page contain every work exactly once', () => {
  const rows = [...rankedAuthor('a', 37, 3), ...rankedAuthor('b', 13, 2), ...rankedAuthor('c', 4, 1)];
  const pages = makeWorkRecommendationPages(rows, now);
  assert.deepEqual(pages.map(page => page.length), [24, 24, 6]);
  assert.deepEqual(new Set(pages.flat()), new Set(rows.map(row => row.id)));
  assert.equal(pages.flat().length, rows.length);
});

test('fresh rotation also gets a slot when a fresh work heads its author’s overflow queue', () => {
  const fresh = rankedAuthor('b', 12, 2).map(row => ({ ...row, completedAt: now - WORK_DAY_MS }));
  const rows = [...rankedAuthor('a', 12, 3), ...fresh, ...rankedAuthor('c', 12, 1)];
  const [first] = makeWorkRecommendationPages(rows, now);
  assert.ok(first[5].startsWith('b-'), 'First pass retains the sixth-position rotation');
  assert.ok(first[11].startsWith('b-'), 'Overflow prioritizes the fresh head at position 12');
  assert.equal(first.slice(8, 11).filter(id => id.startsWith('b-')).length, 1);
  assert.equal(first.slice(11, 14).filter(id => id.startsWith('b-')).length, 1);
});
