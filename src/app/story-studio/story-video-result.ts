export type StoryVideoRun = {
  requestId: string;
  status: string;
  taskId?: string;
  provider: string;
  previewAvailable?: boolean;
  stableDownloadReady?: boolean;
  actualCost?: number | null;
  frozenCost?: number | null;
};

export type StoryVideoResult = Pick<StoryVideoRun, 'status' | 'previewAvailable' | 'stableDownloadReady' | 'actualCost' | 'frozenCost'>;

export function videoReceptionStatus(task: Record<string, unknown>): string {
  const status = String(task.local_status || 'unconfirmed');
  // A local failure or refund does not establish upstream rejection of an unknown submission.
  if (status === 'submission_unknown' || task.submission_unconfirmed || task.error_code === 'IP_SUBMISSION_UNCONFIRMED'
    || (['queued', 'submitted', 'running', 'processing', 'pending', 'failed'].includes(status) && !task.provider_task_id)) return 'unconfirmed';
  return status;
}

export function storyVideoForDisplay(run: StoryVideoRun | undefined, results: Record<string, StoryVideoResult>) {
  if (!run?.taskId) return run;
  const result = results[run.taskId];
  return result ? { ...run, ...result } : run;
}

export function storyVideoRunForNode(data: Record<string, unknown> | undefined, saved?: StoryVideoRun): StoryVideoRun | undefined {
  if (!data) return saved;
  const submission = data.videoSubmission as {
    requestId?: string; taskId?: string; state?: string; generationPayload?: { settings?: { provider?: string } };
  } | undefined;
  if (!submission?.requestId && saved) return saved;
  const sameRequest = submission?.requestId === saved?.requestId;
  const taskId = submission?.requestId
    ? submission.taskId || (sameRequest ? saved?.taskId : undefined)
    : typeof data.taskId === 'string' ? data.taskId : undefined;
  if (saved && sameRequest && saved.taskId === taskId && submission?.state !== 'unconfirmed') return saved;
  if (!taskId && !submission?.requestId) return undefined;
  const settings = data.videoSettings as { provider?: string } | undefined;
  const history = Array.isArray(data.videoHistory) ? data.videoHistory.find(item => item.taskId === taskId) : undefined;
  const result = taskId && data.taskId === taskId
    ? { status: data.generationStatus, previewAvailable: data.previewAvailable, stableDownloadReady: data.stableDownloadReady }
    : history;
  return {
    taskId, requestId: submission?.requestId || taskId!,
    status: String(submission?.state === 'unconfirmed' ? 'unconfirmed' : result?.status || submission?.state || 'unconfirmed'),
    provider: submission?.generationPayload?.settings?.provider || settings?.provider || 'seedance',
    ...(result ? { previewAvailable: result.previewAvailable === true, stableDownloadReady: result.stableDownloadReady === true } : {}),
  };
}
