import { orientations, roles } from './routing.mjs';
import { editHeight } from './image-edit.mjs';
import { maxImageReferences } from './image-models.mjs';

export const nodeTypes = {
  prompt: { title: '提示词', icon: 'pencil', width: 214, height: 150, output: 'text' },
  generate: {
    title: '图片生成',
    icon: 'wand',
    width: 264,
    height: 278,
    inputs: { image: maxImageReferences, text: 1 },
    output: 'image',
  },
  sheet: { title: '三视图参考', icon: 'views', width: 198, height: 124, output: 'image' },
  edit: {
    title: '图像编辑',
    icon: 'crop',
    width: 242,
    height: editHeight({}),
    inputs: { image: 1 },
    output: 'image',
  },
  split: { title: '图片拆件', icon: 'cut', width: 234, height: 203, inputs: { image: 4 }, output: 'image' },
  model: { title: '3D 生成', icon: 'cube', width: 292, height: 700, inputs: { image: 4 }, output: 'model' },
  assemble: { title: '对齐与组装', icon: 'stack', width: 264, height: 210, inputs: { model: 32 }, output: 'model' },
  asset: { title: '图片', output: 'image' },
  mesh: { title: '模型结果', icon: 'cube', width: 180, height: 128, output: 'model' },
};
export const editableTypes = ['prompt', 'generate', 'edit', 'split', 'model', 'assemble'];
export const canvasSelectionTypes = [...editableTypes, 'mesh'];
const defaultText =
  '生成同一角色的正视、侧视和背视图，从左到右并排。保持服装、材质、色彩与身形一致，使用统一比例和素色背景。';
