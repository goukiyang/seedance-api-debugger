import { esc, icon } from './icons.mjs';
import { names, orientations, roles, partImageModel } from './routing.mjs';
import { matchTargets, matchLabels, matchDirection } from './cross-view.mjs';
import { current, partsOf } from './project.mjs';
import { partThumbnail } from './image-tools.mjs';
import { toolSizes } from './selection.mjs';
export const btn = (action, label, glyph, cls = 'btn', extra = '') =>
  '<button type="button" data-action="' +
  esc(action) +
  '" class="' +
  cls +
  '" ' +
  (label ? 'aria-label="' + esc(label) + '" ' : '') +
  extra +
  '>' +
  (glyph ? icon(glyph, 16) : '') +
  (label ? '<span class="btn-text">' + esc(label) + '</span>' : '') +
  '</button>';
export const ib = (act, title, glyph, cls = 'iconbtn') =>
  btn(act, '', glyph, cls, 'title="' + esc(title) + '" aria-label="' + esc(title) + '"');
export const mark = (p) =>
  '<span class="service-mark ' +
  esc(p) +
  '">' +
  icon(p === 'tripo' ? 'cube' : p === 'meshy' ? 'diamond' : 'wand', 19) +
  '</span>';
export const options = (items, value) =>
  items
    .map(
      ([k, n]) =>
        '<option value="' +
        esc(k) +
        '" ' +
        (String(value) === String(k) ? 'selected' : '') +
        '>' +
        esc(n) +
        '</option>',
    )
    .join('');
export const select = (key, items, value) =>
  '<select aria-label="' +
  esc(key) +
  '" data-setting="' +
  esc(key) +
  '">' +
  options(items, value) +
  '</select>';
const field = (name, control) => '<label class="row-field"><span>' + name + '</span>' + control + '</label>';
function thumb(a) {
  return (
    '<span class="thumb ' +
    (a.role === 'line' ? 'lineart' : '') +
    '"><img src="' +
    esc(a.src) +
    '" alt="" draggable="false"></span>'
  );
}
function row(a, p) {
  return (
    '<div class="asset-entry" data-library-asset="' + esc(a.id) + '"><button type="button" class="assetrow ' +
    (a.id === p.active && p.stage !== 'model' ? 'on' : '') +
    '" data-asset="' +
    esc(a.id) +
    '">' +
    thumb(a) +
    '<span class="rowtext">' +
    esc(a.name.startsWith(p.title + ' · ') ? a.name.slice(p.title.length + 3) : a.name) +
    '</span>' +
    (a.id === p.active && p.stage !== 'model' ? '<span class="suffix">●</span>' : '') +
    '</button>' +
    ib('delete-image-' + a.id, '删除「' + a.name + '」', 'trash', 'iconbtn asset-delete') +
    '</div>'
  );
}
function taskPanel(p) {
  const state = {
    queued: '等待提交',
    preparing: '准备中',
    submitting: '提交中',
    running: '生成中',
    done: '已完成',
    paused: '等待恢复',
    uncertain: '待核对任务',
    failed: '失败',
  };
  return p.jobs.length
    ? [...p.jobs]
        .reverse()
        .map(
          (j) =>
            '<article class="task-card"><strong>' +
            esc(j.name) +
            '</strong><p>' +
            esc(names[j.provider]) +
            ' · ' +
            (j.kind === 'views' ? '三视图' : j.step === 'unwrap' ? 'UV 展开' : j.step === 'convert' ? 'FBX 转换' : '模型') +
            ' · ' +
            esc(state[j.state] || j.state) +
            '</p>' +
            (j.state === 'running'
              ? '<progress max="100" value="' + (Number(j.progress) || 0) + '"></progress>'
              : '') +
            (j.error ? '<p class="error">' + esc(j.error) + '</p>' : '') +
            (j.note ? '<p>' + esc(j.note) + '</p>' : '') +
            (j.remote
              ? '<p class="mono" title="' + esc(j.remote) + '">' + esc(j.remote.slice(0, 18)) + '…</p>'
              : '') +
            (j.state === 'uncertain'
              ? btn('recover-' + j.id, '关联供应商任务', 'link', 'outline')
              : j.state === 'paused'
                ? btn('resume-' + j.id, '继续查询', 'refresh', 'outline')
                : j.state === 'done' && j.resultId
                  ? btn('showmodel-' + j.resultId, j.plan?.format === 'fbx' ? '下载 FBX' : '查看模型', 'cube', 'outline')
                  : j.state === 'done' && j.kind === 'views'
                    ? btn('showviews-' + j.id, '查看视图', 'views', 'outline')
                    : '') +
            '</article>',
        )
        .join('')
    : '<div class="empty">' +
        icon('history', 29) +
        '<strong>还没有生成任务</strong><small>提交后可在这里查看进度和结果。</small></div>';
}

