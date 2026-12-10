import { icon } from './icons.mjs';
import { setupFlowBoard } from './flow-board.mjs';
import { orientations, roles } from './routing.mjs';
import { maskImage, makeCanvas, clamp } from './image-tools.mjs';
import { assetKey, canvasSelectionTypes } from './workflow.mjs';
import { optimizeLayout } from './canvas-layout.mjs';
const nodeKey = (id) => 'node:' + id;
const isNodeKey = (key) => key.startsWith('node:');
const button = (a, i, t, cls = '') =>
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  a +
  '" title="' +
  t +
  '" aria-label="' +
  t +
  '">' +
  icon(i, 17) +
  '</button>';
export function setupBoard(api) {
  const board = document.querySelector('#board'),
    world = document.querySelector('#world'),
    marquee = document.querySelector('#marquee'),
    ui = document.querySelector('#board-ui');
  let cam = { x: 0, y: 0, z: 1 },
    tool = 'cursor',
    space = false,
    drag = null,
    movedPreview = null,
    lassoKey = null,
    allMasks = false,
    marker = 0;
  const flow = setupFlowBoard(world,board,{
    camera: () => cam, panning: () => space || tool === 'hand',
    checkpoint: api.checkpoint, changed: api.changed, act: api.nodeAction,
    notice: api.notice, running: api.nodeRunning, reveal: revealNode,
  });
  const position = a => flow.position(a);
  let showAssetTools = false;
  const contacts = new Map();
  const brushCursor = document.createElement('i');
  brushCursor.className = 'brush-cursor';
  brushCursor.hidden = true;
  board.append(brushCursor);
  let pinch = null;
  const visible = () => api.project().assets;
  const multi = new Set();
  const chosenNodes = new Set();
  const elements = new Map();
  const context = document.querySelector('#context-tools'),
    panel = document.querySelector('#inspector');
  function selected() {
    const p = api.project();
    return visible().filter((a) => a.id === p.active || multi.has(a.id));
  }
  function setMulti(ids = [], nodeIds = []) {
    multi.clear();
    const primary = api.project().active;
    for (const id of ids) if (id !== primary) multi.add(id);
    for (const [id, el] of elements) el.classList.toggle('chosen', id === primary || multi.has(id));
    const nextNodes = new Set(nodeIds);
    for (const id of chosenNodes) if (!nextNodes.has(id)) flow.card(id)?.classList.remove('chosen');
    chosenNodes.clear();
    for (const id of nextNodes) {
      chosenNodes.add(id);
      flow.card(id)?.classList.add('chosen');
    }
  }
  function selectionElement(key) {
    return isNodeKey(key) ? flow.card(key.slice(5)) : elements.get(key.slice(6));
  }
  function setMarqueeHit(d, id, on) {
    if (d.preview.has(id) === on) return;
    if (on) d.preview.add(id);
    else d.preview.delete(id);
    selectionElement(id)?.classList.toggle('chosen', on);
  }
  function previewMarquee(d, x, y) {
    if (!d.moved && Math.hypot(x - d.x, y - d.y) < 4) return;
    if (d.lastX === x && d.lastY === y) return;
    d.moved = true;
    d.lastX = x;
    d.lastY = y;
    if (!d.boxes) {
      d.viewport = board.getBoundingClientRect();
      d.boxes = visible().map((a) => {
        const [w, h] = size(a);
        const {x,y} = position(a);
        return { id: assetKey(a.id), left: x, top: y, right: x + w, bottom: y + h };
      });
      for (const { id, x, y, w, h } of flow.selectionBoxes())
        d.boxes.push({ id: nodeKey(id), left: x, top: y, right: x + w, bottom: y + h });
    }
    const r = d.viewport;
    const left = clamp(Math.min(d.x, x) - r.left, 0, r.width);
    const top = clamp(Math.min(d.y, y) - r.top, 0, r.height);
    const right = clamp(Math.max(d.x, x) - r.left, 0, r.width);
    const bottom = clamp(Math.max(d.y, y) - r.top, 0, r.height);
    Object.assign(marquee.style, {
      left: left + 'px',
      top: top + 'px',
      width: right - left + 'px',
      height: bottom - top + 'px',
    });
    marquee.hidden = false;
    context.hidden = true;
    const x1 = (left - cam.x) / cam.z, x2 = (right - cam.x) / cam.z;
    const y1 = (top - cam.y) / cam.z, y2 = (bottom - cam.y) / cam.z;
    for (const b of d.boxes) {
      const inside = b.left <= x2 && b.right >= x1 && b.top <= y2 && b.bottom >= y1;
      const on = d.operation === 'subtract'
        ? d.base.has(b.id) && !inside
        : inside || (d.operation === 'add' && d.base.has(b.id));
      setMarqueeHit(d, b.id, on);
    }
    world.classList.toggle('multi-selection', d.preview.size > 1);
  }
  function cancelMarquee(keepContact = false) {
    if (drag?.op !== 'marquee') return false;
    const d = drag;
    drag = null;
    cancelAnimationFrame(d.frame);
    if (!keepContact) contacts.delete(d.id);
    for (const id of d.preview) if (!d.base.has(id)) setMarqueeHit(d, id, false);
    for (const id of d.base) setMarqueeHit(d, id, true);
    marquee.hidden = true;
    drawContext();
    anchor();
    return true;
  }
  function finishMarquee(d, e) {
    cancelAnimationFrame(d.frame);
    previewMarquee(d, e.clientX, e.clientY);
    drag = null;
    marquee.hidden = true;
    if (!d.moved) {
      if (d.operation === 'replace') {
        for (const id of d.preview) setMarqueeHit(d, id, false);
      } else if (d.hit) {
        setMarqueeHit(d, d.hit, d.operation === 'add' && !d.base.has(d.hit));
      }
    }
    if (d.preview.size === d.base.size && [...d.base].every((id) => d.preview.has(id))) {
      anchor();
      return;
    }
    const assets = new Set(), nodes = [];
    for (const key of d.preview) {
      if (isNodeKey(key)) nodes.push(key.slice(5));
      else assets.add(key.slice(6));
    }
    api.commitSelection(assets, nodes);
  }
  function anchor() {
    const p = api.project(),
      a = visible().find((v) => v.id === p.active);
    const nodeBounds = !a && chosenNodes.size ? flow.bounds(chosenNodes.values().next().value) : null;
    context.hidden =
      (!a && !nodeBounds) || !marquee.hidden || p.stage === 'model' || !panel.hidden || ['cut', 'crop'].includes(tool) ||
      (flow.enabled() && !showAssetTools && !multi.size && !chosenNodes.size);
    const w = board.clientWidth,
      h = board.clientHeight;
    if (!w || !h || (!a && !nodeBounds)) return;
    const [aw, ah] = a ? size(a) : [nodeBounds.w, nodeBounds.h],
      pos = a ? position(a) : nodeBounds,
      left = cam.x + pos.x * cam.z,
      top = cam.y + pos.y * cam.z;
    const right = left + aw * cam.z;
    if (!context.hidden) {
      context.hidden = right < 50 || left > w - 20 || top + ah * cam.z < 105 || top > h - 75;
      const x = clamp(
        (left + right - context.offsetWidth) / 2,
        w < 700 ? 9 : 65,
        Math.max(9, w - context.offsetWidth - 12),
      );
      context.style.left = x + 'px';
      context.style.top = clamp(top - 64, w < 620 ? 106 : 77, h - 100) + 'px';
    }
    if (a && !panel.hidden && w >= 700) {
      const pw = panel.offsetWidth,
        ph = panel.offsetHeight;
      const overview = !api.selection() && api.crossPart()?.viewMatch.sourceId === a.id;
      const x = overview
        ? w - pw - 18
        : right + pw + 24 < w
          ? right + 20
          : left - pw - 18 > 78
            ? left - pw - 18
            : w - pw - 18;
      panel.style.left = clamp(x, 72, Math.max(72, w - pw - 12)) + 'px';
      panel.style.top = clamp(top - 18, 76, Math.max(76, h - ph - 90)) + 'px';
    }
  }
  function size(a) {
    const side = position(a).size;
    return [side * Math.min(1, a.w / a.h), side * Math.min(1, a.h / a.w)];
  }
  function transform() {
    world.style.transform = 'translate(' + cam.x + 'px,' + cam.y + 'px) scale(' + cam.z + ')';
    // SVG's non-scaling stroke still inherits the outer HTML camera transform.
    world.style.setProperty('--lasso-line-width', 1 / cam.z + 'px');
    board.style.backgroundSize = 19 * cam.z + 'px ' + 19 * cam.z + 'px';
    board.style.backgroundPosition = cam.x + 'px ' + cam.y + 'px';
    const o = ui.querySelector('output');
    if (o) o.textContent = Math.round(cam.z * 100) + '%';
    anchor();
  }
  function fit(mode = 'group', outputIds) {
    cancelMarquee();
    const p = api.project();
    let nodes = visible();
    const w = board.clientWidth,
      h = board.clientHeight;
    if (!w || !h) return;
    const active = nodes.find((a) => a.id === p.active);
    if (mode === 'one') showAssetTools=true;
    if (mode === 'matches' && w >= 700) {
      const session = api.crossPart()?.viewMatch;
      nodes = session
        ? nodes.filter((v) => v.id === session.sourceId || Object.hasOwn(session.views, v.id))
        : [active].filter(Boolean);
    } else if (mode === 'one' || mode === 'workflow' || mode === 'matches') nodes = active ? [active] : [];
    else if (mode === 'outputs' && outputIds) nodes = nodes.filter((a) => outputIds.has(assetKey(a.id)));
    else if (mode === 'job' && active?.jobId) nodes = nodes.filter((a) => a.jobId === active.jobId);
    else if (mode === 'pieces' && active)
      nodes = nodes.filter(
        (a) =>
          a.generatedPiece &&
          a.parent === active.id &&
          (!active.splitLog?.pieceIds || active.splitLog.pieceIds.includes(a.partId)),
      );
    else if (mode === 'group') {
      const group = nodes.filter((a) => a.group === p.group && !a.partId);
      const source = group.find((a) => a.role === 'concept') || group.find((a) => a.role === 'line');
      nodes =
        w < 700
          ? [active || source || group[0]].filter(Boolean)
          : [
              ...new Set(
                [source, ...group.filter((a) => orientations.includes(a.role)), active].filter(Boolean),
              ),
            ];
    }
    const overview = flow.enabled() && ['all','group','outputs'].includes(mode);
    const rects = overview ? flow.rects(mode === 'group' ? p.group : null,mode==='group' && w<700,outputIds) :
      nodes.map(a => { const [width,height]=size(a); return {...position(a),w:width,h:height}; });
    if (!rects.length) {
      cam = { x: 85, y: 135, z: 1 };
      transform();
      return;
    }
    const x = Math.min(...rects.map(n => n.x)), y = Math.min(...rects.map(n => n.y));
    const right = Math.max(...rects.map(n => n.x+n.w)), bottom = Math.max(...rects.map(n => n.y+n.h));
    const mobile = w < 700,
      withPanel = mode === 'workflow' || mode === 'matches';
    const leftPad = mobile ? 66 : 102,
      rightPad = withPanel && !mobile ? panel.offsetWidth + 88 : mobile ? 25 : 55;
    const topPad = mobile ? (withPanel ? 122 : 162) : overview ? 98 : 150,
      bottomPad =
        withPanel && mobile ? Math.min(h * 0.54, panel.offsetHeight || 390) + 30 : mobile ? 114 : 119;
    const usableW = Math.max(100, w - leftPad - rightPad),
      usableH = Math.max(80, h - topPad - bottomPad);
    const z = clamp(
      Math.min(usableW / Math.max(1, right - x), usableH / Math.max(1, bottom - y)),
      0.035,
      mode === 'group' ? 1.36 : flow.enabled() ? 3.8 : 1.62,
    );
    cam = {
      x: leftPad + (usableW - (right - x) * z) / 2 - x * z,
      y: topPad + (usableH - (bottom - y) * z) / 2 - y * z,
      z,
    };
    transform();
  }
  function revealNode(el) {
    const box=el.getBoundingClientRect(), viewport=board.getBoundingClientRect();
    const top=viewport.top+(viewport.width<700?122:79);
    const bottom=viewport.bottom-(viewport.width<700?126:78);
    if(box.height>bottom-top) {
      fit('outputs',new Set([el.dataset.flowId]));
    } else if(box.bottom>bottom || box.top<top) {
      cam.y+=box.bottom>bottom?bottom-box.bottom:top-box.top;
      transform();
    }
  }
  function zoom(factor, x = board.clientWidth / 2, y = board.clientHeight / 2) {
    const old = cam.z;
    cam.z = clamp(old * factor, 0.035, 8);
    cam.x = x - ((x - cam.x) * cam.z) / old;
    cam.y = y - ((y - cam.y) * cam.z) / old;
    transform();
  }
  async function paintMasks(run) {
    const p = api.project(),
      draft = api.selection(),
      matching = api.crossPart(),
      selected = p.parts.find((v) => v.id === p.part && v.group === p.group);
    for (const a of p.assets) {
      if (run !== marker) return;
      const node = elements.get(a.id);
      if (!node) continue;
      const layers = draft
        ? []
        : selected
          ? [selected]
          : allMasks
            ? p.parts.filter((v) => v.group === a.group)
            : [];
      const overlay = node.querySelector('.overlay');
      const preview = draft?.asset === a ? draft.preview : null;
      const proposed =
        draft?.asset !== a && matching?.viewMatch.views[a.id]?.state === 'ready'
          ? matching.viewMatch.views[a.id].mask
          : null;
      overlay.classList.toggle('draft-overlay', !!preview);
      overlay.classList.toggle('match-overlay', !!proposed);
      if (preview) {
        if (node._draftPreview !== preview) {
          overlay.width = preview.width;
          overlay.height = preview.height;
          overlay.getContext('2d').drawImage(preview, 0, 0);
          node._draftPreview = preview;
          node._layers = null;
        }
        continue;
      }
      node._draftPreview = null;
      const items = layers.filter((part) => part.masks[a.id]).map((part) => [part.masks[a.id], part.color]);
      if (matching && draft?.asset !== a) {
        if (proposed) items.splice(0, items.length, [proposed, '#0cae94']);
        else if (draft && matching.masks[a.id]) items.push([matching.masks[a.id], matching.color]);
      }
      if (!items.length) {
        if (overlay.width) {
          overlay.width = overlay.height = 0;
        }
        node._layers = null;
        continue;
      }
      const w = Math.round(size(a)[0] * 2),
        h = Math.round(size(a)[1] * 2);
      if (
        overlay.width === w &&
        overlay.height === h &&
        node._layers?.length === items.length &&
        items.every(([mask, color], i) => node._layers[i][0] === mask && node._layers[i][1] === color)
      )
        continue;
      node._layers = null;
      overlay.width = w;
      overlay.height = h;
      const ctx = overlay.getContext('2d');
      for (const [mask, color] of items) {
        const m = await maskImage(mask);
        if (run !== marker) return;
        const c = makeCanvas(w, h),
          cx = c.getContext('2d');
        cx.drawImage(m, 0, 0, w, h);
        cx.globalCompositeOperation = 'source-in';
        cx.fillStyle = /^#[a-f0-9]{6}$/i.test(color) ? color : '#ae92ed';
        cx.fillRect(0, 0, w, h);
        ctx.drawImage(c, 0, 0);
      }
      node._layers = items;
    }
  }
  function render() {
    brushCursor.hidden = true;
    if (drag?.op !== 'marquee') marquee.hidden = true;
    updateLassoCue();
    const p = api.project(),
      nodes = visible();
    flow.prepare(p,p.canvasView !== 'images');
    for (const id of chosenNodes) {
      const el = flow.card(id);
      if (el) el.classList.toggle('chosen', drag?.op !== 'marquee' || drag.preview.has(nodeKey(id)));
      else chosenNodes.delete(id);
    }
    if (!p.active) multi.clear();
    multi.delete(p.active);
    const remaining = new Set(elements.keys());
    if (drag?.op === 'marquee') {
      drag.boxes = null;
      drag.lastX = undefined;
      for (const key of new Set([...drag.base, ...drag.preview])) {
        if (!isNodeKey(key) || flow.card(key.slice(5))) continue;
        drag.base.delete(key);
        drag.preview.delete(key);
      }
    }
    for (const a of nodes) {
      const [w, h] = size(a),
        chosen = drag?.op === 'marquee' ? drag.preview.has(assetKey(a.id)) : a.id === p.active || multi.has(a.id);
      let el = elements.get(a.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'asset-node';
        el.dataset.id = a.id;
        el.innerHTML =
          '<div class="node-label"><span class="role-icon"></span><span class="art-name"></span><small></small></div>' +
          '<div class="artpaper"><img class="picture" draggable="false"><canvas class="overlay" width="0" height="0"></canvas>' +
          '<svg class="stroke" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg>' +
          ['tl', 'tr', 'bl', 'br'].map((v) => '<i class="handle ' + v + '"></i>').join('') +
          '</div>';
        elements.set(a.id, el);
        world.append(el);
      }
      remaining.delete(a.id);
      el.classList.toggle('chosen', chosen);
      const pos = position(a);
      Object.assign(el.style, { left: pos.x + 'px', top: pos.y + 'px', width: w + 'px', height: h + 'px' });
      flow.assetPorts(el,a);
      if (el.dataset.role !== a.role) {
        el.querySelector('.role-icon').innerHTML = icon(
          orientations.includes(a.role) ? 'views' : a.role === 'line' ? 'pencil' : 'image',
          14,
        );
        el.dataset.role = a.role;
      }
      const img = el.querySelector('img');
      if (img.getAttribute('src') !== a.src) img.src = a.src;
      if (img.alt !== a.name) {
        img.alt = a.name;
        el.querySelector('.art-name').textContent = a.name;
      }
      const dimensions = a.w + ' × ' + a.h;
      const label = el.querySelector('.node-label small');
      const role = orientations.includes(a.role) && a.role!=='unknown' && !a.partId && !a.generatedPiece ? roles[a.role] : '';
      el.classList.toggle('view-asset',!!role);
      const caption=flow.enabled()&&role?role:dimensions;
      if (label.textContent !== caption) label.textContent = caption;
      const stroke = el.querySelector('.stroke');
      if (!drag && stroke.firstChild) stroke.replaceChildren();
    }
    for (const id of remaining) {
      elements.get(id).remove();
      elements.delete(id);
      multi.delete(id);
      if (drag?.op === 'marquee') {
        drag.base.delete(assetKey(id));
        drag.preview.delete(assetKey(id));
      }
    }
    const instructions = tool === 'crop' ? '在图片上拖出矩形，松开后选择视图朝向' : '';
    const toolbar =
      (!nodes.length
        ? '<div class="board-empty' + (flow.enabled() && p.flow.nodes.length ? ' flow-empty' : '') + '">' +
          icon('image', 36) +
          '<strong>把原画拖到这里</strong><span>原画、黑白线稿或三视图均可</span><button class="primary" data-action="import">' +
          icon('plus', 16) +
          '选择图片</button></div>'
        : '') +
      (instructions
        ? '<div class="hint">' +
          icon(tool, 16) +
          instructions +
          button('tool-cursor', 'x', '退出绘制') +
          '</div>'
        : '') +
      '<div class="rail-area"><button type="button" class="add" data-action="'+
      (flow.enabled()?'add-flow-node':'import')+'" title="'+(flow.enabled()?'添加节点':'导入图片')+'">'+
      icon('plus',18)+'<span>'+(flow.enabled()?'添加节点':'导入图片')+'</span></button>'+
      '<div class="tools" role="toolbar" aria-label="画布工具">' +
      [
        ['cursor', '选择与移动 (V) · 拖框多选，Shift 加选，Alt 减选'],
        ['hand', '平移画布 (H)'],
        ['cut', '选择部件 (K)'],
        ['crop', '裁出视图 (C)'],
      ]
        .map(([v, n]) => button('tool-' + v, v === 'cut' ? 'lasso' : v, n, v === tool ? 'selected' : ''))
        .join('') +
      '<span class="separator"></span>' +
      (flow.enabled()?button('import','upload','导入图片'):'') +
      button('toggle-library', 'stack', '画布素材') +
      (flow.enabled() ? '<button type="button" data-action="prompt-templates" aria-label="模板" title="提示词模板" ' +
        'aria-controls="prompt-templates" aria-expanded="' + api.templatesOpen() + '">' + icon('file', 17) + '</button>' : '') +
      '</div><button type="button" class="canvas-layout float" data-action="optimize-layout" aria-label="一键优化排版" title="一键优化排版 · 按流程分组">' +
      icon('grid', 16) + '<span>优化排版</span></button></div>' +
      '<div class="flow-dock float" role="toolbar" aria-label="画布模式">' +
      '<button type="button" data-action="canvas-nodes" aria-pressed="'+flow.enabled()+'">'+icon('route',16)+'节点画布</button>'+
      '<button type="button" data-action="canvas-images" aria-pressed="'+!flow.enabled()+'">'+icon('image',16)+'素材画布</button>'+
      '</div><div class="zoom float">' +
      button('zoom-out', 'minus', '缩小') +
      '<button class="zoom-home" data-action="home-fit" aria-label="回到当前原画与三视图" title="回到当前原画与三视图"><output></output></button>' +
      button('zoom-in', 'plus', '放大') +
      '<span class="vline"></span>' +
      button('fit', 'fit', '显示全部素材 (F)') +
      '</div>';
    if (toolbar !== ui._markup) { ui.innerHTML=toolbar; ui._markup=toolbar; }
    drawContext();
    board.classList.toggle('hand', tool === 'hand' || space);
    board.classList.toggle('drawing', tool === 'cut' || tool === 'crop');
    transform();
    paintMasks(++marker).catch((e) => api.notice(e.message));
  }
  function drawContext() {
    const count = api.project().active ? multi.size + 1 : 0;
    const nodeCount = chosenNodes.size;
    const modelSelected = [...chosenNodes].some((id) => flow.node(id)?.type === 'mesh');
    const signature = count + ':' + nodeCount + ':' + modelSelected;
    world.classList.toggle('multi-selection', drag?.op === 'marquee' ? drag.preview.size > 1 : count + nodeCount > 1);
    if (context.dataset.count === signature) return;
    context.dataset.count = signature;
    if (nodeCount) {
      const summary = (count ? count + ' 张图片 · ' : '') + nodeCount + ' 个节点';
      context.innerHTML =
        '<span class="select-count">已选 ' + summary + '</span>' +
        (modelSelected ? '' :
          '<button type="button" data-action="delete-selection">' + icon('trash', 15) + '删除所选</button>');
      return;
    }
    context.innerHTML =
      (count > 1
        ? '<span class="select-count">已选 ' +
          count +
          ' 张</span><button data-action="arrange-row">' +
          icon('grid', 15) +
          '水平排列</button><button data-action="unify-size">' +
          icon('views', 15) +
          '统一高度</button>'
        : '<button data-action="tool-crop">' +
          icon('crop', 15) +
          '裁出视图</button><button data-action="tool-cut">' +
          icon('lasso', 15) +
          '选择部件</button>') +
      '<button type="button" data-action="delete-images" title="删除选中的图片（Delete / Backspace）">' +
      icon('trash', 15) + (count > 1 ? '删除 ' + count + ' 张' : '删除图片') + '</button>' +
      (count === 1 ? button('image-info', 'dots', '图片选项') : '');
  }
  function renderSelection(refreshMasks = false) {
    drawContext();
    anchor();
    if (refreshMasks) paintMasks(++marker).catch((e) => api.notice(e.message));
  }
  function arrange(unify) {
    const group = selected().sort((a, b) => position(a).x - position(b).x);
    if (group.length < 2) return;
    api.checkpoint();
    const first = group[0],
      height = size(first)[1];
    if (unify) for (const a of group) position(a).size = height / Math.min(1, a.h / a.w);
    let x = position(first).x;
    for (const a of group) {
      position(a).x = x;
      position(a).y = position(first).y;
      x += size(a)[0] + 24;
    }
    api.changed();
  }
  function optimize() {
    if (api.selection()) {
      api.notice('请先完成当前选区');
      return;
    }
    const p = api.project();
    const workflow = flow.enabled();
    const assets = new Map(p.assets.map((asset) => [asset.id, asset]));
    const all = workflow
      ? p.flow.nodes.map((item) => ({
          id: item.id, group: item.group, item, asset: item.type === 'asset' ? assets.get(item.ref) : null,
          ...flow.bounds(item.id),
        }))
      : visible().map((item) => {
          const [w, h] = size(item);
          return { id: assetKey(item.id), group: item.group, item, x: item.x, y: item.y, w, h };
        });
    const selectedIds = new Set([...selected().map((a) => assetKey(a.id)), ...chosenNodes]);
    const group = p.group || all[0]?.group;
    const items = all.filter((item) => selectedIds.size > 1 ? selectedIds.has(item.id) : item.group === group);
    if (items.length < 2) {
      api.notice('至少需要两项内容才能优化排版');
      return;
    }
    const ids = new Set(items.map(({ id }) => id));
    const fixed = all.filter(({ id }) => !ids.has(id));
    const positions = optimizeLayout(items, { edges: workflow ? p.flow.edges : [], fixed, workflow });
    const updates = positions.filter(({ item, x, y }) =>
      Math.abs(item.x - x) > 0.01 || Math.abs(item.y - y) > 0.01,
    );
    if (updates.length) {
      api.checkpoint(true);
      for (const { item, x, y } of updates) Object.assign(item, { x, y });
      api.changed();
    }
    fit('outputs', ids);
    api.notice(updates.length ? '已优化排版，可撤销' : '排版已整齐');
  }
  function setTool(v, redraw = true) {
    cancelMarquee();
    drag = null;
    marquee.hidden = true;
    tool = v;
    if (redraw) render();
  }
  function updateLassoCue() {
    const d = api.selection();
    const operation =
      !space && tool === 'cut' && d?.mode === 'lasso' ? drag?.operation || lassoKey || d.lassoOperation : '';
    if (board.dataset.lassoOperation !== operation) board.dataset.lassoOperation = operation;
  }
  function lassoKeys(e) {
    lassoKey = e?.altKey ? 'subtract' : e?.shiftKey ? 'add' : null;
    updateLassoCue();
  }
  function normalized(e, a) {
    const r = board.getBoundingClientRect(),
      [w, h] = size(a);
    return [
      clamp(((e.clientX - r.left - cam.x) / cam.z - position(a).x) / w),
      clamp(((e.clientY - r.top - cam.y) / cam.z - position(a).y) / h),
    ];
  }
  function line(path) {
    return path
      .map((p, i) => (i ? 'L' : 'M') + (p[0] * 1000).toFixed(1) + ' ' + (p[1] * 1000).toFixed(1))
      .join(' ');
  }
  function moveTargets() {
    return [
      ...selected().map((a) => ({ node: position(a), el: elements.get(a.id) })),
      ...[...chosenNodes].map((id) => ({ node: flow.node(id), el: flow.card(id) })),
    ].filter(({ node }) => node).map(({ node, el }) => ({ node, el, x: node.x, y: node.y }));
  }
  board.addEventListener('pointerdown', (e) => {
    movedPreview = null;
    const preview = e.target.closest('button.flow-mesh');
    if (e.button === 2 ||
        (!preview && e.target.closest('button,textarea,select,input,.ie-controls,.rail-area,.zoom,.flow-dock'))) return;
    const capture = preview && e.button === 0 && !space && tool === 'cursor' && !e.shiftKey && !e.altKey
      ? preview
      : board;
    contacts.set(e.pointerId, [e.clientX, e.clientY]);
    capture.setPointerCapture(e.pointerId);
    if (contacts.size === 2) {
      const [a, b] = [...contacts.values()],
        r = board.getBoundingClientRect();
      pinch = {
        d: Math.hypot(a[0] - b[0], a[1] - b[1]),
        x: (a[0] + b[0]) / 2 - r.left,
        y: (a[1] + b[1]) / 2 - r.top,
      };
      movedPreview = drag?.preview || null;
      cancelMarquee(true);
      drag = null;
      render();
      return;
    }
    board.focus({ preventScroll: true });
    const el = e.target.closest('.asset-node');
    const card = e.target.closest('.flow-card');
    const node = !space && tool !== 'hand' && e.button === 0 ? flow.node(card?.dataset.flowId) : null;
    const selectable = node && canvasSelectionTypes.includes(node.type);
    showAssetTools = !!el;
    const draft = api.selection();
    const a = draft
      ? el?.dataset.id === draft.asset.id
        ? draft.asset
        : null
      : el
        ? api.project().assets.find((v) => v.id === el.dataset.id)
        : ['cut', 'crop'].includes(tool)
          ? visible().find((v) => v.id === api.project().active)
          : null;
    const canvasSelect = !draft && tool === 'cursor' && !space && e.button === 0 && e.pointerType !== 'touch';
    if (canvasSelect && ((!a && !node) || e.altKey || e.shiftKey)) {
      e.preventDefault();
      const base = new Set([...multi].map(assetKey));
      if (api.project().active) base.add(assetKey(api.project().active));
      for (const id of chosenNodes) base.add(nodeKey(id));
      const operation = e.altKey ? 'subtract' : e.shiftKey ? 'add' : 'replace';
      const hit = a ? assetKey(a.id) : selectable ? nodeKey(node.id) : null;
      marquee.dataset.operation = operation;
      drag = {
        id: e.pointerId, op: 'marquee', x: e.clientX, y: e.clientY, hit, operation,
        base, preview: new Set(base), moved: false, frame: 0,
      };
      return;
    }
    if (node) {
      e.preventDefault();
      if (!chosenNodes.has(node.id)) api.commitSelection(new Set(), selectable ? [node.id] : []);
      card.focus({ preventScroll: true });
      drag = {
        id: e.pointerId,
        op: 'move',
        flowNode: node,
        preview,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        group: selectable ? moveTargets() : [{ node, el: card, x: node.x, y: node.y }],
      };
      return;
    }
    const op = space || tool === 'hand' || e.button === 1 || !a ? 'pan' : tool === 'cursor' ? 'move' : tool;
    if (
      op === 'move' &&
      !e.shiftKey &&
      api.crossPart()?.viewMatch.views[a.id] &&
      a.id !== api.project().active
    ) {
      api.openView(a.id);
      return;
    }
    if (op === 'cut' && (!draft || draft.pending)) return;
    let operation;
    if (op === 'cut' && draft.mode === 'lasso') {
      lassoKeys(e);
      operation = lassoKey || draft.lassoOperation;
      if (operation === 'subtract' && !draft.hasPixels) return;
      e.preventDefault();
    }
    if (op === 'cut') api.beginStroke();
    if (op === 'move' && e.shiftKey && a) {
      if (!api.project().active) api.select(a.id, false);
      else if (a.id !== api.project().active) {
        if (multi.has(a.id)) multi.delete(a.id);
        else multi.add(a.id);
      }
      render();
      return;
    }
    if (a && op !== 'pan' && api.project().active !== a.id && !multi.has(a.id)) {
      api.select(a.id, false);
    }
    drag = {
      id: e.pointerId,
      a,
      op,
      draft,
      mode: draft?.mode,
      operation,
      outwardLimit: operation ? (draft.lassoReach * draft.source.w) / (size(a)[0] * cam.z) : undefined,
      x: e.clientX,
      y: e.clientY,
      cx: cam.x,
      cy: cam.y,
      ax: a && position(a).x,
      ay: a && position(a).y,
      points: a ? [normalized(e, a)] : [],
      moved: false,
      group: op === 'move' ? moveTargets() : [],
    };
  });
  board.addEventListener('touchstart', (e) => {
    // The board owns this drag. A native swipe can consume the first tap on the crop dialog.
    if (drag?.op === 'crop' && e.cancelable) e.preventDefault();
  }, { passive: false });
  board.addEventListener('pointermove', (e) => {
    if (contacts.has(e.pointerId)) contacts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && contacts.size === 2) {
      const [a, b] = [...contacts.values()],
        r = board.getBoundingClientRect(),
        d = Math.hypot(a[0] - b[0], a[1] - b[1]),
        x = (a[0] + b[0]) / 2 - r.left,
        y = (a[1] + b[1]) / 2 - r.top;
      zoom(d / Math.max(1, pinch.d), pinch.x, pinch.y);
      cam.x += x - pinch.x;
      cam.y += y - pinch.y;
      pinch = { d, x, y };
      transform();
      return;
    }
    if (drag?.op === 'marquee' && drag.id === e.pointerId) {
      const d = drag;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      d.moved = true;
      d.endX = e.clientX;
      d.endY = e.clientY;
      if (!d.frame) {
        d.frame = requestAnimationFrame(() => {
          d.frame = 0;
          if (drag === d) previewMarquee(d, d.endX, d.endY);
        });
      }
      return;
    }
    const draft = api.selection();
    const node = draft && elements.get(draft.asset.id);
    const overImage = node?.querySelector('.artpaper').getBoundingClientRect();
    const inside =
      overImage &&
      e.clientX >= overImage.left &&
      e.clientX <= overImage.right &&
      e.clientY >= overImage.top &&
      e.clientY <= overImage.bottom;
    const brush =
      inside &&
      !space &&
      e.pointerType !== 'touch' &&
      draft.source &&
      (draft.mode === 'add' || draft.mode === 'subtract');
    brushCursor.hidden = !brush;
    if (brush) {
      const rect = board.getBoundingClientRect(),
        diameter = Math.max(1, (draft.size * overImage.width) / draft.source.w);
      Object.assign(brushCursor.style, {
        left: e.clientX - rect.left + 'px',
        top: e.clientY - rect.top + 'px',
        width: diameter + 'px',
        height: diameter + 'px',
        color: draft.mode === 'add' ? '#007764' : '#cc4c46',
      });
    }
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.op === 'pan') {
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      cam.x = drag.cx + dx;
      cam.y = drag.cy + dy;
      transform();
      return;
    }
    if (drag.op === 'move') {
      if (Math.hypot(dx, dy) < 3 && !drag.moved) return;
      if (!drag.moved) api.checkpoint();
      drag.moved = true;
      for (const { node, el, x, y } of drag.group) {
        node.x = x + dx / cam.z;
        node.y = y + dy / cam.z;
        if (el) {
          el.style.left = node.x + 'px';
          el.style.top = node.y + 'px';
        }
      }
      flow.rewire();
      anchor();
      return;
    }
    const pt = normalized(e, drag.a),
      p = drag.points,
      prev = p.at(-1);
    const dxImage = pt[0] - prev[0],
      dyImage = pt[1] - prev[1];
    if (drag.op === 'cut') {
      if (Math.hypot(dxImage * overImage.width, dyImage * overImage.height) < 0.35) return;
    } else if (Math.hypot(dxImage, dyImage) < 0.002) return;
    if (drag.op === 'crop') p.splice(1, p.length, pt);
    else p.push(pt);
    const overlay = elements.get(drag.a.id)?.querySelector('.stroke');
    if (!overlay) return;
    const path = drag.op === 'crop' ? line([p[0], [pt[0], p[0][1]], pt, [p[0][0], pt[1]], p[0]]) : line(p);
    const brushStroke = drag.mode === 'add' || drag.mode === 'subtract';
    const subtract = drag.mode === 'subtract' || drag.operation === 'subtract';
    const strokeColor = subtract ? '#bc3d38' : drag.op === 'cut' ? '#037e6b' : '#278af1';
    const lassoFill = subtract ? '#d3504318' : '#00ac8514';
    const brushWidth = brushStroke
      ? (drag.draft.size * size(drag.a)[0]) / drag.draft.source.w
      : drag.mode === 'lasso'
        ? 'var(--lasso-line-width, 1px)'
        : 2.5;
    overlay.innerHTML =
      '<path d="' +
      path +
      '" fill="' +
      (drag.op === 'crop' ? '#3d91f326' : drag.mode === 'lasso' ? lassoFill : 'none') +
      '" stroke="' +
      strokeColor +
      '" stroke-opacity="' +
      (brushStroke ? 0.52 : 1) +
      '" vector-effect="non-scaling-stroke" stroke-width="' +
      brushWidth +
      '" stroke-linejoin="round" stroke-linecap="round"/>';
  });
  board.addEventListener('pointerup', (e) => {
    contacts.delete(e.pointerId);
    if (contacts.size < 2) pinch = null;
    const d = drag;
    if (!d || d.id !== e.pointerId) return;
    if (d.op === 'marquee') {
      finishMarquee(d, e);
      return;
    }
    drag = null;
    if (d.mode === 'lasso') lassoKeys(e);
    if (d.op === 'pan' && !d.moved && !d.a && tool === 'cursor' && !space && e.button === 0) {
      setMulti();
      api.deselect();
      return;
    }
    if (d.op === 'move') {
      if (d.moved) {
        movedPreview = d.preview || null;
        api.changed();
      }
      else if (d.flowNode && d.group.length > 1) api.commitSelection(new Set(), [d.flowNode.id]);
      else if (d.a && (multi.size || chosenNodes.size) && !e.shiftKey)
        api.commitSelection(new Set([d.a.id]));
      else anchor();
    }
    if (d.op === 'crop' || d.op === 'cut') {
      if (d.op === 'cut' && (d.draft !== api.selection() || d.mode !== d.draft?.mode)) {
        render();
        return;
      }
      const pt = normalized(e, d.a);
      if (d.op === 'crop') d.points = [d.points[0], pt];
      else d.points.push(pt);
      api.draw(d.op, d.a, d.points, { operation: d.operation, outwardLimit: d.outwardLimit }).catch((err) => {
        api.notice(err.message);
        render();
      });
    }
  });
  board.addEventListener('click', (e) => {
    // Pointer capture keeps a simple press on the preview button. A drag ends on
    // the same button, so suppress that click before it can open the workbench.
    if (!e.detail || !movedPreview || e.target.closest('button.flow-mesh') !== movedPreview) return;
    movedPreview = null;
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true });
  board.addEventListener('pointercancel', (e) => {
    contacts.delete(e.pointerId);
    pinch = null;
    if (drag?.id === e.pointerId && cancelMarquee()) return;
    const d = drag;
    drag = null;
    if (d?.op === 'move' && d.moved) api.changed();
    else render();
  });
  board.addEventListener('lostpointercapture', (e) => {
    if (drag?.id === e.pointerId) cancelMarquee();
  });
  board.addEventListener('pointerleave', () => {
    brushCursor.hidden = true;
  });
  board.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (drag?.op === 'marquee') return;
      const r = board.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -220, 220) * 0.0018), e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false },
  );
  return {
    render,
    renderSelection,
    fit,
    zoom,
    setTool,
    getTool: () => tool,
    selectedAssets: selected,
    selectedNodes: () => [...chosenNodes].map((id) => flow.node(id)).filter(Boolean),
    addFlowNode: (type, group, placement) => flow.add(type, group, placement),
    cancelLink: () => flow.cancel(),
    setMulti,
    cancelMarquee,
    anchor,
    arrange,
    optimize,
    lassoKeys,
    camera: () => ({ ...cam }),
    restoreCamera: (before) => {
      cam = { ...before };
      transform();
    },
    space: (on) => {
      space = on;
      board.classList.toggle('hand', on || tool === 'hand');
      updateLassoCue();
    },
    toggleMasks: () => {
      allMasks = !allMasks;
      render();
    },
  };
}
