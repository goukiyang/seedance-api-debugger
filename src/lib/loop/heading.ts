import type {LoopRequest} from './store';

export function cardText(req: LoopRequest) {
  const parts = req.title.split(' · ');
  if (parts.length === 3 && parts[0] === req.project && parts.every(s => s.trim() && !s.includes('\n'))) {
    return {title: req.title, body: req.body};
  }
  const task = {decision: '请你定方向', hands: '请你帮忙', fyi: '每日汇总'}[req.kind];
  const action = {decision: '请在卡片上答复。', hands: '请按说明处理，完成后点「好了」。', fyi: '无需你动手。'}[req.kind];
  return {title: [req.project, task, '版本未记录'].join(' · '),
    body: [req.title, action, req.body].filter(Boolean).join('\n')};
}

export function digestText(requests: LoopRequest[], date: string) {
  if (requests.length === 1) return {project: requests[0].project, ...cardText(requests[0])};
  const items = requests.map(cardText);
  const needsAction = items.some(item => item.body.split('\n')[1]?.startsWith('需要你'));
  const action = needsAction ? '需要你帮忙的事项列在对应项目下。' : '无需你动手。';
  return {project: '循环系统', title: '循环系统 · 每日汇总 · ' + date + ' 版',
    body: ['今天收到 ' + items.length + ' 份进度。', action,
      ...items.map(item => item.title + '\n' + item.body)].join('\n').slice(0, 4000)};
}
