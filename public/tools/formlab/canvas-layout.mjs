const stageGap = 104;
const cardGap = 56;
const viewOrder = ['front', 'left', 'right', 'side', 'back', 'top'];
const nodeStages = { prompt: 0, generate: 1, sheet: 2, edit: 3, split: 5, model: 5, mesh: 6, assemble: 7 };

function stage(entry) {
  const { item, asset } = entry;
  if (!asset) return nodeStages[item.type] ?? 0;
  if (asset.generatedPiece || asset.partId) return 6;
  if (asset.flowSheet) return 2;
  return viewOrder.includes(asset.role) ? 4 : 0;
}

function stackOrder(entry) {
  if (entry.item.type === 'prompt' || entry.item.type === 'model') return viewOrder.length + 1;
  if (entry.asset?.role === 'line') return 1;
  const index = viewOrder.indexOf(entry.asset?.role);
  return index < 0 ? 0 : index;
}

function stackHeight(items) {
  return items.reduce((height, item) => height + item.h + cardGap, -cardGap);
}

function levels(items, edges) {
  const links = new Map(items.map((item) => [item.id, { incoming: 0, next: [], level: stage(item) }]));
  for (const { from, to } of edges) {
    const source = links.get(from), target = links.get(to);
    if (!source || !target) continue;
    source.next.push(target);
    target.incoming++;
  }
  const queue = [...links.values()].filter((link) => !link.incoming && link.next.length);
  for (let i = 0; i < queue.length; i++) {
    const link = queue[i];
    for (const target of link.next) {
      target.level = Math.max(target.level, link.level + 1);
      if (--target.incoming === 0) queue.push(target);
    }
  }
  return links;
}

function horizontalRow(items, x) {
  const positions = [];
  for (const item of [...items].sort((a, b) => a.x - b.x || a.y - b.y)) {
    positions.push({ ...item, x, y: 0 });
    x += item.w + cardGap;
  }
  return positions;
}

function stack(items, x, y, placed) {
  for (const item of items) {
    placed.set(item.id, { ...item, x, y });
    y += item.h + cardGap;
  }
  return y;
}

function alignedOutputs(column, sourceById, placed, x) {
  const branches = new Map();
  const loose = [];
  for (const item of column) {
    const source = placed.get(sourceById.get(item.id));
    if (!source) {
      loose.push(item);
      continue;
    }
    if (!branches.has(source)) branches.set(source, []);
    branches.get(source).push(item);
  }
  if (!branches.size) return false;
  let bottom = -Infinity;
  for (const [source, items] of [...branches].sort(([a], [b]) => a.y - b.y)) {
    const center = source.y + source.h / 2;
    bottom = stack(items, x, Math.max(bottom, center - stackHeight(items) / 2), placed);
  }
  if (loose.length) stack(loose, x, bottom, placed);
  return true;
}

function workflowColumns(items, edges, x) {
  const links = levels(items, edges);
  const columns = new Map();
  const types = new Map(items.map(({ id, item }) => [id, item.type]));
  const sourceById = new Map(
    edges
      .filter(({ from, slot }) => slot === 'source' && ['split', 'model', 'assemble'].includes(types.get(from)))
      .map(({ from, to }) => [to, from]),
  );
  for (const item of items) {
    const level = links.get(item.id).level;
    if (!columns.has(level)) columns.set(level, []);
    columns.get(level).push(item);
  }
  const distinctViews = new Set(items.map((item) => item.asset?.role).filter((role) => viewOrder.includes(role)));
  if (columns.size === 1 && distinctViews.size < 2) return horizontalRow(items, x);

  const placed = new Map();
  for (const [, column] of [...columns].sort(([a], [b]) => a - b)) {
    column.sort((a, b) => stackOrder(a) - stackOrder(b) || a.y - b.y || a.x - b.x);
    if (!alignedOutputs(column, sourceById, placed, x))
      stack(column, x, -stackHeight(column) / 2, placed);
    x += Math.max(...column.map((item) => item.w)) + stageGap;
  }
  return [...placed.values()];
}

function clearance(positions, obstacles) {
  // A pair with overlapping horizontal bounds rules out a range of vertical offsets.
  // Merge these ranges to find the closest position that keeps the group together.
  const blocked = [];
  for (const item of positions) {
    for (const obstacle of obstacles) {
      if (item.x >= obstacle.x + obstacle.w + cardGap || item.x + item.w + cardGap <= obstacle.x)
        continue;
      const end = obstacle.y + obstacle.h + cardGap - item.y;
      if (end > 0) blocked.push([obstacle.y - item.y - item.h - cardGap, end]);
    }
  }
  let offset = 0;
  for (const [start, end] of blocked.sort(([a], [b]) => a - b)) {
    if (start >= offset) break;
    offset = Math.max(offset, end);
  }
  return offset;
}

export function optimizeLayout(items, { edges, fixed, workflow }) {
  if (!items.length) return [];
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  let x = Math.min(...items.map((item) => item.x));
  const positions = [];
  for (const group of groups.values()) {
    const layout = workflow ? workflowColumns(group, edges, x) : horizontalRow(group, x);
    positions.push(...layout);
    x = Math.max(...layout.map(({ x, w }) => x + w)) + stageGap;
  }
  const top = Math.min(...items.map((item) => item.y)) - Math.min(...positions.map((item) => item.y));
  for (const item of positions) item.y += top;
  const offset = clearance(positions, fixed);
  for (const item of positions) item.y += offset;
  return positions;
}
