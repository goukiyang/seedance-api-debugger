import { requestAI } from '../lib/auth';
import { pendingImageRequests, forgetImageRequest, imageEditScope } from '../lib/image-requests';
import { storageKey } from '../lib/base';
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import ChatView from './ChatView';
import ShareCanvas from './ShareCanvas';
import { importDocument } from '../lib/canvasFile';
import { prepareRef, prepareLayer, addAsset, removeAsset as deleteAsset, useAssets, pickAssets } from '../lib/media';
import { useLocalMode } from './Workspace';
import { showGuide } from '../lib/workspace';
import ToolStudio, { imageToolName } from './ToolStudio';
import { Icon, LogoGlyph } from './Icon';
import { useAuth, ensureSession, saveAuth } from '../lib/auth';
import { SKILLS } from '../lib/data';
import { artUri } from './Art';
import { getConversation } from '../lib/projects';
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
  readLayers as readClipboardLayers,
  copyLayersToSystem,
  readImageFromSystem,
} from '../lib/clipboard';

const CANVAS_TOOLS = [
  { icon: 'cursor', label: '选择' },
  { icon: 'comment', label: '评论' },
  { icon: 'brush', label: '涂鸦' },
  { icon: 'imageGen', label: '图像生成' },
];

const GEN_MENU = [
  { label: '图片生成', text: '生成一张图片：' },
  { label: '延长视频', studio: '延长视频' },
  { label: '去除背景', text: '去掉画面背景，保留主体：', studio: '发丝去背' },
  { label: '变清晰', text: '把这张图变清晰：', studio: '变清晰' },
];

const BOARD_FALLBACK = { w: 1024, h: 1536 };
const TOOL_NAMES = { cutout: '去背景结果', enhance: '变清晰结果', edit: '精修结果', mockup: '实物效果图' };
const CTX_W = 252;
const CTX_H = 720;

