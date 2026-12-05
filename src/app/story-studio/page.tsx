import { redirect } from 'next/navigation';
import { getSession, type SessionUser } from '@/lib/auth/session';
import { externalFallbackPath, isExternalUser } from '@/lib/access/external-role';
import StoryStudio from './story-studio';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { getMuskApiSettings } from '@/lib/integrations/musk';
import { readCanvasDocument } from '@/lib/canvas-documents';
import { prisma } from '@/lib/prisma';
import { USER_VISIBLE_TASK_RETENTION_STATUSES } from '@/lib/tasks/retention';
import { videoDeliveryStageForTask, videoPlayableAvailableForTask } from '@/lib/video/delivery-status';
import { storyVideoRunForNode, videoReceptionStatus, type StoryVideoRun } from './story-video-result';

export const dynamic = 'force-dynamic';

async function readStoryVideoResults(user: SessionUser, documentId: string, nodeId: string) {
  if (!documentId || !nodeId) return null;
  const document = await readCanvasDocument(user, documentId);
  if (document.status !== 'active' || !document.project_id) return null;
  const graph = JSON.parse(document.document_json) as { canvas?: { nodes?: Array<{
    id: string; type: string; data?: Record<string, unknown> & {
      storyWorkflow?: { shots?: Array<{ id: string }> };
      storyPreparation?: { videoRuns?: Record<string, StoryVideoRun> };
      storyMediaNodes?: Record<string, string>;
    };
  }> } };
  const source = graph.canvas?.nodes?.find(node => node.id === nodeId && ['text', 'script'].includes(node.type));
  const runs = source?.data?.storyPreparation?.videoRuns;
  const shots = source?.data?.storyWorkflow?.shots || [];
  const taskIds = shots.slice(0, 30).flatMap(shot => {
    const video = graph.canvas?.nodes?.find(node => node.id === source?.data?.storyMediaNodes?.[shot.id] && node.type === 'video');
    return runs?.[shot.id]?.taskId || storyVideoRunForNode(video?.data)?.taskId || [];
  });
  if (!taskIds.length) return null;

  const tasks = await prisma.videoTask.findMany({
    where: {
      id: { in: taskIds }, project_id: document.project_id,
      retention_status: { in: [...USER_VISIBLE_TASK_RETENTION_STATUSES] },
      OR: [{ source_type: { not: 'customer_api' } }, { user_id: user.id }],
    },
    select: {
      id: true, source_type: true, local_status: true, provider_task_id: true, error_code: true,
      public_video_url: true, local_video_path: true, result_video_url: true, delivery_status: true,
      user_id: true, actual_cost: true, frozen_cost: true,
    },
  });
  return { revision: document.revision, results: Object.fromEntries(tasks.map(task => [task.id, {
    status: videoReceptionStatus(task),
    previewAvailable: videoPlayableAvailableForTask(task),
    stableDownloadReady: videoDeliveryStageForTask(task).stableDownloadReady,
    ...(task.user_id === user.id ? { actualCost: task.actual_cost, frozenCost: task.frozen_cost } : {}),
  }])) };
}

export default async function StoryStudioPage({ searchParams = {} }: {
  searchParams?: { document_id?: string; node_id?: string };
}) {
  const valid = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value) ? value : '';
  const documentId = valid(searchParams.document_id);
  const nodeId = valid(searchParams.node_id);
  const user = await getSession();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/story-studio?${new URLSearchParams({ document_id: documentId, node_id: nodeId })}`)}`);
  if (isExternalUser(user)) redirect(externalFallbackPath());
  const [settings, initialVideoResults] = await Promise.all([
    getMuskApiSettings(), readStoryVideoResults(user, documentId, nodeId).catch(() => null),
  ]);
  return <StoryStudio userId={user.id} documentId={documentId} nodeId={nodeId} imageAllowed={canUseCompanyTemplates(user)}
    defaultTextModel={settings.default_model} initialVideoResults={initialVideoResults} />;
}
