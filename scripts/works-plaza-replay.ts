import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { realpathSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';
import type { SessionUser } from '../src/lib/auth/session';
import { WORK_DAY_MS } from '../src/lib/works/recommendation-score';

async function main() {
  const file = realpathSync(process.argv[2]);
  const temporary = realpathSync(os.tmpdir());
  assert.ok(file.startsWith(temporary + path.sep) || file.startsWith('/private/tmp/'), 'Provide a private local temporary copy');
  assert.equal(statSync(file).mode & 0o277, 0, 'Expected a local copy with read-only owner permissions');
  const source = pathToFileURL(file);
  source.searchParams.set('mode', 'ro');
  source.searchParams.set('immutable', '1');
  const db = new PrismaClient({ datasourceUrl: source.href });
  try {
    const { buildWorkRecommendationSnapshot } = await import('../src/lib/works/query');
    const report = await db.$transaction(async tx => {
      const tables = new Set((await tx.$queryRaw<{ name: string }[]>`SELECT name FROM sqlite_master WHERE type='table'`).map(row => row.name));
      // A pre-migration copy has no explicit overrides or widening fences. The shims exist only in SQLite's temporary schema.
      if (!tables.has('WorkVisibility')) await tx.$executeRaw`CREATE TEMP TABLE WorkVisibility
        (work_id TEXT PRIMARY KEY,audience TEXT,audience_changed_at DATETIME,recommendation_excluded BOOLEAN)`;
      if (!tables.has('WorkProjectAudienceFence')) await tx.$executeRaw`CREATE TEMP TABLE WorkProjectAudienceFence
        (project_id TEXT,ceiling INTEGER,created_at DATETIME)`;
      await tx.$executeRaw`PRAGMA query_only=ON`;
      const sample = process.argv[3] === 'member' ? 'member' : 'limited';
      const viewers = await tx.$queryRaw<{ id: string }[]>`WITH ordinary AS (
        SELECT u.id,(SELECT count(*) FROM ProjectMember m WHERE m.user_id=u.id AND m.status='active') AS memberships,
          EXISTS(SELECT 1 FROM Work w WHERE w.author_id=u.id) AS has_work
        FROM User u WHERE u.status='active' AND u.role='user' AND u.account_type='internal'
          AND (u.expires_at IS NULL OR u.expires_at>${new Date()})
          AND u.feishu_tenant_key IS NOT NULL AND COALESCE(u.feishu_user_id,u.feishu_open_id,u.feishu_union_id) IS NOT NULL
      ), sampled AS (
        SELECT id, row_number() OVER (ORDER BY memberships,has_work,id) AS position, count(*) OVER () AS total
        FROM ordinary WHERE ${sample}='limited' OR memberships>0
      ) SELECT id FROM sampled WHERE position=CASE WHEN ${sample}='member' THEN (total+1)/2 ELSE 1 END`;
      const viewer = await tx.user.findUniqueOrThrow({ where: { id: viewers[0].id } });
      const session = { ...viewer, role: 'user', account_type: 'internal', status: 'active' } as SessionUser;
      const now = new Date();
      const pages = await buildWorkRecommendationSnapshot(session, { scope: 'recommended', medium: 'all' }, now, tx);
      const ids = pages.flat().slice(0, 48);
      const rows = ids.length ? await tx.$queryRaw<{ author_id: string; medium: string; completed_at: Date }[]>(Prisma.sql`
        SELECT w.author_id,w.medium,w.completed_at FROM json_each(${JSON.stringify(ids)}) cursor
        JOIN Work w ON w.id=cursor.value ORDER BY cursor.key`) : [];
      const groups = new Map<string, number>();
      const medium = { image: 0, video: 0 }, age = { within1Day: 0, days1To7: 0, days7To30: 0, older: 0 };
      for (const row of rows) {
        groups.set(row.author_id, (groups.get(row.author_id) || 0) + 1);
        if (row.medium === 'image' || row.medium === 'video') medium[row.medium]++;
        const days = (now.getTime() - new Date(row.completed_at).getTime()) / WORK_DAY_MS;
        if (days < 1) age.within1Day++; else if (days < 7) age.days1To7++; else if (days < 30) age.days7To30++; else age.older++;
      }
      const authorHistogram: Record<number, number> = {};
      groups.forEach(count => { authorHistogram[count] = (authorHistogram[count] || 0) + 1; });
      return { sample, eligible: pages.flat().length, first48: rows.length, authors: groups.size, authorHistogram, medium, age,
        pageSizes: pages.slice(0, 3).map(page => page.length) };
    }, { timeout: 30_000 });
    console.log(JSON.stringify(report, null, 2));
  } finally { await db.$disconnect(); }
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
