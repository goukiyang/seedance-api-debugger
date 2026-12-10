import { icon } from './icons.mjs';
import {
  editTabs,
  ratios,
  editSettings,
  dimensionValue,
  changeDimension,
  changeCutUnit,
  deleteGuide,
  resetCells,
  splitGrid,
} from './image-edit.mjs';

const icons = { crop: 'crop', cut: 'pencil', mirror: 'mirror', scale: 'resize', rotate: 'refresh' };
const anchors = ['左上', '上中', '右上', '左中', '中心', '右中', '左下', '下中', '右下'];
const opts = (items) =>
  Object.entries(items)
    .map(([v, label]) => '<option value="' + v + '">' + label + '</option>')
    .join('');
const pick = (key, title, items) =>
  '<label class="ie-field"><span>' +
  title +
  '</span><select aria-label="' +
  title +
  '" data-ed-value="' +
  key +
  '">' +
  opts(items) +
  '</select></label>';
const command = (key, label, glyph = '', cls = '') =>
  '<button type="button" data-ed-button="' +
  key +
  '" class="' +
  cls +
  '">' +
  (glyph ? icon(glyph, 14) : '') +
  label +
  '</button>';
const open = (cmd, label, glyph, cls = '') =>
  '<button type="button" data-flow-run="' +
  cmd +
  '" class="' +
  cls +
  '">' +
  (glyph ? icon(glyph, 14) : '') +
  label +
  '</button>';