export const assetKey = (id) => 'asset:' + id;
const meshKey = (id) => 'mesh:' + id;
function outputPosition(g, producer, images) {
  const x = producer.x + (nodeTypes[producer.type].width || producer.size) + 64;
  let y = producer.y;
  const obstacles = g.nodes
    .filter((n) => n.group === producer.group)
    .map((n) => {
      const a = n.type === 'asset' && images.get(n.ref);
      const w = a ? n.size * Math.min(1, a.w / a.h) : nodeTypes[n.type].width || 180;
      const h = a
        ? n.size * Math.min(1, a.h / a.w)
        : n.type === 'edit'
          ? editHeight(n)
          : nodeTypes[n.type].height || 180;
      return { x: n.x, y: n.y, w, h };
    })
    .filter((b) => x < b.x + b.w + 22 && x + 195 > b.x - 22)
    .sort((a, b) => a.y - b.y);
  for (const b of obstacles) if (y < b.y + b.h + 36 && y + 180 > b.y - 36) y = b.y + b.h + 42;
  return { x, y };
}
const preset = {
  prompt: [0, 340],
  generate: [283, 199],
  sheet: [561, 231],
  edit: [824, 201],
  split: [1288, 63],
  model: [1288, 466],
};
const empty = () => ({ version: 1, groups: [], nodes: [], edges: [], origins: [] });
export function addNode(g, type, group, x, y) {
  const n = { id: crypto.randomUUID(), type, group, x, y };
  if (type === 'prompt') n.text = defaultText;
  g.nodes.push(n);
  return n;
}
const addEdge = (g, from, to, slot) => {
  if (from && to && !g.edges.some((e) => e.from === from && e.to === to && e.slot === slot))
    g.edges.push({ from, to, slot });
};
export function edgeIssue(g, from, to, slot) {
  const a = g.nodes.find((n) => n.id === from),
    b = g.nodes.find((n) => n.id === to);
  if (!a || !b || a.group !== b.group) return '请选择同一素材组的节点';
  if (slot === 'source') return '结果的来源由生成操作记录';
  if (!nodeTypes[b.type].inputs?.[slot] || nodeTypes[a.type].output !== slot)
    return '请选择相同类型的输入端口';
  if (slot === 'model' && a.type === 'assemble') return '请选择 3D 生成节点或独立部件结果';
  if (g.edges.some((e) => e.from === from && e.to === to && e.slot === slot)) return '此输入已连接';
  const links = g.edges.filter((e) => e.to === to && e.slot === slot);
  if (links.length >= nodeTypes[b.type].inputs[slot] && nodeTypes[b.type].inputs[slot] > 1)
    return '这个输入已满，请先断开一条连接';
  const seen = new Set([to]),
    todo = [to];
  while (todo.length) {
    const id = todo.pop();
    if (id === from) return '连接会形成循环，请选择其他输入';
    for (const e of g.edges)
      if (e.from === id && !seen.has(e.to)) {
        seen.add(e.to);
        todo.push(e.to);
      }
  }
  return '';
}
export function connect(g, from, to, slot) {
  const reason = edgeIssue(g, from, to, slot);
  if (reason) throw Error(reason);
  const target = g.nodes.find((n) => n.id === to);
  if (nodeTypes[target.type].inputs[slot] === 1)
    g.edges = g.edges.filter((e) => e.to !== to || e.slot !== slot);
  if (target.type === 'edit') delete target.followProducer;
  if (['split', 'model'].includes(target.type)) target.fixedInputs = true;
  addEdge(g, from, to, slot);
}
export function removeNode(g, id) {
  g.nodes = g.nodes.filter((n) => n.id !== id);
  g.edges = g.edges.filter((e) => e.from !== id && e.to !== id);
}
export function syncFlow(p) {
  const g = (p.flow ||= empty());
  const assets = new Map(p.assets.map((a) => [a.id, a])),
    models = new Map(p.models.map((m) => [m.id, m]));
  const groups = new Set([...p.assets, ...p.models].map((a) => a.group));
  for (const n of g.nodes) {
    if (n.type === 'sheet') n.refs = (n.refs || []).filter((id) => assets.get(id)?.group === n.group);
  }
  const keep = g.nodes.filter(
    (n) =>
      (n.type !== 'asset' || assets.has(n.ref)) &&
      (n.type !== 'mesh' || models.has(n.ref)) &&
      (n.type !== 'sheet' || n.refs.length),
  );
  if (keep.length !== g.nodes.length) {
    g.nodes = keep;
    const ids = new Set(keep.map((n) => n.id));
    g.edges = g.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  }
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  for (const group of groups) {
    const initial = !g.groups.includes(group);
    const family = p.assets.filter((a) => a.group === group);
    const views = family.filter(
      (a) => orientations.includes(a.role) && !a.partId && !a.generatedPiece && !a.flowSheet,
    );
    const viewIds = new Set(views.map((a) => a.id));
    if (initial) g.groups.push(group);
    const groupNodes = g.nodes.filter((n) => n.group === group);
    g.origins ||= [];
    let origin = g.origins.find((v) => v.group === group);
    if (!origin) {
      const y = initial
        ? Math.max(
            0,
            ...g.nodes
              .filter((n) => n.group !== group)
              .map((n) => n.y + (n.size || nodeTypes[n.type].height || 200) + 135),
          )
        : 0;
      origin = { group, y };
      g.origins.push(origin);
    }
    const top = origin.y;
    // Older templates reserve less space for the split card and its three input previews.
    const model = groupNodes.find((n) => n.type === 'model' && n.x === 1288 && n.y === top + 317);
    const split = groupNodes.find((n) => n.type === 'split' && n.x === 1288 && n.y === top + 63);
    if (model && split) model.y = top + preset.model[1];
    const defaults = {};
    for (const type of ['prompt', 'generate', 'edit', 'split', 'model']) {
      defaults[type] = groupNodes.find((n) => n.type === type);
      if (initial) {
        const [x, y] = preset[type];
        defaults[type] = addNode(g, type, group, x, y + top);
        nodes.set(defaults[type].id, defaults[type]);
      }
    }
    const source =
      family.find((a) => a.role === 'concept') || family.find((a) => a.role === 'line') || family[0];
    let sheet = groupNodes.find((n) => n.type === 'sheet');
    if (
      initial &&
      p.example === 'cartographer' &&
      ['front', 'right', 'back'].every((role) => family.some((a) => a.id === 'cartographer-' + role))
    ) {
      sheet = addNode(g, 'sheet', group, preset.sheet[0], top + preset.sheet[1]);
      sheet.refs = ['cartographer-front', 'cartographer-right', 'cartographer-back'];
      nodes.set(sheet.id, sheet);
    }
    if (initial) {
      addEdge(g, defaults.prompt.id, defaults.generate.id, 'text');
      if (source) addEdge(g, assetKey(source.id), defaults.generate.id, 'image');
      if (sheet) addEdge(g, defaults.generate.id, sheet.id, 'source');
      addEdge(g, sheet?.id || defaults.generate.id, defaults.edit.id, 'image');
      defaults.edit.followProducer = defaults.generate.id;
      if (!views.length)
        for (const dest of [defaults.split, defaults.model]) addEdge(g, defaults.edit.id, dest.id, 'image');
    }
    if (!origin.assemblyNodeAdded && defaults.model) {
      if (!groupNodes.some((n) => n.type === 'assemble')) {
        const model = defaults.model;
        const lastMesh = groupNodes.filter((n) => n.type === 'mesh')
          .reduce((right, n) => Math.max(right, n.x + nodeTypes.mesh.width), 0);
        const x = Math.max(lastMesh + 72, model.x + nodeTypes.model.width + 308);
        const node = addNode(g, 'assemble', group, x, model.y + 55);
        nodes.set(node.id, node);
        addEdge(g, model.id, node.id, 'model');
      }
      origin.assemblyNodeAdded = true;
    }
    let viewIndex = 0,
      sourceIndex = 0,
      pieceIndex = 0,
      sheetIndex = 0;
    for (const a of family) {
      const piece = a.generatedPiece || a.partId,
        sheetAsset = a.flowSheet,
        view = viewIds.has(a.id);
      const i = piece ? pieceIndex++ : sheetAsset ? sheetIndex++ : view ? viewIndex++ : sourceIndex++;
      const id = assetKey(a.id);
      if (nodes.has(id)) continue;
      let x, y, size;
      if (piece) [x, y, size] = [1578 + Math.floor(i / 3) * 205, 20 + (i % 3) * 180, 148];
      else if (sheetAsset) [x, y, size] = [561, 228 + i * 171 + (sheet ? 154 : 0), 198];
      else if (view) [x, y, size] = [1090 + Math.floor(i / 3) * 143, 4 + (i % 3) * 210, 171];
      else if (!i) [x, y, size] = [10, 25, 257];
      else [x, y, size] = [149 + Math.floor((i - 1) / 2) * 150, 24 + ((i - 1) % 2) * 505, 146];
      const n = { id, ref: a.id, type: 'asset', group, x, y: top + y, size };
      const job = a.jobId && p.jobs.find((j) => j.id === a.jobId);
      const explicit = a.flowProducer || job?.flowProducer;
      const producer = explicit
        ? nodes.get(explicit)?.id
        : piece && a.parent
          ? defaults.split?.id
          : a.parent
            ? assetKey(a.parent)
            : sheet?.refs.includes(a.id)
              ? defaults.edit?.id
              : null;
      if (explicit && nodes.has(explicit) && !initial)
        Object.assign(n, outputPosition(g, nodes.get(explicit), assets));
      g.nodes.push(n);
      nodes.set(id, n);
      if (producer && (nodes.has(producer) || (!explicit && assets.has(a.parent))))
        addEdge(g, producer, id, 'source');
      if (initial && view && i < 4)
        for (const dest of [defaults.split, defaults.model]) addEdge(g, id, dest.id, 'image');
    }
    for (const [i, m] of p.models.filter((m) => m.group === group).entries()) {
      const id = meshKey(m.id);
      if (nodes.has(id)) continue;
      const n = { id, type: 'mesh', ref: m.id, group, x: 1578 + i * 210, y: top + 590 };
      const job = p.jobs.find((j) => j.id === m.jobId);
      const producer = m.flowProducer || job?.flowProducer || defaults.model?.id;
      if (nodes.has(producer)) Object.assign(n, outputPosition(g, nodes.get(producer), assets));
      nodes.set(id, n);
      g.nodes.push(n);
      if (nodes.has(producer)) addEdge(g, producer, id, 'source');
    }
  }
  return g;
}
export function validateFlow(p) {
  const g = p.flow;
  if (g == null) return;
  if (g.version !== 1 || !Array.isArray(g.nodes) || !Array.isArray(g.edges) || !Array.isArray(g.groups))
    throw Error('工程节点数据无效');
  if (
    g.groups.some((k) => typeof k !== 'string') ||
    (g.origins != null &&
      (!Array.isArray(g.origins) ||
        g.origins.some((v) => !v || typeof v.group !== 'string' || !Number.isFinite(v.y))))
  )
    throw Error('工程素材组坐标无效');
  const ids = new Set();
  for (const n of g.nodes) {
    if (
      !n ||
      typeof n.id !== 'string' ||
      !n.id ||
      ids.has(n.id) ||
      !Object.hasOwn(nodeTypes, n.type) ||
      typeof n.group !== 'string' ||
      !Number.isFinite(n.x) ||
      !Number.isFinite(n.y) ||
      (n.type === 'asset' && (n.id !== assetKey(n.ref) || !(Number.isFinite(n.size) && n.size > 0))) ||
      (n.type === 'mesh' && n.id !== meshKey(n.ref)) ||
      (n.type === 'sheet' && !Array.isArray(n.refs)) ||
      (n.type === 'prompt' && typeof n.text !== 'string')
    )
      throw Error('工程包含无效节点');
    ids.add(n.id);
  }
  const edges = g.edges;
  g.edges = [];
  for (const e of edges) {
    if (!e || !ids.has(e.from) || !ids.has(e.to)) continue;
    if (e.slot === 'source') {
      const a = g.nodes.find((n) => n.id === e.from),
        b = g.nodes.find((n) => n.id === e.to);
      if (a.group === b.group && ['asset', 'mesh', 'sheet'].includes(b.type) && a.id !== b.id)
        addEdge(g, e.from, e.to, e.slot);
    } else if (!edgeIssue(g, e.from, e.to, e.slot)) addEdge(g, e.from, e.to, e.slot);
  }
}
export function wiredNodes(g, n, slot) {
  const lookup = new Map(g.nodes.map((v) => [v.id, v]));
  return g.edges
    .filter((e) => e.to === n.id && e.slot === slot)
    .map((e) => lookup.get(e.from))
    .filter(Boolean);
}
export function imageOutputs(p, n) {
  if (n.type === 'asset') return p.assets.filter((a) => a.id === n.ref);
  if (n.type === 'sheet') return n.refs.map((id) => p.assets.find((a) => a.id === id)).filter(Boolean);
  const outputs = p.flow.edges
    .filter((e) => e.from === n.id && e.slot === 'source')
    .map((e) => p.flow.nodes.find((v) => v.id === e.to))
    .filter(Boolean);
  if (n.type === 'generate') {
    const last = outputs.filter((o) => o.type === 'asset' || o.type === 'sheet').at(-1);
    return last ? imageOutputs(p, last) : [];
  }
  if (n.type === 'edit' && Array.isArray(n.editOutputs)) {
    const available = new Set(outputs.filter((v) => v.type === 'asset').map((v) => v.ref));
    const assets = new Map(p.assets.map((a) => [a.id, a]));
    return n.editOutputs.filter((id) => available.has(id) && assets.has(id)).map((id) => assets.get(id));
  }
  return outputs.filter((v) => v.type === 'asset').flatMap((v) => imageOutputs(p, v));
}
export function setEditorOutputs(p, editor, ids, kind) {
  const g = p.flow;
  // The bundled demo starts with three individual view wires. Make that factory branch follow the first edited batch.
  if (!Array.isArray(editor.editOutputs) && p.example === 'cartographer') {
    const siblings = g.nodes.filter((n) => n.group === editor.group);
    const seed = siblings.find((n) => n.type === 'sheet')?.refs;
    if (siblings.find((n) => n.type === 'edit') === editor && seed?.length === 3) {
      const sources = new Set(seed.map(assetKey));
      for (const type of ['split', 'model']) {
        const dest = siblings.find((n) => n.type === type);
        if (!dest || dest.fixedInputs) continue;
        const incoming = g.edges.filter((e) => e.to === dest.id && e.slot === 'image');
        if (
          incoming.length !== sources.size ||
          !incoming.every((e) => sources.has(e.from)) ||
          edgeIssue(g, editor.id, dest.id, 'image')
        )
          continue;
        g.edges = g.edges.filter((e) => e.to !== dest.id || e.slot !== 'image');
        addEdge(g, editor.id, dest.id, 'image');
      }
    }
  }
  editor.editOutputs = ids;
  editor.lastEditKind = kind;
}
export function inputImages(p, n) {
  return [...new Set(wiredNodes(p.flow, n, 'image').flatMap((v) => imageOutputs(p, v)))];
}
export function assemblyInputs(p, n) {
  const sources = wiredNodes(p.flow, n, 'model');
  const generated = new Set(sources.filter((v) => v.type === 'model').map((v) => v.id));
  const direct = new Set(sources.filter((v) => v.type === 'mesh').map((v) => v.ref));
  const fromJob = new Map(p.jobs.map((j) => [j.id, j.flowProducer]));
  const linked = new Set(p.flow.edges.filter((e) => e.slot === 'source' && generated.has(e.from)).map((e) => e.to));
  const incoming = p.models.filter((m) =>
    m.group === n.group && !m.assembly && (direct.has(m.id) || generated.has(fromJob.get(m.jobId)) || linked.has(meshKey(m.id))),
  );
  const usable = incoming.filter((m) => m.format !== 'fbx');
  const chosen = new Map();
  for (const m of usable) {
    if (!m.partId) continue;
    if (direct.has(m.id) || !direct.has(chosen.get(m.partId)?.id)) chosen.set(m.partId, m);
  }
  const baseline = usable.findLast((m) => !m.partId) || p.models.findLast((m) =>
    m.group === n.group && !m.partId && !m.assembly && m.format !== 'fbx');
  return {
    models: [...chosen.values()],
    baseline,
    fbxCount: new Set(incoming.filter((m) => m.partId && m.format === 'fbx' && !chosen.has(m.partId)).map((m) => m.partId)).size,
    references: [...new Set(sources.filter((v) => v.type === 'model').flatMap((v) => inputImages(p, v)))],
  };
}
export function nodeTitle(p, n) {
  if (n.type === 'asset') return p.assets.find((a) => a.id === n.ref)?.name || roles.unknown;
  if (n.type === 'mesh') return p.models.find((m) => m.id === n.ref)?.name || '模型结果';
  if (n.type === 'prompt' && typeof n.templateTitle === 'string' && n.templateTitle)
    return '提示词 · ' + n.templateTitle;
  return nodeTypes[n.type].title;
}
