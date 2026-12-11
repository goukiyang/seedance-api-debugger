export type VideoDeliveryStageTask = {
  source_type?: string | null;
  local_status: string | null;
  public_video_url?: string | null;
  local_video_path?: string | null;
  result_video_url?: string | null;
  result_last_frame_url?: string | null;
  delivery_status?: string | null;
  public_video_storage_provider?: string | null;
};

export type VideoDeliveryStage = {
  key: 'generating' | 'preparing' | 'ready' | 'failed' | 'unavailable';
  label: string;
  stableDownloadReady: boolean;
  previewAvailable: boolean;
};

export type PrivateApiVideoDelivery =
  | { state: 'ready'; playUrl: string; downloadUrl: string }
  | { state: 'preparing' | 'failed' | 'unavailable' };

export function privateApiVideoDeliveryForTask(
  task: Pick<VideoDeliveryStageTask, 'local_status' | 'delivery_status'> & { id: string },
  verifiedOriginal: boolean,
): PrivateApiVideoDelivery {
  if (task.local_status !== 'succeeded') return { state: 'unavailable' };
  if (verifiedOriginal) {
    const id = encodeURIComponent(task.id);
    return { state: 'ready', playUrl: `/api/video/play/${id}`, downloadUrl: `/api/video/download/${id}` };
  }
  if (task.delivery_status === 'pending' || task.delivery_status === 'running') return { state: 'preparing' };
  if (task.delivery_status === 'failed' || task.delivery_status === 'succeeded') return { state: 'failed' };
  return { state: 'unavailable' };
}

export function videoDetailDeliveryPending(task: VideoDeliveryStageTask & {
  private_api_delivery?: PrivateApiVideoDelivery;
  public_video_storage_provider?: string | null;
}) {
  if (task.source_type === 'customer_api') return task.private_api_delivery?.state === 'preparing';
  return task.local_status === 'succeeded' && task.delivery_status !== 'failed' && !task.public_video_url
    && Boolean(task.local_video_path || task.result_video_url) && !task.public_video_storage_provider;
}

export function hasVerifiedLocalVideoDelivery(task: VideoDeliveryStageTask) {
  return task.local_status === 'succeeded' && task.delivery_status === 'succeeded'
    && task.public_video_storage_provider === 'local-original' && Boolean(task.local_video_path);
}

const H3_INTERNAL_OUTPUT_SCHEME = 'h3-internal-output://';

function isInternalOnlyResultUrl(value: string | null | undefined) {
  return Boolean(value?.startsWith(H3_INTERNAL_OUTPUT_SCHEME));
}

function hasPreview(task: VideoDeliveryStageTask) {
  if (task.source_type === 'customer_api') return videoPlayableAvailableForTask(task);
  return Boolean(
    task.public_video_url
    || task.local_video_path
    || (task.result_video_url && !isInternalOnlyResultUrl(task.result_video_url))
    || task.result_last_frame_url
  );
}

export function videoPlayableAvailableForTask(task: VideoDeliveryStageTask) {
  if (task.source_type === 'customer_api') {
    return task.local_status === 'succeeded' && Boolean(task.local_video_path?.startsWith('api-private://videos/'));
  }
  return Boolean(
    task.public_video_url
    || task.local_video_path
    || (task.result_video_url && !isInternalOnlyResultUrl(task.result_video_url))
  );
}

export function videoDeliveryStageForTask(task: VideoDeliveryStageTask, privateDelivery?: PrivateApiVideoDelivery): VideoDeliveryStage {
  const previewAvailable = privateDelivery ? privateDelivery.state === 'ready' : hasPreview(task);
  if (task.local_status === 'submission_unknown') {
    return {
      key: 'unavailable',
      label: '等待提交确认，暂无可下载视频',
      stableDownloadReady: false,
      previewAvailable,
    };
  }

  if (task.local_status !== 'succeeded') {
    return {
      key: 'generating',
      label: '生成中',
      stableDownloadReady: false,
      previewAvailable,
    };
  }

  const apiVideo = task.source_type === 'customer_api';
  const stable = apiVideo ? previewAvailable : Boolean(task.public_video_url) || hasVerifiedLocalVideoDelivery(task);
  if (stable) {
    return {
      key: 'ready',
      label: '稳定下载已就绪',
      stableDownloadReady: true,
      previewAvailable: true,
    };
  }

  if (privateDelivery ? privateDelivery.state === 'failed' : task.delivery_status === 'failed') {
    return {
      key: 'failed',
      label: '稳定下载准备失败，可重试',
      stableDownloadReady: false,
      previewAvailable,
    };
  }

  if (privateDelivery ? privateDelivery.state === 'preparing' : previewAvailable || task.delivery_status === 'pending' || task.delivery_status === 'running') {
    return {
      key: 'preparing',
      label: '已生成，正在准备稳定下载',
      stableDownloadReady: false,
      previewAvailable,
    };
  }

  return {
    key: 'unavailable',
    label: '视频暂未就绪',
    stableDownloadReady: false,
    previewAvailable: false,
  };
}
