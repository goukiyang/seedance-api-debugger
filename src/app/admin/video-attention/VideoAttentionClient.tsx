'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageBanner from '@/components/PageBanner';
import { RelativeTime } from '@/components/RelativeTime';
import { AdminVideoSubmissionResolution } from '@/components/AdminVideoSubmissionResolution';

type Item = { id: string; provider: string; local_status: string; error_code: string | null; created_at: string; frozen_cost: number | null;
  error_message: string | null; delivery_error: string | null; delivery_status: string | null;
  user: { name: string; username: string } | null; video_delivery_jobs: Array<{ id: string; status: string; attempts: number; max_attempts: number }> };
export default function VideoAttentionClient() {
  const [items, setItems] = useState<Item[]>([]);
  const [total, setTotal] = useState(0), [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/admin/video-attention?page=${page}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '读取失败');
      setItems(data.items); setTotal(data.total);
    } catch (cause) { setError(cause instanceof Error ? cause.message : '读取失败'); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { void load(); }, [load]);
  async function retry(item: Item) {
    const job = item.video_delivery_jobs[0];
    setBusy(item.id); setError('');
    try {
      const response = await fetch(`/api/admin/video-attention/${encodeURIComponent(item.id)}/retry`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attempts: job.attempts, maxAttempts: job.max_attempts }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '重新交付未完成');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '重新交付未完成'); }
    finally { setBusy(null); }
  }
  return <main className="admin-users-page">
    <PageBanner eyebrow="管理员后台" title={`视频待处理 · ${total}`} actions={<Link className="btn btn-secondary" href="/admin/feedback">反馈管理</Link>} />
    <button className="btn btn-secondary" onClick={() => void load()} disabled={loading}>刷新</button>
    {loading && <p role="status">正在读取待处理视频…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !items.length && <p>当前没有待处理视频。</p>}
    {items.map(item => {
      const exhausted = item.video_delivery_jobs[0]?.status === 'failed' && item.video_delivery_jobs[0].attempts >= item.video_delivery_jobs[0].max_attempts;
      const unknown = item.local_status === 'submission_unknown' || item.error_code === 'IP_SUBMISSION_UNCONFIRMED';
      const ended = item.error_code === 'VIDEO_SUBMISSION_ENDED';
      return <section className="card" key={item.id} style={{ marginTop: 16, padding: 16 }}>
        <h2>{ended ? '已结束后收到服务商回执' : item.error_code === 'VIDEO_SUBMISSION_NEEDS_REVIEW' ? '提交待人工核对' : unknown ? '提交结果待确认' : '交付异常待人工'}</h2>
        <p>{item.user?.name || item.user?.username || '原账号'} · {item.provider} · <RelativeTime value={item.created_at} /></p>
        <p><Link href={`/tasks/${item.id}`}>{item.id}</Link> · <strong>冻结 {item.frozen_cost ?? 0} 点</strong></p>
        <p>{unknown || ended ? item.error_message || '等待可核验的服务商原回执' : item.delivery_error || '交付保存已用完重试次数'}</p>
        {unknown && <AdminVideoSubmissionResolution taskId={item.id} refresh={() => void load()} />}
        {exhausted && <button className="btn btn-primary" disabled={busy === item.id} onClick={() => void retry(item)}>{busy === item.id ? '正在重新交付…' : '重新交付原视频'}</button>}
      </section>;
    })}
    <div style={{ marginTop: 16 }}><button className="btn btn-secondary" disabled={page === 1 || loading} onClick={() => setPage(value => value - 1)}>上一页</button>
      <span> {page} / {Math.max(1, Math.ceil(total / 30))} </span><button className="btn btn-secondary" disabled={page * 30 >= total || loading} onClick={() => setPage(value => value + 1)}>下一页</button></div>
  </main>;
}
