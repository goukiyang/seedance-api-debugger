export type StoryVideoRun = {
  requestId: string;
  status: string;
  taskId?: string;
  provider: string;
  previewAvailable?: boolean;
  stableDownloadReady?: boolean;
};

export type StoryVideoResult = Pick<StoryVideoRun, 'status' | 'previewAvailable' | 'stableDownloadReady'>;

export function videoReceptionStatus(task: Record<string, unknown>): string {
  const status = String(task.local_status || 'unconfirmed');
  // A local failure or refund does not establish upstream rejection of an unknown submission.
  if (task.submission_unconfirmed || task.error_code === 'IP_SUBMISSION_UNCONFIRMED'
    || (['queued', 'submitted', 'running', 'processing', 'pending', 'failed'].includes(status) && !task.provider_task_id)) return 'unconfirmed';
  return status;
}

export function storyVideoForDisplay(run: StoryVideoRun | undefined, results: Record<string, StoryVideoResult>) {
  if (!run?.taskId) return run;
  const result = results[run.taskId];
  return result ? { ...run, ...result } : run;
}
