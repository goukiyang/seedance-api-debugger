'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Heart, Play, Search, X } from 'lucide-react';
import MemberApiAccess from '@/app/account/MemberApiAccess';
import { endpoint, referenceAudio, Region, Sound, timestamp, wavePixels } from './audio';
import WavePlayer from './WavePlayer';
import styles from './sounds.module.css';

type Facet = { name: string; count: number };
type Coverage = { ready: number; total: number };
type Result = { coverage?: Coverage; categories?: Facet[]; queryInfo?: { semantic: string; reordered: boolean }; indexed?: number; total?: number; nextOffset?: number | null; fallback?: boolean | null; truncated?: boolean; skipped?: number; items: Sound[]; folders: { name: string; count: number }[] };
type Query = { category?: string; mode: 'keyword' | 'ai' | 'favorites' | 'similar'; q: string; folder: string; sound?: Sound; region?: Region; wav?: Blob };
type Pane = { key: number; query: Query };
const root: Query = { mode: 'keyword', q: '', folder: '' };
const pageSize = 30;

function useAccountList<T>(key: string) {
  const [items, setItems] = useState<T[]>([]);
  const [warning, setWarning] = useState('');
  useEffect(() => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '[]');
      if (Array.isArray(data)) setItems(data);
    } catch { setWarning('无法读取本机记录'); }
  }, [key]);
  function update(next: T[]) {
    setItems(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { setWarning('仅本次页面有效，无法保存到浏览器'); }
  }
  return [items, update, warning] as const;
}

function usePage(query: Query, offset: number) {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    setResult(undefined);
    setReconnecting(false);
    setError('');
    if (query.mode === 'favorites') return;
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(offset), limit: String(pageSize) });
    if (query.sound) params.set('id', query.sound.id);
    else if (!query.wav) params.set('q', query.q);
    if (query.mode === 'keyword') params.set('folder', query.folder);
    if (query.category) params.set('category', query.category);
    if (query.region) {
      params.set('start', String(query.region.start));
      params.set('end', String(query.region.end));
    }
    const path = query.wav ? '/search-audio' : query.mode === 'keyword' ? '' : '/' + query.mode;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load(retried: boolean) {
      const response = await fetch(endpoint + path + '?' + params, {
        signal: controller.signal,
        method: query.wav ? 'POST' : 'GET',
        body: query.wav,
      }).catch((reason: unknown) => {
        if (query.mode !== 'similar' || !(reason instanceof TypeError)) throw reason;
        return null;
      });
      const data = response && await response.json();
      if (controller.signal.aborted) return;
      const offline = !response || (response.status === 503 &&
        ['SOUND_OFFLINE', 'SOUND_AI_OFFLINE'].includes(data.error?.code));
      if (query.mode === 'similar' && offline && !retried) {
        setReconnecting(true);
        timer = setTimeout(() => load(true).catch(fail), 1500);
        return;
      }
      if (!response?.ok) throw Error(data?.error?.message || '无法连接音效库，请检查网络。');
      setResult(data);
    }
    function fail(reason: Error) {
      if (!controller.signal.aborted) setError(reason.message || '无法连接音效库');
    }
    void load(false).catch(fail);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, offset, retry]);
  return { result, error, reconnecting, retry: () => setRetry(n => n + 1) };
}

type Actions = {
  favorites: Sound[];
  current?: Sound;
  pixels: Map<string, Uint8Array>;
  select: (sound: Sound) => void;
  similar: (sound: Sound, region?: Region) => void;
  favorite: (sound: Sound) => void;
  detailed: boolean;
  pageCategory: string;
};