const heading = (name, glyph) =>
  '<div class="panel-head"><strong>' +
  icon(glyph, 18) +
  esc(name) +
  '</strong>' +
  ib('close-sides', '关闭面板', 'x') +
  '</div>';
const primary = (act, label, i, disabled = false) =>
  btn(act, label, i, 'primary wide', disabled ? 'disabled' : '');
const detail = (key, label, html) =>
  '<details class="details" data-detail="' +
  key +
  '"><summary>' +
  label +
  icon('down', 14) +
  '</summary><div>' +
  html +
  '</div></details>';
const autoseg = (p) =>
  '<label class="tick"><input type="checkbox" data-auto-segment ' +
  (p.settings.autoSegment !== false ? 'checked' : '') +
  '>生成视图后识别候选轮廓</label>';
function update(id, html, key = '') {
  const el = document.getElementById(id);
  if (el._html === html && el.dataset.key === key) return;
  const same = el.dataset.key === key;
  const open = same ? [...el.querySelectorAll('details[open]')].map((x) => x.dataset.detail) : [];
  const scroll = same ? el.querySelector('.panel-scroll')?.scrollTop || 0 : 0;
  el.innerHTML = html;
  el._html = html;
  el.dataset.key = key;
  for (const det of el.querySelectorAll('details')) if (open.includes(det.dataset.detail)) det.open = true;
  const body = el.querySelector('.panel-scroll');
  if (body) body.scrollTop = scroll;
}
function stepper(step) {
  return (
    '<ol class="steps" aria-label="图片拆件步骤">' +
    ['上传', '选部件', '生成']
      .map(
        (x, i) =>
          '<li class="' +
          (i + 1 <= step ? 'reached' : '') +
          '" ' +
          (i + 1 === step ? 'aria-current="step"' : '') +
          '><b>' +
          (i + 1 < step ? icon('check', 11) : i + 1) +
          '</b>' +
          x +
          '</li>',
      )
      .join('') +
    '</ol>'
  );
}
function visibleParts(p, a) {
  return a ? partsOf(p).filter((v) => v.masks[a.id] || a.partId === v.id) : [];
}
const previewCache = new WeakMap();
function showPartThumbnails(root, p, currentAsset) {
  const parts = new Map(partsOf(p).map((part) => [part.id, part]));
  for (const tile of root.querySelectorAll('[data-preview-part]')) {
    const part = parts.get(tile.dataset.previewPart);
    const asset = tile.dataset.previewAsset
      ? p.assets.find((a) => a.id === tile.dataset.previewAsset)
      : currentAsset;
    if (!part || !asset) continue;
    const mask = part.masks[asset.id];
    if (!mask && part.id !== asset.partId) continue;
    const key = mask || asset;
    let entry = previewCache.get(key);
    if (!entry || entry.src !== asset.src) {
      entry = { src: asset.src, result: partThumbnail(asset.src, mask) };
      previewCache.set(key, entry);
    }
    if (tile._preview === entry) continue;
    tile._preview = entry;
    const img = tile.querySelector('img');
    img.hidden = true;
    tile.classList.remove('unavailable');
    tile.removeAttribute('title');
    entry.result
      .catch(() => {
        if (previewCache.get(key) === entry) previewCache.delete(key);
        return null;
      })
      .then((url) => {
        if (!tile.isConnected || tile._preview !== entry) return;
        if (url) {
          img.src = url;
          img.hidden = false;
        } else {
          tile.classList.add('unavailable');
          tile.title = '当前视角的缩略图不可用';
        }
      });
  }
}
function partList(p, ps, editable) {
  return (
    '<div class="part-list">' +
    ps
      .map((v) => {
        const id = esc(v.id),
          active = v.id === p.part,
          color = /^#[a-f0-9]{6}$/i.test(v.color) ? v.color : '#84afbb';
        const attr = ' data-edit-part="' + id + '" ';
        const fields =
          editable && active
            ? '<div class="part-fields">' +
              field(
                '部件名称',
                '<input ' + attr + 'data-property="name" value="' + esc(v.name) + '" maxlength="60">',
              ) +
              field(
                '位置',
                '<input ' +
                  attr +
                  'data-property="position" value="' +
                  esc(v.position || '') +
                  '" placeholder="在原画中的位置" maxlength="120">',
              ) +
              field(
                '描述',
                '<textarea ' +
                  attr +
                  'data-property="description" placeholder="形状、材质或细节" maxlength="600">' +
                  esc(v.description || '') +
                  '</textarea>',
              ) +
              btn('part-edit-' + v.id, '更多部件设置', 'sliders', 'text-button') +
              '</div>'
            : '';
        return (
          '<div class="part-row ' +
          (active ? 'expanded' : '') +
          '"><div class="part-line"><input type="checkbox" data-include="' +
          id +
          '" aria-label="勾选' +
          esc(v.name) +
          '" ' +
          (v.include !== false ? 'checked' : '') +
          '><button type="button" data-part="' +
          id +
          '" aria-expanded="' +
          active +
          '">' +
          (editable
            ? '<span class="part-thumb" data-preview-part="' +
              id +
              '" style="--sw:' +
              color +
              '" aria-hidden="true"><img alt="" draggable="false" hidden></span>'
            : '<i class="swatch" style="--sw:' + color + '"></i>') +
          '<span data-part-label="' +
          id +
          '">' +
          esc(v.name) +
          '</span>' +
          icon(active ? 'down' : 'chev', 14) +
          '</button>' +
          (editable ? '' : ib('part-edit-' + v.id, '设置' + v.name, 'sliders')) +
          '</div>' +
          fields +
          '</div>'
        );
      })
      .join('') +
    '</div>'
  );
}
function inputStrip(a) {
  return a
    ? '<div class="input-strip">' +
        thumb(a) +
        '<div><small>当前图片</small><strong>' +
        esc(a.name) +
        '</strong></div></div>'
    : '';
}
function viewNavigator(p, part, a) {
  if (!part || !a) return '';
  const session = part.viewMatch,
    front = session && p.assets.find((v) => v.id === session.sourceId);
  if (!front || (front !== a && !session.views[a.id])) {
    return matchTargets(p, a).length && part.masks[a.id]
      ? btn('match-start', '匹配其他视图', 'views', 'secondary wide')
      : '';
  }
  const targets = p.assets.filter((v) => Object.hasOwn(session.views, v.id));
  const items = [front, ...targets]
    .map((view) => {
      const source = view === front,
        state = source ? 'source' : session.views[view.id].state;
      return (
        '<button type="button" class="view-chip" data-state="' +
        esc(state) +
        '" data-action="match-view-' +
        esc(view.id) +
        '" aria-pressed="' +
        (view === a) +
        '"><strong>' +
        esc(roles[matchDirection(view)]) +
        '</strong><small>' +
        (source ? '提取来源' : esc(matchLabels[state])) +
        '</small></button>'
      );
    })
    .join('');
  const more = front === a && matchTargets(p, front).some((v) => !session.views[v.id]);
  return (
    '<section class="view-match" aria-label="同一部件的视图"><div class="view-match-title">' +
    '<span class="match-thumb" data-preview-part="' +
    esc(part.id) +
    '" data-preview-asset="' +
    esc(front.id) +
    '"><img alt="正视图部件缩略图" hidden></span><div><small>跨视图核对</small><strong data-part-label="' +
    esc(part.id) +
    '">' +
    esc(part.name) +
    '</strong></div></div><div class="view-chips">' +
    items +
    '</div>' +
    (more ? btn('match-start', '匹配新增视图', 'views', 'text-button') : '') +
    '</section>'
  );
}
function selectionPanel(p, d) {
  const brush = d.mode === 'add' || d.mode === 'subtract';
  const sizeKey = brush ? 'size' : d.mode === 'lasso' ? 'lassoReach' : null;
  const tips = {
    lasso: '圈选自动贴边。按住 <kbd>Shift</kbd> 加选，<kbd>Alt</kbd> 减选。',
    add: '在漏选的地方刷一笔，可把分开的区域选成同一个部件。',
    subtract: '在多选的地方刷一笔，缩小画笔可以修细节。',
  };
  const modes = [
    ['lasso', '智能套索', 'lasso'],
    ['regions', '色块选区', 'wand'],
    ...(d.review
      ? [
          ['add', '加选画笔', 'plus'],
          ['subtract', '减选画笔', 'minus'],
        ]
      : []),
  ];
  const tools = modes
    .map(([key, name, glyph]) =>
      btn(
        'selection-' + key,
        name,
        glyph,
        'selection-mode',
        'aria-pressed="' +
          (d.mode === key) +
          '" ' +
          (d.pending || (key === 'subtract' && !d.hasPixels) ? 'disabled' : ''),
      ),
    )
    .join('');
  const others = partsOf(p);
  const placeholder = d.frame?.candidate?.name || '部件 ' + (others.length + 1);
  return (
    '<div class="panel-head"><strong>' +
    icon('lasso', 18) +
    (d.review ? '核对' + esc(roles[matchDirection(d.asset)]) : '选择部件') +
    '</strong>' +
    ib('selection-cancel', d.review ? '返回部件清单' : '取消选区', 'x') +
    '</div><div class="panel-scroll selection-panel">' +
    (d.review
      ? viewNavigator(p, d.review.part, d.asset) +
        '<p class="match-note" role="status">' +
        esc(
          d.review.entry.note ||
            {
              working: '正在这张原图中寻找部件…',
              confirmed: '这是已确认的选区，可继续修正。',
              skipped: '此视图已跳过，可重新匹配或手动圈选。',
            }[d.review.entry.state] ||
            '在原图上核对绿色选区。',
        ) +
        '</p>'
      : '') +
    '<div class="selection-tools" role="toolbar" aria-label="选区工具">' +
    tools +
    '</div>' +
    (d.mode === 'lasso'
      ? '<label class="touch-lasso">圈选方式<select data-selection-field="lassoOperation">' +
        options(
          [
            ['replace', '新选区'],
            ['add', '加选'],
            ['subtract', '减选'],
          ],
          d.lassoOperation,
        ) +
        '</select></label>'
      : '') +
    (sizeKey
      ? '<label class="brush-size" title="' +
        (brush ? '修选画笔的直径' : '套索向外寻找边缘的最大屏幕距离') +
        '。[ 缩小，] 放大"><span>' +
        (brush ? '笔刷直径' : '贴边范围') +
        '</span><input type="range" min="1" max="' +
        toolSizes[sizeKey].max +
        '" data-selection-field="' +
        sizeKey +
        '" value="' +
        d[sizeKey] +
        '"><output>' +
        d[sizeKey] +
        ' px</output></label>'
      : '') +
    '<p class="selection-tip" role="status">' +
    (d.pending ? '正在处理选区…' : tips[d.mode]) +
    '</p>' +
    (d.aiEnabled && d.mode === 'lasso'
      ? '<p class="note">' +
        esc(d.aiNote || '圈选优先匹配已有轮廓，需要时调用 Gemini 贴合，按 API 账户计费。') +
        '</p>'
      : '') +
    (d.frame && !d.link
      ? field(
          '部件名称',
          '<input type="text" data-selection-field="name" maxlength="60" placeholder="' +
            esc(placeholder) +
            '" value="' +
            esc(d.name) +
            '">',
        )
      : '') +
    (d.frame && others.length && !d.review
      ? detail(
          'selection-link',
          '关联已有部件',
          '<select aria-label="提取到" data-selection-field="link">' +
            options([['', '新建一个部件'], ...others.map((v) => [v.id, '加入 · ' + v.name])], d.link) +
            '</select>',
        )
      : '') +
    (d.review
      ? '<div class="small-actions">' +
        (!d.review.entry.edited && !d.review.part.masks[d.asset.id] && d.review.entry.state !== 'working'
          ? btn('match-retry', '重新匹配', 'scan', 'text-button', d.pending ? 'disabled' : '')
          : '') +
        (!d.review.part.masks[d.asset.id]
          ? btn('match-skip', '跳过此视图', 'chev', 'text-button', d.pending ? 'disabled' : '')
          : d.review.entry.edited
            ? btn('match-skip', '撤回本次修正', 'undo', 'text-button', d.pending ? 'disabled' : '')
            : '') +
        '</div>'
      : d.aiEnabled && matchTargets(p, d.asset).length
        ? '<p class="note">提取后会匹配同组侧视图和背视图。需要调用 Gemini 时按视图计费。</p>'
        : '') +
    '</div><div class="panel-foot selection-foot">' +
    btn(
      'selection-undo',
      '',
      'undo',
      'iconbtn',
      'title="撤销选区编辑" aria-label="撤销选区编辑" ' + (!d.past.length || d.pending ? 'disabled' : ''),
    ) +
    btn(
      'selection-redo',
      '',
      'redo',
      'iconbtn',
      'title="重做选区编辑" aria-label="重做选区编辑" ' + (!d.future.length || d.pending ? 'disabled' : ''),
    ) +
    primary(
      'selection-extract',
      d.review ? '确认此视图' : '提取为部件',
      d.review ? 'check' : 'stack',
      !d.hasPixels || d.pending,
    ) +
    '</div>'
  );
}
function splitPanel(p, s) {
  if (s.selection) return selectionPanel(p, s.selection);
  const a = current(p),
    ps = visibleParts(p, a),
    run = a && s.activity?.assetId === a.id ? s.activity : null;
  const done = a && s.resultSource === a.id;
  const pieces = a
    ? p.assets.filter(
        (v) =>
          v.generatedPiece &&
          v.parent === a.id &&
          (!a.splitLog?.pieceIds || a.splitLog.pieceIds.includes(v.partId)),
      )
    : [];
  let body = '',
    foot = '';
  if (!a) {
    body = '<p class="note">选择要拆分的原画或视图。</p>';
    foot = primary('import', '选择图片', 'upload');
  } else if (run) {
    body =
      '<div class="progress-label"><strong>' +
      esc(run.title) +
      '</strong><small>' +
      run.completed +
      ' / ' +
      run.total +
      ' 张</small></div>' +
      '<progress max="' +
      run.total +
      '" ' +
      (run.completed ? 'value="' + run.completed + '"' : '') +
      ' aria-label="' +
      esc(run.title) +
      '"></progress><p class="note">' +
      esc(run.label) +
      '</p>';
    foot = btn('close-sides', '后台处理', 'clock', 'secondary wide');
  } else if (done && pieces.length) {
    body =
      '<div class="section-line"><strong>部件图已生成</strong><span>' +
      pieces.length +
      ' 张</span></div><div class="pieces">' +
      pieces
        .map(
          (v) =>
            '<button type="button" data-asset="' +
            esc(v.id) +
            '">' +
            thumb(v) +
            '<span>' +
            esc(v.name) +
            '</span></button>',
        )
        .join('') +
      '</div>';
    foot =
      btn('back-review', '返回修改', null, 'secondary') + btn('view-pieces', '查看画布', 'fit', 'primary');
  } else {
    body =
      viewNavigator(
        p,
        partsOf(p).find((v) => v.id === p.part),
        a,
      ) +
      primary('select-piece', '选择部件', 'lasso') +
      (ps.length
        ? '<div class="section-line"><strong>部件清单</strong><span>' +
          ps.length +
          ' 个部件</span></div>' +
          partList(p, ps, true)
        : '<p class="note">圈出需要的区域，点「提取为部件」后会出现在清单中。</p>') +
      (a.proposals?.length
        ? btn('proposals', '查看候选轮廓（' + a.proposals.length + '）', 'eye', 'secondary wide')
        : '') +
      '<div class="small-actions">' +
      btn('recognize', '识别候选轮廓', 'scan', 'text-button') +
      '</div>' +
      '<p class="note">' +
      ((p.settings.recognitionMethod || 'auto') === 'gemini' ||
      ((p.settings.recognitionMethod || 'auto') === 'auto' && s.available.gemini)
        ? 'Gemini 语义识别 · 按 API 账户计费'
        : '本机轮廓识别') +
      '</p>' +
      detail(
        'recognition',
        '识别选项',
        field(
          '识别方式',
          select(
            'recognitionMethod',
            [
              ['auto', s.available.gemini ? '自动 · Gemini 语义识别' : '自动 · 本机轮廓'],
              ['local', '本机轮廓'],
              ['gemini', 'Gemini 语义识别'],
            ],
            p.settings.recognitionMethod || 'auto',
          ),
        ) +
          field(
            '范围',
            select(
              'recognitionScope',
              [
                ['one', '当前图片'],
                ['all', '原画及关联视图'],
              ],
              p.settings.recognitionScope || 'one',
            ),
          ) +
          btn('services', '连接 AI 服务', 'link', 'text-button'),
      );
    if (a.splitLog?.error) body += '<p class="error">' + esc(a.splitLog.error) + '</p>';
    const checked = ps.filter((v) => v.include !== false);
    const remaining = checked.filter((v) => a.splitLog?.pendingIds?.includes(v.id));
    const n = remaining.length || checked.length;
    if (ps.length) {
      body += '<p class="note">' + partImageModel.name + ' · 每个勾选部件单独生图，使用 Gemini 额度。</p>';
      if (remaining.length && a.splitLog.pieceIds.length)
        body += '<p class="note">已生成 ' + a.splitLog.pieceIds.length + ' 张，可在画布查看。</p>';
      foot = s.available.gemini || !n
        ? primary(remaining.length ? 'retry-pieces' : 'make-pieces',
            (remaining.length ? '生成剩余部件图' : '生成部件图') + (n ? '（' + n + '）' : ''), 'stack', !n)
        : '<p class="note">站内暂不支持部件 AI 生图，可在「导出 → 当前部件（透明 PNG）」直接取出原画部件。</p>';
    }
  }
  return (
    heading('图片拆件', 'cut') +
    stepper(!a ? 1 : done || run?.kind === 'pieces' ? 3 : 2) +
    '<div class="panel-scroll">' +
    body +
    '</div>' +
    (foot ? '<div class="panel-foot">' + foot + '</div>' : '')
  );
}
function generationPanel(p, s, kind) {
  const a = current(p),
    model = kind === 'model',
    ps = partsOf(p),
    picked = ps.find((v) => v.id === p.part);
  let advanced = '';
  if (model)
    advanced =
      field(
        '参考来源',
        select(
          'input',
          [
            ['auto', '自动匹配'],
            ['active', '当前图直出'],
            ['views', '按方向匹配'],
          ],
          p.settings.input || 'auto',
        ),
      ) +
      field(
        '生成偏好',
        select(
          'priority',
          [
            ['detail', '细节优先'],
            ['lowpoly', '低面数优先'],
          ],
          p.settings.priority,
        ),
      ) +
      field(
        '目标面数',
        select(
          'faceMode',
          [
            ['auto', '按部件估算'],
            ['manual', '自定义面数'],
          ],
          p.settings.faces === 'auto' ? 'auto' : 'manual',
        ),
      ) +
      (p.settings.faces === 'auto'
        ? ''
        : field(
            '三角面数',
            '<input data-face-input aria-label="三角面数" type="number" min="100" max="5000000" value="' +
              Number(p.settings.faces) +
              '">',
          )) +
      field(
        '展开 UV',
        select(
          'uv',
          [
            ['auto', '自动'],
            ['on', '展开'],
            ['off', '关闭'],
          ],
          p.settings.uv,
        ),
      ) +
      field(
        '生成贴图',
        select(
          'texture',
          [
            ['auto', '自动'],
            ['on', 'PBR 贴图'],
            ['off', '关闭'],
          ],
          p.settings.texture,
        ),
      );
  advanced +=
    (model ? '' : autoseg(p)) +
    btn('market', '服务选择与依据', 'route', 'text-button') +
    btn('services', '连接 AI 服务', 'link', 'text-button');
  return (
    heading(model ? '3D 生成' : '生成三视图', model ? 'cube' : 'views') +
    '<div class="panel-scroll">' +
    inputStrip(a) +
    (model
      ? field(
          '建模范围',
          select(
            'scope',
            [
              ['auto', '自动跟随拆分'],
              ['whole', '整件模型'],
              ['parts', '勾选部件'],
              ['selected', '当前部件'],
            ],
            p.settings.scope,
          ),
        ) +
        (ps.length
          ? detail(
              'modelparts',
              '参与建模的部件（' + ps.filter((v) => v.include !== false).length + '）',
              partList(p, ps, false),
            )
          : '')
      : '<p class="note">以' + esc(picked ? picked.name : '当前图片') + '为参考生成不同朝向的视图。</p>') +
    detail('advanced', '高级设置', advanced) +
    '</div><div class="panel-foot">' +
    primary('generate', model ? '生成模型' : '生成三视图', model ? 'cube' : 'wand', !a) +
    '</div>'
  );
}
function drawerContent(p, s) {
  if (s.drawer === 'more')
    return (
      heading('画布菜单', 'menu') +
      '<div class="menu-list">' +
      [
        ['export-menu', '导出', 'download'],
        ['import-options', '按素材组导入', 'upload'],
        ['services', '连接 AI 服务', 'link'],
        ['market', '服务选择与依据', 'route'],
        ['undo', '撤销', 'undo'],
        ['redo', '重做', 'redo'],
        ['help', '快捷键', 'keyboard'],
      ]
        .map(([k, l, i]) => btn(k, l, i))
        .join('') +
      '<small id="save-state">' +
      esc(s.saveLabel) +
      '</small></div>'
    );
  if (s.drawer === 'history') {
    const records = p.assets.filter((a) => a.splitLog).sort((a, b) => b.splitLog.time - a.splitLog.time);
    const scan =
      (s.activity ? btn('active-work', '查看当前拆件进度', 'scan', 'secondary wide') : '') +
      records
        .map(
          (a) =>
            '<article class="task-card"><strong>' +
            esc(a.name) +
            '</strong><p>图片拆件 · ' +
            esc(a.splitLog.text) +
            '</p>' +
            btn('review-' + a.id, '查看拆件', 'cut', 'text-button') +
            '</article>',
        )
        .join('');
    return (
      heading('历史记录', 'history') +
      '<div class="panel-scroll">' +
      scan +
      (p.jobs.length || !scan ? taskPanel(p) : '') +
      '</div>'
    );
  }
  const cats = [
    ['原画与线稿', p.assets.filter((a) => !a.partId && !orientations.includes(a.role))],
    ['视图', p.assets.filter((a) => !a.partId && orientations.includes(a.role))],
    ['部件图', p.assets.filter((a) => a.partId)],
  ];
  return (
    heading('画布素材', 'stack') +
    '<div class="panel-scroll">' +
    cats
      .filter(([, list]) => list.length)
      .map(([n, list]) => '<h3>' + n + '</h3>' + list.map((a) => row(a, p)).join(''))
      .join('') +
    (p.models.length
      ? '<h3>3D 模型</h3>' +
        p.models
          .map(
            (m) =>
              '<button class="assetrow" data-action="showmodel-' +
              esc(m.id) +
              '"><span class="model-thumb">' +
              icon('cube', 20) +
              '</span>' +
              esc(m.name) +
              (m.format === 'fbx' ? ' · 下载 FBX' : '') +
              '</button>',
          )
          .join('')
      : '') +
    (!p.assets.length ? '<p class="note">导入图片后可在这里快速定位。</p>' : '') +
    '</div><div class="panel-foot">' +
    btn('import', '导入图片', 'plus', 'secondary wide') +
    '</div>'
  );
}
export function drawPanels(p, s) {
  const a = current(p),
    model = p.stage === 'model',
    has = !!a;
  update(
    'brand',
    '<button type="button" data-action="project-menu" class="project-pill" title="形场 FormLab · 项目管理"><span class="brandmark">' +
      icon('stack', 22) +
      '</span><span>' +
      esc(p.title) +
      '</span>' +
      icon('down', 13) +
      '</button>',
  );
  update(
    'stages',
    model
      ? btn('back-nodes', '返回节点画布', 'grid')
      : (has
          ? btn('open-split', '图片拆件', 'cut', s.panel === 'split' ? 'nav-on' : '') +
            '<i class="vline"></i>' +
            btn('open-model', '3D 生成', 'cube', s.panel === 'model' ? 'nav-on' : '') +
            '<i class="vline"></i>'
          : '') + btn('preview-workspace', '3D 工作台', 'cube'),
  );
  update(
    'header-actions',
    btn('history', '历史记录', 'history', s.drawer === 'history' ? 'nav-on' : '') +
      '<i class="vline"></i>' +
      ib('more', '更多操作', 'dots'),
  );
  const inspector = document.getElementById('inspector'),
    library = document.getElementById('library');
  inspector.hidden = !s.panel || model;
  if (!inspector.hidden) {
    update(
      'inspector',
      s.panel === 'split' ? splitPanel(p, s) : generationPanel(p, s, s.panel),
      s.panel + '/' + (a?.id || ''),
    );
    if (s.panel === 'split' && a) showPartThumbnails(inspector, p, a);
  }
  library.hidden = !s.drawer;
  library.classList.toggle('objects', s.drawer === 'assets');
  if (s.drawer) update('library', drawerContent(p, s), s.drawer);
  const composer = document.getElementById('composer');
  composer.hidden = model || !has;
  if (!composer.hidden)
    update(
      'composer',
      '<span class="composer-thumb">' +
        thumb(a) +
        '</span><span class="composer-name">' +
        esc(a.name) +
        '</span><i class="vline"></i>' +
        btn('open-views', '生成三视图', 'views', 'composer-go'),
    );
  update('statusbar', ib('help', '画布快捷键', 'keyboard', 'iconbtn float'));
}
