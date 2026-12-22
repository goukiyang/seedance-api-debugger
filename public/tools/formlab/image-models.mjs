export const imageProviders = { site: '站内生图', gemini: 'Google Gemini', openai: 'OpenAI', ark: '火山方舟' };
export const imageModelGroups = [{ id: 'site', name: '站内模型', service: '当前账号可用目录', models: [] }];
const models = new Map();
export function setSiteImageModels(items) {
  const entries = items.map(item => ({ ...item, key: item.id, provider: 'site',
    detail: item.quality_options.map(option => option.quality).join(' / ') }));
  models.clear();
  for (const item of entries) models.set(item.key, item);
  imageModelGroups[0].models = entries;
}
// Old provider aliases stay in the document until the user explicitly selects a current model.
export function imageModel(key) { return models.get(key); }
export const maxImageReferences = 6;
export const imageRatios = ['1:1', '4:3', '3:4', '16:9', '9:16'];
export const imageCounts = [1, 2, 3, 4];
export const imageSizeLabels = { '1K': '标准 1K', '2K': '高清 2K', '4K': '超清 4K' };
export function imageSizes(model, ratio, quality = model?.default_quality) {
  return model?.quality_options.find(option => option.quality === quality)?.resolutions || [];
}
export function imageOptions(value, model) {
  return { count: value?.count ?? 1, ratio: value?.ratio ?? '16:9', size: value?.size ?? '1K',
    quality: value?.quality ?? model?.default_quality ?? 'auto' };
}
export function imageOptionIssue(model, value, count) {
  if (!model) return '请选择站内当前可用模型；原型号和输入已保留';
  const option = model.quality_options.find(item => item.quality === value.quality);
  if (!option) return '原画质当前不可用，请明确选择画质';
  if (!option.resolutions.includes(value.size)) return '原分辨率当前不可用，请明确选择分辨率';
  if (value.ratio !== 'auto' && !model.aspect_ratios.includes(value.ratio)) return '原比例当前不可用，请明确选择比例';
  if (!imageCounts.includes(value.count)) return '请选择生成 1 到 4 张';
  if (!count || count > maxImageReferences) return '请连接 1 到 ' + maxImageReferences + ' 张参考图';
  if (count > option.max_reference_images) return option.max_reference_images
    ? '当前规格最多支持 ' + option.max_reference_images + ' 张参考图' : '当前规格仅支持文生图，请明确选择可用的图生图规格';
  return '';
}
// The bundled legacy adapter still imports this helper; its site generation route is closed.
export function imagePixelSize(size, ratio) {
  return {
    '1K': ['1024x1024', '1280x960', '960x1280', '1536x864', '864x1536'],
    '2K': ['2048x2048', '2048x1536', '1536x2048', '2048x1152', '1152x2048'],
    '4K': ['', '', '', '3840x2160', '2160x3840'],
  }[size][imageRatios.indexOf(ratio)];
}
