import { current, family, partsOf } from './project.mjs';
import { matchDirection } from './cross-view.mjs';
import { asBlob, raster } from './image-tools.mjs';
import { esc } from './icons.mjs';
import { options } from './panels.mjs';
import { uploadImageAssets } from './sd2-bridge.mjs?v=3';

const endpoint = '/api/tools/formlab/member-3d';
const views = ['front', 'left', 'right', 'back'];
const statuses = {
  submitting: '提交结果待确认', queued: '等待执行端领取', running: '执行端已领取', generating: '演练执行中',
  succeeded: '演练完成', failed: '演练失败', canceled: '已取消', review_required: '费用及原号待核对',
  rejected: '提交未受理',
};
const knownRejections = new Set(['QUOTE_EXPIRED', 'PRICING_CHANGED', 'ASSET_CHANGED', 'ASSET_UNAVAILABLE', 'DAILY_LIMIT',
  'DRY_RUN_REQUIRED', 'INVALID_KEY', 'KEY_ACCOUNT_MISMATCH', 'ACCOUNT_CHANGED', 'RATE_LIMIT', 'QUOTE_USED',
  'SCOPE_DENIED', 'CUSTOMER_BLOCKED', 'INSUFFICIENT_CREDITS']);
const field = (label, element) => '<label class="field"><span>' + label + '</span>' + element + '</label>';
const select = (name, items) => '<select name="' + name + '">' + options(items, items[0][0]) + '</select>';
const submit = (label) => [['cancel', '取消', 'btn'], ['ok', label, 'primary']];
let connection;

async function request(account, key, operation, input = {}, original) {
  const headers = { 'Content-Type': 'application/json', 'x-app-session-user': account, Authorization: 'Bearer ' + key };
  if (original) headers['Idempotency-Key'] = original;
  const response = await fetch(endpoint, {
    method: 'POST', headers, cache: 'no-store', signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ ...input, operation }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error && !Object.hasOwn(data, 'taskId')) {
    throw Object.assign(Error(data?.error?.message || data?.error || '站内 3D 请求暂未确认，请保留原号。'), { code: data?.error?.code });
  }
  return data;
}

function recordStore(account, projectId) {
  const prefix = 'formlab-member-3d/' + account + '/' + projectId + '/';
  return {
    all: () => Object.keys(localStorage).filter(key => key.startsWith(prefix))
      .map(key => JSON.parse(localStorage.getItem(key))).filter(Boolean).sort((a, b) => b.time - a.time),
    save: row => localStorage.setItem(prefix + row.requestId, JSON.stringify(row)),
  };
}

export function planMemberInputs(project, inputMode, scope) {
  const active = current(project);
  const selectedParts = scope === 'parts' ? partsOf(project).filter(part => part.include !== false) : [null];
  if (!selectedParts.length) throw Error('请先勾选参与建模的部件。');
  return selectedParts.map(part => {
    const sources = family(project).filter(asset => !asset.flowSheet &&
      (part ? asset.partId === part.id || !asset.partId && part.masks[asset.id] : !asset.partId));
    const name = part?.name || active?.name || project.title;
    const roleOf = asset => part?.viewMatch?.views[asset.id] ? matchDirection(asset) : asset.role;
    let inputs;
    if (inputMode === 'views') {
      inputs = views.map(role => sources.findLast(a => roleOf(a) === role && a.partId) || sources.findLast(a => roleOf(a) === role));
      if (inputs.some(asset => !asset)) throw Error(name + '需要前、左、右、后四图。请补齐视角，或改用单图。');
    } else {
      const chosen = sources.find(asset => asset.partId && asset.parent === active?.id) ||
        sources.find(asset => asset.id === active?.id) || sources.find(asset => asset.role === 'front') || sources[0];
      if (!chosen) throw Error(name + '缺少可用图片。请先从素材库添加图片。');
      inputs = [chosen];
    }
    const refs = inputs.map(asset => ({ asset, mask: part?.masks[asset.id] || null }));
    const signature = JSON.stringify([part?.id ?? null, inputs.map(asset => asset.id)]);
    return { name, partId: part?.id ?? null, refs, signature };
  });
}

