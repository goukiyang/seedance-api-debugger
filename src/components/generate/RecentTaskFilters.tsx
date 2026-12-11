'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ResourceLibraryPicker } from '@/components/ResourceLibraryPicker';
import type { RecentTaskFilter } from '@/lib/video/recent-task-filters';
import styles from './RecentTaskFilters.module.css';

type Mode = RecentTaskFilter['mode'];

const modes = [
  { mode: 'liked', label: '点赞' },
  { mode: 'references', label: '参考图' },
  { mode: 'prompt', label: '关键词' },
] as const;

export function RecentTaskFilters({ filter, onChange }: {
  filter: RecentTaskFilter | null;
  onChange: (filter: RecentTaskFilter | null) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [prompt, setPrompt] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const referenceButton = useRef<HTMLButtonElement>(null);
  const confirmedReferences = useRef(false);

  useEffect(() => {
    if (mode === 'prompt') promptInput.current?.focus();
  }, [mode]);

  function selectMode(next: Mode) {
    if (next !== mode) {
      setMode(next);
      setPrompt('');
      if (next !== 'liked' && filter) onChange(null);
    }
    if (next === 'liked' && filter?.mode !== 'liked') onChange({ mode: 'liked' });
    if (next === 'references') {
      confirmedReferences.current = false;
      setPickerOpen(true);
    }
    if (next === 'prompt') promptInput.current?.focus();
  }

  function clear() {
    setMode(null);
    setPrompt('');
    if (filter) onChange(null);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (prompt.length > 0) onChange({ mode: 'prompt', prompt });
  }

  return <div className={styles.bar}>
    <div className={styles.toolbar}>
      <div className={styles.segments} role="group" aria-label="最近任务筛选">
        {modes.map(option => <button
          key={option.mode}
          ref={option.mode === 'references' ? referenceButton : undefined}
          type="button"
          aria-pressed={mode === option.mode}
          aria-haspopup={option.mode === 'references' ? 'dialog' : undefined}
          onClick={() => selectMode(option.mode)}
        >
          {option.label}{option.mode === 'references' && filter?.mode === 'references' ? `（${filter.keys.length}）` : ''}
        </button>)}
      </div>
      {mode && <button type="button" className={styles.clear} onClick={clear}>清除筛选</button>}
    </div>

    {mode === 'prompt' && <form className={styles.search} onSubmit={search}>
      <textarea
        ref={promptInput}
        aria-label="完整提示词"
        placeholder="输入完整提示词"
        rows={1}
        value={prompt}
        onChange={event => setPrompt(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
      <button type="submit" disabled={!prompt.length}>搜索</button>
    </form>}

    {pickerOpen && <ResourceLibraryPicker
      open
      target="video-task-filter"
      contextKey="recent-video-tasks"
      title="选择参考图"
      confirmLabel="确认筛选"
      maxSelection={9}
      currentCount={0}
      currentAssetIds={[]}
      onClose={() => {
        setPickerOpen(false);
        if (!confirmedReferences.current && filter?.mode !== 'references') setMode(null);
        referenceButton.current?.focus();
      }}
      onConfirm={async keys => {
        confirmedReferences.current = true;
        onChange({ mode: 'references', keys });
      }}
    />}
  </div>;
}
