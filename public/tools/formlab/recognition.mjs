import { raster, localRegions } from './image-tools.mjs';
export async function semanticCandidates(p, a, ask, path = null) {
  const c = await raster(a, { limit: 1050 });
  const points =
    path &&
    Array.from({ length: Math.min(64, path.length) }, (_, i) => {
      const point = path[Math.round((i * (path.length - 1)) / (Math.min(64, path.length) - 1))];
      return point.map((n) => Math.round(n * 1000));
    });
  const response = await ask({
    image: c.toDataURL(),
    ...(points ? { lasso: points } : {}),
    parts: p.parts
      .filter((v) => v.group === a.group)
      .map((v) => ({
        id: v.semantic || v.id,
        name: v.name,
        position: v.position || '',
        description: v.description || '',
      })),
  });
  return response.parts.map((q) => ({
    semantic: q.id,
    name: q.name,
    position: q.position,
    description: q.description,
    mask: {
      polygons: q.polygons.map((poly) => poly.map(([x, y]) => [x / 1000, y / 1000])),
      width: c.width,
      height: c.height,
    },
  }));
}
export async function recognizeImage(p, a, method, ask) {
  const shapes =
    method === 'gemini'
      ? await semanticCandidates(p, a, ask)
      : (await localRegions(a)).map((mask, i) => ({
          semantic: 'region-' + a.id + '-' + i,
          name: a.name + ' · 区域 ' + (i + 1),
          mask,
        }));
  a.proposals = shapes;
  return shapes.length;
}
