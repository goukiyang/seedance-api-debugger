import { icon } from './icons.mjs';
import { clamp, loadImage, makeCanvas } from './image-tools.mjs';
import { candidateSelection, selectionCanvas } from './selection.mjs';
import { editColorRegion, partitionColors } from './color-regions.mjs';

// Overlapping proposals use the smaller, more specific part. A local silhouette
// has no part identity; its interior still needs to be split by appearance.
async function guideLabels(draft, signal) {
  let guides, smallest;
  for (const [index, item] of draft.candidates.entries()) {
    if (item.semantic?.startsWith('region-')) continue;
    signal.throwIfAborted();
    let bits;
    try {
      bits = await candidateSelection(draft.source, item);
    } catch {
      continue;
    }
    signal.throwIfAborted();
    const area = bits.reduce((sum, bit) => sum + bit, 0);
    if (!area) continue;
    guides ??= new Uint32Array(bits.length);
    smallest ??= new Uint32Array(bits.length);
    for (let i = 0; i < bits.length; i++)
      if (bits[i] && (!smallest[i] || area < smallest[i])) {
        smallest[i] = area;
        guides[i] = index + 1;
      }
  }
  return guides;
}

async function computePartitions(source, guides, detail, signal) {
  signal.throwIfAborted();
  let worker;
  try {
    worker = new Worker(new URL('./region-worker.mjs', import.meta.url), { type: 'module' });
    return await new Promise((resolve, reject) => {
      const stopped = () => reject(signal.reason);
      signal.addEventListener('abort', stopped, { once: true });
      worker.onmessage = (event) => {
        signal.removeEventListener('abort', stopped);
        resolve(event.data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        signal.removeEventListener('abort', stopped);
        reject(Error(event.message));
      };
      worker.postMessage({ source, guides, detail });
    });
  } catch {
    signal.throwIfAborted();
    return partitionColors(source, guides, detail);
  } finally {
    worker?.terminate();
  }
}

const palette = [
  [42, 178, 155],
  [238, 149, 50],
  [136, 117, 225],
  [60, 164, 222],
  [229, 112, 141],
  [133, 183, 70],
  [235, 117, 70],
  [91, 135, 222],
  [207, 123, 208],
  [72, 186, 202],
  [220, 183, 61],
  [103, 175, 140],
];
function paintPartitions(canvas, map) {
  const { w, h, labels } = map,
    ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(w, h);
  for (let i = 0; i < labels.length; i++) {
    const id = labels[i];
    if (!id) continue;
    const color = palette[(id - 1) % palette.length];
    const edge = (i % w && labels[i - 1] !== id) || (i >= w && labels[i - w] !== id);
    const shade = edge ? 0.56 : 1,
      j = i * 4;
    pixels.data[j] = color[0] * shade;
    pixels.data[j + 1] = color[1] * shade;
    pixels.data[j + 2] = color[2] * shade;
    pixels.data[j + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
}

function selectedExtent(bits, map, { w, color }) {
  let left = w,
    right = -1,
    top = Infinity,
    bottom = 0,
    count = 0;
  const touched = map && new Uint8Array(map.count + 1);
  if (bits)
    for (let i = 0; i < bits.length; i++)
      if (bits[i] && color[i * 4 + 3] > 15) {
        const x = i % w,
          y = Math.floor(i / w);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        const id = map?.labels[i];
        if (id && !touched[id]) {
          touched[id] = 1;
          count++;
        }
      }
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1, count };
}

// Keep generated pixels behind the exact selection on a separate layer.
function clipFill(input, job, d, map) {
  const { box, frame } = job, { source } = d;
  const layer = makeCanvas(box.w, box.h), ctx = layer.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(input, 0, 0, layer.width, layer.height);
  const pixels = ctx.getImageData(0, 0, box.w, box.h);
  const owner = frame.candidate ? d.candidates.indexOf(frame.candidate) + 1 : 0;
  let any = false;
  for (let y = 0; y < box.h; y++) {
    const row = (box.y + y) * source.w + box.x;
    for (let x = 0; x < box.w; x++) {
      const j = row + x, k = (y * box.w + x) * 4 + 3;
      if (!pixels.data[k]) continue;
      if (frame.bits[j] || !source.allowed[j] || (map && (!map.labels[j] || (owner && map.owners[map.labels[j]] === owner)))) pixels.data[k] = 0;
      else any = true;
    }
  }
  if (!any) return null;
  ctx.putImageData(pixels, 0, 0);
  return layer;
}

export function setupRegionEditor(root, onEdit, ai) {
  const find = (selector) => root.querySelector(selector);
  const preferences = new WeakMap();
  let session,
    map,
    calculation,
    image,
    detail,
    lastFrame,
    lastMap,
    hover = 0,
    zoom = 1;
  function layout() {
    if (!session) return;
    const view = find('.region-source-view'),
      { w, h } = session.draft.source;
    const fit = Math.min((view.clientWidth - 12) / w, (view.clientHeight - 12) / h);
    if (fit <= 0) return;
    const sheet = find('.region-sheet');
    sheet.style.width = Math.max(1, Math.round(w * fit * zoom)) + 'px';
    sheet.style.height = Math.max(1, Math.round(h * fit * zoom)) + 'px';
    find('[data-zoom="fit"]').textContent = Math.round(zoom * 100) + '%';
    find('[data-zoom="out"]').disabled = zoom <= 1;
    find('[data-zoom="in"]').disabled = zoom >= 8;
  }
  const observer = new ResizeObserver(layout);

  function syncPreviewControls() {
    const { draft: d, prefs, job } = session;
    const busy = !!job?.request;
    const hasResult = !!prefs.result && prefs.result.frame === job?.frame;
    find('.region-preview-modes').hidden = !hasResult;
    for (const button of root.querySelectorAll('[data-preview-mode]')) {
      button.setAttribute('aria-pressed', String(button.dataset.previewMode === prefs.mode));
      button.disabled = busy || d.pending;
    }
    const trigger = find('[data-complete-structure]');
    trigger.textContent = busy ? '正在补全…' : hasResult ? '重新补全' : 'Nano Banana 补全结构';
    trigger.disabled = !job || !map || busy || d.pending || !ai.available();
    find('.region-detail').disabled = busy;
    find('.region-result-view').setAttribute('aria-busy', String(busy));
    let note = job?.note || '';
    if (busy) note = 'Nano Banana 正在生成部件结构…';
    else if (job && !note) {
      if (hasResult) note = '已生成补全结果';
      else note = ai.available() ? '点击补全将使用 Gemini 额度' : '站内暂不支持 AI 补全结构';
    }
    find('.region-fill-state').textContent = note;
    find('[data-action="selection-extract"]').disabled = !d.hasPixels || d.pending || busy;
  }
  function drawResult() {
    const job = session.job;
    if (!job) return;
    const result = find('.region-result'), ctx = result.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, result.width, result.height);
    ctx.drawImage(job.raw, 0, 0);
    const { mode, result: generated } = session.prefs;
    if (mode === 'complete' && generated?.frame === job.frame) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.drawImage(generated.layer, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  async function completeStructure() {
    const active = session, job = active?.job, currentMap = map;
    if (!job || !currentMap || job.request || active.draft.pending) return;
    if (!ai.available()) {
      await ai.connect();
      return;
    }
    job.request = new AbortController();
    const { signal } = job.request;
    syncPreviewControls();
    try {
      const generated = await ai.complete(active.draft, job.frame, signal);
      signal.throwIfAborted();
      const layer = clipFill(generated, job, active.draft, currentMap);
      if (layer) {
        active.prefs.result = { frame: job.frame, box: job.box, layer };
        active.prefs.mode = 'complete';
        job.note = '';
        drawResult();
      } else {
        job.note = '本次生成没有可添加的区域';
      }
    } catch (err) {
      if (!signal.aborted) job.note = '补全失败，' + err.message;
    } finally {
      if (session === active && active.job === job && !signal.aborted) {
        job.request = null;
        syncPreviewControls();
      }
    }
  }
  function paintFrame() {
    const d = session.draft,
      bits = d.frame?.bits;
    if (lastFrame === d.frame && lastMap === map) return;
    lastFrame = d.frame;
    lastMap = map;
    session.job?.request?.abort();
    session.job = null;
    if (session.prefs.result?.frame !== d.frame) {
      session.prefs.result = null;
      session.prefs.mode = 'original';
    }
    const picked = find('.region-picked').getContext('2d');
    picked.clearRect(0, 0, d.source.w, d.source.h);
    if (d.preview) picked.drawImage(d.preview, 0, 0);
    const box = selectedExtent(bits, map, d.source);
    const result = find('.region-result'),
      empty = box.w <= 0;
    result.hidden = empty;
    find('.region-empty').hidden = !empty;
    const status = find('.region-selection-count');
    status.textContent = empty
      ? '尚未选择色块'
      : box.count
        ? '选区包含 ' + box.count + ' 个色块'
        : '已有选区';
    find('.region-dimensions').textContent = '';
    if (empty) {
      result.width = result.height = 1;
      return;
    }
    if (!image) return;
    // Use the same alpha matte as extraction, including holes and softened inside edges.
    result.width = box.w;
    result.height = box.h;
    result.style.maxWidth = box.w * 3 + 'px';
    result.style.maxHeight = box.h * 3 + 'px';
    const raw = makeCanvas(box.w, box.h), ctx = raw.getContext('2d', { willReadFrequently: true }),
      sx = image.naturalWidth / d.source.w,
      sy = image.naturalHeight / d.source.h;
    ctx.drawImage(image, box.x * sx, box.y * sy, box.w * sx, box.h * sy, 0, 0, box.w, box.h);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(selectionCanvas(d.source, bits, false, box), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    find('.region-dimensions').textContent = Math.round(box.w * sx) + ' × ' + Math.round(box.h * sy);
    session.job = { frame: d.frame, box, raw, request: null, note: '' };
    drawResult();
  }

  function pick(id, event) {
    if (!map || !id || session.draft.pending) return;
    const d = session.draft;
    const edit = editColorRegion(
      map,
      d.frame?.bits,
      id,
      event.altKey ? 'subtract' : event.shiftKey ? 'add' : 'toggle',
    );
    if (edit) onEdit(d, { bits: edit.bits, candidate: edit.owner > 0 ? d.candidates[edit.owner - 1] : null });
  }
  function atPointer(event) {
    if (!map) return 0;
    const rect = find('.region-colors').getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) * map.w) / rect.width),
      y = Math.floor(((event.clientY - rect.top) * map.h) / rect.height);
    return x >= 0 && y >= 0 && x < map.w && y < map.h ? map.labels[y * map.w + x] : 0;
  }
  function highlight(id) {
    if (!map || hover === id) return;
    const { labels, w, bounds } = map,
      ctx = find('.region-hover').getContext('2d');
    if (hover) {
      const j = hover * 4;
      ctx.clearRect(
        bounds[j],
        bounds[j + 1],
        bounds[j + 2] - bounds[j] + 1,
        bounds[j + 3] - bounds[j + 1] + 1,
      );
    }
    hover = id;
    if (!id) return;
    const j = id * 4,
      left = bounds[j],
      top = bounds[j + 1],
      width = bounds[j + 2] - left + 1,
      height = bounds[j + 3] - top + 1;
    const pixels = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (top + y) * w + left + x;
        if (labels[i] !== id) continue;
        if (
          !x ||
          x === width - 1 ||
          !y ||
          y === height - 1 ||
          labels[i - 1] !== id ||
          labels[i + 1] !== id ||
          labels[i - w] !== id ||
          labels[i + w] !== id
        ) {
          const k = (y * width + x) * 4;
          pixels.data[k] = 19;
          pixels.data[k + 1] = 64;
          pixels.data[k + 2] = 52;
          pixels.data[k + 3] = 255;
        }
      }
    ctx.putImageData(pixels, left, top);
  }
  async function changeDetail(next) {
    const active = session;
    calculation?.abort();
    const controller = new AbortController();
    calculation = controller;
    detail = next;
    active.prefs.detail = next;
    highlight(0);
    map = null;
    syncPreviewControls();
    const colors = find('.region-colors'),
      loading = find('.region-loading');
    colors.getContext('2d').clearRect(0, 0, colors.width, colors.height);
    colors.setAttribute('aria-busy', 'true');
    loading.hidden = false;
    loading.querySelector('span').textContent = '正在分析原画分区…';
    loading.querySelector('button').hidden = true;
    try {
      let result = active.prefs.maps.get(next);
      if (!result) {
        active.guides ??= guideLabels(active.draft, active.controller.signal);
        const guides = await active.guides;
        result = await computePartitions(active.draft.source, guides, next, controller.signal);
      }
      if (controller.signal.aborted || session !== active) return;
      active.prefs.maps.set(next, result);
      map = result;
      paintPartitions(colors, map);
      colors.setAttribute('aria-busy', 'false');
      loading.hidden = !!map.count;
      if (!map.count) loading.querySelector('span').textContent = '原画中没有可选色块';
      paintFrame();
      syncPreviewControls();
    } catch (error) {
      if (controller.signal.aborted || session !== active) return;
      loading.querySelector('span').textContent = '分区未完成，可重试或返回套索。';
      loading.querySelector('button').hidden = false;
      colors.setAttribute('aria-busy', 'false');
    }
  }
  function hide() {
    if (!session) return;
    calculation?.abort();
    session.job?.request?.abort();
    session.controller.abort();
    observer.disconnect();
    session = null;
    map = null;
    image = null;
    lastMap = null;
    lastFrame = null;
    hover = 0;
    root.hidden = true;
    root.replaceChildren();
  }
  function open(d, parts) {
    hide();
    root.replaceChildren(document.getElementById('region-layout').content.cloneNode(true));
    root.hidden = false;
    for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon, 18);
    let prefs = preferences.get(d);
    if (!prefs) {
      prefs = { detail: 'whole', opacity: 48, zoom: 1, mode: 'original', result: null, maps: new Map(), candidateCount: d.candidates.length };
      preferences.set(d, prefs);
    } else if (prefs.candidateCount !== d.candidates.length) {
      prefs.maps.clear();
      prefs.candidateCount = d.candidates.length;
    }
    const active = { draft: d, controller: new AbortController(), prefs };
    session = active;
    zoom = prefs.zoom;
    detail = prefs.detail;
    find('.region-detail').value = detail;
    find('.region-opacity input').value = prefs.opacity;
    find('.region-opacity output').textContent = prefs.opacity + '%';
    find('.region-colors').style.opacity = prefs.opacity / 100;
    find('.region-asset').textContent = d.asset.name;
    const original = find('.region-sheet img');
    original.src = d.asset.src;
    original.alt = d.asset.name;
    for (const canvas of root.querySelectorAll('.region-sheet canvas')) {
      canvas.width = d.source.w;
      canvas.height = d.source.h;
    }
    find('.region-target').hidden = !parts.length || !!d.review;
    const link = find('[data-selection-field="link"]');
    link.add(new Option('新建部件', ''));
    for (const part of parts) link.add(new Option(part.name, part.id));
    const sourceView = find('.region-source-view');
    observer.observe(sourceView);
    layout();
    loadImage(d.asset.src)
      .then((img) => {
        if (session !== active) return;
        image = img;
        lastFrame = undefined;
        paintFrame();
        syncPreviewControls();
      })
      .catch(() => {
        if (session === active) find('.region-dimensions').textContent = '原画预览未能载入';
      });
    void changeDetail(detail);
    find('.region-colors').focus({ preventScroll: true });
  }
  function update(d, parts) {
    if (session?.draft !== d) open(d, parts);
    const name = find('[data-selection-field="name"]');
    if (document.activeElement !== name) name.value = d.name;
    name.placeholder = d.frame?.candidate?.name || '部件 ' + (parts.length + 1);
    find('.region-name').hidden = !!d.link;
    find('[data-selection-field="link"]').value = d.link;
    const extract = find('[data-action="selection-extract"]');
    extract.disabled = !d.hasPixels || d.pending;
    extract.querySelector('span').textContent = d.review ? '确认此视图' : '提取为部件';
    find('[data-action="selection-undo"]').disabled = !d.past.length || d.pending;
    find('[data-action="selection-redo"]').disabled = !d.future.length || d.pending;
    paintFrame();
    syncPreviewControls();
  }
  root.addEventListener('click', (event) => {
    if (!session) return;
    const mode = event.target.closest('[data-preview-mode]')?.dataset.previewMode;
    if (mode) {
      if (!session.prefs.result || session.job?.request) return;
      session.prefs.mode = mode;
      drawResult();
      syncPreviewControls();
      return;
    }
    if (event.target.closest('[data-complete-structure]')) {
      if (event.detail <= 1) void completeStructure().catch(ai.notice);
      return;
    }
    if (event.target.matches('.region-colors')) {
      pick(atPointer(event), event);
      return;
    }
    if (event.target.closest('[data-region-retry]')) {
      void changeDetail(detail);
      return;
    }
    const control = event.target.closest('[data-zoom]');
    if (control) {
      const view = find('.region-source-view'),
        sheet = find('.region-sheet').getBoundingClientRect(),
        rect = view.getBoundingClientRect();
      const x = (rect.left + view.clientWidth / 2 - sheet.left) / sheet.width,
        y = (rect.top + view.clientHeight / 2 - sheet.top) / sheet.height;
      zoom =
        control.dataset.zoom === 'fit'
          ? 1
          : clamp(zoom * (control.dataset.zoom === 'in' ? 1.5 : 1 / 1.5), 1, 8);
      session.prefs.zoom = zoom;
      layout();
      const after = find('.region-sheet').getBoundingClientRect();
      view.scrollLeft += after.left + x * after.width - rect.left - view.clientWidth / 2;
      view.scrollTop += after.top + y * after.height - rect.top - view.clientHeight / 2;
    }
  });
  root.addEventListener('change', (event) => {
    if (event.target.matches('.region-detail')) void changeDetail(event.target.value);
  });
  root.addEventListener('input', (event) => {
    if (event.target.matches('.region-opacity input')) {
      session.prefs.opacity = event.target.valueAsNumber;
      find('.region-colors').style.opacity = event.target.valueAsNumber / 100;
      find('.region-opacity output').textContent = event.target.value + '%';
    }
  });
  root.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'touch' && event.target.matches('.region-colors')) highlight(atPointer(event));
  });
  root.addEventListener('pointerout', (event) => {
    if (event.target.matches('.region-colors')) highlight(0);
  });
  root.addEventListener('keydown', (event) => {
    if (!event.target.matches('.region-colors') || !map?.count) return;
    const backwards = event.key === 'ArrowLeft' || event.key === 'ArrowUp',
      forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    if (backwards || forward)
      highlight(
        !hover
          ? backwards
            ? map.count
            : 1
          : ((hover - 1 + map.count + (backwards ? -1 : 1)) % map.count) + 1,
      );
    else if (event.key === ' ' || event.key === 'Enter') pick(hover || 1, event);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  function fillForExtraction(d) {
    if (session?.draft === d && session.job?.request) throw Error('请等待当前补全完成');
    const prefs = preferences.get(d);
    if (prefs?.mode !== 'complete') return null;
    const result = prefs.result;
    if (!result?.layer || result.frame !== d.frame) return null;
    const full = makeCanvas(d.source.w, d.source.h);
    full.getContext('2d').drawImage(result.layer, result.box.x, result.box.y);
    return full.toDataURL('image/png');
  }
  return { update, hide, fillForExtraction };
}
