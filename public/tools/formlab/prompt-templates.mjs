import { esc, icon } from './icons.mjs';

const templates = [
  {
    id: 'color-study', group: '风格转换', name: '按配色参考给线稿上色',
    detail: '保留原线稿，按参考配色区分服装与材质',
    text: '以第一张图的线稿为底稿，使用配色参考图中的颜色为角色上色。保持原有造型、线条、姿势和服饰结构，区分皮肤、头发、布料和金属，用清晰的色块与克制的阴影表现材质。背景使用浅色。',
  },
  {
    id: 'character-views', group: '三视图', name: '角色三视图',
    detail: '保持人设一致，输出正、侧、背三视图',
    text: '以参考图为准绘制同一角色的正视、右侧视和背视图，从左到右等距排列。采用正交视角、统一比例和地面基准，三张图均完整显示头顶至脚底。保持脸型、发型、身材、服装、配饰、颜色和材质一致，双臂自然离开身体，便于辨认躯干与手臂轮廓。使用均匀光线和纯色背景，不添加文字、水印或装饰边框。',
  },
  {
    id: 'prop-views', group: '三视图', name: '道具三视图',
    detail: '对齐机械、载具或手持道具的外轮廓',
    text: '以参考图中的道具为唯一主体，生成正视、右侧视和背视图，统一比例、水平基准和轮廓高度。按正交投影表现结构，保留开孔、连接件、倒角和材质分区。保持左右与前后的结构差异，三个视图完整入画。使用素色背景和均匀光线，省略场景、文字和装饰。',
  },
  {
    id: 'line-views', group: '三视图', name: '线稿三视图',
    detail: '把黑白线稿整理成便于建模的正交视图',
    text: '把参考线稿整理为同一主体的正视、右侧视和背视图。统一视角尺度和底线，白色背景配清晰黑线，减少排线、灰度阴影和无关纹样。保留外轮廓、结构转折与部件连接关系。将不可见面补成合理结构，维持参考图的原有设计。',
  },
  {
    id: 'clean-character', group: '原画处理', name: '全身立绘整理',
    detail: '整理姿势与背景，保留原角色设计',
    text: '根据参考图绘制同一角色的全身立绘。保留五官、发型、体型、服装和材质，把角色调整为自然站立姿势，双手放松，四肢轮廓清楚。移除背景和无关道具，补全原本被遮挡的服装与身体。从头到脚完整入画，采用均匀柔光和干净的纯色背景。',
  },
  {
    id: 'part-reference', group: '部件参考', name: '部件独立参考图',
    detail: '单独展示一个部件并补全遮挡处',
    text: '以参考图中选定的部件为主体，绘制独立的部件参考图。保持可见轮廓、厚度、颜色、材质和连接位置，沿原结构合理补全被遮挡的边缘。完整显示部件，不包含相邻部件或背景道具。主体居中，使用纯色背景与均匀光线。',
  },
  {
    id: 'material-guide', group: '部件参考', name: '材质与结构参考',
    detail: '突出材质分区、接缝和装配关系',
    text: '以参考图中的主体为基础，生成用于建模的材质与结构参考。保持整体轮廓、尺寸关系和已有部件，突出接缝、卡扣、折线与材质分界。分别表现表面粗糙、磨损和边缘变化，采用中性光线和干净背景，让细节容易辨认。',
  },
  {
    id: 'building-views', group: '三视图', name: '建筑多视图',
    detail: '把建筑概念图整理成统一比例的立面与顶视参考',
    text: '根据参考图绘制同一建筑的正面、侧面和顶视图。保持统一比例及对应的门窗、屋顶转折、柱距与体块关系。各视图朝向清楚、完整入画，按同一地面基准排版，使用素色背景和柔和自然光。',
  },
];
const workflows = [
  {
    id: 'workflow-views', group: '三视图', name: '原画到三视图',
    detail: '由同一原画生成三视图排版，并接入裁切节点',
    image: 'character-views', steps: ['提示词', '图片生成', '图像编辑'],
    text: templates.find(({ id }) => id === 'character-views').text,
  },
  {
    id: 'workflow-parts', group: '部件参考', name: '部件建模与组装',
    detail: '使用三视图拆件，生成部件模型并自动对齐',
    steps: ['图片拆件', '3D 生成', '对齐与组装'],
  },
];
const savedKey = 'formlab-my-templates';
const catalog = [...templates, ...workflows];

