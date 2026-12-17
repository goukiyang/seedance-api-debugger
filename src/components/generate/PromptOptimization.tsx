'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Sparkles, X } from 'lucide-react';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { skillError, skillRequest } from '@/app/tools/ai-skills/client';
import { SkillImport } from '@/app/tools/ai-skills/import-skill';
import { optimizationStrengths, sameVideoPromptContext, type OptimizationStrength, type PromptOptimizationHistoryItem, type PromptOptimizationRun,
  type PromptOptimizationApplication, type VideoPromptContext, type VideoSkillChoice } from '@/lib/ai-skills/prompt-optimization-contract';
import { MAX_GENERATION_PROMPT_CHARS } from '@/lib/prompt/limits';

export type PromptOptimizationAction = 'run' | 'choose';

type Props = {
  initialAction?: PromptOptimizationAction;
  groupActions?: { run: () => void; choose: (openPersonal: () => void) => void };
  ownerId: string;
  currentApplicationId?: string;
  context: VideoPromptContext;
  disabled: boolean;
  onApply: (prompt: string, application: PromptOptimizationApplication | null) => void;
};

const endpoint = '/api/prompt-optimizations';
const historyStatus = { running: '执行中', succeeded: '已完成', failed: '未通过', unknown: '待核对', cancelled: '已取消' } as const;

