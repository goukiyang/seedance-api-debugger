import { GeneratePageClient } from '@/components/generate/GeneratePageClient';
import { externalFallbackPath, isExternalUser } from '@/lib/access/external-role';
import { getSession } from '@/lib/auth/session';
import { readTaskReuseWorkspaceTabId, TASK_REUSE_WORKSPACE_PARAM } from '@/lib/navigation/task-reuse-intent';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function GeneratePage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const user = await getSession();
  if (user && isExternalUser(user)) {
    redirect(externalFallbackPath());
  }

  return <GeneratePageClient reuseWorkspaceTabId={readTaskReuseWorkspaceTabId(searchParams[TASK_REUSE_WORKSPACE_PARAM])} />;
}
