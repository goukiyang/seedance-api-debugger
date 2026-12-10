import marketSnapshot from './benchmark-snapshot.mjs';
import { faceRange, modelLimits, modelOptionIssue } from './model-options.mjs';
export const sources = {
  benchmark: 'https://huggingface.co/datasets/Rapidata/image-to-3d-single-object-human-feedback-benchmark',
  tripo: 'https://developers.tripo3d.ai/en/docs/generation-image-to-model/standard',
  tripoViews: 'https://developers.tripo3d.ai/en/docs/generation-image-to-multiview',
  meshy: 'https://docs.meshy.ai/en/api/v2/multi-image-to-3d',
  meshyViews: 'https://docs.meshy.ai/en/api/v2/image-to-image',
  gemini: 'https://aistudio.google.com/docs/image-understanding#segmentation',
  hi3d: 'https://fal.ai/models/hitem3d/hi3d/v3.0/image-to-3d/api',
};
export const names = { tripo: 'Tripo3D', meshy: 'Meshy', hi3d: 'Hi3D · fal', gemini: 'Gemini' };
export const partImageModel = { id: 'gemini-nano-banana-2.1', name: 'Nano Banana 2.1' };
export const limits = modelLimits;
export const roles = {
  concept: '原画',
  line: '黑白线稿',
  front: '正视图',
  right: '右视图',
  side: '侧视图',
  back: '背视图',
  left: '左视图',
  top: '俯视图',
  unknown: '待定视角',
};
export const orientations = ['front', 'right', 'back', 'left', 'side', 'top', 'unknown'];
export const palette = [
  '#b59cff',
  '#64c8b9',
  '#ffa66a',
  '#7ca9ff',
  '#f0c962',
  '#e48eac',
  '#7ed0de',
  '#a9cc82',
];
export const baseline = {
  checked: '2026-12-04',
  live: false,
  rows: marketSnapshot,
};
export function readRanking(markdown) {
  const rows = [];
  for (const line of markdown.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const cells = line
      .trim()
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 4) continue;
    const scores = cells.slice(1, 4).map((cell) => cell.match(/^(\d+(?:\.\d+)?)\s*\(#\d+\)/)?.[1]);
    if (scores.every(Boolean))
      rows.push({
        name: cells[0]
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .replace(/\*/g, '')
          .trim(),
        overall: +scores[0],
        geometry: +scores[1],
        appearance: +scores[2],
      });
  }
  return rows;
}
export function chooseRoute(kind, plan, available, market = baseline, forced = 'auto') {
  const candidates = (kind === 'views' ? ['tripo'] : ['tripo', 'hi3d'])
    .map((provider) => {
      const reasons = [];
      let score = 0;
      let model = { tripo: 'H3.1', meshy: 'Meshy 7.1', hi3d: 'Hi3D v3.0' }[provider];
      const modelName = {
        tripo: /tripo\s+h\s?3\.1\b/i,
        meshy: /meshy\s+v?7\.1\b/i,
        hi3d: /hi3d\s+v?3\.0\b/i,
      };
      const row = market.rows.find((r) => modelName[provider].test(r.name));
      if (kind === 'views') {
        model = provider === 'tripo' ? 'Image to Multiview' : 'Nano Banana 2.1';
        score = provider === 'tripo' ? 90 : 80;
        reasons.push(
          provider === 'tripo' ? '直接返回具名的正、右、背视图' : '多视图图像编辑，支持保留黑白线稿',
        );
        if (provider === 'meshy' && plan.line) {
          score += 18;
          reasons.push('可用编辑指令限定线稿风格');
        }
      } else {
        const smart =
          provider === 'meshy' && (plan.mode === 'low' || (!plan.mode && plan.priority === 'lowpoly')) &&
          plan.count === 1 && plan.faces <= 30000 && plan.topology !== 'quad' && plan.geometryQuality !== 'detailed';
        if (smart) {
          model = 'Meshy T2.5';
          score += 140;
          reasons.push('单图可用原生低面数拓扑');
        }
        if (row && !smart) {
          const value = plan.texture ? row.geometry * 0.7 + row.appearance * 0.3 : row.geometry;
          score += (value - 1100) * 0.3;
          reasons.push(
            'Rapidata 单图几何 Elo ' + row.geometry + (plan.texture ? '，外观 ' + row.appearance : ''),
          );
        }
        if (provider === 'tripo') {
          if (plan.count > 1) {
            score += 22;
            reasons.push('按朝向约束多图重建');
          }
          if (plan.priority === 'detail') {
            score += 5;
            reasons.push('支持精细几何生成');
          }
          if (!plan.texture) {
            score += 12;
            reasons.push('可独立控制几何阶段 UV');
          }
        } else if (plan.texture) {
          score += 4;
          reasons.push('支持 PBR 材质贴图');
        }
      }
      let unsupported = false;
      if (kind === 'model') {
        const [min, max] = faceRange(provider, plan);
        if (plan.faces < min || plan.faces > max) {
          unsupported = true;
          reasons.push('面数超出该模型范围');
        }
        if (provider === 'tripo' && plan.count > 1 && (!plan.hasFront || plan.otherAngles)) {
          unsupported = true;
          reasons.push('多图需要正视图与具名侧／背视角');
        }
        if (provider === 'hi3d' && (plan.count !== 1 || (plan.uv && !plan.texture))) {
          unsupported = true;
          reasons.push('Hi3D 当前接入单图高面数任务，纯几何独立展开 UV 交给其他服务');
        }
        const issue = modelOptionIssue(provider, plan);
        if (issue) {
          unsupported = true;
          reasons.push(issue);
        }
      }
      return { provider, model, score, reasons, connected: !!available[provider], supported: !unsupported };
    })
    .sort((a, b) => b.score - a.score);
  const eligible = candidates.filter((c) => c.supported && (forced === 'auto' || c.provider === forced));
  return { choice: eligible.find((c) => c.connected) ?? eligible[0] ?? null, candidates };
}