function Results({ query, actions, close, folders }: {
  query: Query; actions: Actions; close?: () => void; folders?: (items: Result) => void;
}) {
  const [pages, setPages] = useState([0]);
  const [copy, setCopy] = useState('');
  const offset = pages[pages.length - 1];
  const page = usePage(query, offset);
  const result: Result | undefined = query.mode === 'favorites'
    ? { items: actions.favorites.slice(offset, offset + pageSize), total: actions.favorites.length, folders: [] }
    : page.result;
  useEffect(() => {
    if (folders && page.result) folders(page.result);
  }, [folders, query, page.result]);
  const next = result?.nextOffset ?? (offset + pageSize < (result?.total ?? 0) ? offset + pageSize : null);
  useEffect(() => {
    if (query.mode === 'favorites' && offset && offset >= actions.favorites.length) setPages(p => p.slice(0,-1));
  }, [actions.favorites.length, query.mode, offset]);
  const title = query.sound ? query.sound.path.split('/').pop() : query.mode === 'favorites' ? '收藏夹' : query.q || query.category || query.folder || '全部音效';
  async function copyPath(sound: Sound) {
    try {
      await navigator.clipboard.writeText(sound.path);
      setCopy('已复制相对路径');
    } catch { setCopy('浏览器未允许复制路径'); }
    window.setTimeout(() => setCopy(''), 2200);
  }

  return <section className={styles.pane}>
    <div className={styles.bar}>
      <strong title={title}>搜索结果　{close ? '相似 · ' : ''}{title}</strong>
      {result?.queryInfo && <span title="保留原版匹配分">{result.queryInfo.semantic}{result.queryInfo.reordered ? ' · 前 50 条按语义重排' : ''}</span>}
      {query.region && <span>{timestamp(query.region.start, true)}–{timestamp(query.region.end, true)}</span>}
      {result && <span>{result.total != null && result.total.toLocaleString() + ' 条 · '}第 {offset + (result.items.length ? 1 : 0)}–{offset + result.items.length} 条</span>}
      <button disabled={pages.length === 1} onClick={() => setPages(p => p.slice(0,-1))}>上一页</button>
      <button disabled={next == null} onClick={() => next != null && setPages(p => [...p,next])}>下一页</button>
      {close && <button aria-label="关闭对比结果" onClick={close}><X size={16}/></button>}
    </div>
    {copy && <span role="status">{copy}</span>}
    {page.error && <button className={styles.notice} onClick={page.retry}>{page.error} · {query.region ? '重试原选区' : '重试'}</button>}
    {!result && !page.error && <p role="status" className={styles.notice}>正在搜索…</p>}
    {result?.indexed != null && <small>文件级声音匹配 · {result.indexed.toLocaleString()} 个候选 · 按相似度排序</small>}
    {result?.fallback && <small>本次只匹配素材资料</small>}
    {!!result?.skipped && <small>有 {result.skipped} 条无法定位</small>}
    {result?.truncated && <small>结果已截断，请缩小搜索范围</small>}
    {result && !result.items.length && <p className={styles.notice}>{query.mode !== 'similar' ? '暂无结果' : result.skipped ? '本页匹配项暂时无法定位' : '未找到相似音效'}</p>}
    <div className={styles.scroll} key={offset}>
      <table><thead><tr><th>#</th><th>♡</th><th>波形</th><th>分类</th><th>音效库</th>
        <th>时长</th><th>格式</th>
        {actions.detailed && <><th>采样率</th><th>声道</th></>}
        <th>相对路径</th><th>素材描述</th>
        {actions.detailed && <><th>原版匹配</th><th>大小</th></>}
        <th>操作</th>
      </tr></thead>
      <tbody>{result?.items.map((item,i) => {
        if (!close && query.mode === 'ai' && actions.pageCategory && item.category !== actions.pageCategory) return null;
        const active = actions.current?.id === item.id;
        const liked = actions.favorites.some(s => s.id === item.id);
        const pixels = item.thumbnail?.length ? Uint8Array.from(item.thumbnail) : actions.pixels.get(item.id);
        const category = item.category || item.ucs || '—';
        return <tr key={item.id + ':' + i} data-active={active}
            onClick={event => event.ctrlKey || event.metaKey ? actions.similar(item) : actions.select(item)}>
          <td>{offset + i + 1}</td>
          <td><button aria-label="收藏音效" aria-pressed={liked} onClick={e => { e.stopPropagation(); actions.favorite(item); }}>
            <Heart size={15} fill={liked ? '#efb460' : 'none'}/></button></td>
          <td><button aria-label={'试听 ' + item.path}>{pixels ? <canvas width="68" height="22" ref={node => { if (node) wavePixels(node, pixels); }}/> : <Play size={15}/>}</button></td>
          <td title={[category,item.ucs,item.subcategory].filter(Boolean).join(' · ')}>{category}</td>
          <td>音效库</td>
          <td>{item.duration != null ? timestamp(item.duration) : '—'}</td>
          <td>{item.format ?? item.path.split('.').pop()?.toUpperCase()}</td>
          {actions.detailed && <><td>{item.sample_rate ? item.sample_rate / 1000 + 'k' : '—'}</td>
            <td>{item.channels === 2 ? 'Stereo' : item.channels === 1 ? 'Mono' : item.channels ?? '—'}</td></>}
          <td title={item.path} className={styles.path}><bdi>{item.path}</bdi></td>
          <td title={item.description}>{item.description || '—'}</td>
          {actions.detailed && <><td>{item.match_percent != null ? item.match_percent.toFixed(1) + '%' : item.score?.toFixed(3) ?? '—'}</td>
            <td>{(item.size / 1048576).toFixed(2)} MB</td></>}
          <td onClick={e => e.stopPropagation()}><button onClick={() => actions.similar(item)}>搜相似</button>
            <button onClick={() => copyPath(item)}>复制路径</button></td>
        </tr>;
      })}</tbody></table>
    </div>
  </section>;
}

