'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, FileText, Plus, Search } from 'lucide-react';
import { RelativeTime } from '@/components/RelativeTime';
import { resultLabels, skillError, skillModelLabel, skillRequest, skillStateLabels, type ManagedCard,
  type NavigateSkill, type SkillCard, type SkillPage, type SkillResult } from './client';
import style from './skills.module.css';

function useCursorList<T>(url: string) {
  const [page, setPage] = useState<SkillPage<T>>({ items: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const active = useRef<AbortController | null>(null);
  const paging = useRef(false);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    active.current = controller;
    paging.current = false;
    setLoading(true);
    setError('');
    setPage({ items: [], nextCursor: null });
    skillRequest<SkillPage<T>>(url, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setPage(result);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(skillError(cause));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [url, attempt]);

  async function more() {
    const signal = active.current?.signal;
    if (!signal || signal.aborted || !page.nextCursor || paging.current) return;
    paging.current = true;
    setLoading(true);
    setError('');
    try {
      const separator = url.includes('?') ? '&' : '?';
      const next = await skillRequest<SkillPage<T>>(`${url}${separator}cursor=${encodeURIComponent(page.nextCursor)}`, { signal });
      if (!signal.aborted) setPage(previous => ({ items: [...previous.items, ...next.items], nextCursor: next.nextCursor }));
    } catch (cause) {
      if (!signal.aborted) setError(skillError(cause));
    } finally {
      if (!signal.aborted) { setLoading(false); paging.current = false; }
    }
  }
  return { ...page, loading, error, more, reload: () => setAttempt(value => value + 1) };
}

const libraryFilters = [{ id: '', label: '全部可用' }, { id: 'own', label: '我发布的' }, { id: 'shared', label: '共享给我' },
  { id: 'favorites', label: '我的收藏' }, { id: 'organization', label: '项目／企业技能' }];
const manageFilters = [{ id: '', label: '全部技能' },
  ...Object.entries(skillStateLabels).map(([id, label]) => ({ id, label: id === 'deleted' ? '回收站' : label }))];

export function SkillCatalog({ owned, accountId, navigate }: { owned: boolean; accountId: string; navigate: NavigateSkill }) {
  const [filter, setFilter] = useState('');
  const [ready, setReady] = useState(false);
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [importing, setImporting] = useState(false);
  const [fileText, setFileText] = useState('');
  const [preview, setPreview] = useState<{ name: string; description: string } | null>(null);
  const [notice, setNotice] = useState('');
  const filters = owned ? manageFilters : libraryFilters;
  const storageKey = `ai-skill-filter:${accountId}:${owned ? 'mine' : 'library'}`;
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(storageKey);
      if ((owned ? manageFilters : libraryFilters).some(item => item.id === stored)) setFilter(stored || '');
    } catch { /* Filtering also works without browser storage. */ }
    setReady(true);
  }, [storageKey, owned]);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 230);
    return () => clearTimeout(timer);
  }, [input]);
  const params = new URLSearchParams({ scope: owned ? 'mine' : 'available' });
  if (filter) params.set(owned ? 'status' : 'source', filter);
  if (search) params.set('q', search);
  const entries = useCursorList<SkillCard | ManagedCard>(ready ? `/api/skills?${params}` : '');
  async function importFile() {
    setImporting(true); setNotice('');
    try {
      const created = await skillRequest<ManagedCard>('/api/skills', { method: 'POST', body: { action: 'import', file: fileText } });
      await navigate('edit', created.id);
    } catch (error) { setNotice(skillError(error)); }
    finally { setImporting(false); }
  }
  return <section>
    <div className={style.contentHead}>
      <div>
        <h2>{owned ? '我的技能' : '技能库'}</h2>
        <p>{owned ? '管理自己创建的技能、发布版本和共享对象。' : '选择一个可用技能，再进入执行。'}</p>
      </div>
      <button type="button" className={style.primary} onClick={() => void navigate('edit')}><Plus size={17} />新建技能</button>
    </div>
    {owned && <details className={style.panel}>
      <summary>导入 SKILL.md 或平台 JSON</summary>
      <input aria-label="选择 Skill 配置" type="file" accept=".md,.json" disabled={importing} onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        setPreview(null); setFileText(''); setNotice('');
        if (file.size > 80_000) { setNotice('配置文件不能超过 80 KB'); return; }
        setImporting(true);
        try {
          const fileContents = await file.text();
          setPreview(await skillRequest('/api/skills', { method: 'POST', body: { action: 'preview-import', file: fileContents } }));
          setFileText(fileContents);
        } catch (error) { setNotice(skillError(error)); }
        finally { setImporting(false); }
      }} />
      {preview && <div className={style.actions}>
        <div><strong>{preview.name}</strong><p>{preview.description}</p></div>
        <button type="button" className={style.btn} disabled={importing} onClick={() => void importFile()}>确认导入为草稿</button>
      </div>}
    </details>}
    {notice && <p className={style.warning} role="status">{notice}</p>}
    <div className={style.catalog}>
      <aside className={style.filters} aria-label="技能筛选">
        <h3>{owned ? '状态' : '可用范围'}</h3>
        {filters.map(item => <button key={item.id} type="button" className={style.filter} aria-pressed={filter === item.id}
          onClick={() => {
            setFilter(item.id);
            try { sessionStorage.setItem(storageKey, item.id); } catch { /* Optional view preference. */ }
          }}>{item.label}</button>)}
      </aside>
      <div className={style.stack}>
        <div className={style.toolbar}>
          <label className={style.search}><Search size={18} aria-hidden="true" />
            <input type="search" aria-label="搜索技能" placeholder="搜索名称、分类或作者" value={input} maxLength={80}
              onChange={event => setInput(event.target.value)} />
          </label>
        </div>
        {!owned && <SkillMatch navigate={navigate} />}
        {entries.error && <div role="status" className={style.warning}>{entries.error} <button type="button" className={style.link}
          onClick={entries.reload}>重新加载</button></div>}
        {entries.loading && !entries.items.length && <p className={style.notification} role="status">正在读取技能…</p>}
        {!entries.loading && !entries.error && !entries.items.length && <div className={`exp-empty ${style.empty}`}>
          <strong>{filter || search ? '没有符合条件的技能' : owned ? '还没有创建技能' : '当前没有可用技能'}</strong>
          <p>{filter || search ? '可以减少筛选条件再查找。' : owned ? '新建后可先试跑，再发布到技能库。' : '发布自己的技能，或请作者共享已发布的技能。'}</p>
          {!!(filter || search) && <button type="button" className={style.btn} onClick={() => {
            setInput(''); setSearch(''); setFilter('');
            try { sessionStorage.removeItem(storageKey); } catch { /* View stays reset. */ }
          }}>重置筛选</button>}
        </div>}
        <div className={style.grid}>
          {entries.items.map(item => <article key={item.id} className={style.card}>
            <div className={style.cardHeader}><FileText size={17} aria-hidden="true" /><h3>{item.name}</h3></div>
            {item.description && <p className={style.muted}>{item.description}</p>}
            {!('status' in item) && <p className={style.meta}>{[item.author, item.category, `v${item.version}`].filter(Boolean).join(' · ')}</p>}
            <div className={style.actions}>
              {'status' in item
                ? <><span className={style.pill}>{skillStateLabels[item.status]}</span><button type="button" className={style.btn}
                    onClick={() => void navigate('edit', item.id)}>{item.status === 'deleted' ? '查看与恢复' : '管理技能'}</button></>
                : <><span className={style.pill}>{item.source === 'shared' ? '共享给我' : '我发布的'}</span>
                    <button type="button" className={style.btn} aria-pressed={item.favorite} onClick={async () => {
                      try {
                        await skillRequest(`/api/skills/${item.id}`, { method: 'PATCH', body: { action: 'favorite', favorite: !item.favorite } });
                        entries.reload();
                      } catch (error) { setNotice(skillError(error)); }
                    }}>{item.favorite ? '取消收藏' : '收藏'}</button>
                    <button type="button" className={style.btn} onClick={() => void navigate('run', item.id)}>
                      进入执行 <ArrowRight size={15} aria-hidden="true" />
                    </button></>}
            </div>
          </article>)}
        </div>
        {entries.nextCursor && <div className={style.actions}><button type="button" className={style.btn} disabled={entries.loading}
          onClick={() => void entries.more()}>{entries.loading ? '加载中…' : '加载更多'}</button></div>}
      </div>
    </div>
  </section>;
}

