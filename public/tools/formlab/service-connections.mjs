import { esc } from './icons.mjs';
import { mark, options } from './panels.mjs';
import { apiKeyFormatError, request } from './generation.mjs';

// sd2: only services the site server can reach are offered (see /api/tools/formlab).
const services = [
  ['tripo', 'Tripo3D 中国站', '三视图与 3D 建模'],
  ['hi3d', 'Hi3D · fal', '单图 3D 建模'],
  ['ark', '火山方舟', 'Seedream 图片生成'],
];
export const connectionProviders = services.map(([provider]) => provider);

function card([provider, name, description], region) {
  const tripo = provider === 'tripo';
  return '<section class="connection-card" data-connection="' + provider + '" aria-labelledby="connection-' +
    provider + '">' +
    '<header>' + mark(provider) + '<div><h3 id="connection-' + provider + '">' +
    esc(name) + '</h3><p>' + esc(description) + '</p></div><span class="connection-state"></span></header>' +
    '<div class="connection-fields' + (tripo ? ' with-region' : '') + '">' +
    '<label><span>API 密钥</span><input name="' + provider +
    '" type="password" autocomplete="off" spellcheck="false"></label>' +
    (tripo ? '<label><span>账户区域</span><select name="region">' +
      options([['cn', '中国站']], 'cn') + '</select></label>' : '') +
    '</div><p class="connection-result" role="status"></p>' +
    '<div class="connection-actions">' +
    '<button type="button" data-connect-action="clear">清除密钥</button>' +
    '<button type="button" data-connect-action="test">测试连接</button>' +
    '<button type="button" data-connect-action="save">' + (tripo ? '保存设置' : '保存密钥') + '</button>' +
    '</div></section>';
}

export async function openServiceConnections(api) {
  const controller = new AbortController();
  const result = await api.modal(
    '连接 AI 服务',
    '<div class="service-connections"><div class="connection-intro"><p>密钥加密保存在当前浏览器，刷新后自动恢复。连接测试只查询服务状态，不提交生成任务。</p>' +
    '<button type="button" data-dialog="market">路由依据</button></div>' +
    services.map((service) => card(service, api.region())).join('') + '</div>',
    [],
    () => {
      for (const el of document.querySelectorAll('#modal-form .connection-card')) {
        const provider = el.dataset.connection;
        const input = el.querySelector('input');
        const region = el.querySelector('select');
        const status = el.querySelector('.connection-result');
        const state = el.querySelector('.connection-state');
        const buttons = [...el.querySelectorAll('[data-connect-action]')];
        const source = () => api.saved(provider) ? '本机已保存' :
          api.fromEnvironment(provider) ? '服务端已配置' : '未配置';
        const update = (message = '', tone = '') => {
          const saved = api.saved(provider);
          state.textContent = source();
          state.dataset.ready = String(!!(saved || api.fromEnvironment(provider)));
          input.placeholder = saved ? '替换已保存的密钥' :
            api.fromEnvironment(provider) ? '输入密钥以覆盖服务端配置' :
              provider === 'tripo' ? '粘贴以 tsk_ 开头的 API Key' : '粘贴完整 API Key';
          buttons[0].disabled = !saved;
          status.textContent = message;
          status.dataset.tone = tone;
        };
        update();
        el.addEventListener('input', () => update());
        el.addEventListener('click', async (event) => {
          const button = event.target.closest('[data-connect-action]');
          if (!button || button.disabled) return;
          const action = button.dataset.connectAction;
          const draft = input.value.trim();
          const selectedRegion = region?.value;
          if (action !== 'clear' && draft) {
            const issue = provider === 'tripo' && draft.startsWith('tcli_')
              ? '请填写以 tsk_ 开头的 API Key，当前输入是 Client ID。'
              : apiKeyFormatError(draft);
            if (issue) {
              update(issue, 'error');
              input.focus();
              return;
            }
          }
          if (action === 'save' && !draft && (!region || selectedRegion === api.region())) {
            update('请先填写 API 密钥。', 'error');
            input.focus();
            return;
          }
          if (action === 'test' && !draft && !api.saved(provider) && !api.fromEnvironment(provider)) {
            update('请先填写 API 密钥。', 'error');
            input.focus();
            return;
          }
          el.setAttribute('aria-busy', 'true');
          for (const control of el.querySelectorAll('button,input,select')) control.disabled = true;
          let message, tone = 'success';
          try {
            if (action === 'test') {
              status.textContent = '正在测试连接…';
              status.dataset.tone = '';
              const key = draft || api.saved(provider);
              const checked = await request('test-service', { provider, region: selectedRegion },
                { [provider]: key }, false, controller.signal);
              if (!checked.connected) throw Error('供应商未确认连接。');
              message = '连接测试通过' + (checked.region ? ' · ' + checked.region : '') +
                (draft ? ' · 新密钥尚未保存' :
                  region && selectedRegion !== api.region() ? ' · 账户区域尚未保存' : '');
            } else {
              if (action === 'clear' || draft) await api.save(provider, action === 'clear' ? '' : draft);
              if (action === 'save' && region) api.saveRegion(selectedRegion);
              input.value = '';
              message = action === 'clear' ? '已清除本机密钥。' :
                draft ? '密钥已加密保存。' : '账户区域已保存。';
            }
          } catch (error) {
            message = action === 'test' ? error.message : '本机密钥保存操作未完成，请重试。';
            tone = 'error';
          } finally {
            for (const control of el.querySelectorAll('button,input,select')) control.disabled = false;
            el.removeAttribute('aria-busy');
            update(message, tone);
          }
        });
      }
    },
  );
  controller.abort();
  if (result?.choice === 'market') await api.market();
}
