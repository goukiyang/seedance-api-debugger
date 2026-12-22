import { icon, esc } from './icons.mjs';
import {
  newProject,
  validateProject,
  uid,
  current,
  partsOf,
  family,
  addAsset,
  getSaved,
  putSaved,
  saveWorkspace,
} from './project.mjs';
import { palette, names, roles, orientations, baseline, sources, partImageModel } from './routing.mjs';
import {
  asData,
  asBlob,
  loadImage,
  raster,
  mergePartMasks,
  rectangleCrop,
  cropMask,
} from './image-tools.mjs';
import { planJobs, request, runner, inspectGlb } from './generation.mjs';
import { connectionProviders, openServiceConnections } from './service-connections.mjs';
import { loadServiceCredentials, storeServiceCredential } from './service-credentials.mjs';
import { partImageReference, finishPartImage, alignedPartCanvas } from './part-images.mjs';
import { drawPanels, btn, options } from './panels.mjs';
import { setupBoard } from './board.mjs';
import { flowActions } from './flow-actions.mjs';
import { createSiteImages } from './site-images.mjs';
import { setupModelPreview } from './model-preview.mjs?v=4';
import { configureProcessing, textureTools } from './workbench-processing.mjs?v=3';
import { robotPreview } from './robot-preview.mjs';
import { splitGeneration } from './flow-status.mjs';
import { addNode, assetKey, assemblyInputs, connect, inputImages, nodeTypes, removeNode, setEditorOutputs, syncFlow, wiredNodes } from './workflow.mjs';
import { setupPromptTemplates } from './prompt-templates.mjs';
import { setupRegionEditor } from './region-editor.mjs';
import { zipFiles } from './zip.mjs';
import { pickImageAssets, uploadImageAssets } from './sd2-bridge.mjs?v=3';
import { recognizeImage, semanticCandidates } from './recognition.mjs';
import {
  matchTargets,
  matchReference,
  predictView,
  forgetMatchAsset,
  interruptMatches,
} from './cross-view.mjs';
import {
  toolSizes,
  selectionSource,
  smartLasso,
  combineLasso,
  brushSelection,
  selectionCanvas,
  candidateSelection,
  matchingCandidate,
  loadSelectionMask,
} from './selection.mjs';
const $ = (s) => document.querySelector(s);
let project = newProject(),
  market = baseline,
  envKeys = {}, tuanjieEnabled = false,
  serviceKeys = {},
  target = 'views',
  panel = null,
  drawer = null,
  activity = null,
  resultSource = null,
  selection = null,
  workflowCamera = null,
  modelId = null;
let board,
  modelPreview,
  nodeActions,
  siteImages,
  promptTemplates,
  flowSession = null,
  regionEditor,
  queue,
  toastTimer,
  saveLabel = '保存在此浏览器',
  saveSeq = Promise.resolve(),
  recent = [],
  history = [],
  future = [],
  pendingRole = null,
  busy = false;
let currentDialog = null,
  writing = true,
  releaseEditor;
const matchRequests = new Map();
const preferredSizes = Object.fromEntries(
  Object.entries(toolSizes).map(([key, spec]) => [key, spec.initial]),
);
const available = () =>
  Object.fromEntries(connectionProviders.map((k) => [k, !!(envKeys[k] || serviceKeys[k])]));
function notice(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}
function saveNow(doc = project, focusOnly = false) {
  if (!writing) return Promise.resolve();
  if (!focusOnly) syncFlow(doc);
  saveLabel = '正在保存…';
  const entry = { id: doc.id, name: doc.title, time: Date.now(), ...(doc.example && { example: doc.example }) };
  const snapshot = focusOnly
    ? { active: doc.active, group: doc.group, part: doc.part, stage: doc.stage }
    : structuredClone(doc);
  const currentId = project.id;
  saveSeq = saveSeq
    .catch(() => {})
    .then(async () => {
      const nextRecent = [entry, ...recent.filter((v) => v.id !== entry.id)];
      await saveWorkspace(snapshot, nextRecent, currentId, focusOnly ? entry.id : null);
      recent = nextRecent;
      saveLabel = '已保存到本机';
      const el = $('#save-state');
      if (el) el.textContent = saveLabel;
    })
    .catch((e) => {
      saveLabel = '本机保存失败';
      notice('浏览器存储失败，请使用导出工程备份。');
      throw e;
    });
  return saveSeq;
}
function save() {
  const pending = saveNow();
  pending.catch(() => {});
  return pending;
}
function checkpoint(rememberCamera = false) {
  history.push(
    structuredClone({
      flow: project.flow,
      assets: project.assets,
      parts: project.parts,
      group: project.group,
      active: project.active,
      part: project.part,
      ...(rememberCamera ? { camera: board.camera() } : {}),
    }),
  );
  if (history.length > 24) history.shift();
  future = [];
}
function undo(redo = false) {
  if (selection) return undoSelection(redo);
  if (activity) {
    notice('请等待当前图片处理完成后再撤销或重做');
    return;
  }
  const from = redo ? future : history,
    to = redo ? history : future;
  if (!from.length) {
    notice(redo ? '没有可重做的编辑' : '没有可撤销的编辑');
    return;
  }
  const { camera, ...snapshot } = from.pop();
  to.push(
    structuredClone({
      flow: project.flow,
      assets: project.assets,
      parts: project.parts,
      group: project.group,
      active: project.active,
      part: project.part,
      ...(camera ? { camera: board.camera() } : {}),
    }),
  );
  cancelMatches();
  const previousActive = project.active;
  Object.assign(project, snapshot);
  interruptMatches(project);
  changed();
  if (camera && project.stage !== 'model') board.restoreCamera(camera);
  else if (previousActive !== project.active && current(project) && project.stage !== 'model') board.fit('one');
}
function changed(fit = false) {
  const pending = save();
  render();
  if (fit) board.fit();
  return pending;
}
function closeSides() {
  closePromptTemplates();
  flowSession = null;
  discardSelection();
  panel = null;
  drawer = null;
  workflowCamera = null;
}
function dismiss() {
  const before = workflowCamera;
  closeSides();
  render();
  if (before && project.stage !== 'model') board.restoreCamera(before);
}
function openWorkflow(kind, toggle = true) {
  closePromptTemplates();
  flowSession = null;
  if (toggle && panel === kind && !drawer) return dismiss();
  discardSelection();
  if (!current(project) && kind !== 'split') {
    pendingRole = null;
    chooseImages();
    return;
  }
  if (!panel && project.stage !== 'model') workflowCamera = board.camera();
  project.stage = 'concept';
  drawer = null;
  panel = kind;
  target = kind === 'model' ? 'model' : 'views';
  board.setMulti();
  board.setTool('cursor');
  render();
  requestAnimationFrame(() => board.fit(workflowFit()));
}
function openDrawer(kind) {
  closePromptTemplates();
  flowSession = null;
  discardSelection();
  const before = workflowCamera;
  workflowCamera = null;
  drawer = drawer === kind ? null : kind;
  panel = null;
  render();
  if (before && project.stage !== 'model') board.restoreCamera(before);
}
function closePromptTemplates(restoreFocus = false) {
  if (!promptTemplates?.isOpen()) return;
  promptTemplates.hide();
  const trigger = $('[data-action=prompt-templates]');
  trigger?.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger?.focus({ preventScroll: true });
}
function togglePromptTemplates() {
  if (promptTemplates.isOpen()) return closePromptTemplates(true);
  if (selection || activity) return notice('请先完成正在进行的操作');
  if (panel || drawer) dismiss();
  const selected = board.selectedNodes();
  const target = selected.length === 1 && selected[0].type === 'generate' ? selected[0] : null;
  promptTemplates.show(target && {
    id: target.id,
    replace: wiredNodes(project.flow, target, 'text').length > 0,
  });
  $('[data-action=prompt-templates]')?.setAttribute('aria-expanded', 'true');
}
function insertPromptTemplate(title, text, targetId) {
  if (busy || activity || selection) return notice('请先完成正在进行的操作');
  const p = project;
  if (p.stage === 'model' || p.canvasView === 'images') return;
  const g = syncFlow(p);
  const target = targetId && g.nodes.find((n) => n.id === targetId && n.type === 'generate');
  if (targetId && !target) return notice('所选图片生成节点已移除，请重新打开模板工具');
  const group = target?.group || p.group || g.groups.at(-1) || uid();
  checkpoint(true);
  p.group = group;
  if (current(p)?.group !== group) {
    p.active = null;
    p.part = null;
  }
  if (!g.groups.includes(group)) g.groups.push(group);
  const node = board.addFlowNode('prompt', group, { nextTo: target });
  node.text = text;
  node.templateTitle = title;
  if (target) connect(g, node.id, target.id, 'text');
  closeSides();
  board.setMulti([], [node.id]);
  changed();
  board.fit('outputs', new Set(target ? [node.id, target.id] : [node.id]));
  $('#world [data-flow-id="' + node.id + '"] textarea')?.focus({ preventScroll: true });
}
function insertWorkflowTemplate(id, text) {
  if (busy || activity || selection) return notice('请先完成正在进行的操作');
  const p = project;
  if (p.stage === 'model' || p.canvasView === 'images') return;
  const g = syncFlow(p);
  const group = p.group || g.groups.at(-1) || uid();
  const left = Math.max(0, ...g.nodes.map((node) => node.x + (node.size || nodeTypes[node.type].width || 180) + 112));
  const top = Math.min(0, ...g.nodes.filter((node) => node.group === group).map((node) => node.y));
  const selected = board.selectedAssets().filter((asset) => asset.group === group);
  const reference = selected[0] || p.assets.find((asset) => asset.group === group);
  checkpoint(true);
  p.group = group;
  if (!g.groups.includes(group)) g.groups.push(group);
  let nodes;
  let linked = false;
  if (id === 'workflow-views') {
    const prompt = addNode(g, 'prompt', group, left, top + 92);
    const generate = addNode(g, 'generate', group, left + 310, top);
    const edit = addNode(g, 'edit', group, left + 698, top);
    prompt.text = text;
    prompt.templateTitle = '角色三视图';
    connect(g, prompt.id, generate.id, 'text');
    connect(g, generate.id, edit.id, 'image');
    edit.followProducer = generate.id;
    for (const asset of (selected.length ? selected : [reference].filter(Boolean)).slice(0, nodeTypes.generate.inputs.image)) {
      connect(g, assetKey(asset.id), generate.id, 'image');
      linked = true;
    }
    nodes = [prompt, generate, edit];
  } else {
    const split = addNode(g, 'split', group, left, top);
    const model = addNode(g, 'model', group, left + 354, top);
    const assembly = addNode(g, 'assemble', group, left + 792, top + 54);
    connect(g, model.id, assembly.id, 'model');
    const views = ['front', 'right', 'left', 'back'].map((role) =>
      family(p).find((asset) => asset.role === role && !asset.partId && !asset.flowSheet)).filter(Boolean);
    const inputs = selected.length > 1 ? selected : views.length ? views : [reference].filter(Boolean);
    for (const asset of inputs.slice(0, nodeTypes.model.inputs.image)) {
      connect(g, assetKey(asset.id), split.id, 'image');
      connect(g, assetKey(asset.id), model.id, 'image');
      linked = true;
    }
    nodes = [split, model, assembly];
  }
  closeSides();
  const ids = nodes.map((node) => node.id);
  board.setMulti([], ids);
  changed();
  board.fit('outputs', new Set(ids));
  notice(linked ? '工作流已插入画布' : '工作流已插入，导入并连接参考图后即可使用');
}
const robotLayerKey = 'robot-assembly-hidden-layers';
const projectModels = () => project.models.filter((m) => m.group === project.group);
const previewModels = () => projectModels().filter((m) => m.format !== 'fbx');
const activeModel = (models) => models.find((m) => m.id === modelId) || models.at(-1);
const previewModel = (models) => (modelId === robotPreview.id ? robotPreview : activeModel(models) || robotPreview);