function libraryId(project, ref) {
  let asset = ref.asset;
  const visited = new Set();
  while (asset && !visited.has(asset.id)) {
    if (Object.hasOwn(asset, 'sd2AssetId')) {
      if (!asset.sd2AssetId) throw Error(asset.name + '没有可用于建模的素材编号，请选择本人素材。');
      return asset.sd2AssetId;
    }
    visited.add(asset.id);
    asset = project.assets.find(source => source.id === asset.parent);
  }
  return null;
}

async function quoteInputs(project, plan, account, key, config) {
  const chosenIds = [];
  for (const { asset, mask } of plan.refs) {
    if (asset.sd2AssetId && !mask) {
      chosenIds.push(asset.sd2AssetId);
      continue;
    }
    let file;
    if (mask) {
      const canvas = await raster(asset, { mask, trim: true, limit: Math.max(asset.w, asset.h) });
      file = new File([await asBlob(canvas)], asset.name + '.png', { type: 'image/png' });
    } else {
      const response = await fetch(asset.src);
      if (!response.ok) throw Error(asset.name + '原图暂时不可读取。');
      const blob = await response.blob();
      file = new File([blob], asset.name + '.' + blob.type.split('/')[1], { type: blob.type });
    }
    const [uploaded] = await uploadImageAssets([file]);
    if (!uploaded?.assetId) throw Error('素材上传尚未确认，请先在素材库查原上传。');
    chosenIds.push(uploaded.assetId);
  }
  const source = chosenIds.length === 1 ? { image_asset_id: chosenIds[0] } :
    { view_asset_ids: Object.fromEntries(views.map((role, i) => [role, chosenIds[i]])) };
  return request(account, key, 'quote', { tool: 'tripo_image_to_3d', args: config, ...source });
}

function taskDetails(row) {
  const value = esc(statuses[row.status] || '站内任务待核对');
  const credits = typeof row.reservedPoints === 'number'
    ? '<p>预留 ' + row.reservedPoints + ' 点' +
      (row.chargedPoints != null ? ' · 实扣 ' + row.chargedPoints + ' 点' : '') +
      (row.refundedPoints != null ? ' · 退回 ' + row.refundedPoints + ' 点' : '') + '</p>'
    : '';
  return '<p><strong>' + esc(row.name) + '</strong> · ' + value + '</p><p>原请求号 ' +
    esc(row.requestId) + '</p>' + credits + (row.error ? '<p role="status">' + esc(row.error) + '</p>' : '');
}

async function showOriginal(api, records, row, account, key) {
  try {
    const task = await request(account, key, 'request', { id: row.requestId });
    const { id, status, reservedPoints, chargedPoints, refundedPoints } = task;
    row = { ...row, id, status, reservedPoints, chargedPoints, refundedPoints, error: task.error?.message };
    records.save(row);
  } catch (error) {
    // An empty lookup cannot prove that an earlier POST was rejected.
    row = { ...row, error: error.code === 'TASK_NOT_FOUND' && row.status === 'submitting'
      ? '尚未查到受理回执，保留原请求号。' : error.message };
  }
  const choices = [['cancel', '关闭', 'btn']];
  if (row.status === 'queued' && row.id) choices.push(['ok', '取消未领取任务', 'outline']);
  const action = await api.modal('站内 3D 演练记录', taskDetails(row), choices);
  if (!action) return;
  const canceled = await request(account, key, 'cancel', { id: row.id });
  const next = { ...row, status: canceled.status, chargedPoints: canceled.chargedPoints, refundedPoints: canceled.refundedPoints, error: '' };
  records.save(next);
  await api.modal('站内 3D 演练记录', taskDetails(next));
}

