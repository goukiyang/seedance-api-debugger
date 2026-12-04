import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkFeatured, makeWorkRecommendationPages, scoreWork, scoreWorkBase, WORK_DAY_MS, type WorkRankingRow } from '../src/lib/works/recommendation-score';

const now = Date.UTC(2026, 11, 4);
const base: WorkRankingRow = { id: 'a', authorId: 'a', completedAt: now, featuredAt: null, outsideReuses: 0, projectReuses: 0, downloads: 0, likes: 0, favorites: 0 };

test('freshness, engagement order and cap, project discount, and expired features', () => {
  assert.equal(scoreWork(base, now + WORK_DAY_MS * 7), 0.5);
  const weight = (key: 'outsideReuses' | 'projectReuses' | 'favorites' | 'likes' | 'downloads') => scoreWork({ ...base, [key]: 1 }, now);
  assert.ok(weight('outsideReuses') > weight('favorites') && weight('favorites') > weight('likes') && weight('likes') > weight('downloads'));
  assert.ok(Math.abs((weight('outsideReuses') - 1) / 2 - (weight('projectReuses') - 1)) < 1e-10);
  assert.ok(Math.abs(scoreWork({ ...base, outsideReuses: 100, likes: 1_000 }, now) - 1.36) < 1e-10);
  assert.ok(isWorkFeatured(now - 14 * WORK_DAY_MS + 1, now));
  assert.ok(!isWorkFeatured(now - 14 * WORK_DAY_MS, now));
  assert.equal(scoreWork({ ...base, featuredAt: now - 14 * WORK_DAY_MS }, now), 1);
});

test('snapshot includes every work once, caps each author and rotates recent works', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ ...base, id: String(i), authorId: i < 28 ? 'frequent' : String(i % 24),
    completedAt: now - (i < 55 ? 8 : 3) * WORK_DAY_MS, featuredAt: i < 55 ? now : null }));
  const scored = rows.map(row => ({ ...row, score: scoreWorkBase(row, now) }));
  const pages = makeWorkRecommendationPages(scored, now);
  assert.equal(pages[0].length, 24);
  assert.equal(pages[1].length, 24);
  assert.equal(pages.flat().length, rows.length);
  assert.equal(new Set(pages.flat()).size, rows.length);
  for (const page of pages) for (const author of Array.from(new Set(rows.map(row => row.authorId)))) {
    assert.ok(page.filter(id => rows[Number(id)].authorId === author).length <= 3);
  }
  for (const at of [5, 11, 17, 23]) assert.ok(Number(pages[0][at]) >= 55);
  assert.notDeepEqual(makeWorkRecommendationPages(scored, now + WORK_DAY_MS)[0], pages[0]);
});