function render({ selectionOnly = false, refreshMasks = false } = {}) {
  const regions = selection?.mode === 'regions';
  $('#app').classList.toggle('region-editing', regions);
  if (regions) {
    regionEditor.update(selection, partsOf(project));
    return;
  }
  regionEditor?.hide();
  const p = project;
  drawPanels(p, {
    available: available(),
    panel,
    drawer,
    saveLabel,
    activity,
    resultSource,
    selection,
  });
  $('#app').classList.toggle('previewing-model',p.stage==='model');
  $('#board').hidden = p.stage === 'model';
  $('#model-area').hidden = p.stage !== 'model';
  if (p.stage === 'model') {
    $('#context-tools').hidden = true;
    const models = projectModels();
    const model = previewModel(models);
    modelId = model.id;
    modelPreview?.show(model, [...models, robotPreview]).catch((e) => notice(e.message));
  } else if (selectionOnly) board.renderSelection(refreshMasks);
  else board?.render();
}
function selectAsset(id, focus = true) {
  const p = project,
    a = p.assets.find((v) => v.id === id);
  if (!a) return;
  const changedAsset = p.active !== id;
  p.group = a.group;
  p.active = id;
  p.stage = 'concept';
  if (changedAsset || focus) {
    p.part = a.partId || null;
    resultSource = null;
    closeSides();
    board.setMulti();
  }
  render();
  save();
  if (focus) requestAnimationFrame(() => board.fit('one'));
}
function commitCanvasSelection(ids, nodes) {
  const p = project;
  const a = ids.has(p.active) ? current(p) : p.assets.find((asset) => ids.has(asset.id));
  const active = a?.id ?? null, part = a?.partId ?? null, group = a?.group ?? p.group;
  const stage = a ? 'concept' : p.stage;
  const focusChanged = p.active !== active || p.part !== part || p.group !== group || p.stage !== stage;
  const refreshPanels = focusChanged || panel || drawer || resultSource;
  const refreshMasks = p.part !== part || (part && p.group !== group) || !!crossPart();
  p.active = active;
  p.part = part;
  p.group = group;
  p.stage = stage;
  board.setMulti(ids, nodes);
  if (refreshPanels) {
    closeSides();
    resultSource = null;
    render({ selectionOnly: true, refreshMasks });
  } else board.renderSelection();
  if (focusChanged) saveNow(p, true).catch(() => {});
}
function stage(k) {
  project.stage = k === 'model' ? 'model' : 'concept';
  closeSides();
  board.setMulti();
  board.setTool('cursor');
  render();
  save();
  if (k !== 'model') requestAnimationFrame(() => board.fit());
}
function saveFile(blob, name) {
  const u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = String(name).replace(/[\\/:*?"<>|]/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 20000);
}
async function exportProject() {
  saveFile(new Blob([JSON.stringify(project)], { type: 'application/json' }), project.title + '.formlab');
}
async function exportImage(part = null) {
  const a = current(project);
  if (!a) throw new Error('请选择图片');
  if (part && !part.masks[a.id] && a.partId !== part.id) throw new Error('该部件在当前视图不可见');
  const c = await raster(a, { mask: part?.masks[a.id], limit: Math.max(a.w, a.h), trim: !!part });
  saveFile(await asBlob(c), (part?.name || a.name) + '.png');
}
async function exportModel(m = activeModel(projectModels())) {
  if (!m) throw new Error('当前项目还没有模型');
  const r = await fetch(m.src);
  if (!r.ok) throw new Error('模型文件读取失败');
  saveFile(await r.blob(), m.name + '.' + (m.format || 'glb'));
}
function modal(title, body, buttons = [['cancel', '关闭', 'btn']], setup) {
  const dlg = $('#dialog');
  if (dlg.open) {
    dlg.close();
    currentDialog?.(null);
  }
  $('#dialog-content').innerHTML =
    '<div class="modal-head"><h2>' +
    esc(title) +
    '</h2><button data-dialog="cancel" class="iconbtn" aria-label="关闭">' +
    icon('x', 17) +
    '</button></div><form id="modal-form"><div class="modal-body">' +
    body +
    '</div><div class="modal-foot">' +
    buttons
      .map(
        ([v, t, c]) =>
          '<button type="' +
          (v === 'ok' ? 'submit' : 'button') +
          '" ' +
          (v === 'ok' ? '' : 'data-dialog="' + esc(v) + '"') +
          ' class="' +
          c +
          '">' +
          esc(t) +
          '</button>',
      )
      .join('') +
    '</div></form>';
  dlg.showModal();
  return new Promise((resolve) => {
    let done = false;
    const finish = (choice) => {
      if (done) return;
      done = true;
      const form = $('#modal-form');
      const data = form ? Object.fromEntries(new FormData(form)) : {};
      dlg.oncancel = null;
      dlg.onclick = null;
      currentDialog = null;
      if (dlg.open) dlg.close();
      resolve(choice && choice !== 'cancel' ? { choice, ...data } : null);
    };
    currentDialog = finish;
    dlg.oncancel = (e) => {
      e.preventDefault();
      finish(null);
    };
    dlg.onclick = (e) => {
      const b = e.target.closest('[data-dialog]');
      if (b) {
        e.preventDefault();
        finish(b.dataset.dialog);
      }
    };
    $('#modal-form').onsubmit = (e) => {
      e.preventDefault();
      finish('ok');
    };
    setup?.(finish);
  });
}
const field = (label, html) => '<label class="field"><span>' + label + '</span>' + html + '</label>';
const input = (name, val = '', extra = '') =>
  '<input type="text" name="' + name + '" value="' + esc(val) + '" ' + extra + '>';
function services() {
  return openServiceConnections({
    modal,
    market: marketDialog,
    saved: (provider) => serviceKeys[provider],
    fromEnvironment: (provider) => envKeys[provider],
    region: () => project.settings.region,
    async save(provider, key) {
      await storeServiceCredential(provider, key);
      if (key) serviceKeys[provider] = key;
      else delete serviceKeys[provider];
      render();
    },
    saveRegion(region) {
      if (project.settings.region === region) return;
      project.settings.region = region;
      changed();
    },
  });
}
let marketBusy = false,
  lastMarketAttempt = 0;
async function refreshMarket(force = false) {
  if (marketBusy) return;
  marketBusy = true;
  lastMarketAttempt = Date.now();
  try {
    const r = await fetch('/api/tools/formlab/market' + (force ? '?refresh=1' : ''));
    if (!r.ok) throw new Error('公开评测暂时无法读取，继续使用最近一次有效数据');
    const data = await r.json();
    if (!Array.isArray(data.rows) || !data.rows.length) throw new Error('市场评测数据无效');
    market = data;
    await putSaved(market, 'market');
    render();
    if (force) notice('市场评测已更新');
  } catch (e) {
    if (force) notice(e.message);
  } finally {
    marketBusy = false;
  }
}
async function marketDialog() {
  const rows = market.rows
    .map(
      (r) => '<tr><td>' + esc(r.name) + '</td><td>' + r.geometry + '</td><td>' + r.appearance + '</td></tr>',
    )
    .join('');
  const r = await modal(
    '服务路由与市场评测',
    '<p>工作台每 24 小时读取一次 Rapidata 单图建模人评，结合输入朝向、目标面数、UV、贴图及已连接的服务逐件选择。三视图按供应商的朝向输出和线稿编辑能力匹配。</p>' +
      field(
        '三视图服务',
        '<select name="viewsService">' +
          options(
            [
              ['auto', '自动选择'],
              ['tripo', 'Tripo3D'],
              ['meshy', 'Meshy'],
            ],
            project.settings.viewsService,
          ) +
          '</select>',
      ) +
      field(
        '建模服务',
        '<select name="modelService">' +
          options(
            [
              ['auto', '自动选择'],
              ['tripo', 'Tripo3D'],
              ['meshy', 'Meshy'],
              ['hi3d', 'Hi3D · fal'],
            ],
            project.settings.modelService,
          ) +
          '</select>',
      ) +
      '<p class="section-note">' +
      (market.live ? '最近同步' : '内置评测快照') +
      ' · ' +
      esc(new Date(market.checked).toLocaleDateString('zh-CN')) +
      ' · Elo 越高，单图盲评偏好越高。</p><details><summary>市场参评模型（' +
      market.rows.length +
      '）</summary><table class="table"><tr><th>模型</th><th>几何</th><th>外观</th></tr>' +
      rows +
      '</table></details><p class="section-note">可调用 Tripo3D、Meshy 及 Hi3D（fal）。Hi3D 适用于 10 万面以上的单图任务。来源 <a target="_blank" rel="noreferrer" href="' +
      sources.benchmark +
      '">Rapidata · CC BY 4.0</a>　<a target="_blank" rel="noreferrer" href="' +
      sources.tripo +
      '">Tripo API</a>　<a target="_blank" rel="noreferrer" href="' +
      sources.meshy +
      '">Meshy API</a>　<a target="_blank" rel="noreferrer" href="' +
      sources.hi3d +
      '">Hi3D API</a></p>',
    [
      ['cancel', '关闭', 'btn'],
      ['refresh', '刷新评测', 'outline'],
      ['ok', '应用路由', 'primary'],
    ],
  );
  if (!r) return;
  if (r.choice === 'refresh') {
    await refreshMarket(true);
    return marketDialog();
  }
  project.settings.viewsService = r.viewsService;
  project.settings.modelService = r.modelService;
  changed();
}
async function switchDoc(p) {
  if (busy) throw new Error('请等待当前图像处理完成');
  cancelMatches();
  interruptMatches(project);
  if (project.id !== p.id && writing) await saveNow();
  project = p;
  history = [];
  future = [];
  modelId = null;
  modelPreview?.clear();
  target = p.stage === 'concept' ? 'views' : 'model';
  resultSource = null;
  activity = null;
  board.cancelMarquee();
  board.setMulti();
  closeSides();
  render();
  requestAnimationFrame(() => board.fit());
  await saveNow();
  queue.schedule();
}
async function projectMenu() {
  const historyList = recent.filter((p) => p.id !== project.id);
  const r = await modal(
    '项目管理',
    field('当前项目名称', input('title', project.title, 'required maxlength="70"')) +
      '<div class="menu-list">' +
      [
        ['new', '新建空白项目', 'plus'],
        ['open', '打开工程文件', 'folder'],
      ]
        .map(
          ([k, n, i]) =>
            '<button type="button" class="btn" data-dialog="' + k + '">' + icon(i) + n + '</button>',
        )
        .join('') +
      '</div>' +
      (historyList.length
        ? field(
            '已保存的项目',
            '<select name="recent">' +
              options(
                historyList.map((v) => [v.id, v.name]),
                '',
              ) +
              '</select>',
          )
        : ''),
    [
      ['cancel', '关闭', 'btn'],
      ...(historyList.length ? [['recent', '打开所选项目', 'outline']] : []),
      ['ok', '保存名称', 'primary'],
    ],
  );
  if (!r) return;
  if (r.choice === 'new') await switchDoc(newProject());
  if (r.choice === 'open') $('#project-file').click();
  if (r.choice === 'recent') {
    const saved = await getSaved('doc/' + r.recent);
    if (saved) await switchDoc(validateProject(saved));
  }
  if (r.choice === 'ok') {
    project.title = r.title.trim() || '未命名项目';
    changed();
  }
}
function addPart(name, masks, origin) {
  const p = project;
  const part = {
    id: uid(),
    name: name.trim() || '新部件',
    group: p.group,
    color: palette[partsOf(p).length % palette.length],
    masks,
    origin,
    include: true,
  };
  p.parts.push(part);
  return part;
}
function discardSelection() {
  if (!selection) return;
  stopSelectionAI();
  selection = null;
  board.setTool('cursor', false);
}
function stopSelectionAI() {
  if (!selection) return;
  selection.aiRequest?.abort();
  selection.aiRequest = null;
  selection.aiNote = '';
}
function crossPart() {
  if (panel !== 'split' || (selection && !selection.review)) return null;
  return partsOf(project).find((v) => v.id === project.part && v.viewMatch) || null;
}
function workflowFit() {
  return !selection && crossPart()?.viewMatch.sourceId === project.active ? 'matches' : 'workflow';
}
function cancelMatches(test = () => true) {
  for (const [entry, job] of matchRequests)
    if (test(job)) {
      job.controller.abort();
      matchRequests.delete(entry);
    }
}
function forgetAssetMatches(id) {
  cancelMatches((job) => job.front.id === id || job.asset.id === id);
  forgetMatchAsset(project, id);
}
async function loadViewDraft(d) {
  const { part, entry } = d.review;
  const mask = entry.edited ? entry.mask : entry.mask || part.masks[d.asset.id];
  if (!mask || !d.source || d.touched) return;
  const bits = await loadSelectionMask(d.source, mask);
  if (
    selection !== d ||
    d.touched ||
    d.review.entry !== entry ||
    mask !== (entry.edited ? entry.mask : entry.mask || part.masks[d.asset.id])
  )
    return;
  showSelection(d, { bits });
}
function launchViewMatches(part, front, { retryId, refresh = false } = {}) {
  const p = project,
    sourceMask = part.masks[front.id];
  const targets = matchTargets(p, front).filter(a => flowSession?.type !== 'split' || inputImages(p,flowSession).includes(a));
  if (!sourceMask || !targets.length) return;
  if (part.viewMatch?.sourceId !== front.id) {
    cancelMatches((job) => job.part === part);
    part.viewMatch = { sourceId: front.id, views: {} };
  }
  const session = part.viewMatch,
    useAI = available().gemini && p.settings.recognitionMethod !== 'local';
  let reference;
  for (const asset of targets) {
    if (retryId && asset.id !== retryId) continue;
    const old = session.views[asset.id];
    if (part.masks[asset.id]) {
      session.views[asset.id] ??= { state: 'confirmed' };
      continue;
    }
    if (old && !retryId && (!refresh || old.edited || old.state === 'skipped')) continue;
    const entry = { state: 'working' };
    if (old) cancelMatches((job) => job.entry === old);
    session.views[asset.id] = entry;
    const d = selection;
    if (old && d?.review?.entry === old) {
      d.review.entry = entry;
      d.touched = false;
      d.past = [];
      d.future = [];
      d.mode = 'lasso';
      showSelection(d, null);
    }
    const controller = new AbortController(),
      signal = controller.signal;
    const live = () =>
      !signal.aborted &&
      project === p &&
      p.parts.includes(part) &&
      part.viewMatch === session &&
      session.views[asset.id] === entry &&
      part.masks[front.id] === sourceMask &&
      p.assets.includes(asset) &&
      !part.masks[asset.id] &&
      entry.state === 'working' &&
      !entry.edited;
    matchRequests.set(entry, { part, front, asset, entry, controller });
    reference ??= matchReference(p, front, part);
    void (async () => {
      let result;
      try {
        result = await predictView(
          p,
          asset,
          part,
          await reference,
          useAI ? (body) => request('segment', body, serviceKeys, false, signal) : null,
          signal,
        );
      } catch (err) {
        if (!live()) return;
        result = { state: 'retry', note: '匹配中断，可重新匹配或手动圈选。' + err.message };
      } finally {
        matchRequests.delete(entry);
      }
      if (!live()) return;
      Object.assign(entry, result);
      const editor = selection;
      changed();
      if (editor?.review?.entry === entry && editor.source && !editor.touched) {
        try {
          await loadViewDraft(editor);
        } catch (err) {
          notice(err.message);
        }
        if (selection === editor) render();
      }
    })();
  }
  changed();
}
function goToFront(part) {
  const source = project.assets.find((a) => a.id === part?.viewMatch?.sourceId);
  if (!source) return;
  discardSelection();
  project.active = source.id;
  project.part = part.id;
  project.group = part.group;
  resultSource = null;
  changed();
  board.fit('matches');
}
async function openView(id) {
  const part = crossPart();
  if (!part) return;
  if (part.viewMatch.sourceId === id) return goToFront(part);
  const entry = part.viewMatch.views[id],
    asset = project.assets.find((a) => a.id === id);
  if (!entry || !asset || selection?.review?.entry === entry) return;
  discardSelection();
  project.active = id;
  project.group = part.group;
  project.part = part.id;
  await startSelection(null, { part, entry });
  save();
}
function beginStroke() {
  stopSelectionAI();
  if (!selection?.review) return;
  const d = selection,
    { entry } = d.review;
  d.touched = true;
  if (entry.state === 'working') {
    cancelMatches((job) => job.entry === entry);
    Object.assign(entry, { state: 'uncertain', note: '已切换为手动圈选。' });
    save();
  }
}
function saveReviewDraft(d) {
  if (!d.review) return;
  const entry = d.review.entry;
  entry.edited = true;
  entry.state = d.hasPixels ? 'ready' : 'uncertain';
  if (d.hasPixels) entry.mask = { src: selectionCanvas(d.source, d.frame.bits).toDataURL() };
  else delete entry.mask;
  entry.note = d.hasPixels ? '修正已暂存，确认后将更新这个视图。' : '选区已清空，可重新圈选。';
  save();
}
async function startSelection(candidate = null, review = null) {
  if (selection && !candidate && !review) {
    selection.mode = 'lasso';
    render();
    return;
  }
  const a = current(project);
  if (!a) throw Error('请先选中要拆件的原画或视图');
  if (busy) throw Error('请等待当前图片处理完成');
  if (panel !== 'split') openWorkflow('split', false);
  resultSource = null;
  const d = {
    asset: a,
    source: null,
    mode: 'lasso',
    lassoOperation: 'replace',
    ...preferredSizes,
    name: '',
    link: review?.part.id || '',
    review,
    touched: false,
    aiEnabled: !review && available().gemini && project.settings.recognitionMethod !== 'local',
    aiRequest: null,
    aiNote: '',
    frame: null,
    preview: null,
    hasPixels: false,
    past: [],
    future: [],
    pending: true,
    candidates: [
      ...(a.proposals || []),
      ...partsOf(project)
        .filter((v) => v.masks[a.id])
        .map((v) => ({
          name: v.name,
          mask: v.masks[a.id],
          semantic: v.semantic,
          position: v.position,
          description: v.description,
        })),
    ],
  };
  selection = d;
  board.setMulti();
  board.setTool('cut', false);
  render();
  board.fit('workflow');
  try {
    d.source = await selectionSource(a);
    if (selection !== d) return;
    if (candidate) {
      const bits = await candidateSelection(d.source, candidate);
      if (selection === d) showSelection(d, { bits, candidate });
    }
    if (review) await loadViewDraft(d);
  } catch (err) {
    if (selection === d) {
      discardSelection();
      render();
      throw err;
    }
  } finally {
    if (selection === d) {
      d.pending = false;
      render();
    }
  }
}
function showSelection(d, frame) {
  d.frame = frame;
  d.hasPixels = !!frame?.bits.some(Boolean);
  d.preview = d.hasPixels ? selectionCanvas(d.source, frame.bits, true) : null;
}
async function refineSelectionAI(d, frame, points, base, operation, outwardLimit) {
  const controller = new AbortController();
  d.aiRequest = controller;
  d.aiNote = 'Gemini 正在匹配圈中的部件，可继续修选。';
  const currentFrame = () => selection === d && d.frame === frame && d.aiRequest === controller;
  try {
    const shapes = await semanticCandidates(
      project,
      d.asset,
      (body) => request('segment', body, serviceKeys, false, controller.signal),
      points,
    );
    if (!currentFrame()) return;
    const fit = await matchingCandidate(d.source, points, shapes, outwardLimit);
    if (!currentFrame()) return;
    if (fit) {
      d.candidates.push(fit.candidate);
      const refined = combineLasso(base, fit, operation);
      if (operation === 'replace') rememberSelection(d, refined);
      else {
        // A modifier gesture is one undo step, including its automatic edge correction.
        if (refined === base) d.past.pop();
        showSelection(d, refined);
      }
      d.aiNote = refined === base ? '这次圈选没有改变选区。' : '已按原画结构贴合，可撤销或继续修选。';
    } else d.aiNote = 'AI 未找到更匹配的部件，当前使用本机选区。';
  } catch (err) {
    if (currentFrame()) d.aiNote = '已使用本机选区。' + err.message;
  } finally {
    if (selection === d && d.aiRequest === controller) {
      d.aiRequest = null;
      render();
    }
  }
}
function rememberSelection(d, frame) {
  d.past.push(d.frame);
  if (d.past.length > 12) d.past.shift();
  d.future = [];
  showSelection(d, frame);
  saveReviewDraft(d);
}
async function drawSelection(asset, points, { operation = 'replace', outwardLimit } = {}) {
  const d = selection;
  if (!d || d.asset !== asset || d.pending || !d.source) return;
  const mode = d.mode,
    base = d.frame;
  if (mode === 'lasso' && operation === 'subtract' && !d.hasPixels) return;
  d.pending = true;
  render();
  try {
    let frame, region;
    if (mode === 'lasso') {
      region = await smartLasso(d.source, points, d.candidates, outwardLimit);
      frame = combineLasso(base, region, operation);
      if (frame === base) return;
    } else if (mode === 'add' || mode === 'subtract') {
      if (!d.frame && !(d.review && mode === 'add')) return;
      const old = d.frame?.bits || new Uint8Array(d.source.w * d.source.h);
      const bits = brushSelection(d.source, old, points, d.size, mode === 'add');
      if (!bits.some((v, i) => v !== old[i])) return;
      frame = { ...d.frame, bits };
    } else return;
    if (selection !== d) return;
    rememberSelection(d, frame);
    if (region && d.aiEnabled && !region.candidate)
      void refineSelectionAI(d, frame, points, base, operation, outwardLimit);
  } finally {
    if (selection === d) {
      d.pending = false;
      render();
    }
  }
}
function undoSelection(redo) {
  const d = selection;
  if (!d || d.pending) return;
  stopSelectionAI();
  const from = redo ? d.future : d.past,
    to = redo ? d.past : d.future;
  if (!from.length) return;
  to.push(d.frame);
  showSelection(d, from.pop());
  saveReviewDraft(d);
  if (!d.frame && d.mode !== 'regions') d.mode = 'lasso';
  render();
}
async function extractSelection() {
  const d = selection;
  if (!d?.hasPixels || d.pending || current(project) !== d.asset) return;
  stopSelectionAI();
  d.pending = true;
  render();
  try {
    let mask = { src: selectionCanvas(d.source, d.frame.bits).toDataURL() };
    const fillSrc = regionEditor.fillForExtraction(d);
    if (fillSrc) mask.fillSrc = fillSrc;
    if (d.review) {
      const { part, entry } = d.review;
      if (part.viewMatch?.views[d.asset.id] !== entry) return;
      checkpoint();
      part.masks[d.asset.id] = mask;
      (part.reviewed ??= {})[d.asset.id] = true;
      part.viewMatch.views[d.asset.id] = { state: 'confirmed' };
      goToFront(part);
      notice('已将这个视图确认到「' + part.name + '」');
      return;
    }
    const a = d.asset,
      hint = d.frame.candidate,
      targetPart = partsOf(project).find((v) => v.id === d.link);
    if (targetPart?.masks[a.id]) {
      mask = await mergePartMasks(targetPart.masks[a.id], mask);
      if (selection !== d) return;
    }
    const name = d.name.trim() || hint?.name || '部件 ' + (partsOf(project).length + 1);
    checkpoint();
    const part = targetPart || addPart(name, {}, '手动提取');
    if (hint && !targetPart) {
      part.semantic = hint.semantic;
      part.position = hint.position || '';
      part.description = hint.description || '';
    }
    part.masks[a.id] = mask;
    (part.reviewed ??= {})[a.id] = true;
    if (part.viewMatch?.views[a.id]) {
      cancelMatches((job) => job.part === part && job.asset === a);
      part.viewMatch.views[a.id] = { state: 'confirmed' };
    }
    project.part = part.id;
    discardSelection();
    if (a.role === 'front') launchViewMatches(part, a, { refresh: true });
    changed();
    requestAnimationFrame(() => board.fit(workflowFit()));
    notice(
      '已提取到「' +
        part.name +
        '」' +
        (a.role === 'front' && part.viewMatch ? '，可点侧视或背视核对选区。' : ''),
    );
  } finally {
    if (selection === d) {
      d.pending = false;
      render();
    }
  }
}
async function applyCut(kind, a, pts, strokeOptions) {
  if (kind === 'cut') return drawSelection(a, pts, strokeOptions);
  const p = project;
  if (kind === 'crop') {
    const producer = flowSession?.type === 'edit' ? flowSession.id : null;
    const image = await rectangleCrop(a, pts[0], pts.at(-1));
    const r = await modal(
      '裁出独立视图',
      '<img class="preview-mask" src="' +
        image.src +
        '" alt="裁切预览">' +
        field(
          '视图朝向',
          '<select name="role">' +
            options(
              orientations.map((v) => [v, roles[v]]),
              'front',
            ) +
            '</select>',
        ) +
        field('名称', input('name', '', 'placeholder="默认使用视图名称" maxlength="70"')),
      [
        ['cancel', '取消', 'btn'],
        ['ok', '保存视图', 'primary'],
      ],
    );
    if (!r) {
      board.render();
      return;
    }
    const maskEntries = [];
    for (const part of partsOf(p))
      if (part.masks[a.id]) {
        const m = await cropMask(part.masks[a.id], image.rect, image.w, image.h);
        if (m) maskEntries.push([part, m]);
      }
    checkpoint();
    const v = addAsset(
      p,
      { src: image.src, w: image.w, h: image.h, ext: 'PNG' },
      r.role,
      a.group,
      r.name.trim() || roles[r.role],
    );
    v.parent = a.id;
    if (producer) {
      v.flowProducer = producer;
      const editor = p.flow.nodes.find(n => n.id === producer);
      if (editor) {
        const batch = editor.lastEditKind === 'free' ? [...(editor.editOutputs || []), v.id] : [v.id];
        setEditorOutputs(p, editor, batch, 'free');
      }
    }
    v.partId = a.partId;
    for (const [part, m] of maskEntries) part.masks[v.id] = m;
    board.setTool('cursor');
    selectAsset(v.id,!producer);
    if (producer) board.fit('group');
    notice('已保留原图并新增 ' + v.name);
    return;
  }
}
function updateSplitGeneration(p,log) {
  const n=p.flow?.nodes.find(v=>v.id===log.flowProducer && v.type==='split');
  if(n) n.generation=splitGeneration(log);
}
async function recognize() {
  const p = project,
    a = current(p);
  if (!a || busy) return;
  const override = p.settings.recognitionMethod || 'auto';
  const method = override === 'auto' ? (available().gemini ? 'gemini' : 'local') : override;
  if (method === 'gemini' && !available().gemini) return services();
  const assets =
    p.settings.recognitionScope === 'all'
      ? [a, ...(flowSession?.type === 'split' ? inputImages(p,flowSession) : family(p)).filter((v) => v.id !== a.id && !v.partId && v.role !== 'line')]
      : [a];
  busy = true;
  resultSource = null;
  activity = {
    kind: 'scan',
    title: '正在识别部件',
    assetId: a.id,
    total: assets.length,
    completed: 0,
    label: a.name,
  };
  checkpoint();
  const log = { time:Date.now(), text:'正在识别部件', running:true, total:assets.length, completed:0,
    flowProducer:flowSession?.type==='split'?flowSession.id:null, provider:method==='gemini'?'Gemini':'本机识别' };
  a.splitLog=log;
  updateSplitGeneration(p,log);
  render();
  let total = 0;
  try {
    for (const asset of assets) {
      activity.label = asset.name;
      render();
      total += await recognizeImage(p, asset, method, (b) => request('segment', b, serviceKeys));
      activity.completed++;
      log.completed=activity.completed;
      updateSplitGeneration(p,log);
      await saveNow(p);
    }
    log.text=total?'识别完成':'识别完成，未发现新轮廓';
    notice(total ? '候选轮廓已就绪，可预览并提取需要的部件' : '未发现候选轮廓，可以使用智能套索');
  } catch (e) {
    log.text='识别失败';
    log.error=e.message;
    throw e;
  } finally {
    log.running=false;
    updateSplitGeneration(p,log);
    busy = false;
    activity = null;
    changed();
  }
}
async function makePieces(retry = false) {
  const p = project,
    a = current(p);
  if (!a || busy) return;
  const parts = partsOf(p).filter((v) =>
    v.include !== false && (v.masks[a.id] || a.partId === v.id) &&
    (!retry || a.splitLog?.pendingIds?.includes(v.id)),
  );
  if (!parts.length) throw Error('请先勾选需要生成的部件');
  const producer = flowSession?.type === 'split' ? flowSession.id : null;
  if (!available().gemini) return services();
  checkpoint();
  const log = {
    kind: 'part-images', time: Date.now(), running: true, text: '正在生成部件图',
    pieceIds: retry ? [...a.splitLog.pieceIds] : [],
    pendingIds: parts.map((part) => part.id),
    flowProducer:producer || (retry ? a.splitLog?.flowProducer : null),
  };
  a.splitLog = log;
  updateSplitGeneration(p,log);
  busy = true;
  resultSource = null;
  activity = {
    kind: 'pieces',
    assetId: a.id,
    title: partImageModel.name + ' 正在生图',
    total: parts.length,
    completed: 0,
    label: a.name,
  };
  render();
  try {
    const previous = p.assets.filter((v) => v.generatedPiece && v.parent === a.id);
    const firstRow = previous[0]?.y ?? Math.max(a.y + a.size, ...p.assets.map((v) => v.y + v.size)) + 100;
    let x = previous.length ? Math.max(...previous.map((v) => v.x + v.size)) + 26 : a.x;
    for (const part of parts) {
      activity.label = part.name;
      render();
      const { body, crop } = await partImageReference(a, part);
      log.inFlight = part.id;
      await saveNow(p);
      const reply = await request('part-image', body, serviceKeys);
      const source = await finishPartImage(reply, crop);
      let node = previous.find((v) => v.partId === part.id);
      if (node) {
        Object.assign(node, source, { name: part.name, role: a.role });
      } else {
        node = addAsset(p, source, a.role, a.group, part.name);
        const width = 180 * Math.min(1, node.w / node.h);
        for (const other of p.assets
          .filter((v) => v !== node && v.y < firstRow + 180 && v.y + v.size > firstRow - 24)
          .sort((u, v) => u.x - v.x)) {
          const right = other.x + other.size * Math.min(1, other.w / other.h);
          if (x < right + 24 && x + width + 24 > other.x) x = right + 26;
        }
        Object.assign(node, {
          parent: a.id,
          partId: part.id,
          generatedPiece: true,
          x,
          y: firstRow,
          size: 180,
        });
        x += node.size * Math.min(1, node.w / node.h) + 26;
      }
      if (producer) {
        node.flowProducer = producer;
        const g = syncFlow(p), id = assetKey(node.id);
        g.edges = g.edges.filter(e => e.to !== id || e.slot !== 'source');
        g.edges.push({from:producer,to:id,slot:'source'});
      }
      log.pieceIds.push(part.id);
      log.pendingIds.shift();
      delete log.inFlight;
      activity.completed++;
      updateSplitGeneration(p,log);
      await saveNow(p);
    }
    log.text = partImageModel.name + ' 已生成 ' + log.pieceIds.length + ' 张部件图';
    if (p.active === a.id) {
      resultSource = a.id;
      p.part = null;
    }
    notice(log.text);
  } catch (e) {
    log.text = '部件生图已暂停，已完成 ' + log.pieceIds.length + ' 张';
    log.error = '「' + activity.label + '」' + e.message;
    if (log.inFlight && (!e.status || e.status >= 500))
      log.error += '。再次提交会调用模型，可先核对 Gemini 用量。';
    notice(log.error);
  } finally {
    log.running = false;
    delete log.inFlight;
    updateSplitGeneration(p,log);
    busy = false;
    activity = null;
    changed();
  }
}
function changeImages(images, replacement = null, nodes = []) {
  if (!images.length && !nodes.length) return;
  if (busy) throw Error('请等待当前图片处理完成');
  const p = project;
  const ids = new Set(images.map((a) => a.id));
  const updateActive = !!replacement || ids.has(p.active);
  checkpoint();
  for (const node of nodes) removeNode(p.flow, node.id);
  for (const id of ids) forgetAssetMatches(id);
  if (replacement) {
    const a = images[0];
    Object.assign(a, replacement);
    if (p.flow) p.flow.edges=p.flow.edges.filter(e=>e.to!==assetKey(a.id) || e.slot!=='source');
    for (const key of ['proposals', 'splitLog', 'recognition', 'jobId', 'generatedPiece', 'imageModel', 'parent','flowSheet','flowProducer','flowAssembly'])
      delete a[key];
  } else if (ids.size) p.assets = p.assets.filter((v) => !ids.has(v.id));
  for (const other of p.assets) if (other.flowAssembly?.some(id=>ids.has(id))) delete other.flowAssembly;
  for (const other of p.assets)
    if (ids.has(other.parent)) {
      delete other.parent;
      delete other.generatedPiece;
    }
  p.parts = p.parts.filter((part) => {
    let affected = false;
    for (const image of images) {
      if (part.masks[image.id] || (part.id === image.partId && part.group === image.group)) affected = true;
      delete part.masks[image.id];
      if (part.reviewed) delete part.reviewed[image.id];
    }
    if (!affected || Object.keys(part.masks).length || p.assets.some((v) => v.partId === part.id)) return true;
    if (p.models.some((v) => v.partId === part.id) || p.jobs.some((v) => v.partId === part.id)) {
      part.include = false;
      return true;
    }
    return false;
  });
  if (updateActive) {
    const next = replacement ? images[0] : p.assets.find((v) => v.group === p.group) || p.assets[0];
    p.active = next?.id ?? null;
    p.group = next?.group ?? p.models.at(-1)?.group ?? null;
    p.part = next?.partId ?? null;
    board.setMulti();
  } else if (p.part && !p.parts.some((part) => part.id === p.part)) p.part = null;
  resultSource = null;
  if (drawer !== 'assets') closeSides();
  changed();
  if (updateActive && current(p) && p.stage !== 'model') board.fit(replacement ? 'one' : 'group');
  if (nodes.length) {
    const label = (images.length ? images.length + ' 张图片和 ' : '') + nodes.length + ' 个节点';
    notice('已删除 ' + label + '，可撤销');
  } else if (replacement) notice('图片已替换，可重新识别部件');
  else {
    const label = images.length === 1 ? '「' + images[0].name + '」' : ' ' + images.length + ' 张图片';
    notice('已删除' + label + '，可撤销');
  }
}
async function imageInfo() {
  const a = current(project);
  if (!a) return;
  const r = await modal(
    '图片选项',
    field('图片名称', input('name', a.name, 'required maxlength="70"')) +
      field('素材用途', '<select name="role">' + options(Object.entries(roles), a.role) + '</select>') +
      '<div class="sm-actions"><button type="button" data-dialog="replace" class="outline">替换图片</button><button type="button" data-dialog="remove" class="outline">删除图片</button><button type="button" data-dialog="export" class="outline">导出 PNG</button><button type="button" data-dialog="mask" class="outline">显示 / 隐藏部件轮廓</button></div>',
    [
      ['cancel', '关闭', 'btn'],
      ['ok', '保存', 'primary'],
    ],
  );
  if (!r) return;
  if (r.choice === 'export') return exportImage();
  if (r.choice === 'remove') return changeImages([a]);
  if (r.choice === 'replace') {
    const p = project;
    const [item] = await pickImageAssets(false);
    if (!item || p !== project) return;
    const im = await readImageFile(item);
    if (p.assets.includes(a)) changeImages([a], im);
    return;
  }
  if (r.choice === 'mask') {
    project.part = null;
    board.toggleMasks();
    save();
    return;
  }
  checkpoint();
  if (a.role !== r.role) forgetAssetMatches(a.id);
  a.name = r.name.trim() || a.name;
  a.role = r.role;
  changed();
}
async function partEdit(id) {
  const p = project,
    part = partsOf(p).find((v) => v.id === id),
    a = current(p);
  if (!part || !a) return;
  const editModel = panel === 'model',
    visible = !!part.masks[a.id] || a.partId === id,
    ov = part.overrides ?? {};
  const peers = partsOf(p).filter((v) => v !== part);
  const r = await modal(
    editModel ? '部件属性' : '部件拆分设置',
    field('部件名称', input('name', part.name, 'required maxlength="60"')) +
      '<p class="section-note">' +
      esc(part.origin) +
      ' · ' +
      Object.keys(part.masks).length +
      ' 张参考图含有该轮廓</p>' +
      (editModel
        ? field(
            '独立面数',
            input('faces', ov.faces ?? '', 'inputmode="numeric" placeholder="留空跟随全局设置"'),
          ) +
          field(
            '独立 UV 设置',
            '<select name="uv">' +
              options(
                [
                  ['', '跟随全局'],
                  ['auto', '自动'],
                  ['on', '展开'],
                  ['off', '关闭'],
                ],
                ov.uv || '',
              ) +
              '</select>',
          ) +
          field(
            '独立贴图设置',
            '<select name="texture">' +
              options(
                [
                  ['', '跟随全局'],
                  ['auto', '自动'],
                  ['on', 'PBR 贴图'],
                  ['off', '关闭'],
                ],
                ov.texture || '',
              ) +
              '</select>',
          )
        : '') +
      (visible
        ? field(
            '将当前部件裁为独立视图',
            '<select name="view">' +
              options(
                orientations.map((v) => [v, roles[v]]),
                orientations.includes(a.role) ? a.role : 'front',
              ) +
              '</select>',
          )
        : '') +
      (peers.length
        ? field(
            '合并到既有部件',
            '<select name="merge">' +
              options([['', '保留为独立部件'], ...peers.map((v) => [v.id, v.name])], '') +
              '</select>',
          )
        : '') +
      '<div class="sm-actions">' +
      (visible
        ? '<button type="button" class="outline" data-dialog="png">导出透明 PNG</button><button type="button" class="outline" data-dialog="view">裁为视图</button>'
        : '') +
      '</div>',
    [
      ['cancel', '关闭', 'btn'],
      ['delete', '移除部件', 'outline'],
      ['ok', '应用', 'primary'],
    ],
  );
  if (!r) return;
  if (r.choice === 'png') return exportImage(part);
  if (r.choice === 'delete') {
    checkpoint();
    cancelMatches((job) => job.part === part);
    p.parts = p.parts.filter((v) => v !== part);
    for (const im of p.assets) if (im.partId === id) delete im.partId;
    if (p.part === id) p.part = null;
    changed();
    return;
  }
  if (r.choice === 'view') {
    const c = await raster(a, { mask: part.masks[a.id], limit: Math.max(a.w, a.h), trim: true });
    checkpoint();
    const v = addAsset(
      p,
      { src: c.toDataURL(), w: c.width, h: c.height, ext: 'PNG' },
      r.view,
      p.group,
      part.name + ' · ' + roles[r.view],
    );
    v.partId = id;
    v.parent = a.id;
    selectAsset(v.id);
    return;
  }
  let overrides;
  if (editModel) {
    const faces = r.faces.trim();
    if (faces && (!Number.isInteger(+faces) || +faces < 100 || +faces > 5000000))
      throw new Error('部件面数需要在 100 到 5,000,000 之间');
    if (r.uv === 'off' && r.texture === 'on') throw new Error('PBR 贴图需要 UV，请开启 UV 或关闭贴图');
    overrides = {
      ...(faces ? { faces: +faces } : {}),
      ...(r.uv ? { uv: r.uv } : {}),
      ...(r.texture ? { texture: r.texture } : {}),
    };
  }
  checkpoint();
  part.name = r.name.trim() || part.name;
  if (editModel) part.overrides = overrides;
  if (r.merge) {
    const dst = peers.find((z) => z.id === r.merge);
    cancelMatches((job) => job.part === part || job.part === dst);
    for (const [assetId, mask] of Object.entries(part.masks)) {
      if (!dst.masks[assetId]) dst.masks[assetId] = mask;
      else {
        const ref = p.assets.find((v) => v.id === assetId), k = Math.min(1, 1536 / Math.max(ref.w, ref.h));
        dst.masks[assetId] = await mergePartMasks(dst.masks[assetId], mask, ref.w * k, ref.h * k);
      }
    }
    for (const im of p.assets) if (im.partId === id) im.partId = dst.id;
    p.parts = p.parts.filter((v) => v !== part);
    p.part = dst.id;
    if (dst.viewMatch) {
      const front = p.assets.find((a) => a.id === dst.viewMatch.sourceId);
      for (const id of Object.keys(dst.viewMatch.views)) {
        if (dst.masks[id]) dst.viewMatch.views[id] = { state: 'confirmed' };
        else if (!dst.viewMatch.views[id].edited) delete dst.viewMatch.views[id];
      }
      if (front) launchViewMatches(dst, front);
    }
  }
  changed();
}
async function readImageFile({ file: f, assetId }) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) throw Error('支持 PNG、JPEG 和 WebP 原画');
  if (f.size > 40_000_000) throw Error(f.name + ' 超过 40 MB');
  const src = await asData(f),
    im = await loadImage(src);
  if (im.width * im.height > 60000000) throw Error('图片大于 6,000 万像素，请先缩小');
  return {
    src,
    sd2AssetId: assetId,
    w: im.width,
    h: im.height,
    ext: f.type.split('/')[1].toUpperCase(),
    fileName: f.name.replace(/\.[^.]+$/, ''),
  };
}
// sd2: images enter through the site's shared library picker / uploader.
function chooseImages() {
  const role = pendingRole;
  pendingRole = null;
  pickImageAssets(true).then((items) => loadImages(items, role)).catch((err) => notice(err.message));
}
async function loadImages(items, requested) {
  if (!items.length) return;
  const files = items.map(item => item.file);
  const chooseGroup = requested === 'configure';
  if (chooseGroup) requested = null;
  if (files.some((f) => !['image/png', 'image/jpeg', 'image/webp'].includes(f.type)))
    throw new Error('支持 PNG、JPEG 和 WebP 原画');
  const p = project,
    groups = [...new Set(p.assets.map((a) => a.group))].map((g) => [
      g,
      p.assets.find((a) => a.group === g)?.name || '素材组',
    ]);
  const guess = (name) =>
    [
      ['line', /线稿|线描|lineart|line.?drawing/i],
      ['front', /正面|正视|主视|front/i],
      ['back', /背面|背视|后视|back|rear/i],
      ['left', /左侧|左视|left/i],
      ['right', /右侧|右视|right/i],
      ['side', /侧面|侧视|side|profile/i],
      ['top', /俯视|顶视|top/i],
    ].find(([, re]) => re.test(name))?.[0];
  const inferred = files.map((f) => requested ?? guess(f.name) ?? 'concept');
  const useCurrent = orientations.includes(inferred[0]) || chooseGroup;
  let r = { role: inferred[0], group: useCurrent && p.group ? p.group : 'new' };
  if (files.length > 1 || chooseGroup) {
    const fields = files
      .map((f, i) =>
        field(
          esc(f.name),
          '<select name="role' + i + '">' + options(Object.entries(roles), inferred[i]) + '</select>',
        ),
      )
      .join('');
    r = await modal(
      '导入图片',
      fields +
        field(
          '归属素材组',
          '<select name="group">' + options([['new', '新素材组'], ...groups], r.group) + '</select>',
        ) +
        '<p class="section-note">将同一对象的原画、线稿与三视图放在同一素材组。</p>',
      [
        ['cancel', '取消', 'btn'],
        ['ok', '导入画布', 'primary'],
      ],
    );
  }
  if (!r) return;
  const loaded = [];
  for (const item of items) loaded.push(await readImageFile(item));
  if (p !== project) return;
  checkpoint();
  const pendingGroup = !p.assets.length && p.canvasView !== 'images' && p.flow?.groups.at(-1);
  const g = r.group === 'new' ? pendingGroup || uid() : r.group;
  let added;
  for (const [i, im] of loaded.entries()) added = addAsset(p, im, r.role ?? r['role' + i], g, im.fileName);
  p.part = null;
  board.setTool('cursor');
  selectAsset(added.id);
  notice('已导入 ' + loaded.length + ' 张图片');
}
async function buildAssembly(p, group, { models, references, baseline }) {
  const { assembleModels } = await import('./model-assembly.mjs');
  const { blob, components, reference } = await assembleModels({
    models, references, baseline, jobs: p.jobs,
    assets: p.assets.filter((a) => a.group === group),
    parts: p.parts.filter((part) => part.group === group),
  });
  return {
    group, name: p.title + ' · 组装结果', partId: null, source: '本机对齐与组装',
    src: await asData(blob), stats: inspectGlb(await blob.arrayBuffer()).stats,
    assembly: { components, reference },
  };
}

