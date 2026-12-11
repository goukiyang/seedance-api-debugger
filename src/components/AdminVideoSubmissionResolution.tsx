'use client';
import { useState } from 'react';

export function AdminVideoSubmissionResolution({ taskId, refresh }: { taskId: string; refresh: () => void }) {
  const [outcome, setOutcome] = useState('succeeded');
  const [providerConfirmedNotAccepted, setProviderConfirmedNotAccepted] = useState(false);
  const [providerTaskId, setProviderTaskId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function resolve() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch(`/api/admin/tasks/${encodeURIComponent(taskId)}/submission`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ outcome, providerTaskId, reason, providerConfirmedNotAccepted }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '判定未完成，请刷新原任务');
      setMessage('判定已保存'); refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : '判定未完成'); }
    finally { setBusy(false); }
  }
  return <details><summary>管理员人工判定</summary>
    <select className="input" aria-label="判定结果" value={outcome} onChange={event => { setOutcome(event.target.value); setProviderConfirmedNotAccepted(false); }} disabled={busy}>
      <option value="succeeded">接回服务商原任务</option><option value="failed">确认未受理，结束并释放预留</option>
    </select>
    {outcome === 'succeeded' && <input className="input" aria-label="服务商任务号" value={providerTaskId} onChange={event => setProviderTaskId(event.target.value)} disabled={busy} />}
    <input className="input" aria-label="判定理由" placeholder="判定理由（写入操作记录）" maxLength={400} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} />
    {outcome === 'failed' && <label><input type="checkbox" checked={providerConfirmedNotAccepted} disabled={busy}
      onChange={event => setProviderConfirmedNotAccepted(event.target.checked)} /> 已取得服务商明确未受理的原号证据</label>}
    <button className="btn btn-secondary" type="button" disabled={busy || !reason.trim()
      || (outcome === 'succeeded' ? !providerTaskId.trim() : !providerConfirmedNotAccepted)} onClick={() => void resolve()}>{busy ? '保存中…' : '保存人工判定'}</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
