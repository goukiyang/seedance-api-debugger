import { current, family, partsOf } from './project.mjs';
import { matchDirection } from './cross-view.mjs';
import { asBlob, raster } from './image-tools.mjs';
import { esc } from './icons.mjs';
import { options } from './panels.mjs';
import { uploadImageAssets } from './sd2-bridge.mjs?v=3';
import { logCatalogReceipt } from './catalog-receipt.mjs';
import { downloadGlb } from './glb-download.mjs';

const endpoint = '/api/tools/formlab/member-3d';
const views = ['front', 'left', 'right', 'back'];
const statuses = {
  ready: '尚未提交', submitting: '提交结果待确认', queued: '等待执行端领取', running: '执行端已领取', generating: '生成中',
  succeeded: '已完成', failed: '失败', canceled: '已取消', review_required: '原单待核对',
  rejected: '提交未受理',
};
const knownRejections = new Set(['MODEL3D_RUNNER_UNAVAILABLE', 'QUOTE_EXPIRED', 'PRICING_CHANGED', 'ASSET_CHANGED', 'ASSET_UNAVAILABLE', 'DAILY_LIMIT',
  'DRY_RUN_REQUIRED', 'INVALID_KEY', 'KEY_ACCOUNT_MISMATCH', 'ACCOUNT_CHANGED', 'RATE_LIMIT', 'QUOTE_USED',
  'SCOPE_DENIED', 'CUSTOMER_BLOCKED', 'INSUFFICIENT_CREDITS']);
const field = (label, element) => '<label class="field"><span>' + label + '</span>' + element + '</label>';
const select = (name, items) => '<select name="' + name + '">' + options(items, items[0][0]) + '</select>';
const submit = (label) => [['cancel', '取消', 'btn'], ['ok', label, 'primary']];
let connection;
const activeBatches = new Set();
const pending = new Set(['submitting', 'queued', 'running', 'generating']);
const retryable = new Set(['ready', 'rejected', 'failed', 'canceled']);

async function memberFetch(account, key, operation, input, { original, range }) {
  const headers = { 'Content-Type': 'application/json', 'x-app-session-user': account, Authorization: 'Bearer ' + key };
  if (range) headers.Range = range;
  if (original) headers['Idempotency-Key'] = original;
  return fetch(endpoint, {
    method: 'POST', headers, cache: 'no-store',
    signal: AbortSignal.timeout(operation === 'download' ? 180_000 : 15_000),
    body: JSON.stringify({ ...input, operation }),
  });
}

async function request(account, key, operation, input = {}, original) {
  const response = await memberFetch(account, key, operation, input, { original }).catch(error => {
    if (operation === 'catalog') logCatalogReceipt(null, null);
    throw error;
  });
  const data = await response.json().catch(() => null);
  if (operation === 'catalog') logCatalogReceipt(response, data);
  if (!response.ok || !data || data.error && !Object.hasOwn(data, 'taskId')) {
    throw Object.assign(Error(data?.error?.message || data?.error || '站内 3D 请求暂未确认，请保留原号。'), { code: data?.error?.code });
  }
  return data;
}

export async function memberAssemblyVersion(project, group, partIds) {
  const assets = project.assets.filter(asset => asset.group === group && !asset.partId && !asset.flowSheet && !asset.generatedPiece);
  const parts = project.parts.filter(part => partIds.includes(part.id));
  const inputs = [
    assets.map(({ id, src, role, w, h }) => [id, src, role, w, h]),
    parts.map(({ id, masks, viewMatch }) => [id, masks, viewMatch]),
  ];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(inputs)));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

