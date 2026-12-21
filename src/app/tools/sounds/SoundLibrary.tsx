'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, Check, ChevronLeft, ChevronRight, Code2, Copy, Folder, FolderOpen, LoaderCircle, Pause, Play, Search, X } from 'lucide-react';
import MemberApiAccess from '@/app/account/MemberApiAccess';
import styles from './sounds.module.css';

type Sound = { id: string; path: string; size: number };
type Result = { total: number; items: Sound[]; folders: { name: string; count: number }[] };
const pageSize = 30;
const endpoint = '/api/v1/sounds';

export default function SoundLibrary({ actorId }: { actorId: string }) {
  const [input, setInput] = useState('');
  const [view, setView] = useState({ q: '', folder: '', offset: 0 });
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
  const { folder, q, offset } = view;
  const parts = folder ? folder.split('/') : [];

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ folder: view.folder, q: view.q, offset: String(view.offset), limit: String(pageSize) });
    async function load() {
      try {
        const response = await fetch(endpoint + '?' + params, { signal: controller.signal, cache: 'no-store' });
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

  function browse(nextFolder: string, term: string, from = 0) {
    setError('');
    setInput(term);
    setResult(undefined);
    setView({ folder: nextFolder, q: term.trim(), offset: from });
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
          aria-label="搜索音效" placeholder="搜索文件名或目录，例如 脚步、rain" />
        {input && <button type="button" aria-label="清空搜索" onClick={() => browse(folder, '')}><X size={16} /></button>}
        <button className={styles.submit}>搜索</button>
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
          onClick={() => browse(parts.slice(0, i + 1).join('/'), q)} title={name}>
          <FolderOpen size={17} /><span>{name}</span>
        </button>)}
        {result?.folders.map(child => <button key={child.name} title={child.name}
          onClick={() => browse(folder ? folder + '/' + child.name : child.name, q)}>
          <Folder size={16} /><span>{child.name}</span><small>{child.count.toLocaleString()}</small>
        </button>)}
      </aside>
      <section className={styles.results}>
        <div className={styles.summary}>
          {folder && <button aria-label="上一级" onClick={() => browse(parts.slice(0, -1).join('/'), q)}><ChevronLeft size={18} /></button>}
          <strong title={folder}>{parts.at(-1) || '全部音效'}</strong>
          {q && <button onClick={() => browse(folder, '')}>{q}<X size={14} /></button>}
          {result && <span>{result.total.toLocaleString()} 条</span>}
        </div>
        <div className={styles.rows} ref={list} aria-busy={!result && !error}>
          {error && <div className={styles.notice} role="alert">{error}<button onClick={() => browse(folder, q, offset)}>重试</button></div>}
          {!error && !result && <div className={styles.notice} role="status"><LoaderCircle className={styles.spin} />正在查询音效库…</div>}
          {result?.items.length === 0 && <div className={styles.notice}>当前范围没有匹配的音效。
            <button onClick={() => browse('', folder ? q : '')}>{folder ? '搜索全部目录' : '清空搜索'}</button></div>}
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
        {result && result.total > pageSize && <footer className={styles.pages}>
          <button aria-label="上一页" disabled={!offset} onClick={() => browse(folder, q, offset - pageSize)}><ChevronLeft size={18} /></button>
          {offset / pageSize + 1} / {Math.ceil(result.total / pageSize)}
          <button aria-label="下一页" disabled={offset + pageSize >= result.total} onClick={() => browse(folder, q, offset + pageSize)}><ChevronRight size={18} /></button>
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
