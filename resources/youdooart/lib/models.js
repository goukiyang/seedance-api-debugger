// One source of truth for the three quality tiers. Each tier is a real relay
// model, not just a quality knob: 快速 uses image 2.5 flare, 均衡 uses image
// 2.6 flare, and 专家 uses image 2.6 sunburst. server.mjs imports this map so
// the picker, the thinking steps and the request can never drift apart.
export const MODE_ORDER = ['fast', 'balanced', 'expert'];

export const IMAGE_MODES = {
  fast: {
    label: '快速',
    model: 'gpt-image-2.5-flare',
    quality: 'low',
    desc: '简单任务快速出图，适合草稿与批量探索',
    rows: [
      ['模型', 'image 2.5 flare', null],
      ['图片', '标准细节', 1],
      ['速度', '很快', 3],
    ],
  },
  balanced: {
    label: '均衡',
    model: 'gpt-image-2.6-flare',
    quality: 'medium',
    desc: '质量与速度兼顾，适合大多数日常创作',
    rows: [
      ['模型', 'image 2.6 flare', null],
      ['图片', '高细节', 2],
      ['速度', '适中', 2],
    ],
  },
  expert: {
    label: '专家',
    model: 'gpt-image-2.6-sunburst',
    quality: 'high',
    desc: '复杂计划与精细创作，优先保证质量',
    rows: [
      ['模型', 'image 2.6 sunburst', null],
      ['图片', '极致细节', 3],
      ['速度', '较慢', 1],
    ],
  },
};

export const modeInfo = (mode) => IMAGE_MODES[mode] || IMAGE_MODES.expert;

const QUALITY_MODE = { low: 'fast', medium: 'balanced', high: 'expert' };

export function resolveImageModel(mode, quality) {
  const tier = MODE_ORDER.includes(mode) ? mode : QUALITY_MODE[quality];
  return IMAGE_MODES[tier].model;
}
