import { storageKey } from './base';

export const IMAGE_MODES = {};
export const MODE_ORDER = [];
export const presets = {};
const preferences = { fast: ['快速', 'low'], balanced: ['均衡', 'medium'], expert: ['专家', 'high'] };

export function loadModels(models) {
  for (const item of models) {
    for (const quality of item.qualities) {
      const key = item.id + ':' + quality;
      MODE_ORDER.push(key);
      IMAGE_MODES[key] = {
        key, model: item.id, label: item.label, quality, resolution: item.resolutions[0],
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

export const modeInfo = key => IMAGE_MODES[key] || { label: '暂无可用模型', model: '' };
