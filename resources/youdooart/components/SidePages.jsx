import { requestAI } from '../lib/auth';
'use client';
import { useEffect, useRef, useState } from 'react';
import Link from '../lib/navigation';
import Sidebar from './Sidebar';
import MobileBar from './MobileBar';
import { Icon } from './Icon';
import AssetLibrary from './AssetLibrary';
import { brand } from '../lib/workspace';
import { useLocalMode } from './Workspace';
import { ensureSession, saveAuth, useAuth } from '../lib/auth';
import { useProjects } from '../lib/projects';
import { useProjectMenu } from './ProjectMenu';

function projectDate(ts) {
  const d = new Date(ts || Date.now());
  return `更新于 ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function Shell({ active, title, sub, actions, children }) {
  return (
    <div className="app">
      <MobileBar active={active} />
      <div className="shell">
        <Sidebar active={active} />
        <main className="pg-main">
          <header className="pg-head">
            <div>
              <h1 className="pg-title">{title}</h1>
              {sub && <p className="pg-sub">{sub}</p>}
            </div>
            {actions && <div className="pg-actions">{actions}</div>}
          </header>
          {children}
        </main>
      </div>
    </div>
  );
}

export function ProjectsView() {
  const projects = useProjects();
  const [view, setView] = useState('grid');
  const local = useLocalMode();
  const { openMenu, menu } = useProjectMenu(projects);
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase();
  const visible = projects.filter((p) => !query || [p.title, p.prompt, p.pendingPrompt, ...(p.thread || []).filter((m) => m?.role === 'user').map((m) => m.text)]
    .some((text) => String(text || '').toLocaleLowerCase().includes(query)));

  return (
    <Shell
      active="projects"
      title="项目"
      sub="最近 24 张生成作品从 SD2 读取，草稿、对话和项目整理仅保存在本机。"
      actions={<>
        <label className="project-search"><Icon name="search" size={16} />
          <input type="search" aria-label="搜索项目" placeholder="搜索项目或对话内容" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <button
          type="button"
          className="pg-icon-btn"
          aria-label={view === 'grid' ? '切换为列表视图' : '切换为网格视图'}
          onClick={() => setView((v) => (v === 'grid' ? 'list' : 'grid'))}
        >
          <Icon name={view === 'grid' ? 'menu' : 'quadGrid'} size={16} />
        </button>
      </>}
    >
      <div className={`pg-grid projects${view === 'list' ? ' list' : ''}`}>
        <Link className="pg-card pg-new" href={local ? '/canvas/' : '/canvas?newProject=true'}>
          <div className="pg-new-thumb">
            <span className="pg-new-plus"><Icon name="plus" size={18} /></span>
          </div>
          <div className="pg-card-body">
            <div className="pg-card-title">新建项目</div>
          </div>
        </Link>
        {visible.map((p) => (
          <div key={p.id} className="project-cell">
          <Link
            className="pg-card project"
            key={p.id}
            href={`/canvas?project=${encodeURIComponent(p.id)}`}
            onContextMenu={(e) => openMenu(e, p)}
          >
            <div className="pg-thumb">
              {p.image ? (
                <img src={p.image} alt="" />
              ) : (
                <span className="pg-thumb-empty">
                  <Icon name="image" size={22} strokeWidth={1.3} />
                </span>
              )}
            </div>
            <div className="pg-card-body">
              <div className="pg-card-title">{p.title || '未命名'}</div>
              <div className="pg-card-meta">{projectDate(p.updatedAt)}</div>
            </div>
          </Link>
          <button type="button" className="project-actions" aria-label={`管理项目，${p.title || '未命名'}`} aria-haspopup="menu" onClick={(e) => openMenu(e, p)}>
            <Icon name="ellipsis" size={18} />
          </button>
          </div>
        ))}
      </div>
      {query && !visible.length && <p role="status" className="pg-hint">没有找到匹配的项目。<button onClick={() => setSearch('')}>清除搜索</button></p>}
      {!query && !projects.length && (
        <p className="pg-hint">
          还没有项目。发起一个对话任务后，它会带着缩略图出现在这里。
        </p>
      )}

      {menu}
    </Shell>
  );
}

export function AssetsView() {
  return <Shell active="assets" title="我的素材" sub="上传常用图片，或在画布中右键将图层添加到这里。">
    <AssetLibrary />
  </Shell>;
}

export function ProfileView() {
  const auth = useAuth();
  const local = useLocalMode();
  const projects = useProjects();

  return (
    <Shell active="profile" title="个人主页" sub={local ? '本地模式 · 此浏览器中的最近作品。' : '你的账号、积分与最近作品。'}>
      <div className="pg-profile">
        <span className="pg-avatar" aria-hidden="true">{(auth?.name || '游').slice(0, 1)}</span>
        <div className="pg-profile-main">
          <div className="pg-profile-name">{auth?.name || 'SD2'}</div>
          <div className="pg-profile-sub">制作人 · {brand} 工作区</div>
        </div>
        <div className="pg-stats">
          {!local && <><div className="pg-stat"><b>{auth ? auth.credits : 0}</b><span>积分余额</span></div>
</>}
          <div className="pg-stat"><b>{projects.length}</b><span>项目</span></div>
        </div>
      </div>
      <h2 className="pg-section">最近作品</h2>
      <div className="pg-grid">
        {projects.slice(0, 4).map((p) => (
          <Link className="pg-card project" key={p.id} href={`/canvas?project=${encodeURIComponent(p.id)}`}>
            <div className="pg-thumb">
              {p.image ? (
                <img src={p.image} alt="" />
              ) : (
                <span className="pg-thumb-empty">
                  <Icon name="image" size={22} strokeWidth={1.3} />
                </span>
              )}
            </div>
            <div className="pg-card-body">
              <div className="pg-card-title">{p.title || '未命名'}</div>
              <div className="pg-card-meta">{projectDate(p.updatedAt)}</div>
            </div>
          </Link>
        ))}
      </div>
    </Shell>
  );
}

const ORDERS = [
  { title: '品牌新年礼盒视觉', client: '森活食品', status: '进行中', time: '剩余 2 天' },
  { title: '小红书种草图 12 张', client: 'MOMO 美妆', status: '等待中', time: '待确认报价' },
  { title: '产品详情页整包', client: '小野电器', status: '已完成', time: '12 月 3 日交付' },
];

export function SchedulesView() {
  return (
    <Shell
      active="schedules"
      title="设计委托"
      sub="发布需求，设计师会在 24 小时内响应。"
      actions={<button className="pg-btn" type="button">发布委托</button>}
    >
      <div className="pg-orders">
        {ORDERS.map((o) => (
          <div className="pg-order" key={o.title}>
            <div className="pg-order-main">
              <div className="pg-card-title">{o.title}</div>
              <div className="pg-card-meta">{o.client} · {o.time}</div>
            </div>
            <span className={`pg-status ${o.status === '进行中' ? 'doing' : o.status === '等待中' ? 'waiting' : 'done'}`}>
              {o.status}
            </span>
          </div>
        ))}
      </div>
    </Shell>
  );
}

export function ArtiView() {
  const [offer, setOffer] = useState(null);
  const [textModel, setTextModel] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const refresh = async () => {
    try {
      const response = await fetch('/youdooart/api/text-offer', { cache: 'no-store' });
      const data = await response.json();
      if (!data.offer) throw new Error('暂无可用文字模型');
      setOffer(data.offer);
      setCatalogError('');
    } catch (error) { setCatalogError('暂时无法更新文字模型，请稍后重试'); }
  };
  useEffect(() => { refresh(); }, []);
  const [messages, setMessages] = useState([
    { id: 'm0', role: 'bot', text: '你好，我是 Arti。说一句你想做的设计，我来帮你拆解思路、整理素材。' },
  ]);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const feed = useRef(null);
  const local = useLocalMode();
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [messages, busy]);
  const send = async () => {
    const text = value.trim();
    if (!text || busy || local) return;
    const id = `m${Date.now()}`;
    const context = messages.slice(1).filter((m) => !m.error).slice(-10)
      .map((m) => ({ role: m.role === 'bot' ? 'assistant' : 'user', text: m.text.slice(0, 400) }));
    setValue('');
    setBusy(true);
    setMessages((ms) => [...ms, { id, role: 'user', text }]);
    try {
      const auth = await ensureSession();
      if (!auth) throw new Error('无法获取 SD2 账号，请刷新后重试。');
      const response = await requestAI('/api/arti', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ uid: auth.id, prompt: text, context, textModel }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reply) throw new Error(data.error || 'Arti 暂时无法回复，请稍后重试。');
      saveAuth({ ...auth, credits: data.credits, spentCredits: data.spentCredits, spentTokens: data.spentTokens });
      if (data.model !== textModel && textModel) {
        setTextModel(data.model);
        refresh();
      }
      setMessages((ms) => [...ms, { id: id + 'b', role: 'bot', text: data.reply, model: data.model, cost: data.cost }]);
    } catch (error) {
      setMessages((ms) => [...ms, { id: id + 'e', role: 'bot', error: true, text: error.message }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell active="arti" title="Arti" sub="发送前确认预留额度，按实际文字账单扣分。">
      <div className="arti-panel">
        <div ref={feed} className="arti-feed" role="log" aria-live="polite">
          {messages.map((m) => (
            <div key={m.id} className={`arti-msg ${m.role}`}>
              {m.role === 'bot' && <span className="arti-avatar" aria-hidden="true">A</span>}
              <div className="arti-bubble">{m.text}
                {m.model && <div><small>{m.model} · {m.cost === null ? '账单待核对' : m.cost + ' 积分'}</small></div>}
              </div>
            </div>
          ))}
          {busy && <div className="arti-msg bot"><span className="arti-avatar">A</span><div className="arti-bubble">正在思考…</div></div>}
        </div>
        <div>
          <select aria-label="对话模型" disabled={busy} value={textModel} onChange={e => setTextModel(e.target.value)}>
            <option value="">自动选择{offer ? ' · ' + offer.model : ''}</option>
            {textModel && !offer?.models.includes(textModel) && <option disabled value={textModel}>{textModel} · 已不可用</option>}
            {offer?.models.map(model => <option key={model} value={model}>{model}</option>)}
          </select>
          <button type="button" className="pg-btn" disabled={busy} onClick={refresh}>更新</button>
          {catalogError && <span role="alert">{catalogError}</span>}
        </div>
        <div className="arti-compose">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) send();
            }}
            maxLength={2000}
            placeholder={local ? '当前未连接 AI 服务' : '和 Arti 聊聊你的设计想法…'}
            aria-label="和 Arti 对话"
          />
          <button className="pg-btn" onClick={send} disabled={local || busy || !value.trim()}>
            <Icon name="sendUp" size={15} />
            发送
          </button>
        </div>
      </div>
    </Shell>
  );
}