export function setupPromptTemplates(panel, api) {
  const my = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(savedKey) || '{}');
    for (const { id } of catalog)
      if (typeof saved?.[id] === 'string') my.set(id, saved[id].slice(0, 3000));
  } catch { /* The catalog still works when browser storage is unavailable. */ }
  panel.innerHTML =
    '<header class="template-header"><div class="template-tabs" role="group" aria-label="模板类型">' +
    '<button type="button" data-template-tab="prompt" aria-pressed="true">提示词模板</button>' +
    '<button type="button" data-template-tab="workflow" aria-pressed="false">工作流模板</button></div>' +
    '<button type="button" class="template-collapse" data-template-command="close" aria-label="收起模板">' +
    icon('chev', 14) + '收起</button></header><div class="template-catalog">' +
    '<label class="template-search">' + icon('search', 15) +
    '<input type="search" aria-label="搜索模板" placeholder="输入模板关键词搜索"></label>' +
    '<div class="template-filters"><div class="template-scope" role="group" aria-label="模板来源">' +
    '<button type="button" data-template-scope="official" aria-pressed="true">官方</button>' +
    '<button type="button" data-template-scope="mine" aria-pressed="false">我的</button></div>' +
    '<div class="template-categories" role="group" aria-label="模板分类"></div></div>' +
    '<div class="template-results" aria-label="模板列表"></div></div>' +
    '<section class="template-preview" hidden><div class="template-detail-header">' +
    '<button type="button" data-template-command="back" class="template-back">' + icon('chev', 15) +
    '返回模板</button><button type="button" class="outline" data-template-command="save">保存到我的</button></div>' +
    '<div class="template-detail-title"><h2></h2><p></p></div><img class="template-detail-image" alt="">' +
    '<ol class="template-workflow-steps" aria-label="工作流节点" hidden></ol>' +
    '<label class="template-text"><span>提示词</span><textarea maxlength="3000" spellcheck="false" aria-label="模板提示词"></textarea></label>' +
    '<label class="template-link" hidden><input type="checkbox"><span></span></label>' +
    '<div class="template-buttons"><button type="button" class="outline" data-template-command="copy">复制提示词</button>' +
    '<button type="button" class="outline" data-template-command="remove" hidden>移出我的</button>' +
    '<button type="button" class="primary" data-template-command="insert">' + icon('plus', 15) + '插入画布</button></div></section>';
  const search = panel.querySelector('input[type=search]');
  const browse = panel.querySelector('.template-catalog');
  const chips = panel.querySelector('.template-categories');
  const results = panel.querySelector('.template-results');
  const preview = panel.querySelector('.template-preview');
  const text = preview.querySelector('textarea');
  const link = preview.querySelector('.template-link');
  const connect = link.querySelector('input');
  const command = (id) => preview.querySelector('[data-template-command=' + id + ']');
  const imageUrl = (template) => './assets/template-previews/' + (template.image || template.id) + '.webp';
  let category = '全部';
  let tab = 'prompt';
  let scope = 'official';
  let selected;
  let destination;

  function draw() {
    const library = tab === 'prompt' ? templates : workflows;
    const categories = ['全部', ...new Set(library.map(({ group }) => group))];
    const query = search.value.trim().toLowerCase();
    const matches = library.filter((template) =>
      (scope === 'official' || my.has(template.id)) &&
      (category === '全部' || template.group === category) &&
      [template.name, template.detail, template.group].some((value) => value.toLowerCase().includes(query)),
    );
    for (const button of panel.querySelectorAll('[data-template-tab]'))
      button.setAttribute('aria-pressed', button.dataset.templateTab === tab);
    for (const button of panel.querySelectorAll('[data-template-scope]'))
      button.setAttribute('aria-pressed', button.dataset.templateScope === scope);
    const filters = categories.map((group) =>
      '<button type="button" data-template-category="' + esc(group) + '" aria-pressed="' +
      (group === category) + '">' + esc(group) + '</button>',
    ).join('');
    if (chips.innerHTML !== filters) chips.innerHTML = filters;
    results.innerHTML = matches.length ? matches.map((template) =>
      '<button type="button" class="template-result" data-template-id="' + template.id + '" title="' +
      esc(template.detail) + '"><img src="' + imageUrl(template) + '" alt="" loading="lazy" width="448" height="448">' +
      '<span>' + esc(template.name) + '</span></button>',
    ).join('') : '<p class="template-no-results" role="status">' +
      (scope === 'mine' && !query && !library.some(({ id }) => my.has(id))
        ? '可在模板详情中保存到「我的」' : '没有匹配的模板') + '</p>';
  }
  function persist() {
    try {
      localStorage.setItem(savedKey, JSON.stringify(Object.fromEntries(my)));
      return true;
    } catch {
      api.notice('浏览器无法保存模板');
      return false;
    }
  }
  function back(focus = false) {
    const id = selected?.id;
    selected = null;
    preview.hidden = true;
    browse.hidden = false;
    draw();
    if (focus) (results.querySelector('[data-template-id="' + id + '"]') || search).focus();
  }
  function updateActions() {
    const editing = Boolean(selected?.text);
    const saved = my.has(selected?.id);
    command('save').textContent = scope === 'mine' && editing ? '保存修改' : saved ? '已保存' : '保存到我的';
    command('copy').hidden = !editing;
    command('remove').hidden = scope !== 'mine' || !saved;
    command('save').disabled = (editing && !text.value.trim()) || (saved && (scope !== 'mine' || !editing));
    command('copy').disabled = editing && !text.value.trim();
    command('insert').disabled = editing && !text.value.trim();
  }
  function select(template) {
    selected = template;
    browse.hidden = true;
    preview.hidden = false;
    preview.scrollTop = 0;
    preview.querySelector('h2').textContent = template.name;
    preview.querySelector('.template-detail-title p').textContent = template.detail;
    preview.querySelector('img').src = imageUrl(template);
    const steps = preview.querySelector('.template-workflow-steps');
    steps.hidden = !template.steps;
    steps.innerHTML = (template.steps || []).map((step) => '<li>' + esc(step) + '</li>').join('');
    text.closest('label').hidden = !template.text;
    text.value = (scope === 'mine' && my.get(template.id)) || template.text || '';
    link.hidden = Boolean(template.steps) || !destination;
    updateActions();
    command('back').focus({ preventScroll: true });
  }
  function resetGrid() {
    back();
    results.scrollTop = 0;
  }
  search.addEventListener('input', resetGrid);
  text.addEventListener('input', updateActions);
  panel.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.templateTab || button.dataset.templateScope) {
      tab = button.dataset.templateTab || tab;
      scope = button.dataset.templateScope || scope;
      category = '全部';
      resetGrid();
    } else if (button.dataset.templateCategory) {
      category = button.dataset.templateCategory;
      resetGrid();
      panel.querySelector('[data-template-category="' + category + '"]')?.focus();
    } else if (button.dataset.templateId) {
      const template = catalog.find((entry) => entry.id === button.dataset.templateId);
      if (template) select(template);
    } else if (button.dataset.templateCommand === 'close') api.close();
    else if (button.dataset.templateCommand === 'back') back(true);
    else if (selected) {
      if (button.dataset.templateCommand === 'insert') {
        if (selected.steps) api.insertWorkflow(selected.id, text.value.trim());
        else api.insert(selected.name, text.value.trim(), connect.checked ? destination : null);
      }
      if (button.dataset.templateCommand === 'save') {
        const previous = my.get(selected.id);
        my.set(selected.id, text.value.trim());
        if (persist()) api.notice('已保存到我的模板');
        else if (previous === undefined) my.delete(selected.id);
        else my.set(selected.id, previous);
        updateActions();
      }
      if (button.dataset.templateCommand === 'remove') {
        const previous = my.get(selected.id);
        my.delete(selected.id);
        if (persist()) back(true);
        else my.set(selected.id, previous);
      }
      if (button.dataset.templateCommand === 'copy') {
        try {
          await navigator.clipboard.writeText(text.value.trim());
          api.notice('已复制提示词');
        } catch {
          text.focus();
          text.select();
          api.notice('已选中提示词，可使用键盘快捷键复制');
        }
      }
    }
  });
  return {
    show(target) {
      destination = target?.id;
      connect.checked = false;
      link.querySelector('span').textContent = target?.replace
        ? '插入并替换所选生图节点的提示词连接'
        : '连接到所选图片生成节点';
      panel.hidden = false;
      back();
      panel.querySelector('[data-template-tab="' + tab + '"]').focus({ preventScroll: true });
    },
    hide() { panel.hidden = true; },
    isOpen() { return !panel.hidden; },
  };
}