export default function SoundLibrary({ actorId }: { actorId: string }) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'ai' | 'keyword'>('ai');
  const [api, setApi] = useState(false);
  const [detailed, setDetailed] = useState(true);
  const [primary, setPrimary] = useState<Pane>({ key: 0, query: root });
  const [comparisons, setComparisons] = useState<Pane[]>([]);
  const [volume, setVolume] = useState(1);
  const [current, setCurrent] = useState<Sound>();
  const [folders, setFolders] = useState<Result['folders']>([]);
  const [coverage, setCoverage] = useState<Coverage>();
  const [pageCategory, setPageCategory] = useState('');
  const [facets, setFacets] = useState<Facet[]>([]);
  const [categories, setCategories] = useState<Facet[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [total, setTotal] = useState<number>();
  const [roots, setRoots] = useState<Facet[]>([]);
  const [chooser, setChooser] = useState(false);
  const [part, setPart] = useState(false);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [decoding, setDecoding] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState('');
  const [favorites, saveFavorites, favWarning] = useAccountList<Sound>('sounds.fav.' + actorId);
  const [history, saveHistory, historyWarning] = useAccountList<Query>('sounds.history.' + actorId);
  const [pixels, setPixels] = useState(new Map<string, Uint8Array>());
  const remember = useCallback((id: string, data: Uint8Array) => setPixels(previous => {
    const next = new Map(previous);
    if (next.size >= 120) next.delete(next.keys().next().value!);
    return next.set(id, data);
  }), []);
  const sequence = useRef(0);
  const panels = useRef<HTMLDivElement>(null);
  const folder = primary.query.folder;

  const updateTree = useCallback((result: Result) => {
    if (primary.query.mode === 'ai') {
      const counts = new Map<string,number>();
      for (const item of result.items) {
        if (item.category) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
      }
      setPageCategory('');
      setFacets(Array.from(counts, ([name,count]) => ({ name, count })));
      return;
    }
    if (primary.query.mode !== 'keyword') return;
    setFolders(result.folders);
    if (!folder && !primary.query.q && !primary.query.category) {
      setTotal(result.total);
      setCoverage(result.coverage);
      setCategories(result.categories ?? []);
      setRoots(result.folders);
    }
  }, [folder, primary.query]);

  function search(query: Query) {
    setNotice('');
    setPageCategory('');
    setFacets([]);
    setInput(query.q);
    // Browsing the full library uses the keyword endpoint without changing the next text search.
    if (query.mode === 'ai' || (query.mode === 'keyword' && (query.q || query.folder || query.category))) {
      setMode(query.mode);
    }
    setPrimary({ key: ++sequence.current, query });
    setFolders(query.mode === 'keyword' ? [] : roots);
    if (query.q) saveHistory([query, ...history.filter(h => h.q !== query.q || h.mode !== query.mode || h.folder !== query.folder || h.category !== query.category)].slice(0, 25));
    panels.current?.scrollTo({ left: 0 });
  }

  async function upload(file?: File) {
    if (!file || decoding) return;
    setDecoding(true);
    setNotice('正在本地读取参考音频…');
    try {
      const wav = await referenceAudio(file);
      const region = part ? { start: Number(start), end: Number(end) } : undefined;
      if (region && (!start || !end || !(0 <= region.start && region.start < region.end))) {
        throw Error('请填写有效的起止秒数');
      }
      compare({ ...root, mode: 'similar', wav, region, q: file.name });
    } catch (error) {
      setNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : '浏览器无法解码该音频。');
    } finally {
      setDecoding(false);
    }
  }

  function similar(sound: Sound, region?: Region) {
    compare({ ...root, mode: 'similar', sound, region });
  }

  function compare(query: Query) {
    setChooser(false);
    setNotice('');
    const pane: Pane = { key: ++sequence.current, query };
    setComparisons(previous => [...previous, pane]);
    requestAnimationFrame(() => panels.current?.scrollTo({ left: panels.current.scrollWidth }));
  }
  const actions: Actions = {
    favorites, current, pixels, detailed, similar, pageCategory,
    select: sound => { setCurrent(sound); setNotice(''); },
    favorite: item => saveFavorites(favorites.some(f => f.id === item.id)
      ? favorites.filter(f => f.id !== item.id) : [item, ...favorites]),
  };
  return <main className={styles.shell}>
    <header className={styles.header}>
      <h1><AudioLines color="#73d5bd"/>YouDoo Sound</h1>
      <span>音效库</span>
      {coverage && <small>本库已分析 {coverage.ready.toLocaleString()} · 待分析 {(coverage.total - coverage.ready).toLocaleString()}</small>}
      {total != null && <small>● 已扫描 {total.toLocaleString()} 条</small>}
      <button aria-pressed={detailed} onClick={() => setDetailed(!detailed)}>详细列</button>
      <button aria-expanded={api} onClick={() => setApi(!api)}>{api ? '收起 API' : '免费 API'}</button>
    </header>
    {api && <div className={styles.api}><MemberApiAccess actorId={actorId} soundOnly /></div>}
    <form className={styles.search} onSubmit={e => {
      e.preventDefault();
      const q = input.trim();
      search({ q, category: mode === 'keyword' ? primary.query.category : undefined, folder: mode === 'keyword' ? folder : '', mode: q ? mode : 'keyword' });
    }}>
      <label><Search size={18}/><input value={input} maxLength={128} onChange={e => setInput(e.target.value)}
        placeholder={mode === 'ai' ? '用一句话描述想找的声音' : '搜索当前目录中的文件名'} aria-label="搜索音效"/>
        {input && <button type="button" aria-label="清空搜索" onClick={() => search(root)}><X size={16}/></button>}
      </label>
      <select value={mode} aria-label="搜索模式" onChange={e => setMode(e.target.value === 'ai' ? 'ai' : 'keyword')}>
        <option value="ai">AI 语义</option><option value="keyword">关键词</option>
      </select>
      <button className={styles.gold}>文字搜声</button>
      <button type="button" aria-expanded={chooser} onClick={() => setChooser(!chooser)}>以声搜声</button>
    </form>
    {chooser && <div className={styles.reference} onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files[0]); }}>
      <input hidden type="file" ref={picker} accept="audio/*" onChange={e => {
        void upload(e.target.files?.[0]);
        e.target.value = '';
      }}/>
      <label><input type="checkbox" checked={part} onChange={e => setPart(e.target.checked)}/>仅搜选区</label>
      {part && <>
        <input type="number" step="any" min="0" value={start} aria-label="参考起点（秒）" placeholder="起始秒" onChange={e => setStart(e.target.value)}/>
        <input type="number" step="any" min="0" value={end} aria-label="参考终点（秒）" placeholder="结束秒" onChange={e => setEnd(e.target.value)}/>
      </>}
      <button disabled={decoding} className={styles.gold} onClick={() => picker.current?.click()}>选择参考音频</button>
      <span>或拖入文件 · 发送整条至公司音效服务，最长 120 秒，不入库</span>
      {current && <button onClick={() => similar(current)}>用当前音效搜索</button>}
      <button aria-label="关闭" onClick={() => setChooser(false)}><X size={14}/></button>
    </div>}
    {(notice || favWarning || historyWarning) && <div role="status">{notice || favWarning || historyWarning}</div>}
    <div className={styles.body}>
      <aside className={styles.tree}>
        <h2>音效库</h2>
        <button aria-pressed={primary.query.mode === 'favorites'} onClick={() => search({ ...root, mode: 'favorites' })}>♥ 收藏夹 · {favorites.length}</button>
        <button aria-pressed={!primary.query.category && !folder && primary.query.mode === 'keyword'} onClick={() => search(root)}>▾　全部音效库<small>{total?.toLocaleString()}</small></button>
        {folder && <button onClick={() => search({ ...root, category: primary.query.category, folder: folder.split('/').slice(0,-1).join('/') })}>↑ 上一级</button>}
        <div>{folders.map(f => <button key={f.name} title={f.name} onClick={() => search({ ...root, category: primary.query.category, folder: [folder, f.name].filter(Boolean).join('/'), q: primary.query.mode === 'keyword' ? primary.query.q : '' })}>
          <span>▸ {f.name}</span><small>{f.count.toLocaleString()}</small>
        </button>)}</div>
        <nav>
          <button aria-pressed={!showHistory} onClick={() => setShowHistory(false)}>UCS 分类</button>
          <button aria-pressed={showHistory} onClick={() => setShowHistory(true)}>搜索历史</button>
        </nav>
        {!showHistory ? <div>
          {!!facets.length && <>
            <button aria-pressed={!pageCategory} onClick={() => setPageCategory('')}>本页全部</button>
            {facets.map(c => <button key={c.name} aria-pressed={pageCategory === c.name}
              onClick={() => setPageCategory(c.name)}><span>{c.name}</span><small>{c.count}</small></button>)}
          </>}
          {!facets.length && !categories.length && <small>暂无分类数据</small>}
          {!facets.length && categories.map(c => <button key={c.name} aria-pressed={primary.query.category === c.name}
            onClick={() => search({ ...root, category: c.name })}><span>{c.name}</span><small>{c.count.toLocaleString()}</small></button>)}
        </div> : <div>{history.map((item,i) => <button key={i} onClick={() => search(item)}><span>{item.q}</span><small>{item.mode === 'ai' ? 'AI' : '关键词'}</small></button>)}</div>}
      </aside>
      <div className={styles.panels} ref={panels}>
        <Results key={primary.key} query={primary.query} actions={actions} folders={updateTree}/>
        {comparisons.map(p => <Results key={p.key} query={p.query} actions={actions}
          close={() => setComparisons(items => items.filter(item => item.key !== p.key))}/>)}
      </div>
    </div>
    {current ? <WavePlayer key={current.id + ':' + current.start} sound={current} volume={volume} setVolume={setVolume} similar={similar} remember={remember}/>
      : <footer className={styles.empty}>点击音效试听 · Ctrl 或 ⌘ 点击搜相似 · 拖动波形框选片段</footer>}
  </main>;
}