async function assemble(n) {
  if (busy) return;
  const p = project;
  const { models, references, baseline } = assemblyInputs(p, n);
  if (models.length < 2) throw Error('请接入至少两个已生成的 GLB 部件');
  busy = true;
  n.generation = { state: 'running', label: '正在读取三视图选区并对齐部件', time: Date.now() };
  render();
  let result;
  try {
    const assembly = await buildAssembly(p, n.group, { models, references, baseline });
    if (project !== p || !p.flow.nodes.includes(n)) return;
    result = { id: uid(), flowProducer: n.id, ...assembly };
    p.models.push(result);
    n.generation = { state: 'done', label: '组装完成', count: result.assembly.components.length + ' 个部件', time: Date.now() };
    await saveNow(p);
    if (project === p) {
      modelId = result.id;
      notice('组装完成，可在 3D 工作台查看组合与部件');
    }
  } catch (error) {
    if (result) p.models = p.models.filter((model) => model !== result);
    if (project === p && p.flow.nodes.includes(n)) {
      n.generation = { state: 'failed', label: '组装失败', detail: error.message, time: Date.now() };
      save();
    }
  } finally {
    busy = false;
    render();
  }
}

async function collectMemberResults(p, ready, batch, download) {
  if (busy || !writing) return false;
  const { group, batchId, batchSize, assemblyVersion } = ready[0];
  const modelIds = ready.map(row => 'sd2-3d-' + row.id);
  const assemblyId = 'sd2-3d-assembly-' + batchId;
  const canAssemble = assemblyVersion && ready.length === batchSize && batch.length === batchSize;
  if (modelIds.every(id => p.models.some(model => model.id === id)) &&
      (!canAssemble || p.models.some(model => model.id === assemblyId))) return true;
  busy = true;
  let added = 0;
  async function saveResult(result) {
    p.models.push(result);
    try {
      await saveNow(p);
    } catch (error) {
      p.models = p.models.filter(model => model !== result);
      syncFlow(p);
      throw error;
    }
    if (project === p && p.group === group) modelId = result.id;
    added++;
  }
  try {
    for (const [index, row] of ready.entries()) {
      const id = modelIds[index];
      if (p.models.some(model => model.id === id)) continue;
      const blob = await download(row);
      const stats = inspectGlb(await blob.arrayBuffer()).stats;
      const src = await asData(new Blob([blob], { type: 'model/gltf-binary' }));
      if (project !== p) return true;
      await saveResult({ id, group, name: row.name, partId: row.partId, source: '站内 3D', format: 'glb', src, stats });
    }
    if (canAssemble && !p.models.some(model => model.id === assemblyId)) {
      const { memberAssemblyVersion } = await import('./member-3d.mjs?v=5');
      const partIds = ready.map(row => row.partId);
      if (await memberAssemblyVersion(p, group, partIds) !== assemblyVersion) {
        notice('已保留站内模型。原画或部件选区有改动，可从 3D 工作台重新选择部件组装。');
        return true;
      }
      const models = modelIds.map(id => p.models.find(model => model.id === id));
      const result = await buildAssembly(p, group, { models, references: [] });
      if (project !== p) return true;
      await saveResult({ id: assemblyId, ...result });
      notice('站内 3D 部件已自动组装');
    } else if (added) notice('已取回 ' + added + ' 个站内 3D 模型');
    return true;
  } finally {
    busy = false;
    if (added && project === p) render();
  }
}

