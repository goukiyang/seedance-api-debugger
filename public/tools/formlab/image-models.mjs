import { partImageModel } from './routing.mjs';

export const imageProviders = { gemini: 'Google Gemini', openai: 'OpenAI', ark: '火山方舟' };

export const imageModelGroups = [
  // sd2: the site server cannot reach Google or OpenAI directly.
  { id: 'gemini', name: '全能生图', service: '站内暂不可用', models: [] },
  { id: 'openai', name: '极像生图', service: '站内暂不可用', models: [] },
  {
    id: 'ark',
    name: '即梦',
    service: '火山方舟 Seedream',
    models: [
      {
        key: 'seedream-pro',
        label: '即梦 5.0 Pro',
        id: 'doubao-seedream-5-0-pro-260628',
        detail: 'Seedream 5.0 Pro · 细节精修',
      },
      {
        key: 'seedream-55',
        label: '即梦 5.5',
        id: 'doubao-seedream-5-5-261028',
        detail: 'Seedream 5.5 · 多参考图',
      },
    ],
  },
  { id: 'sail', name: '小帆船', service: '等待确认可用接口', models: [] },
];

const models = new Map(
  imageModelGroups.flatMap((group) =>
    group.models.map((model) => [model.key, { ...model, provider: group.id }]),
  ),
);
export function imageModel(key = 'seedream-55') {
  return models.get(key) || models.get('seedream-55');
}

export const maxImageReferences = 6;
export const imageRatios = ['1:1', '4:3', '3:4', '16:9', '9:16'];
export const imageCounts = [1, 2, 3, 4];
export const imageSizeLabels = { '1K': '标准 1K', '2K': '高清 2K', '4K': '超清 4K' };

export function imageSizes(model, ratio) {
  return model?.provider === 'gemini' || ['16:9', '9:16'].includes(ratio)
    ? ['1K', '2K', '4K'] : ['1K', '2K'];
}

export function imageOptions(value, model) {
  const ratio = imageRatios.includes(value?.ratio) ? value.ratio : '16:9';
  const sizes = imageSizes(model, ratio);
  return {
    count: imageCounts.includes(value?.count) ? value.count : 1,
    ratio,
    size: sizes.includes(value?.size) ? value.size : value?.size === '4K' ? sizes.at(-1) : '1K',
  };
}

export function imagePixelSize(size, ratio) {
  return {
    '1K': ['1024x1024', '1280x960', '960x1280', '1536x864', '864x1536'],
    '2K': ['2048x2048', '2048x1536', '1536x2048', '2048x1152', '1152x2048'],
    '4K': ['', '', '', '3840x2160', '2160x3840'],
  }[size][imageRatios.indexOf(ratio)];
}