type Match = { status: 'matched' | 'needs_input' | 'ambiguous' | 'no_match'; matches: SkillCard[] };
function SkillMatch({ navigate }: { navigate: NavigateSkill }) {
  const [intent, setIntent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [match, setMatch] = useState<Match | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !intent.trim()) return;
    setBusy(true); setError(''); setMatch(null);
    try { setMatch(await skillRequest<Match>('/api/skills/match', { method: 'POST', body: { intent } })); }
    catch (cause) { setError(skillError(cause)); }
    finally { setBusy(false); }
  }
  return <details className={style.support}>
    <summary>按用途匹配技能</summary>
    <form className={style.toolbar} onSubmit={submit}>
      <label className={style.search}><span className={style.caption}>用途</span><input maxLength={500} value={intent}
        onChange={event => { setIntent(event.target.value); setMatch(null); }} disabled={busy} placeholder="例如：把一句描述整理成提示词" /></label>
      <button type="submit" className={style.btn} disabled={busy || !intent.trim()}>{busy ? '匹配中…' : '匹配技能'}</button>
    </form>
    {error && <p role="status" className={style.warning}>{error}</p>}
    {match && <div className={style.notification} aria-live="polite">
      <p>{match.status === 'no_match' ? '没有匹配到可用的技能。' : match.status === 'ambiguous' ? '有多个候选，请选择。' : '找到可用技能，打开后填写所需输入。'}</p>
      <div className={style.actions}>{match.matches.map(item => <button key={item.id} type="button" className={style.link}
        onClick={() => void navigate('run', item.id)}>{item.name}<ArrowRight size={14} aria-hidden="true" /></button>)}</div>
    </div>}
  </details>;
}

