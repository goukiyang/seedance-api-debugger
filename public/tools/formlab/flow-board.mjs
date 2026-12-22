import { icon, esc } from './icons.mjs';
import { editHeight, editMode, sourceLayout } from './image-edit.mjs';
import { editorShell, updateEditor, editControl } from './image-edit-controls.mjs';
import { generationStatus, latestModelJobs, nodeGeneration, hasUnconfirmedImages } from './flow-status.mjs';
import { orientations, roles } from './routing.mjs';
import { imageModel, imageOptions, imageSizes, imageRatios, imageCounts, imageSizeLabels, maxImageReferences, imageOptionIssue } from './image-models.mjs';
import { modelControls } from './model-node-controls.mjs';
import { faceRange } from './model-options.mjs';
import {
  addNode,
  assemblyInputs,
  assetKey,
  canvasSelectionTypes,
  connect,
  edgeIssue,
  inputImages,
  imageOutputs,
  nodeTitle,
  nodeTypes,
  syncFlow,
  wiredNodes,
} from './workflow.mjs';

const ns = 'http://www.w3.org/2000/svg';
const primary = (action, glyph, label, disabled = false) =>
  '<button type="button" class="flow-primary" data-flow-run="' +
  action +
  '"' +
  (disabled ? ' disabled' : '') +
  '>' +
  icon(glyph, 15) +
  esc(label) +
  '</button>';
function port(n, side, slot, y, name) {
  const label = (side === 'out' ? '输出' : '输入') + ' · ' + name;
  return (
    '<button type="button" class="flow-port ' +
    side +
    ' ' +
    slot +
    '" data-pin="' +
    side +
    '" data-slot="' +
    slot +
    '" data-flow-id="' +
    esc(n.id) +
    '" style="top:' +
    y +
    'px" title="' +
    esc(label) +
    '" aria-label="' +
    esc(label) +
    '"></button>'
  );
}
function inputRow(g, n, slot) {
  const count = wiredNodes(g, n, slot).length;
  return (
    '<button type="button" class="flow-input" data-flow-input="' +
    slot +
    '"><span>' +
    icon(({ text: 'pencil', model: 'cube', image: 'image' })[slot], 13) +
    ({ text: n.type === 'generate' ? '输入 · 提示词' : '提示词',
      model: '输入 · 模型', image: n.type === 'model' ? '输入 · 图片' : '图片' })[slot] +
    '</span><small>' +
    count +
    (slot === 'model' ? ' 路输入' : ' / ' + nodeTypes[n.type].inputs[slot]) +
    '</small>' +
    icon('down', 12) +
    '</button>'
  );
}
function imageReferences(n, images) {
  const open = !!n.referencesOpen;
  return '<button type="button" class="flow-input" data-flow-run="image-references" aria-expanded="' + open +
    '"><span>' + icon('image', 13) + '输入 · 图片</span><small>' + images.length + ' / ' + maxImageReferences +
    '</small>' + icon('down', 12) + '</button>' +
    (open ? '<div class="flow-reference-list" aria-label="参考图">' +
      Array.from({ length: maxImageReferences }, (_, index) => {
        const image = images[index];
        return '<button type="button" class="flow-reference-row" data-flow-input="image" title="' +
          esc(image ? '管理参考图连接 · ' + image.name : '连接参考图') +
          '"><span>图片 ' + (index + 1) + '</span>' +
          (image ? '<img data-view-ref="' + esc(image.id) + '" alt="" draggable="false"><small>' +
            esc(image.name) + '</small>' : icon('plus', 12)) + '</button>';
      }).join('') + '</div>' : '') +
    (images.length > maxImageReferences ? '<p class="flow-reference-limit">最多支持 ' + maxImageReferences +
      ' 张参考图，请调整输入。</p>' : '');
}
function imageParameters(n, model, running) {
  const settings = imageOptions(n.imageOptions, model);
  const open = !!n.imageParamsOpen;
  const select = (key, name, values, label = String) =>
    '<label><span>' + name + '</span><select aria-label="' + name + '" data-image-setting="' + key + '"' +
    (running ? ' disabled' : '') + '>' + (values.includes(settings[key]) ? '' : '<option selected value="' + esc(settings[key]) + '">' + esc(settings[key]) + '（当前不可用）</option>') + values.map((v) =>
      '<option value="' + esc(v) + '"' + (v === settings[key] ? ' selected' : '') + '>' +
      esc(label(v)) + '</option>').join('') + '</select></label>';
  return '<div class="flow-image-field"><span>参数</span><button type="button" class="flow-input" ' +
    'data-flow-run="image-params" aria-expanded="' + open + '"><span>' +
    settings.count + ' 张 · ' + settings.quality + ' · ' + (imageSizeLabels[settings.size] || settings.size) + ' · ' + settings.ratio +
    '</span>' + icon('down', 12) + '</button></div>' +
    (open ? '<div class="flow-image-parameters">' +
      select('count', '生成张数', imageCounts) +
      select('quality', '画质', model?.qualities || []) +
      select('size', '分辨率', imageSizes(model, settings.ratio, settings.quality), (v) => imageSizeLabels[v] || v) +
      select('ratio', '画面比例', ['auto', ...(model?.aspect_ratios || imageRatios)]) + '</div>' : '');
}
const row = (label, value) =>
  '<div class="flow-value"><span>' + label + '</span><strong>' + esc(value) + '</strong></div>';
