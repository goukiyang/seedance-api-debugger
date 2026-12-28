import { MAX_FEISHU_GRANT, projectLabel, type ProjectGrant } from './request-rules';

const plain = (content: string) => ({ tag: 'plain_text', content });
const section = (content: string) => ({ tag: 'div', text: plain(content) });
const source = 'sd2_credit_requests_v1';

export const creditLink = (id: string) => '/points?creditRequest=' + encodeURIComponent(id);
export const creditUrl = (id: string) => 'https://sd2.youdooart.com' + creditLink(id);
type ApprovalInput = {
  id: string; nonce: string; purpose: string; name: string; available: number; project?: ProjectGrant;
};

// Each button carries the complete next display value. Retried clicks cannot append twice.
export function creditKeypadCard(input: ApprovalInput, digits: string) {
  const base = { source, requestId: input.id, nonce: input.nonce };
  const limit = input.project?.requested ?? MAX_FEISHU_GRANT;
  const key = (label: string, next: string) => ({
    tag: 'button', type: 'default', text: plain(label), value: { ...base, action: 'keypad', digits: next },
  });
  return {
    config: { wide_screen_mode: true, update_multi: true },
    header: { title: plain('自定义积分'), template: input.project ? 'orange' : 'blue' },
    elements: [
      section(`${input.name}${input.project ? ' · ' + projectLabel(input.project) : ''}\n拟发：${digits || '—'} 点（1–${limit}）\n请等数字更新后再点下一位。`),
      ...['123', '456', '789'].map(row => ({
        tag: 'action', actions: row.split('').map(n => key(n, digits + n)),
      })),
      { tag: 'action', actions: [key('清空', ''), key('0', digits + '0'), key('退格', digits.slice(0, -1))] },
      { tag: 'action', actions: [
        { tag: 'button', type: 'default', text: plain('返回'), value: { ...base, action: 'choices' } },
        ...(digits ? [{ tag: 'button', type: 'primary', text: plain(`核对 ${digits} 点`),
          value: { ...base, action: 'prepare', amount: Number(digits) } }] : []),
      ] },
    ],
  };
}

export function creditApprovalCard(input: ApprovalInput) {
  const p = input.project;
  const amounts = p ? [p.requested] : [2000, 3000, MAX_FEISHU_GRANT];
  return {
    config: { wide_screen_mode: true, update_multi: true },
    header: { title: plain(p ? '特殊项目 · 积分申请' : 'SD2 积分申请'), template: p ? 'orange' : 'blue' },
    elements: [
      section(`${input.name}${p ? ' · ' + projectLabel(p) + '\n申请增加：' + p.requested + ' 点' : ''}\n申请时可用：${input.available} 点\n用途：${input.purpose}`),
      { tag: 'action', actions: amounts.map((amount) => ({
        tag: 'button', text: plain(p ? `同意 ${amount} 点` : `发放 ${amount}`), type: 'primary',
        value: { source, requestId: input.id, nonce: input.nonce, action: 'prepare', amount },
      })) },
      { tag: 'action', actions: [{
        tag: 'button', text: plain(p ? '驳回' : '暂不发放'), type: 'default',
        confirm: { title: plain('确认暂不发放'), text: plain('申请人将收到未通过通知，可在网站查看结果。') },
        value: { source, requestId: input.id, nonce: input.nonce, action: 'reject' },
      }] },
      { tag: 'action', actions: [{
        tag: 'button', text: plain('自定义积分'), type: 'default',
        value: { source, requestId: input.id, nonce: input.nonce, action: 'keypad', digits: '' },
      }] },
    ],
  };
}

export function creditConfirmationCard(input: {
  id: string; nonce: string; confirmationNonce: string; amount: number; name: string; available: number; project?: ProjectGrant;
}) {
  return {
    config: { wide_screen_mode: true, update_multi: true },
    header: { title: plain('确认发放'), template: 'orange' },
    elements: [
      ...(input.project ? [section(`特殊项目 · ${projectLabel(input.project)}\n申请增加：${input.project.requested} 点`)] : []),
      section(`${input.name}\n当前可用：${input.available} 点\n本次增加：${input.amount} 点\n发放到个人长期积分。确认有效期 5 分钟。`),
      { tag: 'action', actions: [
        { tag: 'button', text: plain(`确认发放 ${input.amount}`), type: 'primary',
          value: { source, requestId: input.id, nonce: input.nonce, confirmationNonce: input.confirmationNonce, action: 'confirm' } },
        { tag: 'button', text: plain('重新选择'), type: 'default',
          value: { source, requestId: input.id, nonce: input.nonce, ...(input.project ? { confirmationNonce: input.confirmationNonce } : {}), action: 'back' } },
      ] },
    ],
  };
}

export function creditResultCard(message: string) {
  return { header: { title: plain('申请已处理'), template: 'green' }, elements: [section(message)] };
}

export function multiview1080pApprovalCard(input: { id: string; nonce: string; purpose: string; name: string }) {
  return {
    config: { wide_screen_mode: true, update_multi: true },
    header: { title: plain('SD2 3D多视图 1080p 申请'), template: 'blue' },
    elements: [
      section(`${input.name}\n用途：${input.purpose}\n同意后可生成 1 次 1080p，24 小时内未使用自动作废；开始生成后失败不退回次数。`),
      { tag: 'action', actions: [
        { tag: 'button', text: plain('同意 1 次'), type: 'primary',
          confirm: { title: plain('确认同意'), text: plain(`允许 ${input.name} 生成 1 次 3D多视图 1080p。`) },
          value: { source, requestId: input.id, nonce: input.nonce, action: 'approve_1080p' } },
        { tag: 'button', text: plain('拒绝'), type: 'default',
          value: { source, requestId: input.id, nonce: input.nonce, action: 'reject' } },
      ] },
    ],
  };
}
