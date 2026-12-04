import { SEEDANCE_2_5_MODEL_ID } from './seedance-models';

export const SEEDANCE_EXTENSION_RATIO = 'adaptive';

export function isSeedanceVideoExtensionEnabled() {
  return process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED === 'true';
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