function splitPartList(n, parts) {
  if (!parts.length) return row('部件清单', '0 个部件');
  const id = 'flow-parts-' + esc(n.id);
  return '<button type="button" class="flow-input flow-parts-trigger" popovertarget="' + id +
    '"><span>部件清单</span><small>' + parts.length + ' 个部件</small>' + icon('down', 12) +
    '</button><div id="' + id + '" class="flow-parts-popover" popover tabindex="0" aria-label="部件清单">' +
    '<ul>' + parts.map((part) => {
      const color = /^#[a-f0-9]{6}$/i.test(part.color) ? part.color : '#84afbb';
      return '<li><i class="swatch" style="--sw:' + color + '" aria-hidden="true"></i>' +
        '<span>' + esc(part.name) + '</span></li>';
    }).join('') + '</ul></div>';
}
const viewRole = (a) => (a && orientations.includes(a.role) && a.role !== 'unknown' ? roles[a.role] : '');
const viewThumb = (a) =>
  '<figure class="flow-view-thumb" title="' +
  esc(a.name) +
  '"><img data-view-ref="' +
  esc(a.id) +
  '" alt="' +
  esc(a.name) +
  '" draggable="false"><figcaption>' +
  esc(viewRole(a) || a.name) +
  '</figcaption></figure>';
const hasGeneration = (type) => ['generate', 'split', 'model', 'assemble'].includes(type);

