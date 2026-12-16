import { redirect } from 'next/navigation';
import { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { externalFallbackPath } from '@/lib/access/external-role';
import { release } from '@/lib/release';

export const dynamic = 'force-dynamic';
const pages = ['home', 'projects', 'canvas', 'skills', 'profile', 'asset-library', 'schedules', 'arti'];

export async function GET(request: NextRequest, { params }: { params: { page?: string[] } }) {
  const page = params.page?.join('/') || 'home';
  if (!pages.includes(page)) return new Response(null, { status: 404 });
  const user = await getSession();
  if (!user) redirect('/login?next=' + encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search));
  if (!canUseCompanyTemplates(user)) redirect(externalFallbackPath());
  return new Response(`<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Youdooart · SD2 v${release.version}</title>
    <link rel="icon" href="/youdooart/icon.png">
    <link rel="stylesheet" href="/youdooart/workspace.css?v=${release.version}">
    <script defer src="/youdooart/workspace.js?v=${release.version}"></script>
    </head><body data-page="${page}" data-owner="${encodeURIComponent(user.id)}"><div id="workspace"></div></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Frame-Options': 'SAMEORIGIN' } });
}
