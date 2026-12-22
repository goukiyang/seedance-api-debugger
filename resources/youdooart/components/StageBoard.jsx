import { requestAI } from '../lib/auth';
import { pendingImageRequests, forgetImageRequest, imageEditScope } from '../lib/image-requests';
'use client';
// The conversation's right-hand stage. It carries the same image operations as
// the full canvas: click a picture to float the toolbar, right-click for the
// layer menu, and every action edits the stage in place.
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Icon } from './Icon';
import ToolStudio, { imageToolName } from './ToolStudio';
import { useLocalMode } from './Workspace';
import { showGuide } from '../lib/workspace';
import { addAsset } from '../lib/media';
import { ensureSession, saveAuth } from '../lib/auth';
import {
  uid,
  makeLayer,
  parseSize,
  clamp,
  probeSize,
  unionRect,
  fitRect,
  rasterize,
  downloadCanvas,
  safeName,
  stamp,
} from '../lib/layers';
import {
  writeLayers as writeClipboard,
  readClipboard,
  copyLayersToSystem,
  readImageFromSystem,
} from '../lib/clipboard';

const CTX_W = 252;
const CTX_H = 720;
function editSize(layer) {
  const ar = (layer.naturalW || 1) / (layer.naturalH || 1);
  if (ar > 1.15) return '1536x1024';
  if (ar < 0.87) return '1024x1536';
  return '1024x1024';
}