export function setupFlowBoard(world, board, api) {
  const wireLayer = document.createElementNS(ns, 'svg'),
    cards = new Map(),
    paths = new Map(),
    labels = new Map(),
    labelLayer = document.createElement('div');
  wireLayer.classList.add('flow-wires');
  wireLayer.setAttribute('aria-hidden', 'true');
  labelLayer.className = 'flow-wire-labels';
  labelLayer.setAttribute('aria-hidden', 'true');
  world.prepend(wireLayer, labelLayer);
  let p,
    g,
    enabled = false,
    lookup = new Map(),
    pictures = new Map(),
    mediaInputs = new Map(),
    statuses = new Map(),
    pin = null,
    frame = 0,
    projectId;
  const meshObserver = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries)
        if (isIntersecting && target._meshSource) {
          meshObserver.unobserve(target);
          const source = target._meshSource,
            viewer = target.querySelector('model-viewer');
          const live = () =>
            target.isConnected &&
            target._meshSource === source &&
            viewer === target.querySelector('model-viewer');
          (async () => {
            await import('./vendor/model-viewer.min.js');
            if (!live()) return;
            if (source.startsWith('data:')) {
              const blob = await (await fetch(source)).blob();
              if (!live()) return;
              target._meshURL = URL.createObjectURL(blob);
            }
            viewer.addEventListener(
              'load',
              () => {
                if (live()) target.classList.add('mesh-ready');
              },
              { once: true },
            );
            viewer.src = target._meshURL || source;
          })().catch(() => {
            /* The full model remains available through the result button. */
          });
        }
    },
    { root: board },
  );
  function clearMesh(el) {
    meshObserver.unobserve(el);
    if (el._meshURL) URL.revokeObjectURL(el._meshURL);
    el._meshSource = null;
    el._meshURL = null;
    el.classList.remove('mesh-ready');
  }
  function box(n) {
    if (n.type !== 'asset') {
      const s = nodeTypes[n.type];
      const h =
        n.type === 'edit'
          ? editHeight(n)
          : hasGeneration(n.type)
            ? cards.get(n.id)?.offsetHeight || s.height
            : s.height;
      return { x: n.x, y: n.y, w: s.width, h };
    }
    const a = pictures.get(n.ref),
      size = n.size;
    return { x: n.x, y: n.y, w: size * Math.min(1, a.w / a.h), h: size * Math.min(1, a.h / a.w) };
  }
  function point(n, side, slot) {
    const media = ['asset', 'mesh', 'sheet'].includes(n.type);
    const size = media ? box(n) : nodeTypes[n.type];
    const y = media ? size.h / 2 : side === 'out' ? 23 :
      cards.get(n.id)?._inputOffsets?.[slot] ?? (slot === 'text' ? 97 : 63);
    return [n.x + (side === 'out' ? (media ? size.w : size.width) : 0), n.y + y];
  }
  const path = (a, b) => {
    const dx = Math.max(44, Math.min(260, Math.abs(b[0] - a[0]) * 0.52));
    return (
      'M' +
      a[0] +
      ' ' +
      a[1] +
      ' C' +
      (a[0] + dx) +
      ' ' +
      a[1] +
      ' ' +
      (b[0] - dx) +
      ' ' +
      b[1] +
      ' ' +
      b[0] +
      ' ' +
      b[1]
    );
  };
  function detour(row, start, end, lanes) {
    const [sx, sy] = start, [ex, ey] = end;
    const between = row.filter((node) => node.x >= sx && node.x < ex);
    if (!between.length) return null;
    const first = between[0], last = between.at(-1);
    const lastRight = last.x + box(last).w;
    if (first.x - sx < 12 || ex - lastRight < 12) return null;
    const left = (sx + first.x) / 2;
    const right = (ex + lastRight) / 2;
    let index = lanes.findIndex((used) => used.every(([a, b]) => ex + 16 <= a || sx >= b + 16));
    if (index < 0) {
      index = lanes.length;
      lanes.push([]);
    }
    lanes[index].push([sx, ex]);
    const y = first.y - 36 - 14 * index;
    // Keep the horizontal section above the cards between the two ports.
    const d = `M${sx} ${sy} C${left} ${sy} ${left} ${y} ${left} ${y} H${right} C${right} ${y} ${right} ${ey} ${ex} ${ey}`;
    return { d, left, right, y };
  }
  function wires() {
    frame = 0;
    if (!enabled) return;
    const active = new Set();
    function line(key, d, kind) {
      let el = paths.get(key);
      if (!el) {
        el = document.createElementNS(ns, 'path');
        el.setAttribute('class', 'flow-line ' + kind);
        paths.set(key, el);
        wireLayer.append(el);
      }
      active.add(key);
      if (el.getAttribute('d') !== d) el.setAttribute('d', d);
    }
    const rows = new Map(), aboveRow = new Map();
    for (const node of g.nodes) {
      if (!rows.has(node.y)) rows.set(node.y, []);
      rows.get(node.y).push(node);
    }
    for (const row of rows.values()) row.sort((a, b) => a.x - b.x);
    const labeled = new Set();
    for (const e of g.edges) {
      const a = lookup.get(e.from),
        b = lookup.get(e.to);
      if (!a || !b) continue;
      const start = point(a, 'out'),
        end = point(b, 'in', e.slot);
      let route;
      if (a.y === b.y && start[0] < end[0]) {
        if (!aboveRow.has(a.y)) aboveRow.set(a.y, []);
        route = detour(rows.get(a.y), start, end, aboveRow.get(a.y));
      }
      line(e, route?.d ?? path(start, end), e.slot === 'text' ? 'text-line' : e.slot === 'model' ? 'model-line' : '');
      const text =
        a.type === 'asset'
          ? viewRole(pictures.get(a.ref))
          : e.slot === 'image' && a.type === 'edit'
            ? [...new Set(imageOutputs(p, a).map(viewRole).filter(Boolean))].join(' / ')
            : e.slot === 'model' ? '模型' : '';
      if (!text) continue;
      labeled.add(e);
      let label = labels.get(e);
      if (!label) {
        label = document.createElement('span');
        label.classList.add('flow-wire-label');
        labelLayer.append(label);
        labels.set(e, label);
      }
      if (label.textContent !== text) label.textContent = text;
      const t = b.type === 'model' ? 0.68 : b.type === 'split' ? 0.27 : 0.5;
      if (route) {
        label.style.left = route.left + (route.right - route.left) * t + 'px';
        label.style.top = route.y + 'px';
        continue;
      }
      const u = 1 - t,
        blend = t * t * (3 - 2 * t);
      const bend = Math.max(44, Math.min(260, Math.abs(end[0] - start[0]) * 0.52));
      label.style.left = start[0] + (end[0] - start[0]) * blend + 3 * bend * t * u * (u - t) + 'px';
      label.style.top = start[1] + (end[1] - start[1]) * blend + 'px';
    }
    for (const [edge, label] of labels)
      if (!labeled.has(edge)) {
        label.remove();
        labels.delete(edge);
      }
    if (pin && lookup.has(pin.from) && pin.end)
      line('drag', path(point(lookup.get(pin.from), 'out'), pin.end), 'live');
    for (const [key, el] of paths)
      if (!active.has(key)) {
        el.remove();
        paths.delete(key);
      }
  }
  function rewire() {
    if (enabled && !frame) frame = requestAnimationFrame(wires);
  }
  function local(x, y) {
    const rect = board.getBoundingClientRect(),
      cam = api.camera();
    return [(x - rect.left - cam.x) / cam.z, (y - rect.top - cam.y) / cam.z];
  }
  function releasePin() {
    pin = null;
    world.classList.remove('linking');
    world.querySelectorAll('.flow-port.armed').forEach((e) => e.classList.remove('armed'));
    rewire();
  }
  function record(from, to, slot) {
    try {
      const msg = edgeIssue(g, from, to, slot);
      if (msg) throw Error(msg);
      api.checkpoint();
      connect(g, from, to, slot);
      api.changed();
    } catch (e) {
      api.notice(e.message);
    }
    releasePin();
  }
  function markup(n) {
    const spec = nodeTypes[n.type],
      ins = spec.inputs || {},
      entries = Object.keys(ins);
    const title = nodeTitle(p, n),
      imageCount = entries.includes('image') ? wiredNodes(g, n, 'image').length : 0;
    if (n.type === 'sheet')
      return (
        '<div class="flow-media-label">' +
        icon('views', 14) +
        esc(title) +
        '</div><div class="flow-sheet-images">' +
        n.refs
          .map((id) => pictures.get(id))
          .filter(Boolean)
          .map(viewThumb)
          .join('') +
        '</div>' +
        port(n, 'in', 'source', spec.height / 2, '图片来源') +
        port(n, 'out', 'image', spec.height / 2, title)
      );
    if (n.type === 'mesh') {
      const m = p.models.find((m) => m.id === n.ref);
      const fbx = m.format === 'fbx';
      return (
        '<div class="flow-media-label">' +
        icon('cube', 14) +
        (m.assembly ? '组装结果' : '模型结果') + '</div><button type="button" class="flow-mesh" data-flow-run="show-mesh" title="' +
        (fbx ? '拖动可移动，点击下载 FBX' : '拖动可移动，点击查看模型') + '">' +
        icon('cube', 28) +
        (fbx ? '' :
          '<model-viewer aria-hidden="true" tabindex="-1" interaction-prompt="none" camera-orbit="25deg 74deg auto" shadow-intensity="0.55"></model-viewer>') +
        '<strong>' +
        esc(title) +
        '</strong><small>' +
        esc(m.stats?.faces ? m.stats.faces.toLocaleString() + ' 面 · ' : '') +
        (fbx ? '下载 FBX' : m.assembly ? '查看组合与部件' : '查看模型') + '</small></button>' +
        port(n, 'in', 'source', spec.height / 2, '模型来源') +
        (m.assembly ? '' : port(n, 'out', 'model', spec.height / 2, '模型'))
      );
    }
    const outputCount =
      n.type === 'edit'
        ? imageOutputs(p, n).length
        : g.edges.filter((e) => e.from === n.id && e.slot === 'source').length;
    const promptTitle = n.type === 'prompt' && typeof n.templateTitle === 'string' && n.templateTitle;
    const header =
      '<header class="flow-head"><strong>' +
      icon(spec.icon, 17) +
      (promptTitle ? '<span class="flow-template-title" title="' + esc(title) + '">' + esc(promptTitle) + '</span>' : esc(title)) +
      '</strong>' +
      (outputCount
        ? '<button type="button" class="flow-output" data-flow-run="outputs" title="定位输出结果">输出 ' +
          outputCount +
          '</button>'
        : ['model', 'generate'].includes(n.type) ? '<span class="flow-output">输出</span>' : '') +
      '<button type="button" data-flow-run="node-menu" class="flow-options" title="节点选项" aria-label="节点选项">' +
      icon('dots', 16) +
      '</button><button type="button" data-flow-run="remove" class="flow-remove" title="删除节点（Delete / Backspace）" aria-label="删除节点">' +
      icon('trash', 16) +
      '</button></header>';
    let body = '';
    if (n.type === 'prompt')
      body =
        '<textarea maxlength="3000" aria-label="三视图提示词" spellcheck="false">' +
        esc(n.text) +
        '</textarea>';
    else {
      body = entries.map((s) => n.type === 'generate' && s === 'image'
        ? imageReferences(n, mediaInputs.get(n.id)) : inputRow(g, n, s)).join('');
      const views = mediaInputs.get(n.id);
      if (n.type !== 'generate' && views?.length)
        body +=
          '<div class="flow-input-views" aria-label="输入图片缩略图">' +
          views.map(viewThumb).join('') +
          '</div>';
      const run = api.running(n.id);
      if (n.type === 'generate') {
        const selected = imageModel(n.imageModel);
        const issue = imageOptionIssue(selected, imageOptions(n.imageOptions, selected), views.length);
        body +=
          '<div class="flow-image-field"><span>模型</span>' +
          '<div style="display:flex;gap:6px;min-width:0"><button type="button" class="flow-settings flow-image-model" data-flow-run="image-model" aria-label="选择生图模型" aria-haspopup="dialog"' +
          (run ? ' disabled' : '') +
          '>' + icon('wand', 13) + '<strong>' +
          esc(selected?.label || (n.imageModel ? '原型号：' + n.imageModel : '选择模型')) +
          '</strong>' +
          icon('down', 12) +
          '</button><button type="button" class="flow-settings" data-flow-run="image-refresh"' + (run ? ' disabled' : '') + '>更新</button></div></div>' +
          imageParameters(n, selected, run) + (issue ? '<p class="flow-reference-limit">' + esc(issue) + '</p>' : '') +
          primary(
            'generate',
            'wand',
            run ? '正在生成…' : hasUnconfirmedImages(n.generation) ? '结果待核对' : '生成',
            !!run || hasUnconfirmedImages(n.generation) || !!issue,
          );
      }
      if (n.type === 'edit') body += editorShell();
      if (n.type === 'split') {
        body +=
          splitPartList(n, p.parts.filter((part) => part.group === n.group)) +
          row('生图模型', 'Nano Banana') +
          primary('split', 'lasso', '打开拆件', !imageCount);
      }
      if (n.type === 'model') {
        body += modelControls({ ...p.settings, ...n.settings }) + primary('model', 'wand', '生成模型', !imageCount);
      }
      if (n.type === 'assemble') {
        const { models, baseline, fbxCount } = assemblyInputs(p, n);
        const running = n.generation?.state === 'running';
        body += row('可组装部件', models.length + ' 个 GLB') +
          row('对齐基准', baseline ? '原画和整体模型' : '原画视图') +
          (models.length < 2 || fbxCount
            ? '<p class="flow-assembly-note">' + (fbxCount ? 'FBX 部件需要以 GLB 格式生成后参与组装。' :
              '接入至少两个已生成的 GLB 部件。') + '</p>' : '') +
          primary('assemble', 'stack', running ? '正在对齐并组装…' : '自动对齐并组装', running || models.length < 2) +
          (outputCount ? '<button type="button" class="flow-assembly-preview" data-flow-run="show-assembly">' +
            icon('cube', 14) + '查看组装结果</button>' : '');
      }
      if (hasGeneration(n.type)) {
        body += '<div class="flow-generation-slot"></div>';
      }
    }
    return (
      header +
      '<div class="flow-body">' +
      body +
      '</div>' +
      entries.map((s, i) => port(n, 'in', s, 63 + i * 34, ({ image: '图片', model: '模型', text: '提示词' })[s])).join('') +
      port(n, 'out', spec.output, 23, spec.title)
    );
  }
  function prepare(project, on) {
    p = project;
    enabled = on;
    if (projectId !== p.id || !on) {
      releasePin();
    }
    projectId = p.id;
    world.classList.toggle('node-mode', on);
    board.closest('#app').classList.toggle('node-canvas', on);
    wireLayer.style.display = on ? '' : 'none';
    labelLayer.hidden = !on;
    if (!on) {
      for (const el of cards.values()) {
        el.hidden = true;
        el.classList.remove('chosen');
      }
      return;
    }
    g = syncFlow(p);
    lookup = new Map(g.nodes.map((n) => [n.id, n]));
    pictures = new Map(p.assets.map((a) => [a.id, a]));
    mediaInputs.clear();
    statuses.clear();
    for (const n of g.nodes) {
      if (['split', 'model'].includes(n.type)) mediaInputs.set(n.id, inputImages(p, n).slice(0, 4));
      if (n.type === 'generate') mediaInputs.set(n.id, inputImages(p, n));
      if (hasGeneration(n.type)) {
        const status = nodeGeneration(n, n.type === 'model' ? latestModelJobs(p.jobs, n.id) : []);
        if (status) statuses.set(n.id, status);
      }
    }
    if (pin && !lookup.has(pin.from)) releasePin();
    for (const [id, el] of cards)
      if (!lookup.has(id)) {
        if (el._meshSource) clearMesh(el);
        el.remove();
        cards.delete(id);
      }
    for (const n of g.nodes) {
      if (n.type === 'asset') continue;
      let el = cards.get(n.id);
      if (!el) {
        el = document.createElement('section');
        el.className = 'flow-card ' + n.type;
        el.dataset.flowId = n.id;
        el.dataset.flowType = n.type;
        el.setAttribute('aria-label', nodeTitle(p, n));
        el.tabIndex = -1;
        world.append(el);
        cards.set(n.id, el);
      }
      el.hidden = false;
      const b = box(n);
      Object.assign(el.style, {
        left: b.x + 'px',
        top: b.y + 'px',
        width: b.w + 'px',
        height: hasGeneration(n.type) ? '' : b.h + 'px',
      });
      const html = markup(n);
      if (
        el._html !== html &&
        !el.contains(document.activeElement?.matches('textarea') ? document.activeElement : null)
      ) {
        if (n.type === 'mesh') clearMesh(el);
        el.innerHTML = html;
        el._html = html;
        if (n.type === 'generate') {
          el._inputOffsets = {};
          for (const [slot, selector] of [
            ['image', '[data-flow-run=image-references]'], ['text', '[data-flow-input=text]'],
          ]) {
            const row = el.querySelector(selector);
            const offset = row.offsetTop + row.offsetHeight / 2;
            el._inputOffsets[slot] = offset;
            el.querySelector('[data-pin=in][data-slot=' + slot + ']').style.top = offset + 'px';
          }
        }
      }
      for (const img of el.querySelectorAll('img[data-view-ref]')) {
        const a = pictures.get(img.dataset.viewRef);
        if (a && img.getAttribute('src') !== a.src) img.src = a.src;
      }
      const slot = el.querySelector('.flow-generation-slot');
      if (slot) {
        const html = generationStatus(statuses.get(n.id));
        if (slot._html !== html) {
          slot.innerHTML = html;
          slot._html = html;
        }
      }
      if (n.type === 'edit') updateEditor(el, n, sourceLayout(inputImages(p, n)), api.running(n.id));
      if (n.type === 'mesh') {
        const model = p.models.find((m) => m.id === n.ref);
        const src = model?.format === 'fbx' ? null : model?.src;
        if (el._meshSource !== src) {
          clearMesh(el);
          el._meshSource = src;
          if (src) meshObserver.observe(el);
        }
      }
    }
    wires();
  }
  function assetPorts(el, a) {
    let pins = el.querySelector('.asset-ports');
    if (!enabled) {
      if (pins) pins.hidden = true;
      return;
    }
    if (!pins) {
      pins = document.createElement('div');
      pins.className = 'asset-ports';
      el.append(pins);
    }
    pins.hidden = false;
    const n = lookup.get(assetKey(a.id)),
      y = box(n).h / 2;
    const html =
      (g.edges.some((e) => e.to === n.id && e.slot === 'source')
        ? port(n, 'in', 'source', y, '图片来源')
        : '') + port(n, 'out', 'image', y, nodeTitle(p, n));
    if (pins._html !== html) {
      pins.innerHTML = html;
      pins._html = html;
    }
  }
  const hitPort = (x, y) =>
    document.elementFromPoint(x, y)?.closest('[data-pin="in"]:not([data-slot="source"])');
  world.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.flow-parts-popover')) {
      e.stopPropagation();
      return;
    }
    if (!enabled || e.button || api.panning()) return;
    const target = e.target.closest('[data-pin]');
    if (!target) {
      if (pin) releasePin();
      return;
    }
    if (target.dataset.pin === 'out') {
      e.preventDefault();
      e.stopPropagation();
      releasePin();
      pin = { from: target.dataset.flowId, id: e.pointerId, x: e.clientX, y: e.clientY };
      target.classList.add('armed');
      world.classList.add('linking');
      target.setPointerCapture(e.pointerId);
      return;
    }
    if (target.dataset.pin === 'in') {
      e.stopPropagation();
      e.preventDefault();
      if (target.dataset.slot === 'source') return;
      if (pin) record(pin.from, target.dataset.flowId, target.dataset.slot);
      else api.act('inputs', lookup.get(target.dataset.flowId), target.dataset.slot);
      return;
    }
  });
  world.addEventListener('pointermove', (e) => {
    if (pin && (pin.id === e.pointerId || pin.id === null)) {
      if (Math.hypot(e.clientX - pin.x, e.clientY - pin.y) > 3) {
        pin.end = local(e.clientX, e.clientY);
        rewire();
      }
    }
  });
  world.addEventListener('pointerup', (e) => {
    if (pin?.id === e.pointerId) {
      const end = hitPort(e.clientX, e.clientY);
      if (end) record(pin.from, end.dataset.flowId, end.dataset.slot);
      else if (pin.end) releasePin();
      else pin.id = null;
    }
  });
  world.addEventListener('pointercancel', (e) => {
    if (pin?.id === e.pointerId) releasePin();
  });
  world.addEventListener('wheel', (e) => {
    if (e.target.closest('.flow-parts-popover')) e.stopPropagation();
  });
  function changeModel(n, input) {
    if (n.type !== 'model') return;
    const key = input.dataset.modelSetting;
    const value = input.dataset.value ?? input.value;
    const next = { ...n.settings, [key]: ['pbr', 'delight'].includes(key) ? value === 'on' : value };
    if (key === 'topology' && value === 'quad') next.format = 'fbx';
    if (key === 'texture' && value === 'on') next.uv = 'on';
    if (key === 'mode' && value === 'low') next.geometryQuality = 'standard';
    if (key === 'modelService') {
      if (value === 'meshy') next.delight = false;
      if (value === 'hi3d') {
        next.mode = 'high';
        next.topology = 'triangle';
        next.textureSize = null;
      }
    }
    const config = { ...p.settings, ...next };
    if (config.modelService === 'meshy' && config.mode === 'low') {
      next.topology = 'triangle';
      next.geometryQuality = 'standard';
    }
    if (config.faces === '') next.faces = 'auto';
    else if (config.faces !== 'auto') {
      const [min, max] = faceRange(config.modelService || 'auto', {
        ...config,
        ...next,
        geometryQuality: next.geometryQuality || config.geometryQuality ||
          (config.priority === 'detail' ? 'detailed' : 'standard'),
      });
      next.faces = String(Math.max(min, Math.min(max, Math.round(Number(config.faces)) || min)));
    }
    api.checkpoint();
    n.settings = next;
    api.changed();
    const controls = cards.get(n.id)?.querySelectorAll('[data-model-setting]');
    const matching = controls && [...controls].filter((el) => el.dataset.modelSetting === key && el.type === input.type);
    (matching?.find((el) => el.dataset.value === input.dataset.value) || matching?.[0])
      ?.focus({ preventScroll: true });
  }
  function changeEditor(n, key, value) {
    const el = cards.get(n.id),
      layout = sourceLayout(inputImages(p, n));
    try {
      if (key === 'tab' && editMode(n) === value) return;
      const next = editControl(n, layout, key, value);
      api.checkpoint();
      n.imageEdit = next;
      api.changed();
    } catch (err) {
      updateEditor(el, n, layout, api.running(n.id));
      api.notice(err.message);
    }
  }
  world.addEventListener('click', (e) => {
    if (!enabled) return;
    const t = e.target.closest('button');
    if (!t) return;
    if (t.matches('.flow-parts-trigger')) {
      const { left, right, top } = t.closest('.flow-card').getBoundingClientRect();
      const popover = t.popoverTargetElement;
      popover.style.setProperty('--parts-left', left + 'px');
      popover.style.setProperty('--parts-right', right + 'px');
      popover.style.setProperty('--parts-top', t.getBoundingClientRect().top + 'px');
      popover.classList.toggle('opens-left', right + 244 > window.innerWidth && left >= 244);
      return;
    }
    if (t.dataset.pin && e.detail === 0) {
      if (t.dataset.pin === 'out') {
        releasePin();
        pin = { from: t.dataset.flowId, id: null, x: 0, y: 0 };
        t.classList.add('armed');
        world.classList.add('linking');
      } else if (t.dataset.slot !== 'source') {
        if (pin) record(pin.from, t.dataset.flowId, t.dataset.slot);
        else api.act('inputs', lookup.get(t.dataset.flowId), t.dataset.slot);
      }
      return;
    }
    const n = lookup.get(t.closest('.flow-card')?.dataset.flowId);
    if (!n) return;
    if (t.dataset.edTab) return changeEditor(n, 'tab', t.dataset.edTab);
    if (t.dataset.edButton) return changeEditor(n, t.dataset.edButton, t.dataset.edIndex);
    if (t.dataset.modelSetting) return changeModel(n, t);
    const command = t.dataset.flowRun;
    if (n.type === 'generate' && ['image-references', 'image-params'].includes(command)) {
      const key = command === 'image-references' ? 'referencesOpen' : 'imageParamsOpen';
      n[key] = !n[key];
      api.changed();
      cards.get(n.id)?.querySelector('[data-flow-run=' + command + ']')?.focus({ preventScroll: true });
      return;
    }
    if (t.dataset.flowInput) api.act('inputs', n, t.dataset.flowInput);
    if (t.dataset.flowRun) api.act(t.dataset.flowRun, n);
  });
  world.addEventListener('input', (e) => {
    if (enabled && e.target.matches('.model-face input[type=range]')) {
      e.target.closest('.model-face').querySelector('input[type=number]').value = e.target.value;
      return;
    }
    if (enabled && e.target.matches('input[data-ed-value]')) {
      e.target._editing = true;
      return;
    }
    if (!enabled || !e.target.matches('.flow-card.prompt textarea')) return;
    const n = lookup.get(e.target.closest('.flow-card').dataset.flowId);
    if (!n || n.text === e.target.value) return;
    if (!e.target._dirty) api.checkpoint();
    e.target._dirty = true;
    n.text = e.target.value;
  });
  world.addEventListener('keydown', (e) => {
    if (e.target.closest('.flow-parts-popover') ||
        (e.key === ' ' && e.target.matches('.flow-parts-trigger'))) e.stopPropagation();
    if (e.key === 'Escape') {
      const popover = e.target.closest('.flow-card.split')?.querySelector('.flow-parts-popover:popover-open');
      if (popover) {
        e.preventDefault();
        e.stopPropagation();
        popover.hidePopover();
        return;
      }
    }
    if (e.key === 'Enter' && e.target.matches('input[data-ed-value], input[type=number][data-model-setting]')) {
      e.preventDefault();
      e.target.blur();
    }
  });
  world.addEventListener('change', (e) => {
    if (enabled && e.target.matches('select[data-image-setting]')) {
      const input = e.target;
      const key = input.dataset.imageSetting;
      const n = lookup.get(input.closest('.flow-card').dataset.flowId);
      if (n?.type !== 'generate') return;
      api.checkpoint();
      n.imageOptions = imageOptions({ ...n.imageOptions, [key]: key === 'count' ? Number(input.value) : input.value },
        imageModel(n.imageModel));
      api.changed();
      cards.get(n.id)?.querySelector('[data-image-setting=' + key + ']')?.focus({ preventScroll: true });
      return;
    }
    if (enabled && e.target.dataset.modelSetting && e.target.matches('input,select')) {
      const n = lookup.get(e.target.closest('.flow-card')?.dataset.flowId);
      if (n) changeModel(n, e.target);
      return;
    }
    if (enabled && e.target.dataset.edValue) {
      e.target._editing = false;
      const n = lookup.get(e.target.closest('.flow-card')?.dataset.flowId);
      if (n?.type === 'edit') changeEditor(n, e.target.dataset.edValue, e.target.value);
      return;
    }
    if (e.target.matches('.flow-card.prompt textarea') && e.target._dirty) {
      e.target._dirty = false;
      api.changed();
    }
  });
  return {
    prepare,
    assetPorts,
    rewire,
    enabled: () => enabled,
    card: (id) => enabled ? cards.get(id) : undefined,
    node: (id) => enabled ? lookup.get(id) : undefined,
    selectionBoxes: () =>
      enabled
        ? g.nodes.filter((node) => canvasSelectionTypes.includes(node.type)).map((node) => ({ id: node.id, ...box(node) }))
        : [],
    bounds: (id) => enabled && lookup.has(id) ? box(lookup.get(id)) : null,
    position: (a) => (enabled ? lookup.get(assetKey(a.id)) || a : a),
    rects: (group, compact = false, ids) => {
      const list = g.nodes.filter((n) => (!group || n.group === group) && (!ids || ids.has(n.id)));
      if (compact) {
        const gen = list.find((n) => n.type === 'generate');
        if (gen) return [gen, ...wiredNodes(g, gen, 'image'), ...wiredNodes(g, gen, 'text')].map(box);
      }
      return list.map(box);
    },
    cancel: () => {
      if (!pin) return false;
      releasePin();
      return true;
    },
    add: (type, group, placement) => {
      const spec = nodeTypes[type];
      const [cx, cy] = local(board.clientWidth / 2, board.clientHeight / 2);
      const target = placement?.nextTo;
      const x = target ? target.x - spec.width - 76 : cx - spec.width / 2;
      let y = target ? target.y + 54 : cy - spec.height / 2;
      if (placement) {
        const cardsInColumn = g.nodes.filter((n) => n.group === group && (n.type !== 'asset' || pictures.has(n.ref)))
          .map(box).filter((b) => x < b.x + b.w + 18 && x + spec.width + 18 > b.x)
          .sort((a, b) => a.y - b.y);
        for (const b of cardsInColumn)
          if (y < b.y + b.h + 22 && y + spec.height + 22 > b.y) y = b.y + b.h + 22;
      }
      return addNode(g, type, group, x, y);
    },
  };
}