type HistoryItem = Pick<SkillResult, 'id' | 'model' | 'reasoningEffort' | 'draftRevision' | 'status'> & { createdAt: string };
export function SkillHistory({ navigate }: { navigate: NavigateSkill }) {
  const data = useCursorList<HistoryItem>('/api/skill-runs');
  return <section className={style.detail}>
    <div className={style.contentHead}><div><h2>运行记录</h2><p>查看自己的 Skill 结果和执行状态。</p></div></div>
    {data.error && <div role="status" className={style.warning}>{data.error}<button type="button" className={style.link} onClick={data.reload}>重试</button></div>}
    {data.loading && !data.items.length && <p role="status" className={style.notification}>正在读取运行记录…</p>}
    {!data.loading && !data.error && !data.items.length && <div className={`exp-empty ${style.empty}`}>
      <strong>还没有运行记录</strong><button type="button" className={style.btn} onClick={() => void navigate('library')}>前往技能库</button>
    </div>}
    {!!data.items.length && <section className={style.panel}>
      <ul className={style.plainList}>{data.items.map(row => <li key={row.id} className={style.listRow}>
        <div><strong>{resultLabels[row.status]}</strong><p className={style.meta}>{row.draftRevision ? '草稿试跑 · ' : ''}{skillModelLabel(row.model, row.reasoningEffort)}</p></div>
        <div className={style.actions}><RelativeTime value={row.createdAt} /><button type="button" className={style.btn}
          onClick={() => void navigate('receipt', row.id)}>查看记录</button></div>
      </li>)}</ul>
      {data.nextCursor && <div className={style.actions}><button type="button" className={style.btn}
        disabled={data.loading} onClick={() => void data.more()}>{data.loading ? '加载中…' : '加载更多'}</button></div>}
    </section>}
  </section>;
}