export default function StageBoard({
  ref,
  image = null,
  meta = null,
  zoom = 100,
  caption = '',
  sourceKey = null,
  pasteSignal = 0,
  pasteImage = null,
  onCommit,
  onSendToChat,
  onToast,
}) {
  const local = useLocalMode();
  const [layers, setLayersState] = useState([]);
  const layersRef = useRef([]);
  const [selection, setSelectionState] = useState([]);
  const selectionRef = useRef([]);
  const [board, setBoard] = useState({ w: 1024, h: 1536 });
  const boardRef = useRef(board);
  boardRef.current = board;
  const [box, setBox] = useState(null);
  const [barInside, setBarInside] = useState(true);
  const [context, setContext] = useState(null);
  const [sub, setSub] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [recoveryTool, setRecoveryTool] = useState(null);
  const [quickEdit, setQuickEdit] = useState({ open: false, text: '', busy: false, error: '', targetId: null });

  const areaRef = useRef(null);
  const wrapRef = useRef(null);
  const boardElRef = useRef(null);
  const quickRef = useRef(null);
  const lastPasteSignal = useRef(pasteSignal);
  const lastPasteImage = useRef(pasteImage?.key || 0);
  // The composite data URL this board itself produced; it must not be mistaken
  // for a picture generated elsewhere (that would wipe the layer stack).
  const ownRef = useRef(null);
  const sourceRef = useRef(sourceKey);
  // Each page may still be rendering its composite after a tab change.
  const renders = useRef(new Map());
  useImperativeHandle(ref, () => ({
    busy: Boolean(busy || quickEdit.busy),
    async flush() {
      while (renders.current.size) await Promise.all(renders.current.values());
    },
  }), [busy, quickEdit.busy]);

  const notify = (msg) => {
    if (msg) onToast?.(msg);
  };

  const setLayers = (updater) => {
    const next = typeof updater === 'function' ? updater(layersRef.current) : updater;
    layersRef.current = next;
    setLayersState(next);
  };

  const setSelection = (updater) => {
    const next = typeof updater === 'function' ? updater(selectionRef.current) : updater;
    selectionRef.current = next;
    setSelectionState(next);
  };

  const selectedLayers = () => layersRef.current.filter((l) => selectionRef.current.includes(l.id));
  const primaryLayer = () => {
    const sel = selectedLayers();
    return sel.length ? sel[sel.length - 1] : null;
  };
  const visibleLayers = () => layersRef.current.filter((l) => l.visible);

  const syncOut = (list) => {
    const jobs = renders.current;
    if (!list.length) {
      jobs.delete(sourceKey);
      ownRef.current = null;
      onCommit?.(null, meta);
      return;
    }
    const visible = list.filter((l) => l.visible !== false);
    // Hiding every layer is temporary. Keep the last visible composite.
    if (!visible.length) return;
    const job = rasterize(visible, boardRef.current, { x: 0, y: 0, w: 1, h: 1 })
      .then((canvas) => {
        if (jobs.get(sourceKey) !== job) return;
        const url = canvas.toDataURL('image/png');
        if (sourceRef.current === sourceKey) ownRef.current = url;
        onCommit?.(url, { ...(meta || {}), size: `${canvas.width}×${canvas.height}` });
      })
      .catch(() => notify('图片合成失败，请重试'))
      .finally(() => {
        if (jobs.get(sourceKey) === job) jobs.delete(sourceKey);
      });
    jobs.set(sourceKey, job);
  };

  const commitLayers = (updater) => {
    if (sourceRef.current !== sourceKey) return;
    const next = typeof updater === 'function' ? updater(layersRef.current) : updater;
    layersRef.current = next;
    setLayersState(next);
    syncOut(next);
  };

  const mutateLayers = (ids, patch) => {
    const want = new Set(ids);
    commitLayers(layersRef.current.map((l) => (want.has(l.id) ? { ...l, ...patch(l) } : l)));
  };

  /* ---------------------------------------------------------- stage setup */

  // A newly generated / restored picture replaces whatever the stage held.
  // Moving to another page counts as an outside change, even when its picture
  // is empty — that is how a hidden stack gets cleared.
  useEffect(() => {
    const external = sourceRef.current !== sourceKey;
    sourceRef.current = sourceKey;
    if (!external && image === ownRef.current) return;
    if (!image) {
      ownRef.current = null;
      setLayers([]);
      setSelection([]);
      setContext(null);
      setQuickEdit({ open: false, text: '', busy: false, error: '', targetId: null });
      return;
    }
    const sz = parseSize(meta?.size) || { w: 1024, h: 1536 };
    setBoard(sz);
    const layer = makeLayer(image, {
      name: meta?.title || '生成图片',
      naturalW: sz.w,
      naturalH: sz.h,
    });
    setLayers([layer]);
    setSelection([]);
    setContext(null);
    setMoreOpen(false);
    setQuickEdit({ open: false, text: '', busy: false, error: '', targetId: null });
    probeSize(image).then((d) => {
      if (!d || layersRef.current.length !== 1 || layersRef.current[0].id !== layer.id) return;
      setBoard({ w: d.w, h: d.h });
      setLayers((ls) => ls.map((l) => (l.id === layer.id ? { ...l, naturalW: d.w, naturalH: d.h } : l)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey, image, meta?.title, meta?.size]);

  const hasLayers = layers.length > 0;

  useEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const measure = () => {
      const aw = Math.max(0, area.clientWidth - 24);
      const ah = Math.max(0, area.clientHeight - 44);
      const ar = boardRef.current.w / boardRef.current.h || 0.75;
      let w = aw;
      let h = ar ? w / ar : ah;
      if (h > ah) {
        h = ah;
        w = h * ar;
      }
      const scale = clamp(zoom / 100, 0.3, 2);
      setBox({ w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(area);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, board.w, board.h, hasLayers]);

  // Decide whether the floating bar fits above the picture, or has to sit
  // inside its top-right corner instead.
  useEffect(() => {
    if (!selection.length) return;
    const wrap = wrapRef.current;
    const area = areaRef.current;
    if (!wrap || !area) return;
    const room = wrap.getBoundingClientRect().top - area.getBoundingClientRect().top;
    setBarInside(room < 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, zoom, selection.length, hasLayers]);

  /* ------------------------------------------------------------- geometry */

  const boardPoint = (e) => {
    const el = boardElRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  const hitTest = (x, y) => {
    const list = layersRef.current;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const l = list[i];
      if (!l.visible) continue;
      const r = l.rect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return l;
    }
    return null;
  };

  const onBoardDown = (e) => {
    if (e.button !== 0) return;
    const p = boardPoint(e);
    if (!p) return;
    const hit = hitTest(p.x, p.y);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (!hit) {
      if (!additive) setSelection([]);
      return;
    }
    if (additive) {
      setSelection((cur) => (cur.includes(hit.id) ? cur.filter((id) => id !== hit.id) : [...cur, hit.id]));
    } else if (!selectionRef.current.includes(hit.id)) {
      setSelection([hit.id]);
    }
  };

  const onBoardDouble = (e) => {
    const p = boardPoint(e);
    const hit = p ? hitTest(p.x, p.y) : null;
    if (hit) openQuickEdit(hit.id);
  };

  // Clicking anywhere outside the picture puts the toolbar away.
  useEffect(() => {
    const onDown = (e) => {
      if (e.target.closest?.('.stage-board, .ft-bar, .qe-bar, .ctx-menu')) return;
      if (selectionRef.current.length) setSelection([]);
      setContext(null);
      setSub(null);
      setMoreOpen(false);
      setQuickEdit((q) => (q.open ? { ...q, open: false } : q));
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);

  /* ----------------------------------------------------------- layer tools */

  const copySel = () => {
    const list = selectedLayers();
    if (!list.length) return false;
    const n = writeClipboard(list, boardRef.current);
    // Best effort: also hand the picture to the OS clipboard so it can be
    // pasted into another app.
    copyLayersToSystem(list, boardRef.current);
    notify(`已复制 ${n} 个图层，可粘贴到其他页面或应用`);
    return true;
  };

  const removeSel = () => {
    const ids = selectionRef.current;
    if (!ids.length) return;
    commitLayers(layersRef.current.filter((l) => !ids.includes(l.id)));
    setSelection([]);
    setContext(null);
    notify('已删除');
  };

  const cutSel = () => {
    const list = selectedLayers();
    if (!list.length) return;
    const n = writeClipboard(list, boardRef.current);
    copyLayersToSystem(list, boardRef.current);
    const ids = selectionRef.current;
    commitLayers(layersRef.current.filter((l) => !ids.includes(l.id)));
    setSelection([]);
    setContext(null);
    notify(`已剪切 ${n} 个图层，可粘贴到其他页面或应用`);
  };

  const offsetRect = (rect, step = 0.03) => ({
    ...rect,
    x: clamp(rect.x + step, -rect.w + 0.08, 1 - 0.08),
    y: clamp(rect.y + step, -rect.h + 0.08, 1 - 0.08),
  });

  const cloneWithOffset = (list, suffix, step = 0.03) =>
    list.map((l) =>
      makeLayer(l.image, {
        ...l,
        id: uid('l'),
        name: suffix ? `${l.name}${suffix}` : l.name,
        rect: offsetRect(l.rect, step),
      })
    );

  // A picture that came from outside the app: fill an empty stage with it,
  // otherwise drop it into the middle of the current stage.
  const addPastedImage = async (src) => {
    const dims = (await probeSize(src)) || { w: 1024, h: 1536 };
    const empty = !layersRef.current.length;
    let rect;
    if (empty) {
      boardRef.current = { w: dims.w, h: dims.h };
      setBoard({ w: dims.w, h: dims.h });
      rect = { x: 0, y: 0, w: 1, h: 1 };
    } else {
      rect = fitRect({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, dims.w, dims.h, boardRef.current.w, boardRef.current.h);
    }
    const layer = makeLayer(src, { name: '粘贴的图片', naturalW: dims.w, naturalH: dims.h, rect });
    commitLayers([...layersRef.current, layer]);
    setSelection([layer.id]);
    setContext(null);
    notify('已粘贴图片');
  };

  const paste = () => {
    const clip = readClipboard();
    if (clip.items.length) {
      const empty = !layersRef.current.length;
      if (empty) {
        const size =
          clip.board ||
          { w: clip.items[0].naturalW || 1024, h: clip.items[0].naturalH || 1536 };
        boardRef.current = { ...size };
        setBoard({ ...size });
      }
      const copies = cloneWithOffset(clip.items, '', empty ? 0 : 0.03);
      commitLayers([...layersRef.current, ...copies]);
      setSelection(copies.map((l) => l.id));
      setContext(null);
      notify(`已粘贴 ${copies.length} 个图层`);
      return;
    }
    readImageFromSystem().then((src) => {
      if (src) {
        addPastedImage(src);
        return;
      }
      notify('剪贴板里还没有图片，先复制一个图层');
    });
  };

  const duplicateSel = () => {
    const list = selectedLayers();
    if (!list.length) return;
    const copies = cloneWithOffset(list, ' 副本');
    commitLayers([...layersRef.current, ...copies]);
    setSelection(copies.map((l) => l.id));
    notify('已创建副本');
  };

  const reorderSel = (mode) => {
    const sel = new Set(selectionRef.current);
    if (!sel.size) return;
    const list = layersRef.current.slice();
    if (mode === 'top' || mode === 'bottom') {
      const picked = list.filter((l) => sel.has(l.id));
      const rest = list.filter((l) => !sel.has(l.id));
      commitLayers(mode === 'top' ? [...rest, ...picked] : [...picked, ...rest]);
      return;
    }
    if (mode === 'up') {
      for (let i = list.length - 2; i >= 0; i -= 1) {
        if (sel.has(list[i].id) && !sel.has(list[i + 1].id)) {
          [list[i], list[i + 1]] = [list[i + 1], list[i]];
        }
      }
    } else {
      for (let i = 1; i < list.length; i += 1) {
        if (sel.has(list[i].id) && !sel.has(list[i - 1].id)) {
          [list[i], list[i - 1]] = [list[i - 1], list[i]];
        }
      }
    }
    commitLayers(list);
  };

  const idsOrAll = () => (selectionRef.current.length ? selectionRef.current : layersRef.current.map((l) => l.id));

  const toggleVisible = () => {
    const ids = idsOrAll();
    if (!ids.length) return;
    const set = new Set(ids);
    const target = layersRef.current.filter((l) => set.has(l.id));
    const to = !target.every((l) => l.visible);
    mutateLayers(ids, () => ({ visible: to }));
  };

  const toggleLocked = () => {
    const ids = idsOrAll();
    if (!ids.length) return;
    const set = new Set(ids);
    const target = layersRef.current.filter((l) => set.has(l.id));
    const to = !target.every((l) => l.locked);
    mutateLayers(ids, () => ({ locked: to }));
  };

  const flipSel = (axis) => {
    const ids = selectionRef.current;
    if (!ids.length) {
      notify('先选中一个图层');
      return;
    }
    mutateLayers(ids, (l) => (axis === 'h' ? { flipH: !l.flipH } : { flipV: !l.flipV }));
  };

  const groupSel = () => {
    const ids = selectionRef.current;
    if (ids.length < 2) {
      notify('按住 Ctrl 多选两个以上图层再编组');
      return;
    }
    const count = new Set(layersRef.current.map((l) => l.group).filter(Boolean)).size;
    const gid = uid('g');
    const name = `编组 ${count + 1}`;
    mutateLayers(ids, () => ({ group: gid, groupName: name }));
    notify(`已创建「${name}」`);
  };

  const ungroupSel = () => {
    const groups = new Set(selectedLayers().map((l) => l.group).filter(Boolean));
    if (!groups.size) {
      notify('所选图层不在编组中');
      return;
    }
    const ids = layersRef.current.filter((l) => groups.has(l.group)).map((l) => l.id);
    mutateLayers(ids, () => ({ group: null, groupName: null }));
    notify('已解除编组');
  };

  const autoArrange = () => {
    const visible = layersRef.current.filter((l) => l.visible);
    if (visible.length < 2) {
      notify('至少需要两个可见图层才能整理');
      return;
    }
    const n = visible.length;
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    const b = boardRef.current;
    const cellW = 1 / cols;
    const cellH = 1 / rows;
    const pad = 0.035;
    const map = new Map();
    visible.forEach((l, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cell = {
        x: col * cellW + cellW * pad,
        y: row * cellH + cellH * pad,
        w: cellW * (1 - pad * 2),
        h: cellH * (1 - pad * 2),
      };
      map.set(l.id, { ...l, rect: fitRect(cell, l.naturalW, l.naturalH, b.w, b.h) });
    });
    commitLayers(layersRef.current.map((l) => map.get(l.id) || l));
    notify(`已整理 ${n} 个图层`);
  };

  const mergeSel = async () => {
    const all = layersRef.current;
    const sel = selectionRef.current;
    let list = [];
    let label = '合并图层';
    if (sel.length >= 2) list = all.filter((l) => sel.includes(l.id));
    else if (sel.length === 1) {
      const idx = all.findIndex((l) => l.id === sel[0]);
      if (idx < 0) return;
      list = idx > 0 ? [all[idx - 1], all[idx]] : [all[idx]];
      label = '向下合并';
    } else list = all.filter((l) => l.visible);
    const usable = list.filter((l) => l.visible);
    if (usable.length < 2) {
      notify('没有可合并的图层');
      return;
    }
    const target = unionRect(usable);
    const canvas = await rasterize(usable, boardRef.current, target);
    const top = usable[usable.length - 1];
    const merged = makeLayer(canvas.toDataURL('image/png'), {
      name: label,
      naturalW: canvas.width,
      naturalH: canvas.height,
      rect: target,
      group: top.group,
      groupName: top.groupName,
    });
    const topIdx = Math.max(...usable.map((l) => all.indexOf(l)));
    const rest = all.filter((l) => !usable.includes(l));
    const insertAt = all.slice(0, topIdx + 1).filter((l) => !usable.includes(l)).length;
    rest.splice(insertAt, 0, merged);
    commitLayers(rest);
    setSelection([merged.id]);
    notify('图层已合并');
  };

  const exportImage = async (kind = 'png', useSelection = true) => {
    const sel = useSelection ? selectedLayers() : [];
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      notify('画布还是空的');
      return;
    }
    const target = unionRect(list);
    const canvas = await rasterize(list, boardRef.current, target, {
      background: kind === 'jpg' ? '#ffffff' : null,
    });
    const name = `${safeName(sel.length === 1 ? sel[0].name : '画布')}-${stamp()}.${kind}`;
    downloadCanvas(canvas, name, kind);
    notify(`已导出 ${kind.toUpperCase()}`);
  };

  const addToAssets = async (folder) => {
    const sel = selectedLayers();
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      notify('画布还是空的');
      return;
    }
    const target = unionRect(list);
    const b = boardRef.current;
    const canvas = await rasterize(list, b, target, {
      scale: Math.min(1, 900 / Math.max(1, b.w * target.w, b.h * target.h)),
    });
    const item = {
      id: uid('a'),
      folder: folder || '我的素材',
      name: `${sel.length === 1 ? sel[0].name : '画布'} · ${stamp()}`,
      src: canvas.toDataURL('image/webp', 0.92),
      at: Date.now(),
    };
    try {
      await addAsset(item);
      notify(`已添加到${item.folder}`);
    } catch (err) {
      notify(err.message);
    }
  };

  const sendToChat = async () => {
    const sel = selectedLayers();
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      notify('画布还是空的');
      return;
    }
    const target = unionRect(list);
    const b = boardRef.current;
    const canvas = await rasterize(list, b, target, {
      scale: Math.min(1, 900 / Math.max(1, b.w * target.w, b.h * target.h)),
    });
    setContext(null);
    onSendToChat?.({
      image: canvas.toDataURL('image/png'),
      meta: {
        model: '画布图层',
        size: `${canvas.width}×${canvas.height}`,
        title: sel.length === 1 ? sel[0].name : '画布',
      },
    });
    notify('已发送到对话');
  };

  /* ------------------------------------------------------------- AI edits */

  const aiEdit = async ({ layer, tool, prompt: note, quality = 'medium' }) => {
    if (local) { showGuide(); throw new Error('启用 AI 后即可使用此工具'); }
    const account = await ensureSession();
    if (!account?.id) throw new Error('会话尚未就绪，请稍后重试');

    const scope = await imageEditScope(layer, tool, note, quality, 'stage');
    const reopenOriginal = request => {
      const original = { tool: imageToolName(tool), image: request.context.source || layer.image, requestId: request.id };
      setQuickEdit(q => ({ ...q, open: false, busy: false }));
      setRecoveryTool(original);
    };
    const previous = pendingImageRequests(scope)[0];
    if (previous) {
      reopenOriginal(previous);
      throw new Error('本次原任务结果待核对，请在原任务入口核对，勿重复提交');
    }
    const res = await requestAI('/api/edit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        uid: account.id,
        tool,
        image: layer.image,
        prompt: note || '',
        size: editSize(layer),
        quality,
      }),
    }, scope);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.pending && data.requestId) {
        const original = pendingImageRequests(scope).find(request => request.id === data.requestId);
        if (original) reopenOriginal(original);
      }
      throw new Error(data.error || `处理失败（${res.status}）`);
    }
    if (data.credits != null) {
      saveAuth({
        ...account,
        credits: data.credits,
        spentCredits: data.spentCredits,
        spentTokens: data.spentTokens,
      });
    }
    return data;
  };

  const replaceLayerImage = async (layerId, nextImage, extra = {}) => {
    const dims = await probeSize(nextImage);
    commitLayers((ls) =>
      ls.map((l) =>
        l.id === layerId
          ? {
              ...l,
              image: nextImage,
              naturalW: dims?.w || l.naturalW,
              naturalH: dims?.h || l.naturalH,
              ...extra,
            }
          : l
      )
    );
  };

  const runImageTool = async (kind) => {
    const layer = primaryLayer();
    if (!layer || busy) return;
    if (layer.locked) {
      notify('图层已锁定，请先解锁');
      return;
    }
    setBusy({ label: kind === 'cutout' ? '正在去除背景…' : '正在变清晰…' });
    try {
      const data = await aiEdit({ layer, tool: kind });
      await replaceLayerImage(layer.id, data.image);
      forgetImageRequest(data.requestId);
      notify(kind === 'cutout' ? '背景已去除' : '已变清晰');
    } catch (err) {
      notify(err.message || '处理失败，请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  const splitLayer = async () => {
    const layer = primaryLayer();
    if (!layer || busy) return;
    if (layer.locked) {
      notify('图层已锁定，请先解锁');
      return;
    }
    setBusy({ label: '正在拆分图层…' });
    try {
      const data = await aiEdit({ layer, tool: 'cutout' });
      const dims = parseSize(data.size) || (await probeSize(data.image)) || { w: layer.naturalW, h: layer.naturalH };
      const fg = makeLayer(data.image, {
        name: `${layer.name} · 主体`,
        naturalW: dims.w,
        naturalH: dims.h,
        rect: { ...layer.rect },
        flipH: layer.flipH,
        flipV: layer.flipV,
      });
      commitLayers((ls) => {
        const idx = ls.findIndex((l) => l.id === layer.id);
        if (idx < 0) return ls;
        const next = [...ls];
        next.splice(idx + 1, 0, fg);
        return next;
      });
      setSelection([fg.id]);
      forgetImageRequest(data.requestId);
      notify('已拆分为「原图 + 主体」两个图层');
    } catch (err) {
      notify(err.message || '拆分失败，请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  const openQuickEdit = (targetId) => {
    const l = (targetId && layersRef.current.find((x) => x.id === targetId)) || primaryLayer();
    if (!l) return;
    setMoreOpen(false);
    setSelection([l.id]);
    setQuickEdit({ open: true, text: '', busy: false, error: '', targetId: l.id });
    setTimeout(() => quickRef.current?.focus(), 40);
  };

  const submitQuickEdit = async () => {
    const text = quickEdit.text.trim();
    if (!quickEdit.open || !text || quickEdit.busy) return;
    const layer = layersRef.current.find((l) => l.id === quickEdit.targetId) || primaryLayer();
    if (!layer) return;
    if (layer.locked) {
      setQuickEdit((q) => ({ ...q, error: '图层已锁定，请先解锁' }));
      return;
    }
    setQuickEdit((q) => ({ ...q, busy: true, error: '' }));
    try {
      const data = await aiEdit({ layer, tool: 'edit', prompt: text });
      await replaceLayerImage(layer.id, data.image);
      forgetImageRequest(data.requestId);
      setQuickEdit({ open: false, text: '', busy: false, error: '', targetId: null });
      notify('已应用编辑');
    } catch (err) {
      setQuickEdit((q) => ({ ...q, busy: false, error: err.message || '处理失败，请稍后重试' }));
    }
  };

  /* -------------------------------------------------------------- menus */

  const closeCtx = () => {
    setContext(null);
    setSub(null);
  };

  const openContext = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!layersRef.current.length) return;
    const p = boardPoint(e);
    const hit = p ? hitTest(p.x, p.y) : null;
    if (hit && !selectionRef.current.includes(hit.id)) setSelection([hit.id]);
    if (!hit && !selectionRef.current.length) {
      const top = [...layersRef.current].reverse().find((l) => l.visible);
      if (top) setSelection([top.id]);
    }
    setMoreOpen(false);
    setQuickEdit((q) => (q.open ? { ...q, open: false } : q));
    setSub(null);
    setContext({ x: e.clientX, y: e.clientY });
  };

  const runCtx = (fn) => {
    closeCtx();
    fn();
  };

  const opsRef = useRef({});
  opsRef.current = {
    copy: copySel,
    cut: cutSel,
    paste,
    duplicate: duplicateSel,
    remove: removeSel,
    reorder: reorderSel,
    group: groupSel,
    ungroup: ungroupSel,
    arrange: autoArrange,
    merge: mergeSel,
    toggleVisible,
    toggleLocked,
  };

  // A paste requested from the conversation (the stage may have been folded
  // away a moment ago) runs once the stage is on screen.
  useEffect(() => {
    if (pasteSignal === lastPasteSignal.current) return;
    lastPasteSignal.current = pasteSignal;
    opsRef.current.paste?.();
  }, [pasteSignal]);

  // A file handed over by the conversation layer.
  useEffect(() => {
    if (!pasteImage?.src || pasteImage.key === lastPasteImage.current) return;
    lastPasteImage.current = pasteImage.key;
    addPastedImage(pasteImage.src);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteImage]);

  // Layer shortcuts, quiet while a text field has focus.
  useEffect(() => {
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const o = opsRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;
      const lower = key.toLowerCase();
      if (!layersRef.current.length) return;
      if (mod && e.shiftKey && lower === 'g') {
        e.preventDefault();
        o.ungroup();
        return;
      }
      if (mod && !e.shiftKey && lower === 'g') {
        e.preventDefault();
        o.group();
        return;
      }
      if (mod && e.shiftKey && lower === 'h') {
        e.preventDefault();
        o.toggleVisible();
        return;
      }
      if (mod && e.shiftKey && lower === 'l') {
        e.preventDefault();
        o.toggleLocked();
        return;
      }
      if (mod && lower === 'c') {
        if (selectionRef.current.length) {
          e.preventDefault();
          o.copy();
        }
        return;
      }
      if (mod && lower === 'x') {
        if (selectionRef.current.length) {
          e.preventDefault();
          o.cut();
        }
        return;
      }
      if (mod && lower === 'v') {
        // The conversation view owns paste intake; it also knows how to unfold
        // the canvas when the stage was hidden.
        return;
      }
      if (mod && lower === 'd') {
        e.preventDefault();
        o.duplicate();
        return;
      }
      if (mod && lower === 'e') {
        e.preventDefault();
        o.merge();
        return;
      }
      if (mod && key === ']') {
        e.preventDefault();
        o.reorder('up');
        return;
      }
      if (mod && key === '[') {
        e.preventDefault();
        o.reorder('down');
        return;
      }
      if (!mod && !e.shiftKey && key === ']') {
        e.preventDefault();
        o.reorder('top');
        return;
      }
      if (!mod && !e.shiftKey && key === '[') {
        e.preventDefault();
        o.reorder('bottom');
        return;
      }
      if (!mod && e.shiftKey && lower === 'a') {
        e.preventDefault();
        o.arrange();
        return;
      }
      if (key === 'Delete' || key === 'Backspace') {
        if (selectionRef.current.length) {
          e.preventDefault();
          o.remove();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /* -------------------------------------------------------------- render */

  let ctxX = 0;
  let ctxY = 0;
  if (context && typeof window !== 'undefined') {
    ctxX = Math.max(10, Math.min(context.x, window.innerWidth - CTX_W - 10));
    ctxY = Math.max(10, Math.min(context.y, Math.max(10, window.innerHeight - CTX_H - 10)));
  }
  const subFlip = typeof window !== 'undefined' && ctxX + CTX_W + 152 > window.innerWidth;
  const selRect = selection.length ? unionRect(selectedLayers()) : null;
  const compact = Boolean(box && box.w < 470);

  return (
    <div className="stage-board-area" ref={areaRef}>
      {!hasLayers ? (
        <div className="wk-stage-empty">
          <Icon name="imageGen" size={26} strokeWidth={1.3} />
          <span>生成的图片会出现在这里</span>
          <button type="button" className="stage-empty-paste" onClick={paste}>
            <Icon name="image" size={13} strokeWidth={1.7} />
            粘贴图片
          </button>
        </div>
      ) : (
        <>
          <div
            className="board-wrap stage-board"
            ref={wrapRef}
            style={{ width: box?.w || 320, height: box?.h || 320 }}
          >
            {selection.length > 0 && !barInside && (
              <div className="board-label">
                <span className="bl-name">
                  <Icon name="image" size={13} strokeWidth={1.9} />
                  {primaryLayer()?.name || '图片'}
                </span>
                <span className="bl-size">
                  {primaryLayer()?.naturalW || board.w}×{primaryLayer()?.naturalH || board.h}
                </span>
              </div>
            )}
            <div
              ref={boardElRef}
              className="canvas-board"
              data-testid="stage-board"
              onPointerDown={onBoardDown}
              onContextMenu={openContext}
              onDoubleClick={onBoardDouble}
            >
              {layers.map((l) => (
                <img
                  key={l.id}
                  src={l.image}
                  alt={l.name}
                  className={`board-layer${l.visible ? '' : ' off'}`}
                  draggable={false}
                  style={{
                    left: `${l.rect.x * 100}%`,
                    top: `${l.rect.y * 100}%`,
                    width: `${l.rect.w * 100}%`,
                    height: `${l.rect.h * 100}%`,
                    transform: `scale(${l.flipH ? -1 : 1}, ${l.flipV ? -1 : 1})`,
                  }}
                />
              ))}
              {selRect && (
                <div
                  className="board-sel"
                  style={{
                    left: `${selRect.x * 100}%`,
                    top: `${selRect.y * 100}%`,
                    width: `${selRect.w * 100}%`,
                    height: `${selRect.h * 100}%`,
                  }}
                  aria-hidden="true"
                >
                  <i className="bs-h tl" />
                  <i className="bs-h tr" />
                  <i className="bs-h bl" />
                  <i className="bs-h br" />
                </div>
              )}
              {selection.length > 1 &&
                selectedLayers().map((l) => (
                  <div
                    key={`sel-${l.id}`}
                    className="board-sel thin"
                    style={{
                      left: `${l.rect.x * 100}%`,
                      top: `${l.rect.y * 100}%`,
                      width: `${l.rect.w * 100}%`,
                      height: `${l.rect.h * 100}%`,
                    }}
                    aria-hidden="true"
                  />
                ))}
              {busy && (
                <div className="board-busy" role="status">
                  <span className="board-spin" />
                  <span>{busy.label}</span>
                </div>
              )}
            </div>

            {selection.length > 0 && (
              <div
                className={`ft-bar${barInside ? ' in' : ''}${compact ? ' narrow' : ''}`}
                role="toolbar"
                aria-label="图片操作"
                data-testid="ft-bar"
              >
                <button
                  className="ft-btn ft-primary"
                  onClick={() => openQuickEdit()}
                  disabled={Boolean(busy)}
                  aria-label="快捷编辑"
                >
                  <Icon name="quickEdit" size={18} strokeWidth={1.5} />
                  <span className="ft-label">快捷编辑</span>
                </button>
                <span className="ft-sep" />
                <button className="ft-btn" onClick={splitLayer} disabled={Boolean(busy)} aria-label="拆分图层">
                  <Icon name="splitLayers" size={18} strokeWidth={1.5} />
                  <span className="ft-label">拆分图层</span>
                </button>
                <button className="ft-btn" onClick={() => runImageTool('cutout')} disabled={Boolean(busy)} aria-label="去背景">
                  <Icon name="cutoutPerson" size={18} strokeWidth={1.5} />
                  <span className="ft-label">去背景</span>
                </button>
                <button className="ft-btn" onClick={() => runImageTool('enhance')} disabled={Boolean(busy)} aria-label="变清晰">
                  <Icon name="hd" size={18} strokeWidth={1.5} />
                  <span className="ft-label">变清晰</span>
                </button>
                <div className="ft-more-wrap">
                  <button
                    className={`ft-btn ft-dots${moreOpen ? ' on' : ''}`}
                    aria-label="更多操作"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                  >
                    <Icon name="ellipsis" size={18} />
                    <i className="ft-dot" />
                  </button>
                  {moreOpen && (
                    <div className="ft-more" role="menu" aria-label="更多图片操作">
                      <button role="menuitem" onClick={() => { setMoreOpen(false); openQuickEdit(); }}>
                        AI 编辑
                      </button>
                      <button role="menuitem" onClick={() => { setMoreOpen(false); duplicateSel(); }}>
                        创建副本
                      </button>
                      <button role="menuitem" onClick={() => { setMoreOpen(false); addToAssets('我的素材'); }}>
                        添加到我的素材
                      </button>
                      <button role="menuitem" onClick={() => { setMoreOpen(false); exportImage('png'); }}>
                        导出 PNG
                      </button>
                      <span className="ft-more-sep" />
                      <button role="menuitem" className="danger" onClick={() => { setMoreOpen(false); removeSel(); }}>
                        删除图层
                      </button>
                    </div>
                  )}
                </div>
                <span className="ft-sep" />
                <div className="ft-icons">
                  <button className="ft-icon" aria-label="下载" onClick={() => exportImage('png')} disabled={Boolean(busy)}>
                    <Icon name="download" size={18} />
                  </button>
                  <button className="ft-icon" aria-label="发送到对话" onClick={sendToChat} disabled={Boolean(busy)}>
                    <Icon name="paperPlane" size={18} />
                  </button>
                </div>
              </div>
            )}

            {quickEdit.open && (
              <div className={`qe-bar${quickEdit.busy ? ' busy' : ''}`} data-testid="qe-bar">
                <Icon name="spark" size={16} />
                <input
                  ref={quickRef}
                  value={quickEdit.text}
                  disabled={quickEdit.busy}
                  onChange={(e) => setQuickEdit((q) => ({ ...q, text: e.target.value, error: '' }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      submitQuickEdit();
                    }
                  }}
                  placeholder="说说想怎么改，比如「把礼物换成蓝色包装」"
                  aria-label="快捷编辑描述"
                />
                {quickEdit.busy ? (
                  <span className="qe-spin" aria-hidden="true" />
                ) : (
                  <button
                    className="qe-send"
                    onClick={submitQuickEdit}
                    disabled={!quickEdit.text.trim()}
                    aria-label="执行编辑"
                  >
                    <Icon name="sendUp" size={16} />
                  </button>
                )}
                <button
                  className="qe-close"
                  onClick={() => setQuickEdit((q) => ({ ...q, open: false }))}
                  aria-label="关闭快捷编辑"
                >
                  <Icon name="close" size={14} />
                </button>
                {quickEdit.error && <div className="qe-error">{quickEdit.error}</div>}
              </div>
            )}
          </div>
          {caption ? <div className="stage-board-cap">{caption}</div> : null}
        </>
      )}

      {context && (
        <div
          className="ctx-menu"
          role="menu"
          aria-label="图层操作"
          data-testid="ctx-menu"
          style={{ left: ctxX, top: ctxY }}
        >
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(copySel)}>
            复制<span className="ctx-key">Ctrl+C</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(cutSel)}>
            剪切<span className="ctx-key">Ctrl+X</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(paste)}>
            粘贴<span className="ctx-key">Ctrl+V</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(duplicateSel)}>
            创建副本<span className="ctx-key">Ctrl+D</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => reorderSel('up'))}>
            上移一层<span className="ctx-key">Ctrl+]</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => reorderSel('down'))}>
            下移一层<span className="ctx-key">Ctrl+[</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => reorderSel('top'))}>
            移动至顶层<span className="ctx-key">]</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => reorderSel('bottom'))}>
            移动至底层<span className="ctx-key">[</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(sendToChat)}>
            发送至对话
          </button>
          <div className="ctx-sub-wrap">
            <button
              className="ctx-item"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sub === 'assets'}
              onClick={() => setSub((s) => (s === 'assets' ? null : 'assets'))}
            >
              添加到我的素材
              <Icon name="chevronRight" size={13} className="ctx-chev" />
            </button>
            {sub === 'assets' && (
              <div className={`ctx-sub${subFlip ? ' left' : ''}`} role="menu" aria-label="添加到素材">
                <button className="ctx-item" role="menuitem" onClick={() => { closeCtx(); addToAssets('我的素材'); }}>
                  我的素材
                </button>
                <button className="ctx-item" role="menuitem" onClick={() => { closeCtx(); addToAssets('品牌素材'); }}>
                  品牌素材
                </button>
              </div>
            )}
          </div>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(groupSel)}>
            创建编组<span className="ctx-key">Ctrl+G</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(ungroupSel)}>
            解除编组<span className="ctx-key">Ctrl+Shift+G</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(autoArrange)}>
            自动整理<span className="ctx-key">Shift+A</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(mergeSel)}>
            合并图层<span className="ctx-key">Ctrl+E</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(toggleVisible)}>
            显示/隐藏<span className="ctx-key">Ctrl+Shift+H</span>
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(toggleLocked)}>
            锁定/解锁<span className="ctx-key">Ctrl+Shift+L</span>
          </button>
          <div className="ctx-sep" />
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => flipSel('h'))}>
            水平翻转
          </button>
          <button className="ctx-item" role="menuitem" onClick={() => runCtx(() => flipSel('v'))}>
            垂直翻转
          </button>
          <div className="ctx-sep" />
          <div className="ctx-sub-wrap">
            <button
              className="ctx-item"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={sub === 'export'}
              onClick={() => setSub((s) => (s === 'export' ? null : 'export'))}
            >
              导出
              <Icon name="chevronRight" size={13} className="ctx-chev" />
            </button>
            {sub === 'export' && (
              <div className={`ctx-sub${subFlip ? ' left' : ''}`} role="menu" aria-label="导出格式">
                <button className="ctx-item" role="menuitem" onClick={() => { closeCtx(); exportImage('png'); }}>
                  PNG（透明）
                </button>
                <button className="ctx-item" role="menuitem" onClick={() => { closeCtx(); exportImage('jpg'); }}>
                  JPG（白底）
                </button>
              </div>
            )}
          </div>
          <div className="ctx-sep" />
          <button className="ctx-item danger" role="menuitem" onClick={() => runCtx(removeSel)}>
            删除<span className="ctx-key">Delete</span>
          </button>
        </div>
      )}
      {recoveryTool && <ToolStudio open tool={recoveryTool.tool} initialImage={recoveryTool.image}
        originalRequestId={recoveryTool.requestId} onClose={() => setRecoveryTool(null)} />}
    </div>
  );
}