function recordStore(account, projectId) {
  const prefix = 'formlab-member-3d/' + account + '/' + projectId + '/';
  const paidPrefix = 'formlab-member-3d-paid/' + account + '/' + projectId + '/';
  const all = () => Object.keys(localStorage).filter(key => key.startsWith(prefix) || key.startsWith(paidPrefix))
    .map(key => JSON.parse(localStorage.getItem(key))).filter(Boolean).sort((a, b) => b.time - a.time);
  return {
    all,
    batch: (id) => {
      const rows = all().filter(row => row.batchId === id);
      const replaced = new Set(rows.map(row => row.previousRequestId));
      return rows.filter(row => !replaced.has(row.requestId));
    },
    save: row => localStorage.setItem((row.dryRun === false ? paidPrefix : prefix) + row.requestId, JSON.stringify(row)),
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

async function quoteInputs(plan, account, key, config, dryRun) {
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
  const quote = await request(account, key, 'quote', { tool: 'tripo_image_to_3d', args: config, dryRun, ...source });
  if (quote.dryRun !== dryRun) throw Error('报价的运行方式已变化，请刷新工作台后再试。');
  return quote;
}

function taskDetails(row) {
  const value = esc(row.status === 'review_required'
    ? (row.delivery === 'held' ? '模型已保存，费用待核对' : row.hasProviderTask ? '已取得上游原号，待核对' : '原单待核对')
    : statuses[row.status] || '站内任务待核对');
  const credits = typeof row.reservedPoints === 'number'
    ? '<p>预留 ' + row.reservedPoints + ' 点' +
      (row.chargedPoints != null ? ' · 实扣 ' + row.chargedPoints + ' 点' : '') +
      (row.refundedPoints != null ? ' · 退回 ' + row.refundedPoints + ' 点' : '') + '</p>'
    : '';
  return '<p><strong>' + esc(row.name) + '</strong> · ' + (row.dryRun !== false ? '演练 · ' : '') + value + '</p><p>原请求号 ' +
    esc(row.requestId) + '</p>' + credits + (row.error ? '<p role="status">' + esc(row.error) + '</p>' : '');
}

async function refreshTask(records, row, account, key) {
  if (row.status === 'ready' || row.status === 'rejected') return row;
  const task = await request(account, key, 'request', { id: row.requestId });
  const { id, status, reservedPoints, chargedPoints, refundedPoints } = task;
  const next = { ...row, id, status, reservedPoints, chargedPoints, refundedPoints, hasProviderTask: task.hasProviderTask, delivery: task.delivery, error: task.error?.message };
  records.save(next);
  return next;
}

function watchBatch(api, project, records, batchId, account, key) {
  if (!batchId || activeBatches.has(batchId)) return;
  activeBatches.add(batchId);
  const currentAccount = () => connection?.account === account && connection.key === key;
  const run = async () => {
    const deadline = Date.now() + 10 * 60_000;
    while (project === api.project() && currentAccount() && Date.now() < deadline) {
      const rows = records.batch(batchId);
      for (const row of rows.filter(item => pending.has(item.status))) {
        try {
          await refreshTask(records, row, account, key);
        } catch (error) {
          if (error.code === 'TASK_NOT_FOUND' && row.status === 'submitting') continue;
          throw error;
        }
      }
      const updated = records.batch(batchId);
      const ready = updated.filter(row => row.status === 'succeeded');
      if (project !== api.project() || !currentAccount()) return;
      if (ready.length && !await api.collectMemberResults(project, ready, updated, row =>
        downloadGlb(range => memberFetch(account, key, 'download', { id: row.requestId }, { range })))) {
        await new Promise(resolve => setTimeout(resolve, 6000));
        continue;
      }
      if (!updated.some(row => pending.has(row.status))) return;
      await new Promise(resolve => setTimeout(resolve, Math.max(6000, updated.length * 1000)));
    }
  };
  void run().catch(error => {
    if (project === api.project()) api.notice('站内 3D：' + error.message + '。可查询原任务后继续取件。');
  }).finally(() => activeBatches.delete(batchId));
}

async function showOriginal(api, records, row, account, key) {
  const project = api.project();
  try {
    row = await refreshTask(records, row, account, key);
  } catch (error) {
    // An empty lookup cannot prove that an earlier POST was rejected.
    row = { ...row, error: error.code === 'TASK_NOT_FOUND' && row.status === 'submitting'
      ? '尚未查到受理回执，保留原请求号。' : error.message };
  }
  const choices = [['cancel', '关闭', 'btn']];
  if (row.status === 'queued' && row.id) choices.push(['ok', '取消未领取任务', 'outline']);
  const batch = row.batchId ? records.batch(row.batchId) : [];
  if (batch.some(item => retryable.has(item.status))) choices.push(['retry', '继续未完成项', 'outline']);
  if (row.dryRun === false) watchBatch(api, project, records, row.batchId, account, key);
  const action = await api.modal('站内 3D 任务记录', taskDetails(row), choices);
  if (!action || project !== api.project()) return;
  if (action.choice === 'retry') return retryBatch(api, project, records, row, account, key);
  const canceled = await request(account, key, 'cancel', { id: row.id });
  const next = { ...row, status: canceled.status, chargedPoints: canceled.chargedPoints, refundedPoints: canceled.refundedPoints, error: '' };
  records.save(next);
  await api.modal('站内 3D 任务记录', taskDetails(next));
}

async function confirmQuotes(api, plans, dryRun, account, key) {
  const project = api.project();
  const group = project.group;
  const reports = [];
  for (const plan of plans) {
    const { quoteId } = plan.quote;
    const deadline = Date.now() + 125000;
    let report;
    do {
      if (project !== api.project() || project.group !== group) return;
      if (Date.now() >= deadline) throw Error('预检超时，未创建任务或预留积分。');
      api.notice('正在搬砖检查 ' + (reports.length + 1) + '/' + plans.length + ' · ' + plan.name + '，不会生成或扣费。');
      report = await request(account, key, 'preflight', { quoteId, preflightId: report?.preflightId });
      if (report.status === 'pending') await new Promise(resolve => setTimeout(resolve, 2000));
    } while (report.status === 'pending');
    if (project !== api.project() || project.group !== group) return;
    const table = '<h3>' + esc(plan.name) + '</h3><table><tbody>' + report.rows.map(row =>
      '<tr><th scope="row">' + esc(row.label) + '</th><td>' +
      (row.status === 'pass' ? '✓ ' : row.status === 'fail' ? '未通过 · ' : '待核实 · ') + esc(row.value) +
      '</td></tr>').join('') + '</tbody></table>';
    reports.push(table);
    if (report.status !== 'passed') {
      await api.modal('3D 预检未通过', '<p role="status">' + esc(report.message) +
        '。本批未建单，未预留积分。</p>' + reports.join(''));
      return;
    }
  }
  if (plans.some(plan => Date.parse(plan.quote.expiresAt) <= Date.now())) throw Error('报价过期，请重新预检。');
  const total = Math.round(plans.reduce((sum, plan) => sum + plan.quote.frozenPoints, 0) * 10) / 10;
  const detail = dryRun ? '演练结束自动退回，演练不生成 GLB。' : '按实际扣款凭证结算，成品保存到私有作品库。';
  return api.modal(dryRun ? '确认演练预留' : '确认正式生成',
    '<p>' + plans.length + ' 个任务 · 合计预留 ' + total + ' 点。' + detail + '</p><ul>' +
    plans.map(plan => '<li>' + esc(plan.name) + ' · 预留 ' + plan.quote.frozenPoints +
      (dryRun ? '' : ' 点 · 预计 ' + plan.quote.points) + ' 点</li>').join('') + '</ul>' + reports.join(''),
    submit(dryRun ? '提交演练' : '提交正式生成'));
}

async function submitRows(api, project, records, rows, account, key) {
  if (!rows.length) return;
  const { batchId, group, dryRun } = rows[0];
  for (const row of rows) records.save(row);
  let accepted = 0;
  try {
    for (const [index, row] of rows.entries()) {
      if (project !== api.project() || project.group !== group) break;
      row.status = 'submitting';
      records.save(row);
      try {
        const task = await request(account, key, 'create', { quoteId: row.quoteId }, row.requestId);
        accepted++;
        records.save({ ...row, id: task.id, status: task.status, reservedPoints: task.reservedPoints,
          hasProviderTask: task.hasProviderTask, delivery: task.delivery, error: task.error?.message });
      } catch (error) {
        const rejected = knownRejections.has(error.code);
        records.save({ ...row, status: rejected ? 'rejected' : 'submitting', error: error.message });
        const remainder = rows.length - index - 1;
        throw Error('已受理 ' + accepted + ' 项。' + row.name + (rejected ? '未受理。' : '提交待确认，保留原号。') +
          (remainder ? '剩余 ' + remainder + ' 项未发送。' : '') + ' ' + error.message);
      }
    }
    api.notice('已受理 ' + accepted + ' 项，可在站内 3D 查询原任务。');
  } finally {
    if (!dryRun) watchBatch(api, project, records, batchId, account, key);
  }
}

async function retryBatch(api, project, records, original, account, key) {
  const { batchId, group, dryRun, assemblyVersion, config } = original;
  const batch = records.batch(batchId);
  const sources = planMemberInputs(project, config.input, config.scope);
  const partIds = batch.map(row => row.partId).filter(Boolean);
  const unchanged = async () => project === api.project() && project.group === group &&
    (!assemblyVersion || assemblyVersion === await memberAssemblyVersion(project, group, partIds));
  if (!await unchanged()) throw Error('请回到原素材组。原画和部件选区需与原批次一致。');
  const plans = batch.filter(row => retryable.has(row.status)).map(row => {
    const plan = sources.find(item => item.signature === row.signature);
    if (!plan) throw Error(row.name + '的建模输入已变化，请重新开始。');
    return { ...plan, row };
  });
  if (!plans.length) return;
  const ids = [...new Set(plans.flatMap(plan => plan.refs.map(ref => libraryId(project, ref))).filter(Boolean))];
  if (ids.length) await request(account, key, 'assets', { ids });
  for (const plan of plans) {
    plan.quote = await quoteInputs(plan, account, key, { model_type: config.type }, dryRun);
    if (project !== api.project() || project.group !== group) return;
  }
  if (!await confirmQuotes(api, plans, dryRun, account, key) || !await unchanged()) return;
  const current = records.batch(batchId);
  if (plans.some(({ row }) => !current.some(item => item.requestId === row.requestId && retryable.has(item.status)))) {
    throw Error('本批状态已变化，请查询原任务。');
  }
  const rows = plans.map(({ row, quote }) => ({
    name: row.name, signature: row.signature, partId: row.partId, time: Date.now(),
    batchId, group, dryRun, assemblyVersion, config, batchSize: row.batchSize,
    requestId: crypto.randomUUID(), previousRequestId: row.requestId, quoteId: quote.quoteId, status: 'ready',
  }));
  await submitRows(api, project, records, rows, account, key);
}

export async function openMember3D(api) {
  const project = api.project();
  const identity = await fetch(endpoint, { cache: 'no-store' });
  if (!identity.ok) throw Error('请登录 sd2 后打开 FormLab。');
  const { account } = await identity.json();
  if (connection?.account !== account) connection = null;
  const records = recordStore(account, project.id);
  const history = records.all();
  const pickHistory = history.length ? field('原任务', select('original', history.map(row => [
    row.requestId, row.name + ' · ' + (statuses[row.status] || '待核对') + ' · ' + row.requestId.slice(-8),
  ]))) : '';
  const reply = await api.modal('站内 3D',
    field('本人站内 API Key', '<input name="key" type="password" autocomplete="off" placeholder="' +
      (connection ? '本页已连接，换 Key 时填写' : '填写已获批的本人 Key') + '">') + pickHistory,
    [['cancel', '关闭', 'btn'], ...(history.length ? [['original', '查询原任务', 'outline']] : []), ['ok', '准备任务', 'primary']]);
  if (!reply || project !== api.project()) return;
  const key = reply.key.trim() || connection?.key;
  if (!key) throw Error('请先在站内个人中心开通 3D API，填写本人的 Key。');
  const catalog = await request(account, key, 'catalog');
  connection = { account, key };
  if (reply.choice === 'original') return showOriginal(api, records, history.find(row => row.requestId === reply.original), account, key);
  if (!catalog.runner.online || !catalog.runner.ready) {
    const reason = !catalog.runner.online ? '离线' : ({
      login: '等待登录恢复', identity: '账号或团队未核实', busy: '正在处理其他任务', checking: '正在自检',
      paused: '暂停接单', network: '网络异常', browser: '网页暂不可用',
    })[catalog.runner.reason] || '未就绪';
    await api.modal('3D 预检未通过', '<table><tbody><tr><th>搬砖接单机</th><td>' + reason +
      '</td></tr><tr><th>输入与报价</th><td>未检查</td></tr></tbody></table><p>本次未上传、未建单、未预留积分。请稍后再试。</p>');
    return;
  }

  const config = await api.modal('准备站内 3D',
    field('运行方式', select('mode', [['dry', '演练 · 预留积分后退回'], ...(catalog.paidGeneration ? [['paid', '正式生成 · 按实际结果扣费']] : [])])) +
    field('图片输入', select('input', [['single', '单图'], ['views', '前、左、右、后四图']])) +
    field('建模对象', select('scope', [['whole', '整体模型'], ['parts', '已勾选部件']])) +
    field('建模模式', select('type', catalog.model_type.map(type => [type, type === 'hd' ? '高精度' : '智能网格']))),
    submit('查看站内报价'));
  if (!config || project !== api.project()) return;
  const dryRun = config.mode !== 'paid';
  const group = project.group;
  const plans = planMemberInputs(project, config.input, config.scope);
  const partIds = plans.map(plan => plan.partId).filter(Boolean);
  if (!dryRun && partIds.length >= 2) {
    const references = family(project).filter(asset => !asset.partId && !asset.flowSheet && !asset.generatedPiece &&
      ['front', 'left', 'right', 'side', 'back'].includes(matchDirection(asset)));
    const missing = partsOf(project).find(part => partIds.includes(part.id) &&
      !references.some(asset => part.masks[asset.id]));
    if (missing) throw Error(missing.name + '缺少已确认的正、侧或背视图选区，请先补齐再生成。');
  }
  const assemblyVersion = !dryRun && partIds.length >= 2 ? await memberAssemblyVersion(project, group, partIds) : null;
  const unresolved = records.all().filter(row => pending.has(row.status) || row.status === 'review_required');
  if (plans.some(plan => unresolved.some(row => row.signature === plan.signature))) {
    throw Error('这些图片有未结算的原任务。请先查询原号。');
  }
  const ids = [...new Set(plans.flatMap(plan => plan.refs.map(ref => libraryId(project, ref))).filter(Boolean))];
  if (ids.length) await request(account, key, 'assets', { ids });
  for (const plan of plans) {
    plan.quote = await quoteInputs(plan, account, key, { model_type: config.type }, dryRun);
    if (project !== api.project() || project.group !== group) return;
  }
  const confirmed = await confirmQuotes(api, plans, dryRun, account, key);
  if (!confirmed || project !== api.project() || project.group !== group) return;
  if (assemblyVersion && assemblyVersion !== await memberAssemblyVersion(project, group, partIds)) {
    throw Error('原画或部件选区已改动，请重新报价。');
  }
  const batchId = crypto.randomUUID();
  const rows = plans.map(plan => ({ name: plan.name, signature: plan.signature, partId: plan.partId, time: Date.now(),
    requestId: crypto.randomUUID(), quoteId: plan.quote.quoteId, status: 'ready',
    group, dryRun, batchId, batchSize: plans.length, assemblyVersion, config }));
  await submitRows(api, project, records, rows, account, key);
}
