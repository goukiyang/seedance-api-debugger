'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, ChevronLeft, ChevronRight, Code2, Copy, Folder, FolderOpen, LoaderCircle, Pause, Play, Search, X } from 'lucide-react';
import MemberApiAccess from '@/app/account/MemberApiAccess';
import styles from './sounds.module.css';

type Sound = { id: string; path: string; size: number };
type Result = { total?: number; nextOffset?: number | null; fallback?: boolean | null; truncated?: boolean; skipped?: number; items: Sound[]; folders: { name: string; count: number }[] };
const pageSize = 30;
const endpoint = '/api/v1/sounds';

export default function SoundLibrary({ actorId }: { actorId: string }) {
  const [input, setInput] = useState('');
  const [view, setView] = useState({ q: '', folder: '', offset: 0, ai: false });
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [showApi, setShowApi] = useState(false);
  const [current, setCurrent] = useState<Sound>();
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [copied, setCopied] = useState('');
  const [copyError, setCopyError] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { folder, q, offset, ai } = view;
  const history = useRef<number[]>([]);
  const next = ai ? result?.nextOffset : offset + pageSize < (result?.total ?? 0) ? offset + pageSize : null;
  const parts = folder ? folder.split('/') : [];

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ folder: view.folder, q: view.q, offset: String(view.offset), limit: String(pageSize) });
    if (view.ai) params.delete('folder');
    async function load() {
      try {
        const response = await fetch(endpoint + (view.ai ? '/ai?' : '?') + params, { signal: controller.signal, cache: 'no-store' });
        if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('音效服务暂不可用。');
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || '暂时无法读取音效库。');
        if (!controller.signal.aborted) setResult(data);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '读取失败');
      }
    }
    void load();
    return () => controller.abort();
  }, [view]);

  function browse(nextFolder: string, term: string, from = 0, useAi = false) {
    if (!from) history.current = [];
    setError('');
    setInput(term);
    setResult(undefined);
    setView({ folder: nextFolder, q: term.trim(), offset: from, ai: useAi });
    list.current?.scrollTo(0, 0);
  }

  function listen(sound: Sound) {
    const player = audio.current!;
    if (current?.id === sound.id && !player.paused) {
      player.pause();
      return;
    }
    setAudioError('');
    if (current?.id !== sound.id || player.error) {
      setCurrent(sound);
      setBuffering(true);
      player.src = endpoint + '?preview=' + sound.id;
    }
    void player.play().catch(reason => {
      if (reason.name === 'AbortError') return;
      setBuffering(false);
      setAudioError('试听失败，请重试或检查音效库连接。');
    });
  }

  async function copy(sound: Sound) {
    setCopyError('');
    try {
      const path = '\\\\172.28.252.43\\游戏音效\\音效库\\' + sound.path.replaceAll('/', '\\');
      await navigator.clipboard.writeText(path);
      setCopied(sound.id);
      window.setTimeout(() => setCopied(value => value === sound.id ? '' : value), 1800);
    } catch {
      setCopyError('无法复制，请核对浏览器的剪贴板权限。');
    }
  }

  return <main className={styles.shell}>
    <header className={styles.header}>
      <h1><AudioLines size={27} />音效库</h1>
      <form onSubmit={event => { event.preventDefault(); browse(folder, input); }}>
        <Search size={18} />
        <input value={input} maxLength={128} onChange={event => setInput(event.target.value)}
          aria-label="搜索音效" placeholder="文件名或声音描述，如雨中踩过水洼" />
        {input && <button type="button" aria-label="清空搜索" onClick={() => browse(folder, '')}><X size={16} /></button>}
        <button type="submit">关键词</button>
        <button type="button" className={styles.submit} disabled={!input.trim() || (ai && !result && !error && input.trim() === q)}
          title="用 YouDoo Sound 搜索全部音效" onClick={() => browse(folder, input, 0, true)}>全库 AI 搜索</button>
      </form>
      <button className={styles.api} aria-expanded={showApi} onClick={() => setShowApi(!showApi)}>
        <Code2 size={17} />{showApi ? '收起 API' : '免费 API'}
      </button>
    </header>
    {showApi && <MemberApiAccess actorId={actorId} soundOnly />}
    <div className={styles.body}>
      <aside className={styles.tree} aria-label="音效目录">
        <button onClick={() => browse('', '')} aria-current={!folder}>
          <FolderOpen size={18} />全部音效
        </button>
        {parts.map((name, i) => <button key={i} aria-current={i === parts.length - 1}
          onClick={() => browse(parts.slice(0, i + 1).join('/'), ai ? '' : q)} title={name}>
          <FolderOpen size={17} /><span>{name}</span>
        </button>)}
        {result?.folders.map(child => <button key={child.name} title={child.name}
          onClick={() => browse(folder ? folder + '/' + child.name : child.name, q)}>
          <Folder size={16} /><span>{child.name}</span><small>{child.count.toLocaleString()}</small>
        </button>)}
      </aside>
      <section className={styles.results}>
        <div className={styles.summary}>
          {folder && !ai && <button aria-label="上一级" onClick={() => browse(parts.slice(0, -1).join('/'), q)}><ChevronLeft size={18} /></button>}
          <strong title={ai ? 'YouDoo Sound' : folder}>{ai ? '全库 AI 搜索' : parts.at(-1) || '全部音效'}</strong>
          {q && <button onClick={() => browse(folder, '')}>{q}<X size={14} /></button>}
          {result && <span>{ai ? '本页 ' + result.items.length : result.total?.toLocaleString()} 条</span>}
        </div>
        <div className={styles.rows} ref={list} aria-busy={!result && !error}>
          {ai && result && <div role="status" className={styles.aiStatus}>
            YouDoo Sound{result.fallback ? ' · 仅匹配文件资料' : ''}
            {result.skipped ? ' · ' + result.skipped + ' 条素材路径待更新' : ''}
            {result.truncated ? ' · 已达查询上限，请细化描述' : ''}
          </div>}
          {error && <div className={styles.notice} role="alert">{error}<button onClick={() => browse(folder, q, offset, ai)}>重试</button>
            {ai && <button onClick={() => browse(folder, q)}>改用关键词</button>}</div>}
          {!error && !result && <div className={styles.notice} role="status"><LoaderCircle className={styles.spin} />{ai ? 'YouDoo Sound 正在搜索全库…' : '正在查询音效库…'}</div>}
          {result?.items.length === 0 && !result.skipped && <div className={styles.notice}>当前范围没有匹配的音效。
            <button onClick={() => browse('', folder && !ai ? q : '')}>{folder && !ai ? '搜索全部目录' : '清空搜索'}</button></div>}
          {result?.items.map(sound => {
            const selected = current?.id === sound.id;
            const name = sound.path.split('/').pop()!;
            const parent = sound.path.slice(0, -name.length - 1);
            return <div className={styles.row} key={sound.id} data-selected={selected}>
              <button className={styles.play} onClick={() => listen(sound)} aria-label={(selected && playing ? '暂停 ' : '试听 ') + name}>
                {selected && buffering ? <LoaderCircle size={18} className={styles.spin} /> :
                  selected && playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
              </button>
              <div className={styles.file}>
                <button title={name} onClick={() => listen(sound)}>{name}</button>
                <button title={'进入目录 ' + parent} onClick={() => browse(parent, '')}>{parent}</button>
              </div>
              <small>{name.split('.').pop()?.toUpperCase()}</small>
              <span>{(sound.size / 1048576).toFixed(2)} MB</span>
              <button title="复制网盘路径" aria-label="复制网盘路径" onClick={() => void copy(sound)}>
                {copied === sound.id ? <Check size={18} /> : <Copy size={16} />}
              </button>
            </div>;
          })}
        </div>
        {copyError && <div role="alert">{copyError}</div>}
        {result && (offset > 0 || next != null) && <footer className={styles.pages}>
          <button aria-label="上一页" disabled={!offset} onClick={() => browse(folder, q, history.current.pop() ?? 0, ai)}><ChevronLeft size={18} /></button>
          {ai ? '第 ' + (history.current.length + 1) + ' 页' : (offset / pageSize + 1) + ' / ' + Math.ceil((result.total ?? 0) / pageSize)}
          <button aria-label="下一页" disabled={next == null} onClick={() => {
            if (next == null) return;
            history.current.push(offset);
            browse(folder, q, next, ai);
          }}><ChevronRight size={18} /></button>
        </footer>}
      </section>
    </div>
    <section className={styles.player} hidden={!current}>
      <AudioLines size={22} />
      <strong>{current?.path.split('/').pop()}</strong>
      <small role="status">{audioError || (buffering ? '正在载入…' : '试听前 30 秒')}</small>
      <audio controls ref={audio} onPlaying={() => { setPlaying(true); setBuffering(false); }}
        onPause={() => setPlaying(false)} onWaiting={() => setBuffering(true)}
        onError={() => { setPlaying(false); setBuffering(false); setAudioError('音频暂不可用，请重试。'); }} />
    </section>
  </main>;
}
