import { storageKey } from './base';

export const IMAGE_MODES = {};
export const MODE_ORDER = [];
export const presets = {};
const preferences = { fast: ['快速', 'low'], balanced: ['均衡', 'medium'], expert: ['专家', 'high'] };

export function loadModels(models) {
  MODE_ORDER.length = 0;
  for (const key of Object.keys(IMAGE_MODES)) delete IMAGE_MODES[key];
  for (const tier of Object.keys(presets)) delete presets[tier];
  for (const item of models) {
    for (const { quality, resolutions, max_reference_images } of item.quality_options) {
      const key = item.id + ':' + quality;
      MODE_ORDER.push(key);
      IMAGE_MODES[key] = {
        key, model: item.id, label: item.label, quality, resolutions,
        ratios: ['auto', ...item.aspect_ratios], maxReferences: max_reference_images,
        defaultQuality: item.default_quality === quality,
      };
    }
  }
  for (const [tier, [label, quality]] of Object.entries(preferences)) {
    const options = Object.values(IMAGE_MODES).filter(item => item.quality === quality);
    const choice = tier === 'expert' ? options.at(-1) : options[0];
    if (choice) presets[tier] = { label, key: choice.key };
  }
}

export function currentMode() {
  const saved = sessionStorage.getItem(storageKey('lovart_mode'));
  return IMAGE_MODES[saved]?.key || presets[saved]?.key || presets.balanced?.key
    || MODE_ORDER.find(key => IMAGE_MODES[key].defaultQuality) || MODE_ORDER[0];
}

export function modeInfo(key) {
  const mode = IMAGE_MODES[key];
  if (!mode) return { label: '暂无可用模型', model: '', maxReferences: 0 };
  const resolution = sessionStorage.getItem(storageKey('resolution'));
  const ratio = sessionStorage.getItem(storageKey('ratio'));
  return {
    ...mode,
    resolution: mode.resolutions.includes(resolution) ? resolution : mode.resolutions[0],
    ratio: mode.ratios.includes(ratio) ? ratio : '1:1',
  };
}

export function referenceIssue(mode, count) {
  const { maxReferences } = modeInfo(mode);
  if (count > maxReferences) return maxReferences ? `当前规格最多支持 ${maxReferences} 张参考图` : '当前规格仅支持文生图，请更换模型或移除参考图';
  if (count > 2 && sessionStorage.getItem(storageKey('plan')) === '1') return 'AI 追问和策划最多支持 2 张参考图，请关闭策划或减少参考图';
  return '';
}
