import { SEEDANCE_2_5_MODEL_ID } from './seedance-models';
import { PROVIDER_REFERENCE_MEDIA_ISSUANCE_ENABLED } from './reference-video-delivery-build-mode';

export const DEFAULT_SEEDANCE_GATEWAY = 'https://etc.seedance-api.net/server/api';
export const SEEDANCE_EXTENSION_RATIO = 'adaptive';

export function isSeedanceVideoExtensionEnabled() {
  const setting = process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED;
  const gateway = process.env.SEEDANCE_BASE_URL || DEFAULT_SEEDANCE_GATEWAY;
  return PROVIDER_REFERENCE_MEDIA_ISSUANCE_ENABLED && setting !== 'false'
    && (gateway === DEFAULT_SEEDANCE_GATEWAY || process.env.NODE_ENV !== 'production' && setting === 'true');
}

export function seedanceExtensionRequestIssue(body: Record<string, unknown>, referenceVideoCount: number) {
  if (body.omni_reference_task_type !== 'extend') return null;
  if (body.entry !== 'ordinary' || body.creation_contract_version !== 2 || body.action && body.action !== 'generate'
    || body.provider !== 'seedance' || body.model !== SEEDANCE_2_5_MODEL_ID
    || body.generation_mode !== 'all_in_one_reference' || body.draft === true
    || body.template_id || body.template_studio_run_id || body.canvas_references || body.canvas_document_id
    || body.multiview_generation || body.multiview_action) {
    return '续写原视频仅支持普通生成页的 Seedance 2.5 全能参考，不能与样片模式混用。';
  }
  if (referenceVideoCount !== 1) return '续写原视频需要且只支持一段参考视频。';
  if (body.ratio !== SEEDANCE_EXTENSION_RATIO) return '续写画幅必须跟随原视频，请重新准备。';
  return null;
}
