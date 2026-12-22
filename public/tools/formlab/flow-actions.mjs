import { icon, esc } from './icons.mjs';
import { roles } from './routing.mjs';
import { addAsset } from './project.mjs';
import { loadImage, makeCanvas, raster } from './image-tools.mjs';
import { editSettings, sourceLayout, editPlans, renderEdit } from './image-edit.mjs';
import { editCutGuides } from './cut-guides.mjs';
import { latestModelJobs, nodeGeneration, hasUnconfirmedImages, unconfirmedImageFailure } from './flow-status.mjs';
import { imageModel, imageModelGroups, imageProviders, imageOptions, imageSizeLabels, maxImageReferences } from './image-models.mjs';
import {
  assetKey,
  connect,
  edgeIssue,
  editableTypes,
  inputImages,
  imageOutputs,
  setEditorOutputs,
  nodeTitle,
  nodeTypes,
  removeNode,
  syncFlow,
  wiredNodes,
} from './workflow.mjs';

const openButton = (id, label, glyph, end = '') =>
  '<button type="button" data-dialog="' +
  esc(id) +
  '">' +
  icon(glyph, 17) +
  '<span>' +
  esc(label) +
  '</span><small>' +
  esc(end) +
  '</small></button>';
const list = (items) => '<div class="flow-list">' + items.join('') + '</div>';
const submit = [
  ['cancel', '取消', 'btn'],
  ['ok', '保存', 'primary'],
];
const choices = (values, value) =>
  values
    .map(
      ([k, v]) =>
        '<option value="' + esc(k) + '"' + (value === k ? ' selected' : '') + '>' + esc(v) + '</option>',
    )
    .join('');
const field = (name, caption, values, value) =>
  '<label class="field"><span>' +
  caption +
  '</span><select name="' +
  name +
  '">' +
  choices(values, value) +
  '</select></label>';
