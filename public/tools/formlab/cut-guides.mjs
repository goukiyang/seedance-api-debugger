import { icon } from './icons.mjs';
import { roles } from './routing.mjs';
import { sourcePreview, splitGrid, guidePixels, changeGuide, deleteGuide } from './image-edit.mjs';

const tool = (k, text, i) =>
  '<button type="button" data-guide-tool="' + k + '">' + icon(i, 15) + text + '</button>';
const svgNS = 'http://www.w3.org/2000/svg';
export async function editCutGuides(api, layout, initial) {
  const cut = structuredClone(initial);
  const preview = await sourcePreview(layout);
  const manual = cut.method === 'manual',
    options = Object.entries(roles)
      .map(([v, label]) => '<option value="' + v + '">' + label + '</option>')
      .join('');
  const content =
    '<div class="guide-editor"><div class="guide-tools" role="toolbar" aria-label="切图工具">' +
    (manual ? tool('x', '竖线', 'v-guide') + tool('y', '横线', 'h-guide') : '') +
    tool('cell', '选择输出', 'grid') +
    '<output class="guide-total"></output></div><div class="guide-stage"><div class="guide-art" tabindex="0" role="group" aria-label="在原图上编辑分割线和输出区域"><svg class="guide-overlay" aria-hidden="true"></svg></div></div>' +
    '<p class="guide-tip"></p><div class="guide-foot">' +
    (manual
      ? '<label data-guide-position>线的位置 <input type="number" step="any" aria-label="所选线位置"><span></span></label><button type="button" data-guide-delete>' +
        icon('trash', 14) +
        '删除选中线</button>'
      : '') +
    '<label data-guide-cell>区域 <select aria-label="当前输出区域"></select></label><label data-guide-include><input type="checkbox" aria-label="输出此块">输出此块</label><label data-guide-role>区域用途 <select aria-label="所选区域用途"><option value="">沿用图片用途</option>' +
    options +
    '</select></label></div></div>';
  let closeObserver = () => {};
  try {
    const r = await api.modal(
      '编辑切图区域',
      content,
      [
        ['cancel', '取消', 'btn'],
        ['ok', '应用到节点', 'primary'],
      ],
      () => {
        const parent = document.querySelector('.guide-editor'),
          art = parent.querySelector('.guide-art'),
          stage = parent.querySelector('.guide-stage'),
          svg = parent.querySelector('svg.guide-overlay'),
          foot = parent.querySelector('.guide-foot');
        art.prepend(preview);
        preview.setAttribute('aria-label', '原图');
        svg.setAttribute('viewBox', '0 0 ' + layout.w + ' ' + layout.h);
        svg.setAttribute('preserveAspectRatio', 'none');
        let mode = manual ? 'x' : 'cell',
          cellKey = '0,0',
          drag = null;
        function fit() {
          const w = stage.clientWidth - 16,
            h = stage.clientHeight - 16,
            ratio = Math.min(w / layout.w, h / layout.h);
          if (ratio > 0) {
            art.style.width = Math.max(1, layout.w * ratio) + 'px';
            art.style.height = Math.max(1, layout.h * ratio) + 'px';
          }
        }
        const ro = new ResizeObserver(fit);
        ro.observe(stage);
        closeObserver = () => ro.disconnect();
        fit();
        function shape(type, attrs) {
          const el = document.createElementNS(svgNS, type);
          for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
          svg.append(el);
        }
        function draw() {
          const g = splitGrid(cut, layout);
          svg.replaceChildren();
          for (const cell of g.cells)
            if (!cell.enabled || (mode === 'cell' && cell.key === cellKey)) {
              shape('rect', {
                x: cell.x,
                y: cell.y,
                width: cell.w,
                height: cell.h,
                class: cell.enabled ? 'guide-focus' : 'guide-off',
              });
            }
          for (const [axis, list] of [
            ['x', g.xs],
            ['y', g.ys],
          ])
            list.slice(1, -1).forEach((px, index) => {
              const current = manual && cut.selected?.axis === axis && cut.selected.index === index;
              const attrs =
                axis === 'x'
                  ? { x1: px, x2: px, y1: 0, y2: layout.h }
                  : { y1: px, y2: px, x1: 0, x2: layout.w };
              shape('line', { ...attrs, class: 'guide-halo' });
              shape('line', { ...attrs, class: current ? 'guide-current' : 'guide-line' });
            });
          parent.querySelector('.guide-total').textContent =
            g.cells.filter((c) => c.enabled).length + ' / ' + g.cells.length + ' 块';
          for (const b of parent.querySelectorAll('[data-guide-tool]'))
            b.setAttribute('aria-pressed', String(b.dataset.guideTool === mode));
          art.dataset.tool = mode;
          parent.querySelector('.guide-tip').textContent =
            mode === 'cell'
              ? '点击区域切换是否输出，可在下方指定视图用途。'
              : '点击原图添加' + (mode === 'x' ? '竖线' : '横线') + '，拖动已有线可微调位置。';
          if (manual) {
            const selected = cut.selected,
              point = selected && guidePixels(cut, layout, selected.axis)[selected.index];
            const pos = parent.querySelector('[data-guide-position]'),
              input = pos.querySelector('input');
            const length = selected?.axis === 'y' ? layout.h : layout.w;
            input.value =
              point == null ? '' : cut.unit === 'px' ? point : Number(((point * 100) / length).toFixed(4));
            input.disabled = point == null;
            pos.querySelector('span').textContent = cut.unit === 'px' ? 'px' : '%';
            parent.querySelector('[data-guide-delete]').disabled = point == null;
            pos.hidden = mode === 'cell';
            parent.querySelector('[data-guide-delete]').hidden = mode === 'cell';
          }
          const cell = parent.querySelector('[data-guide-cell]'),
            include = parent.querySelector('[data-guide-include]');
          cell.hidden = include.hidden = mode !== 'cell';
          const selector = cell.querySelector('select');
          if (selector.dataset.grid !== g.cols + 'x' + g.rows) {
            selector.innerHTML = g.cells
              .map(
                (c) => '<option value="' + c.key + '">' + (c.row + 1) + ' 行 ' + (c.col + 1) + ' 列</option>',
              )
              .join('');
            selector.dataset.grid = g.cols + 'x' + g.rows;
          }
          if (!g.cells.some((c) => c.key === cellKey)) cellKey = '0,0';
          selector.value = cellKey;
          include.querySelector('input').checked = !cut.excluded.includes(cellKey);
          const role = parent.querySelector('[data-guide-role]');
          role.hidden = mode !== 'cell';
          role.querySelector('select').value = cut.roles[cellKey] || '';
        }
        parent.querySelector('.guide-tools').onclick = (e) => {
          const b = e.target.closest('[data-guide-tool]');
          if (b) {
            mode = b.dataset.guideTool;
            draw();
            art.focus({ preventScroll: true });
          }
        };
        const point = (e) => {
          const r = art.getBoundingClientRect();
          return {
            x: Math.max(0, Math.min(layout.w - 0.0001, ((e.clientX - r.left) * layout.w) / r.width)),
            y: Math.max(0, Math.min(layout.h - 0.0001, ((e.clientY - r.top) * layout.h) / r.height)),
            r,
          };
        };
        art.onpointerdown = (e) => {
          if (e.button || drag) return;
          e.preventDefault();
          art.focus({ preventScroll: true });
          const at = point(e),
            grid = splitGrid(cut, layout);
          if (mode === 'cell') {
            const cell = grid.cells.find(
              (c) => at.x >= c.x && at.x < c.x + c.w && at.y >= c.y && at.y < c.y + c.h,
            );
            if (cell) {
              cellKey = cell.key;
              cut.excluded = cell.enabled
                ? [...cut.excluded, cell.key]
                : cut.excluded.filter((v) => v !== cell.key);
              draw();
            }
            return;
          }
          let best = null;
          for (const axis of [mode, mode === 'x' ? 'y' : 'x'])
            guidePixels(cut, layout, axis).forEach((v, index) => {
              const distance =
                Math.abs(at[axis] - v) * (axis === 'x' ? at.r.width / layout.w : at.r.height / layout.h);
              if (distance <= (e.pointerType === 'touch' ? 12 : 7) && (!best || distance < best.distance))
                best = { axis, index, distance };
            });
          try {
            if (best) cut.selected = { axis: best.axis, index: best.index };
            else changeGuide(cut, layout, mode, null, at[mode]);
            drag = { pointer: e.pointerId, ...cut.selected };
            art.setPointerCapture(e.pointerId);
            draw();
          } catch (err) {
            api.notice(err.message);
          }
        };
        art.onpointermove = (e) => {
          if (!drag || drag.pointer !== e.pointerId) return;
          changeGuide(cut, layout, drag.axis, drag.index, point(e)[drag.axis]);
          draw();
        };
        art.onpointerup =
          art.onpointercancel =
          art.onlostpointercapture =
            (e) => {
              if (drag?.pointer === e.pointerId) drag = null;
            };
        function remove() {
          if (cut.selected) {
            deleteGuide(cut, layout);
            draw();
          }
        }
        art.onkeydown = (e) => {
          if (!manual || mode === 'cell') return;
          const s = cut.selected;
          if (['Delete', 'Backspace'].includes(e.key)) {
            e.preventDefault();
            remove();
            return;
          }
          if (e.key === 'Enter' && !s) {
            e.preventDefault();
            changeGuide(cut, layout, mode, null, (mode === 'x' ? layout.w : layout.h) / 2);
            draw();
            return;
          }
          if (!s || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
          e.preventDefault();
          const amount = (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) * (e.shiftKey ? 10 : 1);
          changeGuide(cut, layout, s.axis, s.index, guidePixels(cut, layout, s.axis)[s.index] + amount);
          draw();
        };
        if (manual) {
          foot.querySelector('[data-guide-delete]').onclick = remove;
          foot.querySelector('input').onchange = (e) => {
            const s = cut.selected;
            if (!s || !Number.isFinite(e.target.valueAsNumber)) {
              draw();
              return;
            }
            const length = s.axis === 'x' ? layout.w : layout.h;
            changeGuide(
              cut,
              layout,
              s.axis,
              s.index,
              e.target.valueAsNumber * (cut.unit === 'px' ? 1 : length / 100),
            );
            draw();
          };
        }
        foot.querySelector('[data-guide-cell] select').onchange = (e) => {
          cellKey = e.target.value;
          draw();
        };
        foot.querySelector('[data-guide-include] input').onchange = (e) => {
          cut.excluded = cut.excluded.filter((k) => k !== cellKey);
          if (!e.target.checked) cut.excluded.push(cellKey);
          draw();
        };
        foot.querySelector('[data-guide-role] select').onchange = (e) => {
          if (e.target.value) cut.roles[cellKey] = e.target.value;
          else delete cut.roles[cellKey];
        };
        draw();
      },
    );
    return r ? cut : null;
  } finally {
    closeObserver();
    preview.width = 1;
  }
}
