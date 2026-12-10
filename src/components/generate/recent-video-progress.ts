import { isVideoSubmissionUnconfirmed, videoPendingStatusLabel } from './video-submission-state';

export const recentVideoSteps = ['提交', '生成', '保存原片', '可取件'] as const;

export type RecentVideoProgressTask = {
  local_status: string;
  provider_task_id?: string | null;
  error_code?: string | null;
  delivery_status?: string | null;
  delivery_stage?: { key?: string | null } | null;
  delivery_retryable?: boolean;
  stable_download_ready?: boolean | null;
  play_url?: string | null;
  download_url?: string | null;
};

export type RecentVideoProgressStage = {
  step: number;
  label: string;
  activity: 'busy' | 'waiting' | 'failed' | 'ready';
};

export function recentVideoStage(task: RecentVideoProgressTask): RecentVideoProgressStage {
  const status = task.local_status;
  if (isVideoSubmissionUnconfirmed(task)) return { step: 0, label: '提交结果待确认', activity: 'waiting' };
  if (status === 'failed' || status === 'cancelled') {
    return { step: task.provider_task_id ? 1 : 0, label: status === 'failed' ? '生成失败' : '已取消', activity: 'failed' };
  }
  if (status === 'succeeded') {
    if (task.stable_download_ready && task.download_url) return { step: 3, label: '视频已就绪', activity: 'ready' };
    if (task.delivery_stage?.key === 'failed') return { step: 2, label: '原片暂不可取', activity: 'failed' };
    if (task.delivery_status === 'running') return { step: 2, label: '正在保存原片', activity: 'busy' };
    if (task.delivery_status === 'pending') return { step: 2, label: '转存排队', activity: 'busy' };
    if (task.delivery_stage?.key === 'preparing') return { step: 2, label: '准备原片', activity: 'busy' };
    return { step: 2, label: '原片暂未就绪', activity: 'waiting' };
  }
  const pending = videoPendingStatusLabel(status);
  if (pending) return { step: 0, label: pending, activity: 'busy' };
  if (status === 'running') return { step: 1, label: '正在生成', activity: 'busy' };
  if (task.provider_task_id || status === 'queued') return { step: 1, label: '生成排队', activity: 'busy' };
  return { step: 0, label: '等待提交确认', activity: 'busy' };
}

export function keepSubmissionPlaceholder(
  pending: boolean,
  taskId: string | undefined,
  tasks: readonly { id: string }[],
) {
  return pending && (!taskId || !tasks.some(task => task.id === taskId));
}

export function mergeDefinedVideoFields<T extends object>(previous: T, incoming: Partial<T>): T {
  return { ...previous, ...Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined)) };
}

export function recordRecentVideoRead(applied: Map<string, number>, taskId: string, sequence: number) {
  if ((applied.get(taskId) ?? 0) > sequence) return false;
  applied.set(taskId, sequence);
  return true;
}