export function PromptOptimization({ ownerId, currentApplicationId, context, disabled, onApply, initialAction, groupActions }: Props) {
  const latest = useRef(context);
  useLayoutEffect(() => { latest.current = context; }, [context]);
  const receiptScope = ['sd2:prompt-optimization:v1', ownerId, context.projectId, context.workspaceId, context.groupKey];
  const storageKey = JSON.stringify(context.targetGroup ? [...receiptScope, context.targetGroup] : receiptScope);
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<VideoSkillChoice[]>([]);
  const [filter, setFilter] = useState('');
  const [manual, setManual] = useState<VideoSkillChoice | null>(null);
  const [strength, setStrength] = useState<OptimizationStrength>('standard');
  const [result, setResult] = useState<PromptOptimizationRun | null>(null);
  const [candidate, setCandidate] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [history, setHistory] = useState<PromptOptimizationHistoryItem[] | null>(null);
  const [readingHistory, setReadingHistory] = useState(false);
  const [pendingKey, setPendingKey] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  const applyingRef = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const needsInput = !context.prompt.trim() || !context.projectId || !context.workspaceId || !context.model;
  const stale = Boolean(result && (!sameVideoPromptContext({ ...result.scope, prompt: result.application?.prompt ?? result.original }, context)
    || result.application && result.application.id !== currentApplicationId));

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  useEffect(() => {
    try { setPendingKey(localStorage.getItem(storageKey) || ''); } catch { /* Run history remains available. */ }
  }, [storageKey]);

  function retain(key: string) {
    setPendingKey(key);
    try { localStorage.setItem(storageKey, key); } catch { /* Run history remains available. */ }
  }

  function clearReceipt(key: string) {
    setPendingKey(current => current === key ? '' : current);
    try {
      if (localStorage.getItem(storageKey) === key) localStorage.removeItem(storageKey);
    } catch { /* Run history remains available. */ }
  }

  function close() {
    if (applyingRef.current) return;
    setOpen(false);
  }
  useDialogDismiss({ open, dialogRef, dismissSurfaceRef: backdropRef, onDismiss: close });

  async function listChoices() {
    const captured = latest.current;
    if (!captured.projectId || !captured.model) {
      setMessage('请先选择项目和视频模型。');
      return;
    }
    setChoosing(true); setMessage('');
    const query = new URLSearchParams({ projectId: captured.projectId, model: captured.model, referenceMode: captured.referenceMode });
    try {
      const items = await skillRequest<VideoSkillChoice[]>(`${endpoint}?${query}`);
      if (captured.projectId === latest.current.projectId && captured.model === latest.current.model
        && captured.referenceMode === latest.current.referenceMode) setChoices(items);
    } catch (error) { setMessage(skillError(error)); }
    finally { setChoosing(false); }
  }

  function showChoices() {
    setOpen(true);
    void listChoices();
  }

  function acceptRun(run: PromptOptimizationRun) {
    if (!mounted.current) return;
    setResult(run);
    setCandidate(run.application?.prompt ?? run.result?.optimizedPrompt ?? '');
    if (run.status !== 'running' && run.status !== 'unknown') clearReceipt(run.requestKey);
    setMessage(run.error || (run.status === 'running' ? '原优化仍在执行。' : ''));
  }

  async function openRun(url: string) {
    if (submitting.current || applyingRef.current) return;
    submitting.current = true;
    setBusy(true); setMessage(''); setOpen(true);
    try { acceptRun(await skillRequest<PromptOptimizationRun>(url)); }
    catch (error) { setMessage(skillError(error)); }
    finally { submitting.current = false; setBusy(false); }
  }

  function checkOriginal() {
    if (pendingKey) return openRun(`${endpoint}?requestKey=${encodeURIComponent(pendingKey)}`);
  }

  async function readHistory() {
    setReadingHistory(true); setMessage('');
    try {
      const query = new URLSearchParams({ history: '1', projectId: context.projectId });
      if (context.targetGroup) query.set('groupId', context.targetGroup.groupId);
      setHistory(await skillRequest<PromptOptimizationHistoryItem[]>(`${endpoint}?${query}`));
    } catch (error) { setMessage(skillError(error)); }
    finally { setReadingHistory(false); }
  }

  async function cancelRun() {
    if (!pendingKey) return;
    const key = pendingKey;
    try {
      const run = await skillRequest<PromptOptimizationRun>(endpoint, { method: 'PATCH', body: { action: 'cancel', requestKey: key } });
      acceptRun(run);
      if (run.status === 'cancelled') setMessage('优化已取消，提示词已保留。');
    } catch (error) {
      setMessage(skillError(error));
    }
  }

  async function start() {
    if (disabled || needsInput || submitting.current || applyingRef.current) return;
    let originalKey = pendingKey;
    try { originalKey = localStorage.getItem(storageKey) || originalKey; } catch { /* Use the in-page receipt. */ }
    if (originalKey) {
      setPendingKey(originalKey);
      await openRun(`${endpoint}?requestKey=${encodeURIComponent(originalKey)}`);
      return;
    }
    setOpen(true); setMessage(''); setResult(null); setCandidate('');
    const requestAbort = new AbortController();
    controller.current = requestAbort;
    submitting.current = true;
    setBusy(true);
    const snapshot = latest.current;
    const requestKey = crypto.randomUUID();
    retain(requestKey);
    try {
      const run = await skillRequest<PromptOptimizationRun>(endpoint, {
        method: 'POST', signal: requestAbort.signal,
        body: { context: snapshot, requestKey, versionId: manual?.versionId ?? null, strength },
      });
      acceptRun(run);
    } catch (error) {
      if (mounted.current && error instanceof Error && 'status' in error && [400, 403, 404, 409, 422].includes(Number(error.status))) clearReceipt(requestKey);
      if (!requestAbort.signal.aborted) setMessage(skillError(error));
    } finally {
      if (controller.current === requestAbort) controller.current = null;
      setBusy(false); submitting.current = false;
    }
  }

  useEffect(() => {
    if (!initialAction) return;
    const frame = requestAnimationFrame(() => {
      if (initialAction === 'run' && !disabled && !needsInput) void start();
      else showChoices();
    });
    return () => cancelAnimationFrame(frame);
    // The group editor mounts this control after loading the selected group's draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAction]);

  async function apply(action: 'apply' | 'undo') {
    if (!result || stale || applyingRef.current || submitting.current || disabled) return;
    const snapshot = latest.current;
    const runId = result.id;
    applyingRef.current = true;
    setApplying(true); setMessage('');
    try {
      const response = await skillRequest<{ prompt: string; applicationId?: string }>(`${endpoint}/${runId}`, {
        method: 'PATCH', body: { action, context: snapshot, prompt: candidate },
      });
      if (!mounted.current) return;
      if (!sameVideoPromptContext(snapshot, latest.current)) {
        setMessage('等待期间提示词或任务参数已变化，当前编辑未被覆盖。');
        return;
      }
      onApply(response.prompt, response.applicationId ? { id: response.applicationId,
        projectId: snapshot.projectId, workspaceId: snapshot.workspaceId, groupKey: snapshot.groupKey } : null);
      setResult(previous => previous ? { ...previous, application: response.applicationId
        ? { id: response.applicationId, prompt: response.prompt } : null } : null);
      setMessage(action === 'apply' ? '已应用到当前提示词，可在这里撤销。' : '已撤销，原提示词已恢复。');
    } catch (error) { setMessage(skillError(error)); }
    finally { applyingRef.current = false; setApplying(false); }
  }

  const disableReason = !context.prompt.trim() ? context.assetKeys.length
    ? '当前线路只优化文字。请先填写要优化的提示词。' : '请先填写提示词'
    : '请先选择项目和视频模型';
  return <>
    <span style={{ display: 'inline-flex', alignItems: 'center' }}>
      <button type="button" className="composer-prompt-tool-button"
        disabled={disabled || (!groupActions && needsInput) || busy || applying}
        title={groupActions ? '优化当前提示词组' : needsInput ? disableReason : manual?.name || '智能匹配'}
        onClick={() => groupActions ? groupActions.run() : void start()}><Sparkles size={13} aria-hidden="true" />{busy ? '优化中' : '一键优化'}</button>
      <button type="button" className="composer-prompt-tool-button" aria-label="选择优化技能"
        aria-haspopup="dialog" disabled={disabled || applying}
        onClick={() => groupActions ? groupActions.choose(showChoices) : showChoices()}><ChevronDown size={13} /></button>
    </span>
    {open && createPortal(<div ref={backdropRef} className="composer-prompt-expanded-overlay" role="presentation"
      onClick={event => event.stopPropagation()}>
      <section ref={dialogRef} className="composer-prompt-expanded-panel" role="dialog" aria-modal="true" aria-label="一键优化">
        <div className="composer-prompt-expanded-head">
          <span>一键优化</span>
          <button type="button" className="composer-prompt-icon-button" disabled={applying}
            onClick={close} aria-label="关闭优化"><X size={16} /></button>
        </div>
        <div style={{ padding: 12, overflow: 'auto', display: 'grid', gap: 10 }}>
          <div className="composer-prompt-tools">
            <label>力度 <select value={strength} disabled={busy || applying}
              onChange={event => setStrength(event.target.value as OptimizationStrength)}>
              {Object.entries(optimizationStrengths).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <button type="button" className="composer-prompt-tool-button" disabled={busy || applying}
              onClick={() => { setManual(null); setFilter(''); }}>智能匹配</button>
            <Link href="/tools/ai-skills">AI 技能中心</Link>
            <button type="button" className="composer-prompt-tool-button" disabled={!context.projectId || readingHistory || busy || applying}
              onClick={() => history ? setHistory(null) : void readHistory()}>{history ? '关闭历史' : '项目优化历史'}</button>
          </div>
          <SkillImport />
          {history && <div aria-label="项目优化历史">
            {history.length ? history.map(item => <button type="button" key={item.id} className="composer-prompt-tool-button"
              disabled={busy || applying} onClick={() => void openRun(`${endpoint}/${item.id}`)}>
              {item.skill} v{item.version} · {historyStatus[item.status]} · {new Date(item.createdAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}
            </button>) : <p>当前项目没有优化记录。</p>}
          </div>}
          <label>搜索技能 <input value={filter} disabled={busy || applying} onChange={event => setFilter(event.target.value)} /></label>
          <label>选择技能 <select value={manual?.versionId || ''} disabled={busy || applying || choosing}
            onChange={event => setManual(choices.find(choice => choice.versionId === event.target.value) || null)}>
            <option value="">智能匹配</option>
            {choices.filter(choice => choice.versionId === manual?.versionId || (choice.name + choice.description).includes(filter.trim()))
              .sort((a, b) => Number(b.favorite) - Number(a.favorite)
                || (b.lastUsedAt || '').localeCompare(a.lastUsedAt || '') || a.name.localeCompare(b.name, 'zh-CN'))
              .map(choice => <option key={choice.versionId} value={choice.versionId}>{choice.favorite ? '★ ' : ''}{choice.name} · v{choice.version}{choice.lastUsedAt ? ' · 最近使用' : ''}</option>)}
          </select></label>
          {needsInput && <p>{disableReason}</p>}
          {busy && <p role="status">正在优化，当前提示词会保留。</p>}
          {stale && <p role="status">当前提示词或任务参数已变化，原结果只供查看。请重新优化。</p>}
          {message && <p role="status">{message}</p>}
          {result?.result && <>
            <p>{result.skill.name} · v{result.skill.version} · {result.model}{result.reasoningEffort === 'high' ? ' · 高推理' : ''}
              {result.durationMs === null ? '' : ` · ${(result.durationMs / 1000).toFixed(1)} 秒`}</p>
            <p>{result.result.matchReason}</p>
            <label>原文 <textarea className="composer-prompt-textarea" rows={4} value={result.original} readOnly /></label>
            <label>优化结果 <textarea className="composer-prompt-textarea" rows={5} value={candidate} maxLength={MAX_GENERATION_PROMPT_CHARS}
              disabled={busy || applying || Boolean(result.application)} onChange={event => setCandidate(event.target.value)} /></label>
            <ul>{[...result.result.changes, ...result.result.warnings, ...result.result.validation.issues]
              .map((entry, index) => <li key={index}>{entry}</li>)}</ul>
          </>}
        </div>
        <div className="composer-prompt-expanded-actions">
          <button type="button" className="composer-prompt-tool-button" disabled={applying} onClick={close}>取消</button>
          {!!pendingKey && <button type="button" className="composer-prompt-tool-button" disabled={busy || applying}
            onClick={() => void checkOriginal()}>核对原优化</button>}
          {!!pendingKey && <button type="button" className="composer-prompt-tool-button" disabled={applying}
            onClick={() => void cancelRun()}>取消执行</button>}
          <button type="button" className="composer-prompt-tool-button" disabled={disabled || needsInput || busy || applying}
            onClick={() => void start()}>{pendingKey ? '继续核对' : result ? '重新优化' : '开始优化'}</button>
          {result?.result && <button type="button" className="composer-prompt-tool-button" onClick={() => {
            void navigator.clipboard.writeText(candidate).then(() => setMessage('已复制'), () => setMessage('复制失败，请手动选择结果。'));
          }}>复制</button>}
          {result?.application ? <button type="button" className="composer-prompt-confirm-button" disabled={stale || applying || disabled}
            onClick={() => void apply('undo')}>撤销应用</button>
            : result?.result && <button type="button" className="composer-prompt-confirm-button"
              disabled={stale || applying || disabled || !candidate.trim() || result.result.validation.status === 'blocked'}
              onClick={() => void apply('apply')}>应用</button>}
        </div>
      </section>
    </div>, document.body)}
  </>;
}
