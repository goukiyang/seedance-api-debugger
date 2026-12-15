'use client';
import { useEffect, useState } from 'react';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { skillError, skillRequest } from '@/app/tools/ai-skills/client';
import { optimizationFeedback } from '@/lib/ai-skills/prompt-optimization-contract';
import { PromptGroupHistory } from './PromptGroupPicker';
import { parseVideoPromptGroupRefs, type VideoPromptGroupRef } from '@/lib/video/prompt-groups';
export function TaskPromptGroupOrigin({ taskId }: { taskId: string | null }) {
  const { user, sessionChanged } = useAppSession();
  const key = JSON.stringify([user?.id, taskId, sessionChanged]);
  const [state, setState] = useState<{ key: string; refs: VideoPromptGroupRef[] }>({ key: '', refs: [] });
  useEffect(() => {
    if (!taskId || !user?.id || sessionChanged) return;
    const controller = new AbortController();
    void fetch(`/api/tasks/${encodeURIComponent(taskId)}/prompt-groups`, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted) setState({ key, refs: parseVideoPromptGroupRefs(data.refs) });
    }).catch(() => undefined);
    return () => controller.abort();
  }, [key, taskId, user?.id, sessionChanged]);
  return <>
    {state.key === key && state.refs.length > 0 && <PromptGroupHistory refs={state.refs} label="生成来源 · 提示词组" />}
    {taskId && <TaskOptimizationFeedback taskId={taskId} />}
  </>;
}

export function TaskOptimizationFeedback({ taskId }: { taskId: string }) {
  const { user, sessionChanged } = useAppSession();
  if (!user?.ai_skills || sessionChanged) return null;
  return <OptimizationFeedback key={JSON.stringify([user.id, taskId])} taskId={taskId} />;
}

function OptimizationFeedback({ taskId }: { taskId: string }) {
  type Detail = { skill: string; version: number; editedAgain: boolean; feedback: string | null; canSubmit: boolean };
  const [detail, setDetail] = useState<Detail | null>(null);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void skillRequest<Detail | null>(`/api/prompt-optimizations/feedback?taskId=${encodeURIComponent(taskId)}`, {
      signal: controller.signal,
    }).then(value => { if (!controller.signal.aborted) { setDetail(value); setCode(value?.feedback || ''); } }).catch(() => undefined);
    return () => controller.abort();
  }, [taskId]);
  if (!detail) return null;
  return <section aria-label="提示词优化来源">
    <p>提示词优化 · {detail.skill} v{detail.version}{detail.editedAgain && ' · 应用后编辑过'}</p>
    {detail.canSubmit && <form onSubmit={async event => {
      event.preventDefault();
      if (!code || busy) return;
      setBusy(true); setNotice('');
      try {
        await skillRequest('/api/prompt-optimizations/feedback', { method: 'POST', body: { taskId, code } });
        setNotice('反馈已保存。');
      } catch (error) { setNotice(skillError(error)); }
      finally { setBusy(false); }
    }}>
      <label>优化反馈 <select value={code} onChange={event => setCode(event.target.value)}>
        <option value="">选择问题</option>
        {Object.entries(optimizationFeedback).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select></label>
      <button className="btn btn-secondary" type="submit" disabled={!code || busy}>保存反馈</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
