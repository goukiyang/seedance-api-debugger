import { notFound, redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { canAccessAiSkills, isAiSkillPlatformEnabled } from '@/lib/ai-skills/access.server';
import SkillWorkspace from './workspace';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'AI Skill · Seedance 2.0' };

type Query = { view?: string; id?: string };

export default async function AiSkillsPage({ searchParams }: { searchParams?: Query }) {
  if (!isAiSkillPlatformEnabled()) notFound();
  const user = await getSession();
  const rawId = searchParams?.id;
  const id = typeof rawId === 'string' && /^[a-z0-9-]{1,80}$/i.test(rawId) ? rawId : '';
  const rawView = searchParams?.view;
  const view = rawView === 'mine' || rawView === 'run' || rawView === 'runs' || rawView === 'edit'
    || rawView === 'trial' || rawView === 'receipt' ? rawView : 'library';
  if (!user) {
    const query = new URLSearchParams({ view });
    if (id) query.set('id', id);
    redirect(`/login?next=${encodeURIComponent(`/tools/ai-skills?${query}`)}`);
  }
  if (!canAccessAiSkills(user)) notFound();
  return <SkillWorkspace key={user.id} accountId={user.id} view={view} id={id} />;
}
