import { esc } from './icons.mjs';
import { options } from './panels.mjs';

const connector = 'http://127.0.0.1:4387';
const apiBase = '/api/tools/formlab/';
const wait = (duration) => new Promise(resolve => setTimeout(resolve, duration));
let sending = false;

async function request(route, token, init = {}) {
  let response;
  try {
    response = await fetch(connector + '/api/dcc/' + route, {
      ...init, targetAddressSpace: 'loopback', credentials: 'omit', cache: 'no-store',
      headers: { ...init.headers, ...(token && { Authorization: 'Bearer ' + token }) },
      signal: AbortSignal.timeout(init.method === 'POST' ? 90_000 : 8_000),
    });
  } catch {
    let denied = false;
    try {
      denied = (await navigator.permissions.query({ name: 'loopback-network' })).state === 'denied';
    } catch { /* Older browsers may not expose the permission name. */ }
    throw Error(denied ? '浏览器未允许连接本机。请在站点权限中允许本机网络，或下载 GLB。' :
      '无法连接本机。请打开 sd2 版 Windows 连接器，并允许浏览器访问本机。');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Object.assign(Error(data?.error || '连接器没有返回有效结果。'), { status: response.status });
  return data;
}

async function connect(modal) {
  const pick = await modal('连接本机团结引擎',
    '<p><a href="' + apiBase + 'dcc-connector" download>下载 Windows 连接器</a>，解压后双击 Start-FormLab-Connector.cmd。</p>' +
    '<p><a href="' + connector + '/connect" target="_blank" rel="noopener noreferrer">打开本机配对页</a></p>' +
    '<label class="field"><span>六位配对码</span><input name="pin" inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" required></label>',
    [['cancel','取消','btn'], ['ok','配对','primary']]);
  if (!pick) return null;
  const version = await request('version');
  if (version.version !== 'sd2-tuanjie-1') throw Error('请关闭旧连接器，再启动下载的 sd2 版。');
  const paired = await request('pair', null, { method: 'POST', body: pick.pin });
  if (!/^[a-f0-9]{64}$/.test(paired.token || '')) throw Error('配对结果无效。');
  return paired.token;
}

async function reportOriginal(id, token, status) {
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    const job = await request('job?id=' + encodeURIComponent(id), token);
    if (job.state === 'placed') {
      status('已放入团结场景' + (job.sceneName ? '「' + job.sceneName + '」' : '') + '，请在编辑器保存场景。');
      return true;
    }
    if (job.state === 'written' || job.state === 'asset-only') {
      status([job.state === 'written' ? '模型文件已写入工程' : '资源已进入 Project 面板', job.assetPath, job.message].filter(Boolean).join('。'));
      return true;
    }
    if (job.state === 'failed') {
      status(job.message || '团结导入失败。');
      return true;
    }
    if (job.state !== 'preparing' && job.state !== 'indexing') break;
    status(job.state === 'preparing' ? '正在本机转换并写入工程…' : '资源已写入，正在等待编辑器放置…');
    await wait(2500);
  }
  status('导入结果待确认。可再次打开此操作核对原导入。');
  return false;
}

async function currentAccount() {
  const site = await fetch(apiBase + 'dcc-session', { cache: 'no-store', credentials: 'same-origin' });
  if (!site.ok) throw Error('当前帐号无法使用团结连接器，请重新登录或下载 GLB。');
  const { account } = await site.json();
  return account;
}

export async function sendToTuanjie({ modal, status }, model) {
  if (sending) return;
  sending = true;
  try {
    const account = await currentAccount();
    const sessionKey = 'formlab-tuanjie-session';
    const pendingKey = 'formlab-tuanjie-original/' + account;
    const activePair = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
    if (activePair?.account !== account) sessionStorage.removeItem(sessionKey);
    let token = activePair?.account === account ? activePair.token : null;
    const prior = JSON.parse(localStorage.getItem(pendingKey) || 'null');

    if (prior) {
      try {
        if (!token) throw Object.assign(Error('配对会话已经结束。'), { status: 401 });
        if (await reportOriginal(prior.id, token, status)) localStorage.removeItem(pendingKey);
      } catch (cause) {
        status('「' + prior.name + '」导入结果待确认。' + cause.message);
        if (![401, 404].includes(cause.status)) return;
        const acknowledged = await modal('核对上次导入',
          '<p>请先在团结工程「' + esc(prior.target) + '」的 Project 面板和场景中核对「' +
          esc(prior.name) + '」。编号 ' + esc(prior.id) + '。</p><p>确认已核对后，才可发起一次新的导入。</p>',
          [['cancel','稍后核对','btn'], ['ok','已在团结核对','primary']]);
        if (acknowledged) localStorage.removeItem(pendingKey);
      }
      return;
    }

    let catalog = null;
    if (token) {
      try { catalog = await request('projects', token); }
      catch (cause) {
        if (cause.status && cause.status !== 401) throw cause;
        sessionStorage.removeItem(sessionKey);
      }
    }
    if (!catalog) {
      token = await connect(modal);
      if (!token) return;
      sessionStorage.setItem(sessionKey, JSON.stringify({ account, token }));
      catalog = await request('projects', token);
    }
    if (!catalog.projects.length) throw Error('请先在这台 Windows 电脑打开一个团结工程。');
    if (!catalog.blender) throw Error('请安装本机 Blender，再将 GLB 发送到团结。');
    const result = await modal('发送到团结引擎',
      '<label class="field"><span>目标团结工程</span><select name="project" required>' +
      options(catalog.projects.map(({ id, title }) => [id, title]), catalog.projects[0].id) +
      '</select></label><p>首次发送会在目标工程安装 FormLab 编辑器助手。模型放在导入时的当前场景，场景由你保存。</p>',
      [['cancel','取消','btn'], ['ok','发送','primary']]);
    if (!result) return;
    const destination = catalog.projects.find(({ id }) => id === result.project);
    if (!destination) throw Error('目标工程已变化，请重新选择。');

    const file = await fetch(model.src);
    if (!file.ok) throw Error('当前模型无法读取。');
    const bytes = await file.blob();
    if (bytes.size > 65_000_000) throw Error('模型超过连接器 65 MB 上限，请先减面或下载 GLB。');
    if (await currentAccount() !== account) {
      sessionStorage.removeItem(sessionKey);
      throw Error('站内帐号已切换，请从当前帐号重新选择模型。');
    }
    const id = crypto.randomUUID();
    localStorage.setItem(pendingKey, JSON.stringify({ id, name: model.name, target: destination.title }));
    status('正在向团结发送「' + model.name + '」…');
    try {
      await request('import', token, { method: 'POST', body: bytes, headers: {
        'Content-Type': 'application/octet-stream', 'X-FormLab-Id': id, 'X-FormLab-Project': destination.id,
        'X-FormLab-Name': encodeURIComponent(model.name.slice(0, 80).toWellFormed()),
      } });
    } catch (cause) {
      if (cause.status >= 400 && cause.status < 500) {
        localStorage.removeItem(pendingKey);
        throw cause;
      }
      status('导入结果待确认。可再次打开此操作核对原导入。');
      return;
    }
    try {
      if (await reportOriginal(id, token, status)) localStorage.removeItem(pendingKey);
    } catch {
      status('导入结果待确认。可再次打开此操作核对原导入。');
    }
  } finally {
    sending = false;
  }
}
