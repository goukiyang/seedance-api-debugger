export const portable = false;
export const brand = 'Youdooart';

export function showGuide() {
  window.dispatchEvent(new Event('workspace-guide'));
}

export function templateText(item) {
  if (item.prompt) return item.prompt;
  const kind = /视频|广告片|动态海报/.test(item.title) ? '的静态关键帧' : '';
  return `设计一张「${item.title}」${kind}。${item.desc || '请突出主体，安排清晰的视觉层次，预留标题位置'}。\n主题与要求：`;
}

export function matchesScene(title, scene) {
  const patterns = { 营销素材: /广告|淘宝|Amazon|海报|卖点|商品|Banner|详情页/i, 品牌视觉: /品牌|Logo|VI|包装|标志/i, 社媒内容: /社媒|封面|写真|贺卡|UGC|视频|邀请函|生日/i, 产品设计: /产品|商品|包装|App|移动端|规格/i, 创意风格: /风格|创意|写真|动态|模特|视觉方向|海报|专辑/ };
  return !patterns[scene] || patterns[scene].test(title);
}
