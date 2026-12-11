'use client';
import { useEffect, useState } from 'react';
import type { Model3DSettings } from '@/lib/model3d/settings';
import UserIdentityBadge from '@/components/UserIdentityBadge';
import type { DisplayUser } from '@/lib/users/display';
export function Model3DPricing({ actorId }: { actorId: string }) {
  const [settings, setSettings] = useState<Model3DSettings | null>(null);
  const [rate, setRate] = useState(''), [cap, setCap] = useState('300');
  const [memberId, setMemberId] = useState(''), [memberCap, setMemberCap] = useState('');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<{ approvalId: string; name: string; user: DisplayUser }[]>([]);
  const loadMembers = (signal?: AbortSignal) => fetch('/api/admin/model3d/access', { cache: 'no-store', signal }).then(async response => {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || '3D 成员读取失败');
    setMembers(data.members);
  });
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/admin/model3d/settings', { cache: 'no-store', signal: abort.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '3D 费率读取失败');
      setSettings(data); setRate(data.pointsPerCredit == null ? '' : String(data.pointsPerCredit)); setCap(String(data.dailyCredits));
    }).catch(error => { if (!abort.signal.aborted) setMessage(error.message); });
    loadMembers(abort.signal).catch(error => { if (!abort.signal.aborted) setMessage(error.message); });
    return () => abort.abort();
  }, []);
  async function save() {
    if (!settings || busy) return;
    if (Boolean(memberId.trim()) !== Boolean(memberCap.trim())) {
      setMessage('成员 ID 与每日上限请一起填写，0 表示停止新建'); return;
    }
    setBusy(true); setMessage('');
    try {
      const overrides = { ...settings.memberDailyCredits };
      if (memberId.trim()) overrides[memberId.trim()] = Number(memberCap);
      const response = await fetch('/api/admin/model3d/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ pointsPerCredit: Number(rate), dailyCredits: Number(cap), memberDailyCredits: overrides, revision: settings.revision }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '保存失败');
      setSettings(data); setMessage('已保存，新报价开始生效');
    } catch (error) { setMessage(error instanceof Error ? error.message : '保存失败'); }
    finally { setBusy(false); }
  }
  async function revoke(member: { approvalId: string; name: string }) {
    if (busy || !window.confirm(`撤销 ${member.name} 的 3D 权限？视频和图片权限不受影响，已在生成的 3D 任务会照常完成。`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/model3d/access', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ approvalId: member.approvalId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '撤销失败');
      setMessage(`已撤销 ${member.name} 的 3D 权限`); await loadMembers();
    } catch (error) { setMessage(error instanceof Error ? error.message : '撤销失败'); }
    finally { setBusy(false); }
  }
  return <section className="card" style={{ maxWidth: 960, margin: '24px auto' }}>
    <h2>3D 生成</h2>
    <p>1 Tripo 积分折合的站内积分，仅在显式保存后用于新报价。</p>
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
      <label>站内积分 <input className="input" type="number" min="0.1" step="0.1" value={rate} onChange={e => setRate(e.target.value)} /></label>
      <label>成员每日 Tripo 积分上限 <input className="input" type="number" min="1" value={cap} onChange={e => setCap(e.target.value)} /></label>
    </div>
    <details><summary>单独设置成员上限</summary>
      <label>成员 ID <input className="input" value={memberId} onChange={e => setMemberId(e.target.value)} /></label>
      <label>每日 Tripo 积分（0 为停止新建）<input className="input" type="number" min="0" value={memberCap} onChange={e => setMemberCap(e.target.value)} /></label>
    </details>
    <button type="button" className="btn btn-primary" disabled={!settings || busy} onClick={() => void save()}>{busy ? '保存中…' : '保存 3D 费率与额度'}</button>
    <details><summary>已开通 3D 的成员（{members.length}）</summary>
      {members.length ? <ul>{members.map(m => <li key={m.approvalId} style={{ display: 'flex', alignItems: 'center', gap: 12 }}><UserIdentityBadge user={m.user} size="sm" />
        <button type="button" className="btn" disabled={busy} onClick={() => void revoke(m)}>撤销 3D 权限</button></li>)}</ul> : <p>暂无</p>}
    </details>
    {message && <p role="status">{message}</p>}
  </section>;
}
