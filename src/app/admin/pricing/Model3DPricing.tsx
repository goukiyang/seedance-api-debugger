'use client';
import { useEffect, useState } from 'react';
import type { Model3DSettings } from '@/lib/model3d/settings';
export function Model3DPricing({ actorId }: { actorId: string }) {
  const [settings, setSettings] = useState<Model3DSettings | null>(null);
  const [rate, setRate] = useState(''), [cap, setCap] = useState('300');
  const [memberId, setMemberId] = useState(''), [memberCap, setMemberCap] = useState('');
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/admin/model3d/settings', { cache: 'no-store', signal: abort.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || '3D 费率读取失败');
      setSettings(data); setRate(data.pointsPerCredit == null ? '' : String(data.pointsPerCredit)); setCap(String(data.dailyCredits));
    }).catch(error => { if (!abort.signal.aborted) setMessage(error.message); });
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
    {message && <p role="status">{message}</p>}
  </section>;
}