function Composer({ prompt, setPrompt, compact, onSubmit, onPlus, attach, onRemoveAttach }) {
  const ref = useRef(null);
  const submit = () => {
    const text = prompt.trim();
    if (!text) return;
    onSubmit(text);
  };
  return (
    <div className={`cp-composer${compact ? ' compact' : ''}`}>
      {attach && (
        <div className="cp-attach">
          {attach.src ? <img src={attach.src} alt="" /> : <Icon name="image" size={14} />}
          <span>{attach.name}</span>
          <button type="button" aria-label="移除附件" onClick={onRemoveAttach}>
            <Icon name="close" size={10} />
          </button>
        </div>
      )}
      <div className="cp-input">
        <div className="cp-field">
          <textarea
            ref={ref}
            maxLength={2000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder=""
            aria-label="请描述你的设计需求"
            rows={2}
          />
          {!prompt && (
            <span className="cp-placeholder">描述设计需求，Shift + Enter 换行</span>
          )}
        </div>
        <div className="cp-bar">
          <button type="button" className="cp-plus" aria-label="添加" onClick={onPlus}>
            <Icon name="plus" size={18} />
          </button>
          <button
            type="button"
            className={`cp-mic${prompt.trim() ? ' on' : ''}`}
            aria-label="发送"
            disabled={!prompt.trim()}
            onClick={submit}
          >
            <Icon name="sendUp" size={compact ? 18 : 17} strokeWidth={1.8} />
          </button>
        </div>
        <span className="cp-drop-hint">
          <svg width="88" height="44" viewBox="0 0 88 44" fill="none">
            <path d="M14 30.5v4a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M27 31V12m0 0-6 6m6-6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="cp-drop-label"><span className="cp-drop-teal">将</span>文件拖拽至此处添加到对话</span>
        </span>
      </div>
    </div>
  );
}

// Track the selected project on refresh without remounting a running task.
function setProjectLocation(id) {
  const url = new URL(window.location.href);
  url.searchParams.delete('newProject');
  url.searchParams.delete('project');
  if (id) url.searchParams.set('project', id);
  else url.searchParams.set('newProject', 'true');
  if (url.href !== window.location.href) window.history.replaceState(null, '', url.href);
}

export default function CanvasView() {
  const auth = useAuth();
  const [chat, setChat] = useState(null);
  const [chatSeed, setChatSeed] = useState(null);
  const [pages, setPagesState] = useState(() => [{ id: 'p1', board: null, layers: [] }]);
  const pagesRef = useRef(pages);
  const setPages = useCallback((updater) => {
    const next = typeof updater === 'function' ? updater(pagesRef.current) : updater;
    pagesRef.current = next;
    setPagesState(next);
  }, []);
  const [page, setPage] = useState(0);
  const pageRef = useRef(page);
  pageRef.current = page;

  const [selection, setSelection] = useState([]);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const [panelOpen, setPanelOpen] = useState(true);
  const [tool, setTool] = useState(-1);
  const [prompt, setPrompt] = useState('');
  const [zoom, setZoom] = useState(100);
  const [flyout, setFlyout] = useState(null); // layers | skills | assets
  const [genMenu, setGenMenu] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [attach, setAttach] = useState(null);
  const [toast, setToast] = useState('');
  const [comments, setComments] = useState([]);
  const [draftPin, setDraftPin] = useState(null);
  const [draft, setDraft] = useState('');
  const [activeComment, setActiveComment] = useState(null);
  const [paths, setPaths] = useState([]);
  const [studio, setStudio] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [busy, setBusy] = useState(null); // { label }
  const [context, setContext] = useState(null); // { x, y }
  const [sub, setSub] = useState(null); // assets | export
  const [quickEdit, setQuickEdit] = useState({ open: false, text: '', busy: false, error: '', targetId: null });
  const savedAssets = useAssets();
  const local = useLocalMode();
  const choosePicture = asLayer => pickAssets().then(([asset]) => loadPicture(asset, asLayer)).catch(e => setToast(e.message));
  const documentInput = useRef(null);
  const reading = useRef(false);
  const [area, setArea] = useState({ w: 0, h: 0 });

  const commentRef = useRef(null);
  const surfaceRef = useRef(null);
  const contentRef = useRef(null);
  const boardElRef = useRef(null);
  const quickRef = useRef(null);
  const dragRef = useRef(null);
  const pasteImageRef = useRef(null);
  const historyRef = useRef([]);
  const opsRef = useRef({});

  const current = pages[page] || pages[0];
  const layers = current?.layers || [];
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const board = current?.board || (layers[0] ? { w: layers[0].naturalW, h: layers[0].naturalH } : BOARD_FALLBACK);
  const boardRef = useRef(board);
  boardRef.current = board;

  /* --------------------------------------------------------------- effects */

  // A fresh key also resets the stage, selected edit source, attachments,
  // page index and asynchronous callbacks that belong to the previous chat.
  const switchChat = useCallback((id) => {
    const project = id ? getConversation(id) : null;
    if (id && !project) return false;
    setChatSeed(null);
    setChat({ key: uid('chat'), project, standalone: true });
    setProjectLocation(id);
    return true;
  }, []);

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 767px)');
    const closeOnMobile = () => { if (mobile.matches) setPanelOpen(false); };
    closeOnMobile();
    mobile.addEventListener('change', closeOnMobile);
    return () => mobile.removeEventListener('change', closeOnMobile);
  }, []);

  // An explicit history link must never submit an unrelated pending prompt.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pid = params.get('project');
    const isNew = params.get('newProject') === 'true';
    let pending;
    try {
      const bundled = sessionStorage.getItem(storageKey('lovart_pending_design'));
      const prompt = sessionStorage.getItem(storageKey('lovart_pending_prompt'));
      sessionStorage.removeItem(storageKey('lovart_pending_design'));
      sessionStorage.removeItem(storageKey('lovart_pending_prompt'));
      pending = bundled ? JSON.parse(bundled) : { prompt };
    } catch { setToast('暂时无法读取输入内容，请重新输入'); }
    if (pending?.prompt && !pid && !isNew && !params.has('asset')) {
      setChat({ prompt: pending.prompt, refs: pending.refs, standalone: true });
      return;
    }
    if (pid) {
      if (!switchChat(pid)) setToast('该项目已删除或未保存在当前浏览器中');
    } else if (isNew) switchChat(null);
  }, [switchChat]);

  // Results of the home-page tool studio land directly on the first page.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('project') || params.has('newProject')) return;
    let art = null;
    try {
      const raw = sessionStorage.getItem(storageKey('lovart_pending_artifact'));
      if (raw) {
        sessionStorage.removeItem(storageKey('lovart_pending_artifact'));
        art = JSON.parse(raw);
      }
    } catch (e) {
      art = null;
    }
    if (art?.image) {
      const sz = parseSize(art.meta?.size) || BOARD_FALLBACK;
      const name = art.meta?.title || TOOL_NAMES[art.meta?.tool] || '生成图片';
      const layer = makeLayer(art.image, { name, naturalW: sz.w, naturalH: sz.h });
      setPages((ps) => ps.map((p, i) => (i === 0 ? { ...p, board: sz, layers: [layer] } : p)));
      setSelection([layer.id]);
    }
  }, [setPages]);

  // A lone full-bleed layer defines the artboard, so the frame always keeps
  // the real pixel ratio even if the reported size was only an approximation.
  useEffect(() => {
    if (current?.fixedBoard || layers.length !== 1) return;
    const l = layers[0];
    if (l.rect.x !== 0 || l.rect.y !== 0 || l.rect.w !== 1 || l.rect.h !== 1) return;
    if (board.w === l.naturalW && board.h === l.naturalH) return;
    const at = pageRef.current;
    setPages((ps) => ps.map((p, i) => (i === at ? { ...p, board: { w: l.naturalW, h: l.naturalH } } : p)));
  }, [layers, board, current?.fixedBoard, setPages]);

  // Measure the canvas content so the artboard can keep the image's ratio.
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) setArea({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [chat]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2400);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (flyout === null && !creditsOpen && !genMenu) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.tb-flyout, .tb-icon, .tb-tab, .tb-credit, .gen-menu, .cb-more')) {
        setFlyout(null);
        setCreditsOpen(false);
        setGenMenu(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [flyout, creditsOpen, genMenu]);

  useEffect(() => {
    if (!context) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.ctx-menu')) setContext(null);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setContext(null);
    };
    const onScroll = () => setContext(null);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [context]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.ft-more-wrap')) setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [moreOpen]);

  useEffect(() => {
    if (!quickEdit.open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setQuickEdit((q) => ({ ...q, open: false }));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [quickEdit.open]);

  /* ----------------------------------------------------------- layer tools */

  const pushHistory = () => {
    historyRef.current.push({ pages: pagesRef.current, page: pageRef.current });
    if (historyRef.current.length > 40) historyRef.current.shift();
  };

  const commitLayers = (nextLayers, opts = {}) => {
    if (opts.history !== false) pushHistory();
    const at = pageRef.current;
    setPages((ps) => ps.map((p, i) => (i === at ? { ...p, layers: nextLayers } : p)));
  };

  const mutateLayers = (ids, patch, opts) => {
    const want = new Set(ids);
    const next = layersRef.current.map((l) => (want.has(l.id) ? { ...l, ...patch(l) } : l));
    commitLayers(next, opts);
  };

  const selectedLayers = () => layersRef.current.filter((l) => selectionRef.current.includes(l.id));

  const primaryLayer = () => {
    const sel = selectedLayers();
    return sel.length ? sel[sel.length - 1] : null;
  };

  const copySel = () => {
    const list = selectedLayers();
    if (!list.length) return false;
    const n = writeClipboard(list, boardRef.current);
    copyLayersToSystem(list, boardRef.current);
    setToast(`已复制 ${n} 个图层，可粘贴到其他页面或应用`);
    return true;
  };

  const removeSel = () => {
    const ids = selectionRef.current;
    if (!ids.length) return;
    commitLayers(layersRef.current.filter((l) => !ids.includes(l.id)));
    setSelection([]);
    setContext(null);
    setToast('已删除');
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
    setToast(`已剪切 ${n} 个图层，可粘贴到其他页面或应用`);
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

  // Write layers into the current page, optionally adopting the board size of
  // the page they were copied from (so a cut/paste keeps its proportions).
  const commitPaste = (nextLayers, size = null) => {
    pushHistory();
    const at = pageRef.current;
    if (size) boardRef.current = { ...size };
    setPages((ps) =>
      ps.map((p, i) => (i === at ? { ...p, layers: nextLayers, ...(size ? { board: { ...size } } : {}) } : p))
    );
  };

  const addPastedImage = async (src, name = '粘贴的图片') => {
    const dims = (await probeSize(src)) || { w: 1024, h: 1536 };
    const empty = !layersRef.current.length;
    let rect;
    let size = null;
    if (empty) {
      size = { w: dims.w, h: dims.h };
      rect = { x: 0, y: 0, w: 1, h: 1 };
    } else {
      rect = fitRect({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, dims.w, dims.h, boardRef.current.w, boardRef.current.h);
    }
    const layer = makeLayer(src, { name, naturalW: dims.w, naturalH: dims.h, rect });
    commitPaste([...layersRef.current, layer], size);
    setSelection([layer.id]);
    setContext(null);
    setToast('已粘贴图片');
  };
  pasteImageRef.current = addPastedImage;

  const paste = () => {
    const clip = readClipboard();
    if (clip.items.length) {
      const empty = !layersRef.current.length;
      const size = empty
        ? clip.board || { w: clip.items[0].naturalW || 1024, h: clip.items[0].naturalH || 1536 }
        : null;
      const copies = cloneWithOffset(clip.items, '', empty ? 0 : 0.03);
      commitPaste([...layersRef.current, ...copies], size);
      setSelection(copies.map((l) => l.id));
      setContext(null);
      setToast(`已粘贴 ${copies.length} 个图层`);
      return;
    }
    readImageFromSystem().then((src) => {
      if (src) {
        addPastedImage(src);
        return;
      }
      setToast('剪贴板里还没有图片，先复制一个图层');
    });
  };

  const duplicateSel = () => {
    const list = selectedLayers();
    if (!list.length) return;
    const copies = cloneWithOffset(list, ' 副本');
    commitLayers([...layersRef.current, ...copies]);
    setSelection(copies.map((l) => l.id));
    setToast('已创建副本');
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

  const idsOrAll = () => {
    const ids = selectionRef.current;
    return ids.length ? ids : layersRef.current.map((l) => l.id);
  };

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
      setToast('先选中一个图层');
      return;
    }
    mutateLayers(ids, (l) => (axis === 'h' ? { flipH: !l.flipH } : { flipV: !l.flipV }));
  };

  const groupSel = () => {
    const ids = selectionRef.current;
    if (ids.length < 2) {
      setToast('按住 Ctrl 多选两个以上图层再编组');
      return;
    }
    const count = new Set(layersRef.current.map((l) => l.group).filter(Boolean)).size;
    const gid = uid('g');
    const name = `编组 ${count + 1}`;
    mutateLayers(ids, () => ({ group: gid, groupName: name }));
    setToast(`已创建「${name}」`);
  };

  const ungroupSel = () => {
    const groups = new Set(selectedLayers().map((l) => l.group).filter(Boolean));
    if (!groups.size) {
      setToast('所选图层不在编组中');
      return;
    }
    const ids = layersRef.current.filter((l) => groups.has(l.group)).map((l) => l.id);
    mutateLayers(ids, () => ({ group: null, groupName: null }));
    setToast('已解除编组');
  };

  const autoArrange = () => {
    const visible = layersRef.current.filter((l) => l.visible);
    if (visible.length < 2) {
      setToast('至少需要两个可见图层才能整理');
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
    setToast(`已整理 ${n} 个图层`);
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
      setToast('没有可合并的图层');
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
    setToast('图层已合并');
  };

  const exportImage = async (kind = 'png', useSelection = true) => {
    const sel = useSelection ? selectedLayers() : [];
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      setToast('画布还是空的');
      return;
    }
    const target = unionRect(list);
    const canvas = await rasterize(list, boardRef.current, target, {
      background: kind === 'jpg' ? '#ffffff' : null,
    });
    const name = `${safeName(sel.length === 1 ? sel[0].name : '画布')}-${stamp()}.${kind}`;
    downloadCanvas(canvas, name, kind);
    setToast(`已导出 ${kind.toUpperCase()}`);
  };

  const addToAssets = async (folder) => {
    const sel = selectedLayers();
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      setToast('画布还是空的');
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
      setToast('已保存到 SD2 素材库');
    } catch (e) { setToast(e.message); }
  };

  const removeAsset = (id) => {
    if (!window.confirm('确认从本机最近记录移除此图片吗？')) return;
    try { deleteAsset(id); } catch (e) { setToast(e.message); }
  };

  const sendToChat = async () => {
    const sel = selectedLayers();
    const list = sel.length ? sel : layersRef.current.filter((l) => l.visible);
    if (!list.length) {
      setToast('画布还是空的');
      return;
    }
    const target = unionRect(list);
    const canvas = await rasterize(list, boardRef.current, target);
    setChatSeed({
      image: canvas.toDataURL('image/png'),
      meta: {
        model: '画布图层',
        size: `${canvas.width}×${canvas.height}`,
        title: sel.length === 1 ? sel[0].name : '画布',
      },
    });
    setContext(null);
    setChat({ fresh: true });
  };

  const undo = () => {
    const prev = historyRef.current.pop();
    if (!prev) {
      setToast('没有可撤销的操作');
      return;
    }
    const restored = Math.min(prev.page, prev.pages.length - 1);
    setPages(prev.pages);
    setPage(restored);
    setSelection((sel) => sel.filter((id) => prev.pages[restored].layers.some((l) => l.id === id)));
    setToast('已撤销');
  };

  const editSize = (layer) => {
    const ar = (layer.naturalW || 1) / (layer.naturalH || 1);
    if (ar > 1.15) return '1536x1024';
    if (ar < 0.87) return '1024x1536';
    return '1024x1024';
  };

  const aiEdit = async ({ layer, tool: kind, prompt: note, quality = 'medium' }) => {
    if (local) { showGuide(); throw new Error('启用 AI 后即可使用此工具'); }
    const account = await ensureSession();
    if (!account?.id) throw new Error('会话尚未就绪，请稍后重试');

    const scope = await imageEditScope(layer, kind, note, quality, 'canvas');
    const reopenOriginal = request => {
      const original = { tool: imageToolName(kind), image: request.context.source || layer.image, requestId: request.id };
      setQuickEdit(q => ({ ...q, open: false, busy: false }));
      setStudio(original);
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
        tool: kind,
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

  const replaceLayerImage = async (layerId, image, extra = {}) => {
    const dims = await probeSize(image);
    const at = pageRef.current;
    pushHistory();
    setPages((ps) =>
      ps.map((p, i) =>
        i !== at
          ? p
          : {
              ...p,
              layers: p.layers.map((l) =>
                l.id === layerId
                  ? {
                      ...l,
                      image,
                      naturalW: dims?.w || l.naturalW,
                      naturalH: dims?.h || l.naturalH,
                      ...extra,
                    }
                  : l
              ),
            }
      )
    );
  };

  const runImageTool = async (kind) => {
    const layer = primaryLayer();
    if (!layer || busy) return;
    if (layer.locked) {
      setToast('图层已锁定，请先解锁');
      return;
    }
    setBusy({ label: kind === 'cutout' ? '正在去除背景…' : '正在变清晰…' });
    try {
      const data = await aiEdit({ layer, tool: kind });
      await replaceLayerImage(layer.id, data.image);
      forgetImageRequest(data.requestId);
      setToast(kind === 'cutout' ? '背景已去除' : '已变清晰');
    } catch (err) {
      setToast(err.message || '处理失败，请稍后重试');
    } finally {
      setBusy(null);
    }
  };

  const splitLayer = async () => {
    const layer = primaryLayer();
    if (!layer || busy) return;
    if (layer.locked) {
      setToast('图层已锁定，请先解锁');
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
      const at = pageRef.current;
      pushHistory();
      setPages((ps) =>
        ps.map((p, i) => {
          if (i !== at) return p;
          const idx = p.layers.findIndex((l) => l.id === layer.id);
          if (idx < 0) return p;
          const next = [...p.layers];
          next.splice(idx + 1, 0, fg);
          return { ...p, layers: next };
        })
      );
      setSelection([fg.id]);
      forgetImageRequest(data.requestId);
      setToast('已拆分为「原图 + 主体」两个图层');
    } catch (err) {
      setToast(err.message || '拆分失败，请稍后重试');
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
      setToast('已应用编辑');
    } catch (err) {
      setQuickEdit((q) => ({ ...q, busy: false, error: err.message || '处理失败，请稍后重试' }));
    }
  };

  /* -------------------------------------------------------- pointers/menus */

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
    if (e.button !== 0 || tool === 1 || tool === 2) return;
    const p = boardPoint(e);
    if (!p) return;
    const hit = hitTest(p.x, p.y);
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    let next = selectionRef.current;
    if (!hit) {
      if (!additive) setSelection([]);
      return;
    }
    if (additive) {
      next = next.includes(hit.id) ? next.filter((id) => id !== hit.id) : [...next, hit.id];
    } else if (!next.includes(hit.id)) {
      next = [hit.id];
    }
    setSelection(next);
    if (!hit.locked && !additive) {
      const orig = {};
      layersRef.current.forEach((l) => {
        if (next.includes(l.id) && !l.locked) orig[l.id] = { ...l.rect };
      });
      dragRef.current = { start: p, orig, moved: false };
      boardElRef.current?.setPointerCapture?.(e.pointerId);
    }
  };

  const onBoardMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = boardPoint(e);
    if (!p) return;
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 0.004) return;
    if (!drag.moved) {
      drag.moved = true;
      pushHistory();
    }
    const next = layersRef.current.map((l) => {
      const o = drag.orig[l.id];
      if (!o) return l;
      return {
        ...l,
        rect: {
          ...l.rect,
          x: clamp(o.x + dx, -o.w + 0.08, 1 - 0.08),
          y: clamp(o.y + dy, -o.h + 0.08, 1 - 0.08),
        },
      };
    });
    commitLayers(next, { history: false });
  };

  const onBoardUp = (e) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    try {
      boardElRef.current?.releasePointerCapture?.(e.pointerId);
    } catch (err) {
      /* ignore */
    }
  };

  const onBoardDouble = (e) => {
    const p = boardPoint(e);
    if (!p) return;
    const hit = hitTest(p.x, p.y);
    if (!hit) return;
    openQuickEdit(hit.id);
  };

  const closeCtx = () => {
    setContext(null);
    setSub(null);
  };

  const openContext = (e, targetIds) => {
    e.preventDefault();
    e.stopPropagation();
    if (!layersRef.current.length) return;
    if (Array.isArray(targetIds)) {
      const cur = selectionRef.current;
      // Keep a multi-selection when the row being right-clicked is part of it.
      const inside = targetIds.every((id) => cur.includes(id));
      if (!inside) setSelection(targetIds);
    } else {
      const p = boardPoint(e);
      const hit = p ? hitTest(p.x, p.y) : null;
      if (hit && !selectionRef.current.includes(hit.id)) setSelection([hit.id]);
      if (!hit && !selectionRef.current.length) {
        const top = [...layersRef.current].reverse().find((l) => l.visible) || layersRef.current[layersRef.current.length - 1];
        if (top) setSelection([top.id]);
      }
      setFlyout(null);
      setGenMenu(false);
      setCreditsOpen(false);
    }
    setMoreOpen(false);
    setQuickEdit((q) => ({ ...q, open: false }));
    setSub(null);
    setContext({ x: e.clientX, y: e.clientY });
  };

  const runCtx = (fn) => {
    closeCtx();
    fn();
  };

  const onLayerLoad = (id, el) => {
    const w = el.naturalWidth || 0;
    const h = el.naturalHeight || 0;
    if (!w || !h) return;
    const l = layersRef.current.find((x) => x.id === id);
    if (!l || (l.naturalW === w && l.naturalH === h)) return;
    const at = pageRef.current;
    setPages((ps) =>
      ps.map((p, i) =>
        i !== at
          ? p
          : { ...p, layers: p.layers.map((x) => (x.id === id ? { ...x, naturalW: w, naturalH: h } : x)) }
      )
    );
  };

  /* ----------------------------------------------------------- chat start */

  const startChat = async (text) => {
    if (!text.trim() || reading.current) return;
    if (local) { showGuide(); return; }
    reading.current = true;
    try {
      const refs = attach?.src ? [await prepareRef(attach.src, attach.name)] : [];
      setPrompt('');
      setAttach(null);
      setChat({ prompt: text.trim(), refs });
    } catch (e) { setToast(e.message); }
    finally { reading.current = false; }
  };

  const handleArtifact = (artifact) => {
    const target = pageRef.current;
    const { image, meta } = artifact || {};
    if (!image) return;
    const sz = parseSize(meta?.size) || BOARD_FALLBACK;
    const layer = makeLayer(image, {
      name: meta?.title || TOOL_NAMES[meta?.tool] || '生成图片',
      naturalW: sz.w,
      naturalH: sz.h,
    });
    pushHistory();
    setPages((ps) => ps.map((p, i) => (i === target ? { ...p, board: sz, layers: [layer] } : p)));
    setSelection([layer.id]);
  };

  // Only the visible editor may react to layer shortcuts and clipboard events.
  useEffect(() => {
    if (chat) return undefined;
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (shareOpen || studio) return;
      const o = opsRef.current;
      if (!o || !o.copy) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;
      const lower = key.toLowerCase();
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
      if (mod && lower === 'z') {
        e.preventDefault();
        o.undo();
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
        if (readClipboardLayers().length) {
          e.preventDefault();
          o.paste();
        }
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
  }, [chat, shareOpen, studio]);

  // An image pasted from another app lands as a new layer, unless one of our
  // own copies is waiting on the internal clipboard (that path is richer and
  // is handled by the shortcut).
  useEffect(() => {
    if (chat) return undefined;
    const onPaste = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (readClipboardLayers().length) return;
      let file = null;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.kind === 'file' && /^image\//.test(it.type)) {
          file = it.getAsFile();
          break;
        }
      }
      if (!file) return;
      e.preventDefault();
      const reader = new FileReader();
      reader.onload = () => {
        const src = String(reader.result || '');
        if (src) pasteImageRef.current?.(src);
      };
      reader.readAsDataURL(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  opsRef.current = {
    copy: copySel,
    cut: cutSel,
    paste,
    duplicate: duplicateSel,
    remove: removeSel,
    reorder: reorderSel,
    toggleVisible,
    toggleLocked,
    flip: flipSel,
    group: groupSel,
    ungroup: ungroupSel,
    arrange: autoArrange,
    merge: mergeSel,
    undo,
  };

  /* ----------------------------------------------------------------- views */

  const selected = layers.filter((l) => selection.includes(l.id));
  const primary = selected[selected.length - 1] || null;
  const selRect = unionRect(selected);
  const labelName = selected.length > 1 ? `${selected.length} 个图层` : primary?.name || '';
  const labelSize = primary && selected.length <= 1 ? `${primary.naturalW} × ${primary.naturalH}` : `${board.w} × ${board.h}`;
  const topLayer = layers.length
    ? [...layers].reverse().find((l) => l.visible) || layers[layers.length - 1]
    : null;

  const boardPx = (() => {
    if (!layers.length || !area.w || !area.h) return { w: 0, h: 0 };
    const ar = board.w / board.h;
    let w = area.w;
    let h = w / ar;
    if (h > area.h) {
      h = area.h;
      w = h * ar;
    }
    return { w: Math.max(40, Math.floor(w)), h: Math.max(40, Math.floor(h)) };
  })();

  const layerRows = (() => {
    const rows = [];
    const seen = new Set();
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const l = layers[i];
      if (l.group) {
        if (seen.has(l.group)) continue;
        seen.add(l.group);
        rows.push({
          type: 'group',
          id: l.group,
          name: l.groupName || '编组',
          members: layers.filter((x) => x.group === l.group),
        });
      } else {
        rows.push({ type: 'layer', layer: l });
      }
    }
    return rows;
  })();

  let ctxX = 0;
  let ctxY = 0;
  if (context && typeof window !== 'undefined') {
    ctxX = Math.max(10, Math.min(context.x, window.innerWidth - CTX_W - 10));
    ctxY = Math.max(10, Math.min(context.y, Math.max(10, window.innerHeight - CTX_H - 10)));
  }
  const subFlip = typeof window !== 'undefined' && ctxX + CTX_W + 152 > window.innerWidth;

  if (chat) {
    return (
      <ChatView
        key={chat.key || 'canvas'}
        initialPrompt={chat.prompt || null}
        initialReferences={chat.refs || []}
        project={chat.project || null}
        onSwitchChat={switchChat}
        onProjectStarted={setProjectLocation}
        initialArtifact={chat.standalone ? null : chatSeed ||
          (topLayer
            ? {
                image: topLayer.image,
                meta: {
                  model: '画布图层',
                  size: `${topLayer.naturalW}×${topLayer.naturalH}`,
                  title: topLayer.name,
                },
              }
            : null)
        }
        onArtifact={chat.standalone ? undefined : handleArtifact}
        onClose={(frames, selected, title, nextTool = -1) => {
          setTool(nextTool);
          // Standalone conversations own their pages, including a new blank
          // conversation opened after viewing another project.
          if (chat.standalone) {
            const restored = frames.map((frame, i) => {
              const board = parseSize(frame.meta?.size) || BOARD_FALLBACK;
              const layer = frame.image && makeLayer(frame.image, {
                name: frame.meta?.title || title,
                naturalW: board.w,
                naturalH: board.h,
              });
              return { id: frame.id || 'p' + (i + 1), board, layers: layer ? [layer] : [] };
            });
            historyRef.current = [];
            setPages(restored);
            setPage(selected);
            setSelection([]);
            setPaths([]);
            setComments([]);
            setDraftPin(null);
            setDraft('');
            setPrompt('');
            setAttach(null);
          }
          setChat(null);
          setChatSeed(null);
        }}
      />
    );
  }

  const confirmHome = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || !pages.some((p) => p.layers.length)) return;
    if (!window.confirm('完整画布不会自动保存分层文件。确定返回 SD2 首页吗？如需保留图层，请取消并通过「分享」导出画布。')) event.preventDefault();
  };

  const openFlyout = (name) => {
    setFlyout((f) => (f === name ? null : name));
    setCreditsOpen(false);
    setGenMenu(false);
  };

  const addPage = () => {
    pushHistory();
    if (window.matchMedia('(max-width: 767px)').matches) setPanelOpen(false);
    const id = `p${Date.now()}`;
    setPages((ps) => [...ps, { id, board: null, layers: [] }]);
    setPage(pages.length);
    setSelection([]);
  };

  const stagePoint = (e) => {
    const el = contentRef.current || surfaceRef.current;
    const r = el.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * 100,
      y: ((e.clientY - r.top) / r.height) * 100,
    };
  };

  const onSurfaceClick = (e) => {
    if (tool !== 1) {
      if (!e.target.closest?.('.canvas-board, .ft-bar, .qe-bar, .board-label, .canvas-bottom, .gen-menu')) {
        setSelection([]);
      }
      return;
    }
    if (e.target.closest?.('.canvas-bottom, .gen-menu, .draw-clear, .cm-pin, .tb-flyout, .ft-bar, .qe-bar, .ctx-menu')) return;
    const p = stagePoint(e);
    setDraftPin(p);
    setDraft('');
    setActiveComment(null);
    setTimeout(() => commentRef.current?.focus(), 50);
  };

  const postComment = () => {
    const text = draft.trim();
    if (!text) return;
    const pin = draftPin || { x: 50, y: 40 };
    const item = {
      id: `c${Date.now()}`,
      page,
      x: pin.x,
      y: pin.y,
      text,
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    };
    setComments((cs) => [...cs, item]);
    setDraft('');
    setDraftPin(null);
    setActiveComment(item.id);
  };

  const pageComments = comments.filter((c) => c.page === page);

  const pickSkill = (skill) => {
    setFlyout(null);
    setPanelOpen(true);
    setPrompt((p) =>
      p.trim() ? `${p.trim()}，用「${skill.title}」技能完成` : `用「${skill.title}」技能：${skill.desc}`
    );
    setToast(`已选择「${skill.title}」技能`);
  };

  const prepareLayerFromSample = async (i) => {
    try {
      const sample = await prepareRef(artUri(i), `素材 ${i + 1}`);
      await addPastedImage(sample.dataUrl, sample.name);
    } catch { setToast('无法读取示例图片'); }
  };

  const pickAsset = (i) => {
    setFlyout(null);
    if (local) {
      setPanelOpen(false);
      prepareLayerFromSample(i);
      return;
    }
    setPanelOpen(true);
    setAttach({ name: `素材 ${i + 1}`, src: artUri(i) });
    setToast('素材已加入对话');
  };

  const pickSavedAsset = (a) => {
    setFlyout(null);
    if (local || !panelOpen) {
      setPanelOpen(false);
      addPastedImage(a.src, a.name);
      return;
    }
    setAttach({ name: a.name, src: a.src });
    setToast('素材已加入对话');
  };

  async function loadCanvasFile(file) {
    if (!file || reading.current) return;
    reading.current = true;
    setToast('正在读取画布…');
    try {
      const incoming = await importDocument(file);
      const current = pagesRef.current;
      const blank = current.length === 1 && !current[0].layers.length && !paths.length && !comments.length;
      pushHistory();
      setPages(blank ? incoming : [...current, ...incoming]);
      if (window.matchMedia('(max-width: 767px)').matches) setPanelOpen(false);
      setPage(blank ? 0 : current.length);
      setSelection([]);
      setShareOpen(false);
      setToast(`已导入 ${incoming.length} 页画布`);
    } catch (e) { setShareOpen(false); setToast(e.message || '画布导入失败'); }
    finally { reading.current = false; }
  }

  async function loadPicture(file, asLayer) {
    if (!file || reading.current) return;
    reading.current = true;
    try {
      if (asLayer) {
        await addPastedImage(await prepareLayer(file), file.name);
        if (window.matchMedia('(max-width: 767px)').matches) setPanelOpen(false);
        setToast('图片已添加到画布');
      } else {
        const ref = await prepareRef(file);
        setPanelOpen(true);
        setAttach({ name: ref.name, src: ref.dataUrl });
        setToast('参考图已添加');
      }
    } catch (e) { setToast(e.message || '无法读取图片'); }
    finally { reading.current = false; }
  }

  // freehand drawing
  const drawStart = (e) => {
    if (tool !== 2) return;
    e.preventDefault();
    const p = stagePoint(e);
    setDrawing({ points: [p] });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const drawMove = (e) => {
    if (!drawing) return;
    const p = stagePoint(e);
    setDrawing((d) => (d ? { points: [...d.points, p] } : d));
  };
  const drawEnd = () => {
    if (!drawing) return;
    setPaths((ps) => [...ps, drawing]);
    setDrawing(null);
  };

  return (
    <div
      className={`canvas-app${panelOpen ? '' : ' panel-closed'}${tool === 1 ? ' comment-mode' : ''}`}
    >
      <main className="canvas-main">
        <header className="canvas-topbar">
          <a href="/" onClick={confirmHome} className="tb-logo" aria-label="返回 SD2 首页" title="返回 SD2">
            <LogoGlyph size={20} />
          </a>
          <div className="tb-center">
            <button
              className="tb-icon"
              aria-label={panelOpen ? '收起对话面板' : '展开对话面板'}
              aria-pressed={!panelOpen}
              onClick={() => setPanelOpen((v) => !v)}
            >
              <Icon name="panel" size={16} />
            </button>
            <button className="tb-icon" aria-label="专注画布" onClick={() => { setTool(-1); setPanelOpen(false); }}>
              <Icon name="expand" size={16} />
            </button>
            <span className="tb-divider" />
            <button
              className={`tb-icon${flyout === 'layers' ? ' active' : ''}`}
              aria-label="图层"
              onClick={() => openFlyout('layers')}
            >
              <Icon name="layers" size={16} />
            </button>
            <button
              className={`tb-icon${flyout === 'skills' ? ' active' : ''}`}
              aria-label="技能"
              onClick={() => local ? showGuide() : openFlyout('skills')}
            >
              <Icon name="fanBlades" size={16} />
            </button>
            <button
              className={`tb-icon${flyout === 'assets' ? ' active' : ''}`}
              aria-label="素材"
              onClick={() => openFlyout('assets')}
            >
              <Icon name="boxSpark" size={16} />
            </button>
            <button
              className={`tb-icon${tool === 3 ? ' active' : ''}`}
              aria-label="图像生成"
              onClick={() => {
                setTool(3);
                setGenMenu((v) => !v);
              }}
            >
              <Icon name="recycle" size={16} />
            </button>
            <span className="tb-divider" />
            {pages.map((p, i) => (
              <button
                key={p.id}
                className={`tb-tab${page === i ? ' on' : ''}`}
                aria-pressed={page === i}
                onClick={() => {
                  if (window.matchMedia('(max-width: 767px)').matches) setPanelOpen(false);
                  setPage(i);
                  setSelection([]);
                }}
              >
                <Icon name="pageTile" size={14} strokeWidth={2} />
                <span>Page {i + 1}</span>
              </button>
            ))}
            <button className="tb-icon" aria-label="新建页面" onClick={addPage}>
              <Icon name="plus" size={20} />
            </button>
          </div>
          <div className="tb-right">
            {!local && <div className="tb-credit-wrap">
              <button
                className="tb-credit"
                aria-label="积分"
                aria-expanded={creditsOpen}
                onClick={() => {
                  setCreditsOpen((v) => !v);
                  setFlyout(null);
                  setGenMenu(false);
                }}
              >
                <Icon name="bolt" size={18} />
                <span>{auth ? auth.credits : 0}</span>
              </button>
              {creditsOpen && (
                <div className="tb-points" role="dialog" aria-label="积分余额">
                  <div className="sb-points-head">
                    <span>{auth?.name || '游客'}</span>
                  </div>
                  <div className="sb-points-balance">
                    <b>{auth ? auth.credits : 0}</b>
                    <span>积分</span>
                  </div>
                  <div className="sb-points-row">
                    <span>累计消耗</span>
                    <span>{auth?.spentCredits || 0}</span>
                  </div>
                  <p className="sb-points-note">生图和编辑按 SD2 报价扣分。</p>
                </div>
              )}
            </div>}
            <button className="tb-avatar" title="使用说明" aria-label="使用说明" onClick={showGuide}>?</button>
            <button className="tb-icon" title="添加图片图层" aria-label="添加图片图层" onClick={() => choosePicture(true)}><Icon name="image" size={18} /></button>
            <button className="tb-share" onClick={() => setShareOpen(true)}>分享</button>
          </div>
        </header>

        {flyout === 'layers' && (
          <div className="tb-flyout lyr-panel" role="dialog" aria-label="图层">
            <div className="lyr-head">
              <span>图层</span>
              <span className="lyr-page">Page {page + 1}</span>
            </div>
            <div className="lyr-list">
              {layerRows.map((row) =>
                row.type === 'group' ? (
                  <div key={`g-${row.id}`} className="lyr-group">
                    <button
                      className="lyr-group-head"
                      onClick={() => setSelection(row.members.map((m) => m.id))}
                      onContextMenu={(e) => openContext(e, row.members.map((m) => m.id))}
                      title="选中整个编组"
                    >
                      <Icon name="folder" size={13} />
                      <span>{row.name}</span>
                      <small>{row.members.length}</small>
                    </button>
                    <div className="lyr-group-body">
                      {row.members
                        .slice()
                        .reverse()
                        .map((l) => renderLayerRow(l))}
                    </div>
                  </div>
                ) : (
                  renderLayerRow(row.layer)
                )
              )}
              {!layers.length && <div className="lyr-empty">画布还没有内容</div>}
            </div>
            <div className="lyr-foot">
              <button
                onClick={() => {
                  setFlyout(null);
                  setTool(3);
                  setGenMenu(true);
                }}
              >
                <Icon name="plus" size={13} />
                生成新图层
              </button>
            </div>
          </div>
        )}

        {flyout === 'skills' && (
          <div className="tb-flyout skills" role="dialog" aria-label="技能">
            <div className="fly-head">选择一个 Skill 开始创作</div>
            <div className="fly-scroll">
              {SKILLS.slice(0, 10).map((s) => (
                <button key={s.title} className="fly-skill" onClick={() => pickSkill(s)}>
                  <span className="fly-skill-ico"><Icon name="skills" size={14} /></span>
                  <span className="fly-skill-text">
                    <b>{s.title}</b>
                    <small>{s.desc}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {flyout === 'assets' && (
          <div className="tb-flyout assets" role="dialog" aria-label="素材">
            <div className="fly-head">我的素材</div>
            {savedAssets.length > 0 && (
              <>
                <div className="fly-sub">已保存到素材库</div>
                <div className="fly-grid">
                  {savedAssets.map((a) => (
                    <div className="fly-asset-wrap" key={a.id}>
                      <button className="fly-asset" onClick={() => pickSavedAsset(a)} aria-label={a.name}>
                        <img src={a.src} alt="" />
                      </button>
                      <button
                        className="fly-asset-x"
                        aria-label={`移除 ${a.name}`}
                        onClick={() => removeAsset(a.id)}
                      >
                        <Icon name="close" size={9} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="fly-sub">示例素材</div>
            <div className="fly-grid">
              {Array.from({ length: 8 }, (_, i) => (
                <button key={i} className="fly-asset" onClick={() => pickAsset(i)} aria-label={`素材 ${i + 1}`}>
                  <img src={artUri(i)} alt="" />
                </button>
              ))}
            </div>
            <button
              className="fly-upload"
              onClick={() => {
                setFlyout(null);
                if (local) choosePicture(true);
                else choosePicture(false);
              }}
            >
              <Icon name="plus" size={14} />
              {local ? '导入图片为图层' : '上传本地参考图'}
            </button>
          </div>
        )}

        <div
          className={`canvas-stage${tool === 2 ? ' drawing' : ''}`}
          ref={surfaceRef}
          onClick={onSurfaceClick}
        >
          <div className="canvas-hit-layer" aria-hidden="true" />
          <div className="canvas-surface">
            <div className="canvas-content" ref={contentRef} style={{ transform: `scale(${zoom / 100})` }}>
              {layers.length ? (
                <div className="board-wrap" style={{ width: boardPx.w, height: boardPx.h }}>
                  {selected.length > 0 && (
                    <div className="board-label">
                      <span className="bl-name">
                        <Icon name="image" size={13} strokeWidth={1.9} />
                        {labelName}
                      </span>
                      <span className="bl-size">{labelSize}</span>
                    </div>
                  )}
                  <div
                    ref={boardElRef}
                    className="canvas-board"
                    data-testid="canvas-board"
                    onPointerDown={onBoardDown}
                    onPointerMove={onBoardMove}
                    onPointerUp={onBoardUp}
                    onPointerCancel={onBoardUp}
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
                        onLoad={(e) => onLayerLoad(l.id, e.currentTarget)}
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
                    {selected.length > 1 &&
                      selected.map((l) => (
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

                  {selected.length > 0 && (
                    <div className="ft-bar" role="toolbar" aria-label="图片操作" data-testid="ft-bar">
                      <button
                        className="ft-btn ft-primary"
                        onClick={() => openQuickEdit()}
                        disabled={Boolean(busy)}
                      >
                        <Icon name="quickEdit" size={18} strokeWidth={1.5} />
                        <span className="ft-label">快捷编辑</span>
                      </button>
                      <span className="ft-sep" />
                      <button className="ft-btn" onClick={splitLayer} disabled={Boolean(busy)}>
                        <Icon name="splitLayers" size={18} strokeWidth={1.5} />
                        <span className="ft-label">拆分图层</span>
                      </button>
                      <button className="ft-btn" onClick={() => runImageTool('cutout')} disabled={Boolean(busy)}>
                        <Icon name="cutoutPerson" size={18} strokeWidth={1.5} />
                        <span className="ft-label">去背景</span>
                      </button>
                      <button className="ft-btn" onClick={() => runImageTool('enhance')} disabled={Boolean(busy)}>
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
              ) : (
                <div className="canvas-empty">
                  <Icon name="imageGen" size={30} strokeWidth={1.2} />
                  <span>导入图片开始编辑，或打开已有的画布文件</span>
                  <div className="blank-actions">
                    <button className="pg-btn" onClick={() => choosePicture(true)}><Icon name="plus" size={16} />导入图片</button>
                    <button className="btn-secondary" onClick={() => documentInput.current.click()}>导入画布</button>
                  </div>
                  <button type="button" className="canvas-empty-paste" onClick={paste}>
                    <Icon name="image" size={13} strokeWidth={1.7} />
                    粘贴图片
                  </button>
                </div>
              )}

              <svg
                className="canvas-draw"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                onPointerDown={drawStart}
                onPointerMove={drawMove}
                onPointerUp={drawEnd}
                onPointerCancel={drawEnd}
              >
                {paths.map((p, i) => (
                  <polyline
                    key={i}
                    points={p.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill="none"
                    stroke="#ff5a3c"
                    strokeWidth="0.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {drawing && (
                  <polyline
                    points={drawing.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill="none"
                    stroke="#ff5a3c"
                    strokeWidth="0.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              {pageComments.map((c, i) => (
                <button
                  key={c.id}
                  className={`cm-pin${activeComment === c.id ? ' active' : ''}`}
                  style={{ left: `${c.x}%`, top: `${c.y}%` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setTool(1);
                    setActiveComment(c.id);
                  }}
                  aria-label={`评论 ${i + 1}`}
                >
                  {i + 1}
                </button>
              ))}
              {draftPin && (
                <span
                  className="cm-pin draft"
                  style={{ left: `${draftPin.x}%`, top: `${draftPin.y}%`, position: 'absolute' }}
                  aria-hidden="true"
                >
                  +
                </span>
              )}
            </div>
          </div>

          {tool === 2 && paths.length > 0 && (
            <button className="draw-clear" onClick={() => setPaths([])}>清除涂鸦</button>
          )}

          {genMenu && (
            <div className="gen-menu" role="menu" aria-label="图像生成">
              {GEN_MENU.map((g) => (
                <button
                  key={g.label}
                  role="menuitem"
                  onClick={() => {
                    setGenMenu(false);
                    if (g.studio) {
                      if (local && g.studio !== '延长视频') showGuide();
                      else setStudio(g.studio);
                      return;
                    }
                    setTool(-1);
                    setPrompt(g.text);
                    setToast(`已选择「${g.label}」`);
                  }}
                >
                  <Icon name="image" size={14} />
                  {g.label}
                </button>
              ))}
            </div>
          )}

          <div className="canvas-bottom">
            <div className="cb-tools">
              {CANVAS_TOOLS.map((t, i) => (
                <button
                  key={t.label}
                  className={`cb-btn${tool === i ? ' active' : ''}`}
                  aria-pressed={tool === i}
                  onClick={() => {
                    if (i === 3) {
                      setTool(3);
                      setGenMenu((v) => !v);
                    } else {
                      setTool(i);
                      setGenMenu(false);
                      if (i !== 1) setDraftPin(null);
                    }
                  }}
                >
                  <Icon name={t.icon} size={20} />
                  <span>{t.label}</span>
                </button>
              ))}
              <button className="cb-more" aria-label="更多" onClick={() => setGenMenu((v) => !v)}>
                <Icon name="chevronDown" size={16} />
              </button>
            </div>
            <span className="cb-ai">离开前请导出画布</span>
            <div className="cb-right">
              <button className="cb-icon" aria-label="图层" onClick={() => openFlyout('layers')}>
                <Icon name="stack" size={16} strokeWidth={1.4} />
              </button>
              <button className="cb-icon" aria-label="素材" onClick={() => openFlyout('assets')}>
                <Icon name="cardDot" size={16} strokeWidth={1.4} />
              </button>
              <span className="cb-div" />
              <button className="cb-zoom" aria-label="缩小" onClick={() => setZoom((z) => Math.max(25, z - 10))}>−</button>
              <button className="cb-zoom" onClick={() => setZoom(100)}>{zoom}%</button>
              <button className="cb-zoom" aria-label="放大" onClick={() => setZoom((z) => Math.min(200, z + 10))}>＋</button>
            </div>
          </div>
        </div>

        <aside className={`comments-panel${tool === 1 ? ' open' : ''}`} aria-label="评论">
          <div className="cm-head">
            <span>评论</span>
            <div className="cm-actions">
              <button className="cm-icon" aria-label="关闭评论" onClick={() => setTool(-1)}>
                <Icon name="close" size={14} />
              </button>
            </div>
          </div>
          {pageComments.length ? (
            <div className="cm-list">
              {pageComments.map((c, i) => (
                <button
                  key={c.id}
                  className={`cm-item${activeComment === c.id ? ' on' : ''}`}
                  onClick={() => setActiveComment(c.id)}
                >
                  <span className="cm-num">{i + 1}</span>
                  <span className="cm-body">
                    <span className="cm-text">{c.text}</span>
                    <span className="cm-time">游客 · {c.time}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="cm-empty">暂无评论</div>
          )}
          <div className="cm-compose">
            <input
              ref={commentRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && postComment()}
              placeholder={draftPin ? '评论这个位置…' : '添加评论，或在画布上点选位置'}
              aria-label="添加评论"
            />
            <button onClick={postComment} disabled={!draft.trim()}>发布</button>
          </div>
        </aside>

        <aside className="canvas-panel">
          <div className="cp-head">
            <a href="/" onClick={confirmHome} aria-label="返回 SD2 首页" title="返回 SD2" className="sb-logo">
              <LogoGlyph size={20} />
              <span>返回 SD2</span>
            </a>
            <div className="cp-actions">
              <button className="tb-icon" aria-label={local ? '新建页面' : '新建对话'} onClick={() => local ? addPage() : setChat({ fresh: true })}>
                <Icon name={local ? 'plus' : 'chat'} size={16} />
              </button>
              <button className="tb-icon" aria-label="使用说明" onClick={showGuide}>
                <Icon name="chevronDown" size={14} />
              </button>
              <button className="tb-icon" aria-label="收起面板" onClick={() => setPanelOpen(false)}>
                <Icon name="panel" size={16} />
              </button>
            </div>
          </div>

          <div className="cp-col">
            <div className="cp-welcome">
              <div className="cp-welcome-title">{local ? '本地画布' : '准备怎么开启你的创作？'}</div>
              {local ? <div className="cp-pills">
                <button onClick={() => choosePicture(true)}><span className="pill-ico purple"><Icon name="image" size={16} /></span>导入图片为图层</button>
                <button onClick={() => documentInput.current.click()}><span className="pill-ico blue"><Icon name="pageTile" size={16} /></span>导入画布文件</button>
                <button onClick={() => openFlyout('assets')}><span className="pill-ico amber"><Icon name="boxSpark" size={16} /></span>从我的素材添加</button>
                <button onClick={showGuide}>了解本地模式与 AI 配置</button>
              </div> : <div className="cp-pills">
                <button onClick={() => choosePicture(false)}>
                  <span className="pill-ico purple"><Icon name="image" size={16} /></span>上传本地参考
                </button>
                <button onClick={() => openFlyout('skills')}>
                  <span className="pill-ico blue"><Icon name="skills" size={16} /></span>选择 Skill 开始创作
                </button>
                <button onClick={() => openFlyout('assets')}>
                  <span className="pill-ico amber"><Icon name="spark" size={16} /></span>上传品牌素材
                </button>
              </div>}
            </div>

            <div className="cp-mascot" aria-hidden="true">
              <svg width="34" height="30" viewBox="0 0 34 30" fill="none">
                <path
                  d="M6.6 1.2C10.6.9 18.8.9 22.5 1.4c3 .4 4.8 2.2 5.3 4.8 3.5-.8 6.1 2 6.1 5.2 0 2.9-1.6 5-3.8 5.7 1.6 1 2.2 3.1 1.4 4.8-.8 1.7-2.2 2.7-4.4 2.9H6.2c-2.8-.2-4.6-2-5.1-4.6-.7-3.4-.9-8.6 0-12C1.8 5 4 1.6 6.6 1.2Z"
                  fill="#f7f5f1"
                  stroke="#1f1f1f"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <ellipse cx="7.9" cy="19.3" rx="2.2" ry="1.7" fill="#f0b9b2" opacity="0.85" />
                <ellipse cx="23.2" cy="18.9" rx="2.1" ry="1.6" fill="#f0b9b2" opacity="0.85" />
                <rect x="6.4" y="12.3" width="2.9" height="5.4" rx="1.1" fill="#1f1f1f" />
                <rect x="19.2" y="11.9" width="2.9" height="5.4" rx="1.1" fill="#1f1f1f" />
                <rect x="11.7" y="18.7" width="3" height="1.7" rx="0.85" fill="#1f1f1f" />
              </svg>
            </div>

            {!local && <Composer
              prompt={prompt}
              setPrompt={setPrompt}
              onSubmit={startChat}
              attach={attach}
              onRemoveAttach={() => setAttach(null)}
              onPlus={() => setFlyout('assets')}
            />}
          </div>
        </aside>

        <div className="canvas-mobile-composer">
          <Composer
            prompt={prompt}
            setPrompt={setPrompt}
            compact
            onSubmit={startChat}
            attach={attach}
            onRemoveAttach={() => setAttach(null)}
            onPlus={() => choosePicture(false)}
          />
        </div>
      </main>

      <input ref={documentInput} type="file" accept=".json,application/json" hidden aria-label="导入画布文件" onChange={(e) => {
        loadCanvasFile(e.target.files?.[0]); e.target.value = '';
      }} />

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

      {shareOpen && <ShareCanvas pages={pages} page={page} board={board}
        onImport={() => documentInput.current.click()} onClose={() => setShareOpen(false)} />}

      {studio && (
        <ToolStudio
          open
          tool={typeof studio === 'string' ? studio : studio.tool}
          initialImage={typeof studio === 'string' ? primary?.image || topLayer?.image || null : studio.image}
          originalRequestId={typeof studio === 'string' ? null : studio.requestId}
          onClose={() => setStudio(null)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );

  function renderLayerRow(l) {
    const on = selection.includes(l.id);
    return (
      <div
        key={l.id}
        className={`lyr-row${on ? ' on' : ''}${l.visible ? '' : ' dim'}`}
        data-layer-id={l.id}
        data-locked={l.locked ? 'true' : 'false'}
        data-visible={l.visible ? 'true' : 'false'}
      >
        <button
          className="lyr-eye"
          aria-label={l.visible ? '隐藏图层' : '显示图层'}
          onClick={() => mutateLayers([l.id], () => ({ visible: !l.visible }))}
        >
          <Icon name={l.visible ? 'eye' : 'eyeOff'} size={13} />
        </button>
        <button
          className="lyr-main"
          onContextMenu={(e) => openContext(e, [l.id])}
          onClick={(e) => {
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
              setSelection((sel) => (sel.includes(l.id) ? sel.filter((id) => id !== l.id) : [...sel, l.id]));
            } else {
              setSelection([l.id]);
            }
          }}
          onDoubleClick={() => openQuickEdit(l.id)}
        >
          <img src={l.image} alt="" className="lyr-thumb" />
          <span className="lyr-name">{l.name}</span>
          {l.group ? <span className="lyr-tag">{l.groupName}</span> : null}
        </button>
        <button
          className="lyr-lock"
          aria-label={l.locked ? '解锁图层' : '锁定图层'}
          onClick={() => mutateLayers([l.id], () => ({ locked: !l.locked }))}
        >
          <Icon name={l.locked ? 'lock' : 'lockOpen'} size={13} />
        </button>
      </div>
    );
  }
}
