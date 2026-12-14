import { GeneratePageClient } from '@/components/generate/GeneratePageClient';
import { readTaskReuseWorkspaceTabId, TASK_REUSE_WORKSPACE_PARAM } from '@/lib/navigation/task-reuse-intent';

export default function IpGenerateRoute({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  return <GeneratePageClient surface="ip" reuseWorkspaceTabId={readTaskReuseWorkspaceTabId(searchParams[TASK_REUSE_WORKSPACE_PARAM])} />;
}