function sizePair(title) {
  const side = (k, label) =>
    '<label class="ie-num"><span>' +
    k.toUpperCase() +
    '</span><input aria-label="' +
    title +
    label +
    '" type="number" min="0.000001" step="any" inputmode="decimal" data-ed-value="' +
    k +
    '"><small data-ed-suffix></small></label>';
  return (
    '<div class="ie-dimensions">' +
    side('w', '宽度') +
    '<button type="button" data-ed-button="linked" class="ie-chain" aria-label="锁定宽高比"></button>' +
    side('h', '高度') +
    '</div>'
  );
}
const units = { px: '像素', percent: '百分比' };
function pane(tab, method) {
  if (tab === 'crop')
    return (
      pick('unit', '裁图单位', units) +
      sizePair('裁图') +
      pick('preset', '预设', ratios) +
      '<div class="ie-field"><div class="ie-heading"><span>定位锚点</span>' +
      open('edit', '在原图框选', 'crop', 'ie-inline') +
      '</div><div class="ie-anchors" role="group" aria-label="定位锚点">' +
      anchors
        .map(
          (name, i) =>
            '<button type="button" data-ed-button="anchor" data-ed-index="' +
            i +
            '" aria-label="' +
            name +
            '锚点" title="' +
            name +
            '"><i></i></button>',
        )
        .join('') +
      '</div></div>'
    );
  if (tab === 'cut')
    return (
      pick('method', '切图方式', { manual: '手动切图', grid: '均分网格' }) +
      (method === 'manual'
        ? pick('unit', '切图单位', { percent: '百分比切图', px: '像素切图' }) +
          '<div class="ie-field"><div class="ie-heading"><span>分割线</span>' +
          open('edit-guides', '在原图编辑', 'pencil', 'ie-inline') +
          '</div><div class="ie-pair">' +
          command('clear', '清空线', 'refresh') +
          command('delete', '删除选中线', 'trash', 'ie-remove') +
          '</div></div>'
        : '<div class="ie-field"><span>网格数量</span><div class="ie-pair">' +
          ['cols', 'rows']
            .map(
              (k, i) =>
                '<label class="ie-num"><span>' +
                (i ? '行' : '列') +
                '</span><input aria-label="切图' +
                (i ? '行数' : '列数') +
                '" type="number" min="1" max="16" step="1" data-ed-value="' +
                k +
                '"></label>',
            )
            .join('') +
          '</div></div>' +
          open('edit-guides', '在原图选择输出', 'grid', 'ie-light')) +
      '<div class="ie-count" data-ed-count></div>'
    );
  if (tab === 'mirror')
    return (
      '<div class="ie-field"><span>镜像方向</span><div class="ie-pair">' +
      command('x', '水平镜像', 'mirror') +
      command('y', '垂直镜像', 'flip-y') +
      '</div></div>'
    );
  if (tab === 'scale')
    return (
      pick('unit', '缩放单位', units) +
      '<div class="ie-field"><span>缩放尺寸</span>' +
      sizePair('缩放') +
      '</div>'
    );
  return (
    '<div class="ie-field"><span>快速旋转</span><div class="ie-pair">' +
    command('left', '向左 90°', 'undo') +
    command('right', '向右 90°', 'redo') +
    '</div></div><label class="ie-field"><span>旋转角度</span><span class="ie-num"><input aria-label="旋转角度" type="number" step="any" data-ed-value="angle"><small>度</small></span></label>'
  );
}
export function editorShell() {
  return (
    '<div class="ie-controls"><div class="ie-tabs" role="tablist" aria-label="图像编辑工具">' +
    Object.entries(editTabs)
      .map(
        ([k, label]) =>
          '<button type="button" role="tab" aria-label="' +
          label +
          '" title="' +
          label +
          '" data-ed-tab="' +
          k +
          '">' +
          icon(icons[k], 17) +
          '<span>' +
          label +
          '</span></button>',
      )
      .join('') +
    '</div><div class="ie-pane" role="tabpanel"></div></div><button type="button" class="flow-primary ie-generate" data-flow-run="edit-apply">生成</button>'
  );
}
export function updateEditor(card, n, l, running) {
  const s = editSettings(n),
    tab = s.tab,
    data = s[tab],
    area = card.querySelector('.ie-pane');
  const mode = tab + (tab === 'cut' ? data.method : '');
  if (area.dataset.mode !== mode) {
    area.innerHTML = pane(tab, data.method);
    area.dataset.mode = mode;
    area.setAttribute('aria-label', editTabs[tab]);
  }
  for (const b of card.querySelectorAll('[data-ed-tab]'))
    b.setAttribute('aria-selected', String(b.dataset.edTab === tab));
  for (const el of area.querySelectorAll('[data-ed-value]')) {
    const k = el.dataset.edValue;
    const val = k === 'w' || k === 'h' ? dimensionValue(data, l, k) : data[k];
    if (el.value !== String(val) && !(el._editing && el === document.activeElement)) el.value = val;
    if (k === 'w' || k === 'h') el.step = data.unit === 'px' ? '1' : 'any';
  }
  for (const el of area.querySelectorAll('[data-ed-suffix]'))
    el.textContent = data.unit === 'percent' ? '%' : 'px';
  const button = (k) => area.querySelector('[data-ed-button="' + k + '"]');
  if (tab === 'crop' || tab === 'scale') {
    const chain = button('linked');
    chain.setAttribute('aria-pressed', String(!!data.linked));
    chain.title = data.linked ? '解锁宽高比' : '锁定宽高比';
    if (chain.dataset.on !== String(data.linked)) {
      chain.innerHTML = icon(data.linked ? 'link' : 'unlink', 15);
      chain.dataset.on = String(data.linked);
    }
  }
  if (tab === 'crop')
    for (const b of area.querySelectorAll('[data-ed-index]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.edIndex) === data.anchor));
  let possible = !!l.w;
  if (tab === 'mirror') {
    for (const k of ['x', 'y']) button(k).setAttribute('aria-pressed', String(!!data[k]));
    possible &&= data.x || data.y;
  }
  if (tab === 'cut') {
    const g = splitGrid(data, l),
      enabled = g.cells.filter((c) => c.enabled).length;
    if (button('delete')) button('delete').disabled = !data.selected;
    if (button('clear')) button('clear').disabled = g.cols + g.rows <= 2;
    area.querySelector('[data-ed-count]').textContent = g.cells.length
      ? '已选输出 ' +
        (enabled === g.cells.length ? g.cols + ' × ' + g.rows : enabled + ' / ' + g.cells.length + ' 块')
      : '等待图片输入';
    possible &&= enabled > 0;
  }
  const run = card.querySelector('[data-flow-run="edit-apply"]');
  run.disabled = !possible || running;
  run.textContent = running ? '正在生成…' : '生成';
  for (const b of area.querySelectorAll('[data-flow-run]')) b.disabled = !l.w || running;
}
export function editControl(n, l, key, value) {
  const s = editSettings(n),
    data = s[s.tab];
  if (key === 'tab') {
    if (Object.hasOwn(editTabs, value)) s.tab = value;
    return s;
  }
  if (s.tab === 'crop' || s.tab === 'scale') changeDimension(data, l, s.tab, key, value);
  if (s.tab === 'mirror' && (key === 'x' || key === 'y')) data[key] = !data[key];
  if (s.tab === 'rotate') {
    const angle = key === 'left' ? data.angle - 90 : key === 'right' ? data.angle + 90 : Number(value);
    if ((value === '' && key === 'angle') || !Number.isFinite(angle)) throw Error('请输入有效的旋转角度');
    data.angle = +(angle % 360).toFixed(6);
  }
  if (s.tab === 'cut') {
    if (key === 'method') {
      data.method = value === 'grid' ? 'grid' : 'manual';
      data.selected = null;
      resetCells(data);
    }
    if (key === 'unit') changeCutUnit(data, l, value);
    if (key === 'clear' || key === 'delete') deleteGuide(data, l, key === 'clear');
    if (key === 'cols' || key === 'rows') {
      const count = Number(value);
      if (!Number.isInteger(count) || count < 1 || count > 16)
        throw Error('行数和列数请输入 1 到 16 之间的整数');
      data[key] = count;
      resetCells(data);
    }
  }
  return s;
}
