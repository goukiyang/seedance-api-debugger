import { names } from './routing.mjs';
import { esc } from './icons.mjs';

const captions = {
  queued: '排队中',
  submitting: '提交中',
  running: '生成中',
  done: '已完成',
  failed: '生成失败',
  paused: '已暂停',
  uncertain: '提交结果待确认',
};
const imageItemCaptions = { not_submitted: '未提交', submitting: '提交中', running: '处理中', done: '已生成', failed: '生成未成功', uncertain: '结果待核对' };
const rejectedImageStatuses = new Set([400, 401, 402, 403, 404, 405, 409, 413, 415, 422, 429, 451]);
export function unconfirmedImageFailure(error) {
  return !rejectedImageStatuses.has(Number(error?.status));
}
export function hasUnconfirmedImages(status) {
  if (status?.transport === 'site') return !status.finished && status.phase !== 'preparing';
  return status?.state === 'uncertain' || status?.items?.some?.(item => ['submitting', 'uncertain'].includes(item.state));
}
export function restoreImageGeneration(status) {
  if (!status) return status;
  if (status.transport === 'site' && !status.finished) return { ...status,
    state: status.submitAttempted ? 'uncertain' : 'paused',
    label: status.submitAttempted ? '本站原任务待核对，勿重复提交' : '尚未提交，原报价与输入保留' };
  if (Array.isArray(status.items)) {
    const items = status.items.map(item => ['submitting', 'running'].includes(item.state)
      ? { ...item, state: 'uncertain', detail: item.detail || '页面曾中断，结果待核对，请勿重复提交' } : { ...item });
    if (items.some(item => item.state === 'uncertain')) return { ...status, items, state: 'uncertain', label: '本次结果待核对' };
    if (status.state === 'running') return { ...status, items, state: 'paused', label: items.some(item => item.state === 'done') ? '已有图片保留，其余未提交' : '本次尚未提交' };
    return { ...status, items };
  }
  const interrupted = status.state === 'running' || status.state === 'uncertain' ||
    (status.state === 'failed' && /[（(](?:408|500|502|503|504|524)[）)]|超时|结果待核对|结果待确认|fetch failed|network/i.test(status.detail || ''));
  return interrupted ? { ...status, state: 'uncertain', label: '本次结果待核对',
    detail: status.detail?.includes('请先核对供应商任务记录和用量，请勿重复提交') ? status.detail : (status.detail ? status.detail + '\n' : '') + '请先核对供应商任务记录和用量，请勿重复提交' } : status;
}
export function latestModelJobs(jobs, id) {
  const list = jobs.filter((j) => j.flowProducer === id && j.kind === 'model');
  const last = list.at(-1);
  return last?.batch ? list.filter((j) => j.batch === last.batch) : last ? [last] : [];
}
export function splitGeneration(log) {
  const pieces = log.kind === 'part-images';
  const completed = pieces ? log.pieceIds.length : log.completed;
  const total = pieces ? completed + log.pendingIds.length : log.total;
  return {
    state: log.running ? 'running' : log.error ? (pieces ? 'paused' : 'failed') : 'done',
    label: log.text,
    detail: log.error,
    provider: pieces ? 'Nano Banana' : log.provider,
    ...(total > 0 && { progress: Math.round((100 * completed) / total), count: completed + ' / ' + total }),
  };
}
export function nodeGeneration(n, jobs = []) {
  if (['generate', 'split', 'assemble'].includes(n.type)) return n.generation;
  if (n.type !== 'model') return null;
  if (!jobs.length || n.generation?.time > jobs.at(-1).created) return n.generation;
  const errors = jobs.filter((j) => j.error);
  const active =
    jobs.find((j) => ['submitting', 'running'].includes(j.state)) || jobs.find((j) => j.state === 'queued');
  const state = active?.state || errors[0]?.state || jobs.at(-1).state;
  const done = jobs.filter((j) => j.state === 'done').length;
  const progress =
    jobs.length === 1
      ? jobs[0].progress
      : Math.round(
          jobs.reduce(
            (v, j) => v + (j.state === 'done' ? 100 : Math.min(100, Math.max(0, Number(j.progress) || 0))),
            0,
          ) / jobs.length,
        );
  const providers = [...new Set(jobs.map((j) => names[j.provider] || j.provider).filter(Boolean))];
  return {
    state,
    label: captions[state],
    provider: providers.join(' / '),
    progress,
    count: jobs.length > 1 ? done + ' / ' + jobs.length + ' 完成' : '',
    detail: errors.map((j) => (jobs.length > 1 ? j.name + ' · ' : '') + j.error).join('\n'),
  };
}
export function generationStatus(status) {
  if (!status) return '';
  const { state, label = captions[state], provider, detail, count } = status;
  const active = ['queued', 'submitting', 'running'].includes(state);
  const percent = Number.isFinite(status.progress)
    ? Math.round(Math.max(0, Math.min(100, status.progress)))
    : null;
  return (
    '<div class="flow-generation' +
    (detail ? ' has-error' : '') +
    '" role="status" aria-live="polite">' +
    '<div class="flow-generation-line"><strong>' +
    esc(label || '处理中') +
    '</strong>' +
    '<span>' +
    esc(count || (active && percent !== null ? percent + '%' : '')) +
    '</span></div>' +
    (provider ? '<div class="flow-generation-provider">' + esc(provider) + '</div>' : '') +
    (active
      ? '<progress aria-label="生成进度" max="100"' +
        (percent !== null ? ' value="' + percent + '"' : '') +
        '></progress>'
      : '') +
    (Array.isArray(status.items) ? status.items.map((item, index) => '<div class="flow-generation-item">' +
      esc('第 ' + (index + 1) + ' 张 · ' + (imageItemCaptions[item.state] || item.state)) +
      (item.detail ? ' · ' + esc(item.detail) : '') + '</div>').join('') : '') +
    (detail && !(Array.isArray(status.items) && status.items.some(item => item.detail === detail))
      ? '<button type="button" class="flow-error" data-flow-run="generation-detail" title="' +
        esc(detail) +
        '">' +
        esc(detail) +
        '</button>'
      : '') +
    (status.transport === 'site' ? '<div class="flow-generation-provider">原号 ' + esc(status.requestId) + '</div>' +
      '<div class="flow-actions">' +
      '<button type="button" data-flow-run="image-original">核对原任务</button>' +
      (!status.finished && !status.submitAttempted && !status.cancelAttempted && status.input ?
        '<button type="button" data-flow-run="image-confirm">' + (status.quote ? '继续确认报价' : '恢复原报价') + '</button>' +
        (status.quote ? '<button type="button" data-flow-run="image-requote">重新报价</button>' : '') : '') +
      (!status.finished && !status.submitAttempted ? '<button type="button" data-flow-run="image-cancel-quote">' +
        (status.cancelAttempted ? '核对取消' : '取消未提交报价') + '</button>' : '') +
      '</div>' : '') + '</div>'
  );
}
