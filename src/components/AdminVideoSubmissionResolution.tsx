'use client';
import { useState } from 'react';

export function AdminVideoSubmissionResolution({ taskId, refresh }: { taskId: string; refresh: () => void }) {
  const [outcome, setOutcome] = useState('failed');
  const [providerTaskId, setProviderTaskId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function resolve() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/submission`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ outcome, providerTaskId, reason }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '判定未完成，请刷新原任务');
      setMessage('判定已保存'); refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : '判定未完成'); }
    finally { setBusy(false); }
  }
  return <details><summary>管理员人工判定</summary>
    <select className="input" aria-label="判定结果" value={outcome} onChange={event => setOutcome(event.target.value)} disabled={busy}>
      <option value="failed">失败并按原来源退还预留</option><option value="succeeded">接回成功的服务商任务</option>
    </select>
    {outcome === 'succeeded' && <input className="input" aria-label="服务商任务号" value={providerTaskId} onChange={event => setProviderTaskId(event.target.value)} disabled={busy} />}
    <input className="input" aria-label="判定理由" placeholder="判定理由（写入操作记录）" maxLength={400} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} />
    <button className="btn btn-secondary" type="button" disabled={busy || !reason.trim() || outcome === 'succeeded' && !providerTaskId.trim()} onClick={() => void resolve()}>{busy ? '保存中…' : '保存人工判定'}</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