export function flowActions(api) {
  let runId = null;
  async function inputs(p, n, slot) {
    const g = p.flow,
      connected = wiredNodes(g, n, slot);
    const items = g.nodes.filter((v) => v !== n && v.group === n.group && nodeTypes[v.type].output === slot);
    const allowed = items.filter((v) => connected.includes(v) || !edgeIssue(g, v.id, n.id, slot));
    const reply = await api.modal(
      '连接' + ({ text: '提示词', model: '模型', image: '图片' })[slot],
      list(
        allowed.map((v, i) =>
          openButton(
            'pick-' + i,
            nodeTitle(p, v),
            connected.includes(v) ? 'link' : nodeTypes[v.type].icon || 'image',
            connected.includes(v) ? '断开连接' : '连接',
          ),
        ),
      ) + (!allowed.length ? '<p>请先添加可用的输入节点。</p>' : ''),
    );
    if (!reply || api.project() !== p) return;
    const v = allowed[Number(reply.choice.slice(5))];
    if (!v || !g.nodes.includes(n) || !g.nodes.includes(v)) return;
    api.checkpoint();
    if (connected.includes(v)) {
      g.edges = g.edges.filter((e) => e.from !== v.id || e.to !== n.id || e.slot !== slot);
      if (n.type === 'edit') delete n.followProducer;
      if (['split', 'model'].includes(n.type)) n.fixedInputs = true;
    } else connect(g, v.id, n.id, slot);
    api.changed();
  }
  async function settings(p, n) {
    const s = { ...p.settings, ...n.settings },
      options = [
        ['auto', '自动分析'],
        ['on', '开启'],
        ['off', '关闭'],
      ];
    const reply = await api.modal(
      '3D 生成设置',
      field(
        'modelService',
        '建模服务',
        [
          ['auto', '自动择优'],
          ['tripo', 'Tripo3D'],
          ['meshy', 'Meshy'],
          ['hi3d', 'Hi3D'],
        ],
        s.modelService,
      ) +
        field(
          'scope',
          '建模对象',
          [
            ['auto', '自动'],
            ['whole', '整体模型'],
            ['parts', '已勾选的部件'],
          ],
          s.scope,
        ) +
        '<label class="field"><span>目标面数（留空自动分析）</span><input type="number" min="100" max="5000000" step="1" name="faces" value="' +
        esc(s.faces === 'auto' ? '' : s.faces) +
        '"></label>' +
        field('uv', '展开 UV', options, s.uv) +
        field('texture', '生成贴图', options, s.texture),
      submit,
      () => {
        const uv = document.querySelector('#modal-form [name=uv]'),
          texture = document.querySelector('#modal-form [name=texture]');
        uv.onchange = () => {
          if (uv.value === 'off') texture.value = 'off';
        };
        texture.onchange = () => {
          if (texture.value === 'on') uv.value = 'on';
        };
      },
    );
    if (!reply || api.project() !== p) return;
    api.checkpoint();
    n.settings = {
      ...n.settings,
      modelService: reply.modelService,
      scope: reply.scope,
      faces: reply.faces || 'auto',
      uv: reply.uv,
      texture: reply.texture,
    };
    api.changed();
  }
  async function selectImageModel(p, n) {
    const current = imageModel(n.imageModel);
    const families = imageModelGroups
      .map(
        (group) =>
          '<button type="button" data-model-family="' +
          group.id +
          '">' +
          '<strong>' +
          esc(group.name) +
          '</strong><small>' +
          esc(group.service) +
          '</small></button>',
      )
      .join('');
    const r = await api.modal(
      '选择生图模型',
      '<div class="image-model-picker"><div class="image-model-families" role="group" aria-label="模型系列">' +
        families +
        '</div><div class="image-model-choices" aria-label="模型版本"></div></div>',
      [['cancel', '取消', 'btn']],
      () => {
        const picker = document.querySelector('.image-model-picker');
        const choices = picker.querySelector('.image-model-choices');
        const show = (id) => {
          const group = imageModelGroups.find((g) => g.id === id);
          for (const b of picker.querySelectorAll('[data-model-family]'))
            b.setAttribute('aria-pressed', String(b.dataset.modelFamily === id));
          choices.innerHTML = group.models.length
            ? group.models
                .map(
                  (model) =>
                    '<button type="button" data-dialog="' +
                    model.key +
                    '"' +
                    (model.id ? '' : ' disabled') +
                    (model.key === current?.key ? ' aria-current="true"' : '') +
                    '>' +
                    '<strong>' +
                    esc(model.label) +
                    '</strong><small>' +
                    esc(model.detail || '渠道待确认') +
                    '</small></button>',
                )
                .join('')
            : '<p>这组模型的公开接口待确认。</p>';
        };
        picker.addEventListener('click', (e) => {
          const tab = e.target.closest('[data-model-family]');
          if (tab) show(tab.dataset.modelFamily);
        });
        show(current?.provider || imageModelGroups[0].id);
      },
    );
    if (!r || api.project() !== p || !p.flow.nodes.includes(n)) return;
    const model = imageModel(r.choice);
    if (!model?.id || current?.key === model.key) return;
    api.checkpoint();
    n.imageModel = model.key;
    if (n.imageOptions) n.imageOptions = imageOptions(n.imageOptions, model);
    api.changed();
  }
  async function viewSheet(p, n, images) {
    if (hasUnconfirmedImages(n.generation)) throw Error('本次结果待核对，请先核对供应商任务记录和用量，请勿重复提交');
    const model = imageModel(n.imageModel);
    if (!model?.id) throw Error('请先选择已接入的生图模型');
    const provider = model.provider === 'gemini' ? 'Nano Banana' : imageProviders[model.provider];
    const g = p.flow,
      prompt = wiredNodes(g, n, 'text')[0]?.text?.trim();
    if (!prompt) throw Error('请连接提示词节点并填写生成要求');
    if (!images.length || images.length > maxImageReferences)
      throw Error('请连接 1 到 ' + maxImageReferences + ' 张参考图');
    if (!api.configured(model.provider)) return api.services();
    const { count, size, ratio } = imageOptions(n.imageOptions, model);
    const sameSource = checkImageInputs(p, n, images);
    const reply = await api.modal(
      '图片生成',
      '<p>' +
        esc(model.label) +
        '（' +
        esc(provider) +
        '）将使用 ' +
        images.length +
        ' 张参考图，生成 ' + count + ' 张图片（' + esc(imageSizeLabels[size]) + ' · ' + ratio +
        '）。每张图片单独调用一次生图服务。</p><p>' +
        esc(prompt) +
        '</p>',
      [
        ['cancel', '取消', 'btn'],
        ['ok', '调用 ' + provider, 'primary'],
      ],
    );
    if (!reply || api.project() !== p || !p.flow.nodes.includes(n) || runId) return;
    if (!sameSource()) throw Error('输入已更改，请重新确认生成');
    if (hasUnconfirmedImages(n.generation)) throw Error('本次结果待核对，请勿重复提交');
    const previousStatus = n.generation;
    const attemptId = crypto.randomUUID(), items = Array.from({ length: count }, (_, index) => ({ id: crypto.randomUUID(), index, state: 'not_submitted' }));
    let completed = 0, activeIndex = -1, dispatched = false;
    runId = n.id;
    const report = (state, label, detail) => {
      n.generation = { state, label, provider: model.label, detail, attemptId, items: items.map(item => ({ ...item })),
        ...(count > 1 && { count: completed + ' / ' + count + ' 完成' }) };
    };
    report('running', '正在生成三视图');
    api.busy(true);
    try {
      await api.changed();
      const refs = [];
      for (const a of images) refs.push((await raster(a, { limit: images.length > 4 ? 1120 : 1440 })).toDataURL('image/png'));
      for (let index = 0; index < count; index++) {
        activeIndex = index; dispatched = false;
        if (!sameSource()) throw Error('输入或节点已更改，请重新打开当前工作流');
        items[index].state = 'submitting';
        report('running', '正在生成第 ' + (index + 1) + ' 张');
        await api.changed();
        if (!sameSource()) throw Error('输入或节点已更改，本张未提交');
        dispatched = true;
        const generated = await api.request({ prompt, images: refs, imageModel: model.key, imageOptions: { size, ratio } });
        const im = await loadImage(generated.src);
        if (!sameSource()) throw Error('输入或节点已更改，请重新打开当前工作流');
        if (!completed) {
          if (previousStatus) n.generation = previousStatus;
          else delete n.generation;
          api.checkpoint();
        }
        const previous = g.edges.filter((e) => e.from === n.id && e.slot === 'source').map((e) => e.to);
        const a = addAsset(p, {
          src: generated.src, w: im.width, h: im.height,
          ext: im.src.startsWith('data:image/jpeg') ? 'JPEG' : im.src.startsWith('data:image/webp') ? 'WEBP' : 'PNG',
          flowSheet: true, flowProducer: n.id,
        }, 'unknown', n.group, '三视图排版图' + (count > 1 ? ' ' + (index + 1) : ''));
        a.parent = images[0].id;
        a.imageModel = generated.model;
        syncFlow(p);
        for (const e of g.edges)
          if (e.slot === 'image' && (e.from === n.id || previous.includes(e.from)) &&
              g.nodes.some((v) => v.id === e.to && v.followProducer === n.id))
            e.from = assetKey(a.id);
        items[index] = { ...items[index], state: 'done', assetId: a.id };
        completed++;
        report(completed === count ? 'done' : 'running', completed === count ? '图片已生成' : '正在生成图片');
        await api.changed();
      }
      api.notice('已生成 ' + completed + ' 张图片');
    } catch (e) {
      if (api.project() === p && p.flow.nodes.includes(n)) {
        const current = items[activeIndex];
        const afterDelivery = dispatched && current?.state === 'done';
        if (current && current.state !== 'done') Object.assign(current, {
          state: dispatched ? (unconfirmedImageFailure(e) ? 'uncertain' : 'failed') : 'not_submitted',
          detail: dispatched ? (e.message || '图片请求结果未确认') : '派发前准备或保存未完成，本张未提交',
        });
        const uncertain = afterDelivery || items.some(item => item.state === 'uncertain');
        const detail = afterDelivery ? '图片已返回，本机保存尚未确认。' + (e.message || '') : e.message;
        report(uncertain ? 'uncertain' : completed || activeIndex < 0 || !dispatched ? 'paused' : 'failed',
          uncertain ? '本次结果待核对' : completed ? '部分图片已生成，其余未完成' : dispatched ? '本次生成未完成' : '本次未提交', detail);
        try { await api.changed(); } catch { api.notice('本机保存未成功，输入和已有图片保留，请先导出工程。'); }
      }
      throw e;
    } finally {
      runId = null;
      api.busy(false);
      api.render();
    }
  }
  async function cropInput(p, n, images) {
    if (images.length === 1) return images[0];
    const existing = p.assets.find(
      (a) =>
        a.flowAssembly &&
        a.group === n.group &&
        a.flowAssembly.length === images.length &&
        a.flowAssembly.every((id, i) => id === images[i].id),
    );
    if (existing) return existing;
    const pictures = await Promise.all(images.map((a) => loadImage(a.src)));
    const h = Math.min(1200, Math.max(...pictures.map((im) => im.height)));
    const widths = pictures.map((im) => Math.max(1, Math.round((im.width * h) / im.height)));
    const scale = Math.min(1, 4200 / widths.reduce((sum, w) => sum + w, 0));
    const canvas = makeCanvas(widths.reduce((sum, w) => sum + w, 0) * scale, h * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let x = 0;
    pictures.forEach((im, i) => {
      ctx.drawImage(im, x, 0, widths[i] * scale, canvas.height);
      x += widths[i] * scale;
    });
    if (p !== api.project() || !p.flow.nodes.includes(n) || images.some((a) => !p.assets.includes(a)))
      throw Error('工程或输入已更改');
    api.checkpoint();
    const from = wiredNodes(p.flow, n, 'image')[0];
    const a = addAsset(
      p,
      {
        src: canvas.toDataURL(),
        w: canvas.width,
        h: canvas.height,
        ext: 'PNG',
        flowAssembly: images.map((im) => im.id),
        flowSheet: true,
        flowProducer: from.id,
      },
      'unknown',
      n.group,
      '三视图裁切底图',
    );
    syncFlow(p);
    return a;
  }
  function checkImageInputs(p, n, images) {
    const sources = images.map((a) => a.src);
    return () => {
      if (api.project() !== p || !p.flow.nodes.includes(n)) return false;
      const current = inputImages(p, n);
      return (
        current.length === images.length && current.every((a, i) => a === images[i] && a.src === sources[i])
      );
    };
  }
  async function applyImageEdit(p, n, images) {
    if (runId) return;
    const layout = sourceLayout(images),
      settings = editSettings(n);
    const plans = editPlans(settings, layout),
      sourceIsCurrent = checkImageInputs(p, n, images);
    const parts = p.parts.filter((part) => part.group === n.group);
    runId = n.id;
    api.busy(true);
    api.render();
    try {
      const prepared = [];
      for (const plan of plans) prepared.push(await renderEdit(plan, parts));
      if (!sourceIsCurrent()) throw Error('输入图片已经变化，请根据当前输入重新生成');
      api.checkpoint();
      const ids = [];
      for (const [i, plan] of plans.entries()) {
        const { src, masks, proposals } = prepared[i],
          from = plan.tiles.map((t) => t.asset);
        const a = addAsset(
          p,
          { src, w: plan.w, h: plan.h, ext: 'PNG', flowProducer: n.id },
          plan.role,
          n.group,
          plan.name,
        );
        if (from.length === 1) {
          a.parent = from[0].id;
          if (from[0].partId) a.partId = from[0].partId;
        }
        if (proposals.length) a.proposals = proposals;
        for (const part of p.parts) if (masks.has(part.id)) part.masks[a.id] = masks.get(part.id);
        ids.push(a.id);
      }
      setEditorOutputs(p, n, ids, settings.tab);
      api.changed();
      api.board().fit('outputs', new Set([n.id, ...ids.map(assetKey)]));
      api.notice('已生成 ' + ids.length + ' 张图片');
    } finally {
      runId = null;
      api.busy(false);
      api.render();
    }
  }
  let guidePending = false;
  async function openGuides(p, n, images) {
    if (guidePending) return;
    const initial = n.imageEdit,
      sourceIsCurrent = checkImageInputs(p, n, images);
    const current = () => sourceIsCurrent() && n.imageEdit === initial;
    guidePending = true;
    try {
      const config = editSettings(n);
      const cut = await editCutGuides(
        { ...api, modal: (...args) => (current() ? api.modal(...args) : null) },
        sourceLayout(images),
        config.cut,
      );
      if (!cut) return;
      if (!current()) throw Error('输入或切图设置已经变化，请重新打开编辑器');
      api.checkpoint();
      config.cut = cut;
      n.imageEdit = config;
      api.changed();
    } finally {
      guidePending = false;
    }
  }
  async function act(cmd, n, slot) {
    const p = api.project(),
      g = syncFlow(p);
    if (cmd === 'add') {
      const r = await api.modal(
        '添加节点',
        list([
          openButton('import', '导入图片', 'image'),
          ...editableTypes.map((k) => openButton(k, nodeTypes[k].title, nodeTypes[k].icon)),
        ]),
      );
      if (!r || api.project() !== p) return;
      if (r.choice === 'import') return api.import();
      if (!editableTypes.includes(r.choice)) return;
      api.checkpoint();
      const group = p.group || g.groups.at(-1) || crypto.randomUUID();
      p.group = group;
      if (!g.groups.includes(group)) g.groups.push(group);
      api.board().addFlowNode(r.choice, group);
      api.changed();
      return;
    }
    if (!n || !g.nodes.includes(n)) return;
    if (cmd === 'outputs')
      return api
        .board()
        .fit(
          'outputs',
          new Set(
            n.type === 'edit'
              ? imageOutputs(p, n).map((a) => assetKey(a.id))
              : g.edges.filter((e) => e.from === n.id && e.slot === 'source').map((e) => e.to),
          ),
        );
    if (cmd === 'generation-detail') {
      const status = nodeGeneration(n, latestModelJobs(p.jobs, n.id));
      if (status?.detail)
        return api.modal('生成详情', '<div class="flow-error-detail">' + esc(status.detail) + '</div>');
      return;
    }
    if (cmd === 'image-model' && n.type === 'generate' && runId !== n.id) return selectImageModel(p, n);
    if (cmd === 'inputs') return inputs(p, n, slot);
    if (cmd === 'settings') return settings(p, n);
    if (cmd === 'node-menu') {
      const entries = [openButton('remove', '移除节点', 'trash')];
      if (n.type === 'edit') entries.unshift(openButton('focus', '放大编辑节点', 'resize'));
      const r = await api.modal(nodeTitle(p, n), list(entries));
      if (!r || api.project() !== p || !g.nodes.includes(n)) return;
      if (r.choice === 'focus') return api.board().fit('outputs', new Set([n.id]));
      if (r.choice !== 'remove') return;
      cmd = 'remove';
    }
    if (cmd === 'remove') {
      if (!editableTypes.includes(n.type)) return;
      if (api.isBusy()) throw Error('请等待当前操作完成');
      api.checkpoint();
      removeNode(g, n.id);
      api.nodeRemoved(n);
      api.changed();
      api.notice('已删除节点，可撤销');
      return;
    }
    if (cmd === 'show-mesh') return api.showModel(n.ref);
    if (cmd === 'show-assembly' && n.type === 'assemble')
      return api.showModel(p.models.findLast((m) => m.flowProducer === n.id)?.id);
    if (api.isBusy()) throw Error('请等待当前操作完成');
    if (cmd === 'assemble' && n.type === 'assemble') return api.assemble(n);
    const images = inputImages(p, n);
    if (!images.length) throw Error('此节点还没有可用图片，请连接图片或先运行上游节点');
    if (cmd === 'generate') return viewSheet(p, n, images);
    if (cmd === 'model') {
      try {
        return await api.model(n, images);
      } catch (e) {
        if (api.project() === p && p.flow.nodes.includes(n)) {
          n.generation = { state: 'failed', label: '无法提交建模', detail: e.message, time: Date.now() };
          api.changed();
        }
        throw e;
      }
    }
    if (cmd === 'edit-apply') return applyImageEdit(p, n, images);
    if (cmd === 'edit-guides') return openGuides(p, n, images);
    if (cmd === 'edit') return api.crop(n, await cropInput(p, n, images));
    if (cmd === 'split') {
      let selected = images[0];
      if (images.length > 1) {
        const r = await api.modal(
          '选择拆件视图',
          list(images.map((a, i) => openButton('view-' + i, a.name, 'image', roles[a.role]))),
        );
        if (!r || api.project() !== p) return;
        selected = images[Number(r.choice.slice(5))];
      }
      if (selected) api.split(n, selected);
    }
  }
  return { act, running: (id) => runId === id };
}