export async function openMember3D(api) {
  const project = api.project();
  const identity = await fetch(endpoint, { cache: 'no-store' });
  if (!identity.ok) throw Error('请在已登录的站内 FormLab 打开演练。');
  const { account } = await identity.json();
  if (connection?.account !== account) connection = null;
  const records = recordStore(account, project.id);
  const history = records.all();
  const pickHistory = history.length ? field('原任务', select('original', history.map(row => [
    row.requestId, row.name + ' · ' + (statuses[row.status] || '待核对') + ' · ' + row.requestId.slice(-8),
  ]))) : '';
  const reply = await api.modal('站内 3D 演练',
    '<p>演练会预留站内积分，结束自动退回。演练不生成 GLB。</p>' +
    field('本人站内 API Key', '<input name="key" type="password" autocomplete="off" placeholder="' +
      (connection ? '本页已连接，换 Key 时填写' : '填写已获批的本人 Key') + '">') + pickHistory,
    [['cancel', '关闭', 'btn'], ...(history.length ? [['original', '查询原任务', 'outline']] : []), ['ok', '准备演练', 'primary']]);
  if (!reply || project !== api.project()) return;
  const key = reply.key.trim() || connection?.key;
  if (!key) throw Error('请先在站内个人中心开通 3D API，填写本人的 Key。');
  const catalog = await request(account, key, 'catalog');
  connection = { account, key };
  if (reply.choice === 'original') return showOriginal(api, records, history.find(row => row.requestId === reply.original), account, key);
  if (!catalog.runner.online) throw Error('3D 执行端离线，请稍后再演练。');

  const config = await api.modal('准备站内 3D 演练',
    field('图片输入', select('input', [['single', '单图'], ['views', '前、左、右、后四图']])) +
    field('建模对象', select('scope', [['whole', '整体模型'], ['parts', '已勾选部件']])) +
    field('建模模式', select('type', catalog.model_type.map(type => [type, type === 'hd' ? '高精度' : '智能网格']))),
    submit('查看站内报价'));
  if (!config || project !== api.project()) return;
  const plans = planMemberInputs(project, config.input, config.scope);
  const unresolved = history.filter(row => row.status === 'submitting' || row.status === 'review_required' ||
    ['queued', 'running', 'generating'].includes(row.status));
  if (plans.some(plan => unresolved.some(row => row.signature === plan.signature))) {
    throw Error('这些图片有未结算的原任务。请先查询原号。');
  }
  const ids = [...new Set(plans.flatMap(plan => plan.refs.map(ref => libraryId(project, ref))).filter(Boolean))];
  if (ids.length) await request(account, key, 'assets', { ids });
  for (const plan of plans) {
    plan.quote = await quoteInputs(project, plan, account, key, { model_type: config.type });
    if (project !== api.project()) return;
  }
  const total = Math.round(plans.reduce((sum, plan) => sum + plan.quote.frozenPoints, 0) * 10) / 10;
  const confirmed = await api.modal('确认演练预留',
    '<p>' + plans.length + ' 个任务 · 合计预留 ' + total + ' 点，演练结束自动退回。</p><ul>' +
    plans.map(plan => '<li>' + esc(plan.name) + ' · ' + plan.quote.frozenPoints + ' 点</li>').join('') + '</ul>',
    submit('提交演练'));
  if (!confirmed || project !== api.project()) return;
  let accepted = 0;
  for (const [index, plan] of plans.entries()) {
    const row = { name: plan.name, signature: plan.signature, partId: plan.partId, time: Date.now(),
      requestId: crypto.randomUUID(), quoteId: plan.quote.quoteId, status: 'submitting' };
    records.save(row);
    try {
      const task = await request(account, key, 'create', { quoteId: row.quoteId }, row.requestId);
      accepted++;
      records.save({ ...row, id: task.id, status: task.status, reservedPoints: task.reservedPoints });
    } catch (error) {
      const rejected = knownRejections.has(error.code);
      records.save({ ...row, status: rejected ? 'rejected' : 'submitting', error: error.message });
      const remainder = plans.length - index - 1;
      throw Error('已受理 ' + accepted + ' 项。' + plan.name + (rejected ? '未受理。' : '提交待确认，保留原号。') +
        (remainder ? '剩余 ' + remainder + ' 项未发送。' : '') + ' ' + error.message);
    }
  }
  api.notice('已受理 ' + accepted + ' 个演练任务，可在站内 3D 演练查询原任务。');
}