async function assembleFromPreview() {
  const p = project;
  const usable = new Map();
  for (const m of previewModels()) if (m.partId && !m.assembly) usable.set(m.partId, m);
  const models = [...usable.values()];
  if (models.length < 2) throw Error('请先生成至少两个关联原画选区的 GLB 部件');
  const reply = await modal('对齐与组装', '<p>按三视图选区估算部件位置与尺寸。请选择要参与组装的模型。</p>' +
    models.map((m, i) => '<label class="preview-check"><input type="checkbox" name="part-' + i +
      '" checked> ' + esc(m.name) + '</label>').join(''),
    [['cancel', '取消', 'btn'], ['ok', '自动对齐并组装', 'primary']]);
  if (!reply || project !== p) return;
  const selected = models.filter((m, i) => reply['part-' + i] && p.models.includes(m));
  if (selected.length < 2) throw Error('请至少选择两个部件');
  const g = syncFlow(p);
  const sources = g.nodes.filter((n) => n.type === 'mesh' && selected.some((m) => m.id === n.ref));
  checkpoint();
  const n = addNode(g, 'assemble', p.group, Math.max(...sources.map((v) => v.x)) + 260, sources[0].y);
  for (const source of sources) connect(g, source.id, n.id, 'model');
  await assemble(n);
}
async function generateFromPreview() {
  const p = project;
  const assets = p.assets.filter((a) => !a.flowSheet && !a.generatedPiece);
  if (!assets.length) throw Error('请先在画布导入原画或三视图');
  const select = (label, name, items, value) => field(label, '<select name="' + name + '">' + options(items, value) + '</select>');
  const source = current(p);
  const s = p.settings;
  const reply = await modal('从原画生成 3D',
    select('参考原画', 'asset', assets.map((a) => [a.id, a.name]), source?.id) +
    select('图片输入', 'input', [['views', '同组正、侧、背视图'], ['active', '仅这张图片']], 'views') +
    select('建模对象', 'scope', [['whole', '整体模型'], ['parts', '已勾选的部件']], 'whole') +
    select('建模服务', 'modelService', [['auto', '自动择优'], ['tripo', 'Tripo3D'], ['meshy', 'Meshy'], ['hi3d', 'Hi3D']], s.modelService) +
    select('生成模式', 'mode', [['high', '高模'], ['low', '低模']], s.mode || 'high') +
    select('模型精度', 'geometryQuality', [['standard', '标准'], ['detailed', '超清']], s.geometryQuality || 'standard') +
    select('布线', 'topology', [['triangle', '三角面'], ['quad', '四边面']], s.topology || 'triangle') +
    field('目标面数（留空自动）', '<input type="number" name="faces" min="100" max="5000000" step="1">') +
    select('UV', 'uv', [['on', '展开'], ['off', '关闭']], 'on') +
    select('贴图', 'texture', [['on', '生成'], ['off', '关闭']], 'on') +
    select('贴图尺寸', 'textureSize', [['', '服务默认'], ['2k', '2K'], ['4k', '4K'], ['8k', '8K']], s.textureSize) +
    '<label class="preview-check"><input type="checkbox" name="pbr" checked> PBR 贴图</label>' +
    '<label class="preview-check"><input type="checkbox" name="delight"> 贴图去光</label>' +
    select('输出格式', 'format', [['glb', 'GLB'], ['fbx', 'FBX']], s.format || 'glb'),
    [['cancel', '取消', 'btn'], ['ok', '查看生成计划', 'primary']]);
  if (!reply || p !== project) return;
  const asset = p.assets.find((a) => a.id === reply.asset);
  if (!asset) throw Error('参考图已移除');
  const sameGroup = p.assets.filter((a) => a.group === asset.group && !a.partId && !a.flowSheet);
  const views = ['front', 'left', 'back', 'right'].map((role) => sameGroup.findLast((a) => a.role === role)).filter(Boolean);
  if (reply.input === 'views' && (!views.some((a) => a.role === 'front') || views.length < 2))
    throw Error('同组素材缺少多视图，请选择「仅这张图片」或补齐正视图及另一视角。');
  p.active = asset.id;
  p.group = asset.group;
  await generate({ assets: reply.input === 'active' ? [asset] : views,
    settings: { ...reply, faces: reply.faces || 'auto', pbr: !!reply.pbr, delight: !!reply.delight,
      geometryQuality: reply.mode === 'low' ? 'standard' : reply.geometryQuality,
      textureSize: reply.textureSize || undefined, format: reply.topology === 'quad' ? 'fbx' : reply.format },
    fromPreview: true });
}
async function smoothPreviewModel(model) {
  const p = project, startingGroup = p.group;
  const group = model.group || startingGroup || uid();
  let worker, result;
  busy = true;
  notice('正在计算平滑组…');
  try {
    const response = await fetch(model.src);
    if (!response.ok) throw Error('模型文件读取失败');
    const input = await response.arrayBuffer();
    if (project !== p) return;
    worker = new Worker(new URL('./smooth-glb-worker.mjs', import.meta.url), { type: 'module' });
    const { buffer, skipped } = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data);
      worker.onerror = worker.onmessageerror = () => reject(Error('无法在浏览器内处理此模型'));
      worker.postMessage(input, [input]);
    });
    const smoothed = inspectGlb(buffer);
    const src = await asData(smoothed.blob);
    if (project !== p || (model !== robotPreview && !p.models.includes(model))) return;
    result = {
      id: uid(), group, name: model.name.replace(/ · 已平滑$/, '') + ' · 已平滑',
      source: '本机自动平滑组', format: 'glb', src, stats: smoothed.stats,
      smoothedFrom: model.id, partId: model.partId ?? null,
      ...(model.assembly && { assembly: structuredClone(model.assembly) }),
    };
    p.models.push(result);
    await saveNow(p);
    if (project !== p) return;
    if (p.group === startingGroup && modelId === model.id) {
      if (p.group !== group) {
        p.group = group;
        save();
      }
      modelId = result.id;
    }
    notice(skipped > 0 ? '已保存派生模型，保留了 ' + skipped + ' 处未能平滑的网格。' : '已另存平滑 GLB。');
  } catch (error) {
    if (result) p.models = p.models.filter((item) => item !== result);
    throw error;
  } finally {
    worker?.terminate();
    busy = false;
    render();
  }
}
async function importPreviewModel() {
  const p = project;
  const reply = await modal('导入 3D 模型',
    field('本地 GLB 或 FBX', '<input type="file" name="model" accept=".glb,.fbx" required>'),
    [['cancel', '取消', 'btn'], ['ok', '导入', 'primary']]);
  if (!reply || project !== p) return;
  const file = reply.model;
  if (!file?.size || file.size > 65_000_000) throw Error('请选择 65 MB 以内的 GLB 或 FBX 文件');
  const format = /\.fbx$/i.test(file.name) ? 'fbx' : 'glb';
  let stats;
  if (format === 'fbx') {
    const header = await file.slice(0, 180).text();
    if (!/^(Kaydara FBX Binary|\s*;\s*FBX|\s*FBXHeaderExtension)/.test(header)) throw Error('无法识别 FBX 文件');
  } else stats = inspectGlb(await file.arrayBuffer()).stats;
  const src = await asData(new Blob([file], { type: format === 'fbx' ? 'application/octet-stream' : 'model/gltf-binary' }));
  if (project !== p) return;
  const id = uid(), group = p.group || uid();
  checkpoint();
  p.group = group;
  p.models.push({ id, group, name: file.name.replace(/\.(glb|fbx)$/i, ''), source: '本机导入', format, src, stats, partId: null });
  modelId = id;
  changed();
}
async function generate(nodeInput) {
  if (busy) return;
  busy = true;
  try {
    const p = project,
      kind = nodeInput || p.stage === 'model' ? 'model' : target;
    if (!current(p)) throw new Error('请先选择原画或线稿');
    if (Date.now() - (market.time || 0) > 86400000 && Date.now() - lastMarketAttempt > 600000)
      await refreshMarket();
    const plans = await planJobs(p, kind, available(), market, nodeInput);
    const missing = plans.some((v) => !v.route.connected);
    const body =
      '<div class="plan-overview"><strong>' +
      (kind === 'model' ? '模型' : '三视图') +
      '任务</strong><span>' +
      plans.length +
      ' 个</span></div>' +
      plans
        .map(
          (v) =>
            '<details class="plan-row"><summary><strong>' +
            esc(v.name) +
            '</strong><span>' +
            esc(names[v.route.provider]) +
            '</span></summary>' +
            '<p>' +
            esc(v.route.model) +
            ' · ' +
            v.refs.length +
            ' 张参考图</p>' +
            (kind === 'model'
              ? '<p>目标 ' +
                v.plan.faces.toLocaleString() +
                (v.plan.topology === 'quad' ? ' 四边面' : ' 三角面') +
                ' · ' + v.plan.format.toUpperCase() + ' · UV ' +
                (v.plan.uv ? '展开' : '关闭') +
                ' · ' +
                (v.plan.texture ? (v.plan.pbr ? 'PBR 贴图' : '贴图') +
                  (v.plan.textureSize ? ' ' + v.plan.textureSize.toUpperCase() : '') : '无贴图') +
                '</p><p>' +
                esc(v.plan.reason) +
                '</p>'
              : '') +
            '<p>' +
            esc(v.route.reasons.join(' · ')) +
            '</p></details>',
        )
        .join('') +
      '<p class="section-note">' +
      (missing ? '连接所列服务后即可提交。' : '确认后将上传参考图，使用相应供应商账户的额度。') +
      (plans.some((v) => v.route.provider === 'meshy' && kind === 'model' && v.plan.uv && !v.plan.texture)
        ? ' Meshy 纯几何 UV 展开会追加一个 UV 任务。'
        : '') +
      (plans.some((v) => v.route.provider === 'tripo' && v.plan.format === 'fbx' && v.plan.topology !== 'quad')
        ? ' Tripo 三角面 FBX 会追加一个格式转换任务，使用供应商额度。'
        : '') +
      '</p>';
    const analyzeNote =
      kind === 'views' && p.settings.autoSegment !== false && !p.part
        ? '<p class="section-note">' +
          (available().gemini
            ? '生成后会为每张视图另调用一次 Gemini（最多四次），准备候选轮廓供你提取。'
            : '生成后会在本机检测每个视角的候选轮廓。') +
          '</p>'
        : '';
    const r = await modal(kind === 'views' ? '三视图生成计划' : '模型生成计划', body + analyzeNote, [
      ['cancel', '返回编辑', 'btn'],
      ['ok', missing ? '打开服务设置' : '提交 ' + plans.length + ' 个任务', 'primary'],
    ]);
    if (!r) return;
    if (missing) {
      await services();
      return;
    }
    await queue.enqueue(nodeInput?.fromPreview ? plans.map((plan) => ({ ...plan, fromPreview: true })) : plans);
    closeSides();
    if(!nodeInput) drawer = 'history';
    render();
    notice('任务已加入生成队列');
  } finally {
    busy = false;
  }
}
async function chooseCandidate() {
  const a = current(project),
    suggestions = a?.proposals || [];
  if (!suggestions.length) return;
  const entries = [];
  for (const [i, item] of suggestions.entries()) {
    const c = await raster(a, { mask: item.mask, limit: 240, trim: true });
    entries.push(
      '<button type="button" class="proposal-choice" data-dialog="candidate-' +
        i +
        '"><img alt="" src="' +
        c.toDataURL() +
        '"><span>' +
        esc(item.name || '候选轮廓 ' + (i + 1)) +
        '</span></button>',
    );
  }
  if (a !== current(project) || panel !== 'split') return;
  const r = await modal('选择候选轮廓', entries.join(''));
  if (r && a === current(project)) return startSelection(suggestions[Number(r.choice.slice(10))]);
}
async function exportMenu() {
  const p = project,
    part = partsOf(p).find((x) => x.id === p.part),
    a = current(p),
    model = activeModel(projectModels());
  const entries = [
    ['project', '完整工程（.formlab）', 'folder'],
    ...(a ? [['image', '当前图片（PNG）', 'image']] : []),
    ...(part && a && (part.masks[a.id] || a.partId === part.id)
      ? [['part', '当前部件（透明 PNG）', 'cut']]
      : []),
    ...(model ? [['model', '当前模型（' + (model.format || 'glb').toUpperCase() + '）', 'cube']] : []),
    ...(family(p).length ? [['package', '素材组与部件（ZIP）', 'stack']] : []),
  ];
  const r = await modal(
    '导出项目',
    '<div class="menu-list">' +
      entries
        .map(
          ([k, n, i]) =>
            '<button type="button" class="btn" data-dialog="' + k + '">' + icon(i) + n + '</button>',
        )
        .join('') +
      '</div>',
  );
  if (!r) return;
  if (r.choice === 'project') return exportProject();
  if (r.choice === 'image') return exportImage();
  if (r.choice === 'part') return exportImage(part);
  if (r.choice === 'model') return exportModel();
  const files = [],
    manifest = { project: p.title, parts: [], views: [], models: [] };
  const fname = (s) =>
    String(s)
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .slice(0, 70) || 'asset';
  for (const [i, asset] of family(p).entries()) {
    const n = 'views/' + (i + 1) + '-' + fname(asset.name) + '.png';
    files.push({ name: n, blob: await asBlob(await raster(asset, { limit: Math.max(asset.w, asset.h) })) });
    manifest.views.push({ id: asset.id, role: asset.role, file: n, partId: asset.partId, imageModel: asset.imageModel });
  }
  for (const [i, part] of partsOf(p).entries()) {
    const views = [];
    for (const [id, mask] of Object.entries(part.masks)) {
      const a = p.assets.find((v) => v.id === id);
      if (!a) continue;
      const n =
        'parts/' + (i + 1) + '-' + fname(part.name) + '/' + (views.length + 1) + '-' + fname(a.role) + '.png';
      files.push({
        name: n,
        blob: await asBlob(await raster(a, { mask, limit: Math.max(a.w, a.h), trim: true })),
      });
      views.push({ role: a.role, assetId: id, file: n });
    }
    manifest.parts.push({
      id: part.id,
      name: part.name,
      position: part.position || '',
      description: part.description || '',
      settings: part.overrides ?? {},
      views,
    });
  }
  for (const [i, m] of p.models.filter((v) => v.group === p.group).entries()) {
    const n = 'models/' + (i + 1) + '-' + fname(m.name) + '.' + (m.format || 'glb'),
      r = await fetch(m.src);
    if (!r.ok) throw new Error('模型文件无法读取');
    const blob = await r.blob();
    files.push({ name: n, blob });
    manifest.models.push({
      name: m.name,
      partId: m.partId,
      source: m.source,
      stats: m.stats || (m.format === 'fbx' ? undefined : inspectGlb(await blob.arrayBuffer()).stats),
      file: n,
    });
  }
  files.push({
    name: 'manifest.json',
    blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }),
  });
  saveFile(await zipFiles(files), p.title + '-素材组.zip');
  notice('素材组已导出');
}
async function action(k) {
  if (k === 'add-flow-node') return nodeActions.act('add');
  if (k === 'prompt-templates') return togglePromptTemplates();
  if (k === 'canvas-nodes' || k === 'canvas-images') {
    closeSides(); project.canvasView = k === 'canvas-nodes' ? 'nodes' : 'images';
    board.setTool('cursor',false); render(); board.fit(); save(); return;
  }
  if (k === 'delete-images') return changeImages(board.selectedAssets());
  if (k === 'delete-selection') {
    const nodes = board.selectedNodes();
    if (nodes.some((node) => node.type === 'mesh')) return notice('请先取消选中的模型结果，再删除其他内容');
    return changeImages(board.selectedAssets(), null, nodes);
  }
  if (k.startsWith('delete-image-')) {
    const id = k.slice('delete-image-'.length);
    return changeImages(project.assets.filter((a) => a.id === id));
  }
  if (k.startsWith('match-view-')) return openView(k.slice(11));
  if (k === 'match-start') {
    const part = partsOf(project).find((v) => v.id === project.part),
      front = current(project);
    if (part && front && part.masks[front.id]) {
      launchViewMatches(part, front);
      board.fit(workflowFit());
    }
    return;
  }
  if (k === 'match-retry' || k === 'match-skip') {
    const d = selection;
    if (!d?.review || d.pending) return;
    const { part, entry } = d.review,
      front = project.assets.find((a) => a.id === part.viewMatch.sourceId);
    if (k === 'match-retry' && !entry.edited && !part.masks[d.asset.id])
      return launchViewMatches(part, front, { retryId: d.asset.id });
    if (k === 'match-skip') {
      checkpoint();
      cancelMatches((job) => job.entry === entry);
      part.viewMatch.views[d.asset.id] = { state: part.masks[d.asset.id] ? 'confirmed' : 'skipped' };
      goToFront(part);
    }
    return;
  }
  if (k === 'tool-cut' || k === 'select-piece') return startSelection();
  if (k.startsWith('selection-')) {
    const mode = k.slice(10);
    if (!selection) return;
    if (mode === 'cancel') {
      if (selection.review) return goToFront(selection.review.part);
      discardSelection();
      render();
      return;
    }
    if (mode === 'extract') return extractSelection();
    if (mode === 'undo' || mode === 'redo') return undoSelection(mode === 'redo');
    if (
      !selection.pending &&
      (mode === 'lasso' ||
        mode === 'regions' ||
        (selection.review && (mode === 'add' || (mode === 'subtract' && selection.hasPixels))))
    ) {
      const leavingRegions = selection.mode === 'regions';
      selection.mode = mode;
      stopSelectionAI();
      render();
      if (leavingRegions) $('#inspector [data-action="selection-regions"]')?.focus({ preventScroll: true });
    }
    return;
  }
  if (k.startsWith('open-')) return openWorkflow(k.slice(5));
  if (k.startsWith('review-')) {
    const id = k.slice(7);
    selectAsset(id, false);
    resultSource = null;
    return openWorkflow('split', false);
  }
  if (k.startsWith('tool-')) {
    discardSelection();
    if (project.stage === 'model') stage(orientations.includes(current(project)?.role) ? 'views' : 'concept');
    const v = k.slice(5);
    if (v === 'crop') {
      if (!current(project)) throw new Error('请先选择一张图片');
      closeSides();
      render();
      board.fit('one');
    }
    board.setTool(v);
    return;
  }
  if (k.startsWith('part-edit-')) return partEdit(k.slice(10));
  if (k.startsWith('showmodel-')) {
    modelId = k.slice(10);
    const m = project.models.find((v) => v.id === modelId);
    if (m?.format === 'fbx') return exportModel(m);
    if (m && m.group !== project.group) {
      project.group = m.group;
      project.active = family(project)[0]?.id;
      project.part = m.partId ?? null;
    }
    stage('model');
    return;
  }
  if (k.startsWith('showviews-')) {
    const a = project.assets.find((v) => v.jobId === k.slice(10));
    if (a) {
      selectAsset(a.id, false);
      closeSides();
      render();
      requestAnimationFrame(() => board.fit('job'));
    }
    return;
  }
  if (k.startsWith('resume-') || k.startsWith('recover-')) {
    const j = project.jobs.find((v) => v.id === k.slice(k.indexOf('-') + 1));
    if (!j) return;
    if (!available()[j.provider]) {
      await services();
      if (!available()[j.provider]) return;
    }
    if (k.startsWith('recover-')) {
      const r = await modal(
        '关联已提交的任务',
        field('供应商任务编号', input('id', '', 'required pattern="[a-zA-Z0-9_-]{5,128}"')),
        [
          ['cancel', '取消', 'btn'],
          ['ok', '恢复查询', 'primary'],
        ],
      );
      if (!r) return;
      j.remote = r.id;
    }
    if (!j.remote) {
      const r = await modal(
        '继续提交任务',
        '<p>该任务尚未取得供应商编号。继续会把已准备的图片提交给 ' + esc(names[j.provider]) + '。</p>',
        [
          ['cancel', '取消', 'btn'],
          ['ok', '提交', 'primary'],
        ],
      );
      if (!r) return;
    }
    j.state = j.remote ? 'running' : 'queued';
    j.error = '';
    j.pollFailures = 0;
    await saveNow();
    queue.schedule();
    render();
    return;
  }
  switch (k) {
    case 'toggle-library':
      return openDrawer('assets');
    case 'more':
      return openDrawer('more');
    case 'history':
      return openDrawer('history');
    case 'close-sides':
      return dismiss();
    case 'image-info':
      return imageInfo();
    case 'preview-workspace':
      return stage('model');
    case 'back-nodes':
      project.canvasView='nodes';
      return stage('concept');
    case 'back-canvas':
      return stage('concept');
    case 'export-model':
      return exportModel(previewModel(projectModels()));
    case 'make-pieces':
      return makePieces();
    case 'retry-pieces':
      return makePieces(true);
    case 'back-review':
      resultSource = null;
      render();
      return;
    case 'home-fit':
      closeSides();
      render();
      board.fit();
      return;
    case 'view-pieces':
      closeSides();
      render();
      board.fit('pieces');
      return;
    case 'active-work':
      if (activity) {
        selectAsset(activity.assetId, false);
        openWorkflow('split', false);
      }
      return;
    case 'arrange-row':
      return board.arrange(false);
    case 'optimize-layout':
      return board.optimize();
    case 'unify-size':
      return board.arrange(true);
    case 'zoom-in':
      board.zoom(1.22);
      return;
    case 'zoom-out':
      board.zoom(1 / 1.22);
      return;
    case 'fit':
      board.fit('all');
      return;
    case 'mask-toggle':
      project.part = null;
      board.toggleMasks();
      save();
      return;
    case 'import-options':
      pendingRole = 'configure';
      chooseImages();
      return;
    case 'import':
      pendingRole = null;
      chooseImages();
      return;
    case 'services':
      return services();
    case 'market':
      return marketDialog();
    case 'project-menu':
      return projectMenu();
    case 'export-menu':
      return exportMenu();
    case 'recognize':
      if (!busy) return recognize();
      return;
    case 'proposals':
      return chooseCandidate();
    case 'generate':
      return generate();
    case 'undo':
      return undo();
    case 'redo':
      return undo(true);
    case 'help':
      return modal(
        '画布快捷键',
        [
          ['拖动圆点', '从节点右侧输出连接到左侧输入'],
          ['点击输入行', '选择图片、提示词或断开连接'],
          ['V', '选择工具 · 从画布空白处拖动可框选节点和图片'],
          ['Shift + 拖框', '保留已选图片，追加框内图片'],
          ['Alt + 拖框', '从当前选择中移除框内图片'],
          ['Shift + 单击', '逐张多选图片'],
          ['Delete / Backspace', '删除选中的节点或图片'],
          ['H / 空格', '平移画布'],
          ['滚轮 / 双指', '以指针为中心缩放'],
          ['K', '选择部件，使用智能套索圈选'],
          ['Shift + 圈选', '添加到当前选区'],
          ['Alt + 圈选', '从当前选区扣除'],
          ['C', '框选裁出独立视图'],
          ['F', '显示全部素材'],
          ['Ctrl + Z', '撤销'],
          ['Ctrl + Shift + Z', '重做'],
          ['Esc', '返回选择工具'],
        ]
          .map(
            ([a, b]) => '<div class="help-row"><span>' + b + '</span><kbd class="kbd">' + a + '</kbd></div>',
          )
          .join(''),
      );
  }
}
function bind() {
  document.addEventListener('input', (e) => {
    const key = e.target.dataset.selectionField;
    if (!selection || !key) return;
    if (key === 'lassoOperation') {
      selection.lassoOperation = e.target.value;
      board.render();
    }
    if (Object.hasOwn(toolSizes, key)) {
      selection[key] = preferredSizes[key] = e.target.valueAsNumber;
      e.target.closest('label').querySelector('output').textContent = selection[key] + ' px';
    }
    if (key === 'name') selection.name = e.target.value;
    if (key === 'link') {
      selection.link = e.target.value;
      render();
    }
  });
  document.addEventListener('click', async (e) => {
    if (e.target.closest('dialog') || !writing) return;
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.action) await action(b.dataset.action);
      else if (b.dataset.asset) selectAsset(b.dataset.asset);
      else if (b.dataset.model) {
        modelId = b.dataset.model;
        stage('model');
      } else if (b.dataset.part) {
        project.part = project.part === b.dataset.part ? null : b.dataset.part;
        changed();
      } else if (b.dataset.importRole) {
        pendingRole = b.dataset.importRole;
        chooseImages();
      }
    } catch (err) {
      notice(err.message);
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.closest('dialog') || !writing) return;
    if (selection && Object.hasOwn(toolSizes, el.dataset.selectionField)) {
      putSaved({ ...preferredSizes }, 'selection-tool-sizes').catch(() => {});
      return;
    }
    if (el.dataset.editPart && ['name', 'position', 'description'].includes(el.dataset.property)) {
      const part = partsOf(project).find((v) => v.id === el.dataset.editPart);
      if (!part) return;
      const key = el.dataset.property,
        val = el.value.trim();
      if (key === 'name' && !val) {
        el.value = part.name;
        return;
      }
      if (part[key] !== val) {
        checkpoint();
        part[key] = val;
        if (key === 'name') {
          for (const a of project.assets) if (a.generatedPiece && a.partId === part.id) a.name = val;
          for (const label of document.querySelectorAll('[data-part-label]'))
            if (label.dataset.partLabel === part.id) label.textContent = val;
        }
        save();
      }
      return;
    }
    if (el.hasAttribute('data-role-edit')) {
      const a = current(project);
      if (a) {
        checkpoint();
        if (a.role !== el.value) forgetAssetMatches(a.id);
        a.role = el.value;
        if (!a.partId) a.name = roles[el.value];
        changed();
      }
    }
    if (el.dataset.setting) {
      const k = el.dataset.setting;
      if (k === 'faceMode') project.settings.faces = el.value === 'auto' ? 'auto' : 30000;
      else project.settings[k] = el.value;
      if (k === 'uv' && el.value === 'off') project.settings.texture = 'off';
      if (k === 'texture' && el.value === 'on') project.settings.uv = 'on';
      changed();
    }
    if (el.hasAttribute('data-face-input')) {
      const n = Number(el.value);
      if (!Number.isInteger(n) || n < 100 || n > 5000000) {
        notice('目标面数范围为 100 到 5,000,000');
        render();
      } else {
        project.settings.faces = n;
        changed();
      }
    }
    if (el.dataset.include) {
      const part = partsOf(project).find((v) => v.id === el.dataset.include);
      if (part) {
        part.include = el.checked;
        changed();
      }
    }
    if (el.hasAttribute('data-auto-segment')) {
      project.settings.autoSegment = el.checked;
      changed();
    }
  });
  $('#project-file').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const doc = validateProject(JSON.parse(await f.text()));
      doc.id = uid();
      for (const j of doc.jobs) if (['queued', 'running'].includes(j.state)) j.state = 'paused';
      await switchDoc(doc);
      notice('已打开工程副本');
    } catch (err) {
      notice(err.message);
    }
  };
  for (const ev of ['dragover', 'drop'])
    $('#board').addEventListener(ev, (e) => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      if (ev === 'drop') uploadImageAssets([...e.dataTransfer.files]).then(loadImages).catch((err) => notice(err.message));
    });
  window.addEventListener('keydown', (e) => {
    if ($('#dialog').open || !writing || e.isComposing || e.target.isContentEditable) return;
    if (e.key === 'Escape' && promptTemplates?.isOpen()) {
      e.preventDefault();
      closePromptTemplates(true);
      return;
    }
    if (e.target.closest('#prompt-templates') ||
        (e.key === ' ' && e.target.closest('[data-action=prompt-templates]'))) return;
    const field = e.target.closest('input,select,textarea,model-viewer');
    if (
      selection &&
      selection.mode !== 'regions' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.shiftKey &&
      (e.code === 'BracketLeft' || e.code === 'BracketRight')
    ) {
      const slider = $('#inspector .brush-size input');
      if (slider && (!field || field === slider)) {
        e.preventDefault();
        if (e.code === 'BracketLeft') slider.stepDown();
        else slider.stepUp();
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
    }
    if (field) return;
    const key = e.key.toLowerCase();
    const undoKey = (e.ctrlKey || e.metaKey) && key === 'z';
    if (key === 'escape' && board.cancelLink()) { e.preventDefault(); return; }
    if ((['escape', 'delete', 'backspace'].includes(key) || undoKey) && board.cancelMarquee()) {
      e.preventDefault();
      return;
    }
    if (selection?.mode === 'lasso' && (key === 'shift' || key === 'alt') && !e.ctrlKey && !e.metaKey) {
      board.lassoKeys(e);
      if (key === 'alt') e.preventDefault();
      return;
    }
    if (key === 'alt' && board.getTool() === 'cursor' && project.stage !== 'model' && !e.ctrlKey && !e.metaKey)
      e.preventDefault();
    if (undoKey) {
      e.preventDefault();
      undo(e.shiftKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (key === 'delete' || key === 'backspace') {
      const card = e.target.closest('.flow-card');
      if (card || e.target.closest('.flow-port')) {
        e.preventDefault();
        if (card && !e.target.closest('.flow-port') && !e.shiftKey && !e.repeat && !selection) {
          if (board.selectedNodes().some((node) => node.id === card.dataset.flowId)) {
            action('delete-selection').catch((err) => notice(err.message));
            return;
          }
          const node = project.flow?.nodes.find((n) => n.id === card.dataset.flowId);
          nodeActions.act('remove', node).catch((err) => notice(err.message));
        }
        return;
      }
      const row = e.target.closest('[data-library-asset]');
      if (e.shiftKey || selection || project.stage === 'model' || (drawer && !row)) return;
      const hasNodes = !row && board.selectedNodes().length > 0;
      if (!row && ((!current(project) && !hasNodes) || e.target.closest('#inspector') || board.getTool() === 'crop')) return;
      e.preventDefault();
      if (!e.repeat) {
        const command = row ? 'delete-image-' + row.dataset.libraryAsset : hasNodes ? 'delete-selection' : 'delete-images';
        action(command).catch((err) => notice(err.message));
      }
      return;
    }
    if (selection?.mode === 'regions') {
      if (key === 'escape') {
        e.preventDefault();
        action('selection-lasso').catch((err) => notice(err.message));
      }
      return;
    }
    if (key === ' ') {
      e.preventDefault();
      board.space(true);
      return;
    }
    const op = {
      v: 'tool-cursor',
      h: 'tool-hand',
      k: 'tool-cut',
      c: 'tool-crop',
      f: 'fit',
      escape: selection ? 'selection-cancel' : panel || drawer ? 'close-sides' : 'tool-cursor',
    }[key];
    if (op) {
      e.preventDefault();
      action(op).catch((err) => notice(err.message));
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') board.space(false);
    if (e.key === 'Shift' || e.key === 'Alt') board.lassoKeys(e);
  });
  window.addEventListener('blur', () => {
    board.cancelMarquee();
    board.space(false);
    board.lassoKeys();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && writing) saveNow().catch(() => {});
  });
  new ResizeObserver(() => {
    if (project.stage !== 'model') board.fit(panel ? workflowFit() : 'group');
  }).observe($('#board'));
}
const isRetiredExample = (entry) =>
  entry?.example === 'cartographer' && (entry.title ?? entry.name) === '山行绘图师';

async function start() {
  const sizes = await getSaved('selection-tool-sizes').catch(() => null);
  for (const [key, spec] of Object.entries(toolSizes)) {
    const value = sizes?.[key];
    if (Number.isInteger(value) && value >= 1 && value <= spec.max) preferredSizes[key] = value;
  }
  const last = await getSaved('last').catch(() => null);
  recent = ((await getSaved('recent').catch(() => [])) || []).filter((entry) => !isRetiredExample(entry));
  try {
    let saved = last ? await getSaved('doc/' + last) : null;
    if (isRetiredExample(saved)) {
      recent = recent.filter((entry) => entry.id !== saved.id);
      saved = null;
      for (const entry of recent) {
        const candidate = await getSaved('doc/' + entry.id);
        if (candidate && !isRetiredExample(candidate)) {
          saved = candidate;
          break;
        }
      }
    }
    if (saved) project = validateProject(saved);
  } catch (e) {
    notice(e.message);
  }
  market = (await getSaved('market').catch(() => null)) || baseline;
  const robotLayers = await getSaved(robotLayerKey).catch(() => null);
  if (Array.isArray(robotLayers)) robotPreview.assembly.hiddenLayers = robotLayers;
  try {
    const services = await (await fetch('/api/tools/formlab/services')).json();
    envKeys = services.configured || {};
    tuanjieEnabled = services.tuanjie === true && /Windows/.test(navigator.userAgent);
  } catch {}
  serviceKeys = await loadServiceCredentials(connectionProviders);
  modelPreview=setupModelPreview($('#model-area'),{
    sendTuanjie: tuanjieEnabled ? async (model, status) => {
      const { sendToTuanjie } = await import('./dcc-handoff.mjs');
      return sendToTuanjie({ modal, status }, model);
    } : undefined,
    notice,save:saveFile,models:()=>[...projectModels(),robotPreview],
    selectModel:id=>{modelId=id;render();},
    layersChanged(model, hidden) {
      if (model !== robotPreview && !project.models.includes(model)) return;
      if (hidden.length) model.assembly.hiddenLayers = hidden;
      else delete model.assembly.hiddenLayers;
      if (model === robotPreview) putSaved(hidden, robotLayerKey).catch(() => notice('本机图层状态保存失败'));
      else save();
    },
    processStatus(model) {
      return project.jobs.findLast((j) => j.process?.modelId === model.id || (j.fromPreview && j.group === project.group));
    },
    async process(actionName, model) {
      if (!writing || busy) return;
      if (actionName === 'import-model') return importPreviewModel();
      if (actionName === 'process-views' || actionName === 'process-split') {
        const asset = current(project) || project.assets.find((a) => a.group === project.group && !a.partId);
        if (!asset) throw Error('请先在画布导入原画');
        selectAsset(asset.id, false);
        return openWorkflow(actionName === 'process-views' ? 'views' : 'split', false);
      }
      if (actionName === 'generate-model') return generateFromPreview();
      if (actionName === 'process-member-3d') {
        const { openMember3D } = await import('./member-3d.mjs?v=5');
        return openMember3D({ modal, notice, collectMemberResults, project: () => project });
      }
      if (actionName === 'process-assembly') return assembleFromPreview();
      if (actionName === 'process-smooth') return smoothPreviewModel(model);
      if (actionName === 'process-result') {
        const j = project.jobs.findLast((v) => v.process?.modelId === model.id || (v.fromPreview && v.group === project.group));
        const result = project.models.find((m) => m.id === j?.resultId);
        if (result) {
          project.group = result.group;
          modelId = result.id;
          render();
        }
        return;
      }
      const type = actionName.slice('process-'.length);
      if (project.jobs.some((j) => j.process?.modelId === model.id && ['queued', 'submitting', 'running'].includes(j.state)))
        throw Error('这个模型还有处理任务正在运行');
      return configureProcessing({ project: () => project, available, modal, services, notice, enqueue: queue.enqueueProcessing }, model, type);
    },
    textureTools: (model, image) => textureTools({ modal, save: saveFile }, model, image),
  });
  promptTemplates = setupPromptTemplates($('#prompt-templates'), {
    notice, close: () => closePromptTemplates(true), insert: insertPromptTemplate, insertWorkflow: insertWorkflowTemplate,
  });
  siteImages = createSiteImages({ project: () => project, save: saveNow, render, modal, notice, checkpoint,
    busy: on => { busy = on; } });
  nodeActions = flowActions({
    project: () => project, board: () => board, checkpoint, changed, render, modal, notice,
    nodeRemoved: node => { if (flowSession === node) closeSides(); },
    services, configured: (provider) => available()[provider], busy: on => { busy=on; }, isBusy: () => busy,
    siteImages, import: () => action('import-options'),
    crop: async (n,a) => { selectAsset(a.id,false); await action('tool-crop'); flowSession=n; },
    split: (n,a) => { selectAsset(a.id,false); openWorkflow('split',false); flowSession=n; },
    model: (n,assets) => { selectAsset(assets[0].id,false); return generate({id:n.id,settings:n.settings,assets}); },
    assemble,
    showModel: id => action('showmodel-'+id),
  });
  board = setupBoard({
    nodeAction: (...args) => nodeActions.act(...args).catch(e=>notice(e.message)),
    nodeRunning: id => nodeActions.running(id),
    project: () => project,
    templatesOpen: () => promptTemplates.isOpen(),
    selection: () => selection,
    beginStroke,
    crossPart,
    openView: (id) => openView(id).catch((err) => notice(err.message)),
    notice,
    select: selectAsset,
    commitSelection: commitCanvasSelection,
    deselect: () => {
      closeSides();
      project.active = null;
      project.part = null;
      resultSource = null;
      render();
      save();
    },
    changed,
    checkpoint,
    draw: applyCut,
  });
  regionEditor = setupRegionEditor($('#region-workspace'), (d, frame) => {
    if (selection !== d || d.mode !== 'regions' || d.pending) return;
    beginStroke();
    rememberSelection(d, frame);
    render();
  }, {
    available: () => available().gemini,
    connect: services,
    notice,
    complete: async (d, frame, signal) => {
      const mask = { src: selectionCanvas(d.source, frame.bits).toDataURL() };
      const linked = partsOf(project).find((part) => part.id === d.link);
      const info = linked || frame.candidate;
      const part = { name: d.name.trim() || info?.name || '所选部件', position: info?.position,
        description: info?.description, masks: { [d.asset.id]: mask } };
      const { body, crop } = await partImageReference(d.asset, part);
      signal.throwIfAborted();
      const reply = await request('part-image', { ...body, completeStructure: true }, serviceKeys, false, signal);
      signal.throwIfAborted();
      return alignedPartCanvas(reply, crop, body.backdrop);
    },
  });
  queue = runner({
    project: () => project,
    keys: () => serviceKeys,
    available,
    saveNow,
    notice,
    render,
    processingSource: (id) => id === robotPreview.id ? robotPreview : null,
    collected: (p) => {
      if (p === project) {
        history = [];
        future = [];
      }
    },
  });
  if (navigator.locks) {
    let decide;
    const acquired = new Promise((r) => (decide = r));
    navigator.locks.request('formlab-editor-v1', { ifAvailable: true }, (lock) => {
      decide(!!lock);
      if (lock) return new Promise((r) => (releaseEditor = r));
    });
    writing = await acquired;
    if (!writing) {
      document.querySelector('#app').inert = true;
      saveLabel = '另一标签页正在编辑';
    }
  }
  bind();
  render();
  requestAnimationFrame(() => board.fit());
  if (writing) {
    await saveNow().catch(() => {});
    queue.schedule();
  } else {
    const result = await modal(
      '此工作台已在另一标签页打开',
      '<p>请在原标签页继续编辑。关闭原标签页后，可重新载入此页来接管本机工程。</p>',
      [['ok', '重新载入', 'primary']],
    );
    if (result) location.reload();
    else navigator.locks.request('formlab-editor-v1', () => location.reload());
    return;
  }
  if (!market.time || Date.now() - market.time > 86400000) refreshMarket();
  await siteImages.refresh().then(() => siteImages.restore()).catch(error => notice(error.message));
}
start().catch((e) => {
  document.querySelector('#board').textContent = '无法打开工作台 · ' + e.message;
  notice(e.message);
});
