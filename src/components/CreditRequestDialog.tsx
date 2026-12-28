'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { ArrowLeft, Gift, RefreshCw, X } from 'lucide-react';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { MAX_FEISHU_GRANT, SPECIAL_LIMIT, projectLabel, validProjectAmount, type ProjectGrant, canRequestCredits, CREDIT_GRANT_AMOUNTS } from '@/lib/credits/request-rules';
import UserIdentityBadge from './UserIdentityBadge';
import styles from './CreditRequestDialog.module.css';
import { useDialogDismiss } from './useDialogDismiss';

type RequestRow = {
  project?: ProjectGrant; revision?: string;
  id: string; user_id: string; approver_id: string; status: string; purpose: string; amount: number | null;
  decision_reason: string | null; created_at: string;
  requester: { name: string; avatar_url: string | null };
  deliveries: { kind: string; status: string; error_code: string | null }[];
};
type RequestData = { history?: { otherPending: number; recent: number }; selected?: RequestRow; grantedTotal: number | null; enabled: boolean; canApprove: boolean; requests: RequestRow[]; pendingRequest: RequestRow | null; pendingCount: number; nextCursor: string | null };
const statusLabels: Record<string, string> = { pending: '待审批', approved: '已到账', rejected: '未通过', withdrawn: '已撤回' };

function clearReceipt(key: string) {
  sessionStorage.removeItem(key);
  sessionStorage.removeItem(key + ':input');
}

export default function CreditRequestDialog({
  page = false, requestId = '', pendingOnly = false,
}: { page?: boolean; requestId?: string; pendingOnly?: boolean }) {
  const { user, credits, refreshCredits } = useAppSession();
  const [open, setOpen] = useState(page);
  const [view, setView] = useState<'summary' | 'apply' | 'project'>('summary');
  const [data, setData] = useState<RequestData | null>(null);
  const [purpose, setPurpose] = useState('');
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [projectId, setProjectId] = useState('');
  const [temporary, setTemporary] = useState('');
  const [requested, setRequested] = useState('');
  const [reason, setReason] = useState('');
  const [filter, setFilter] = useState(pendingOnly ? 'pending' : '');
  const [search, setSearch] = useState('');
  const [focusId, setFocusId] = useState(requestId);
  const [projectError, setProjectError] = useState('');
  const owner = user?.id;
  const receiptKey = 'credit-special:' + owner;
  useEffect(() => {
    if (!owner) return;
    setFocusId(requestId || (!pendingOnly && sessionStorage.getItem(receiptKey)) || '');
    setView('summary'); setProjects([]); setProjectId(''); setTemporary(''); setReason(''); setRequested('');
    setSearch(''); setFilter(pendingOnly ? 'pending' : '');
  }, [requestId, pendingOnly, owner, receiptKey]);
  useEffect(() => {
    if (view !== 'project' || !owner) return;
    const controller = new AbortController();
    setProjectError('正在获取项目…');
    fetch('/api/projects?lite=true', { headers: { 'x-app-session-user': owner }, cache: 'no-store',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) })
      .then(async response => {
        const result = await response.json();
        if (!response.ok) throw new Error();
        if (!controller.signal.aborted) { setProjects(result.projects); setProjectError(''); }
      })
      .catch(() => { if (!controller.signal.aborted) setProjectError('项目加载失败，请返回后重新打开'); });
    return () => controller.abort();
  }, [view, owner]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<{ applicant: string; project?: ProjectGrant; revision?: string; requestId: string; confirmationNonce: string; amount: number; available: number } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [decision, setDecision] = useState<{ action: 'withdraw' | 'reject'; item: RequestRow } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const safeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (decision) safeButton.current?.focus({ preventScroll: true }); }, [decision]);
  const epoch = useRef(0);
  const paged = useRef(false);
  const loadingRef = useRef(0);
  const load = useCallback(async (cursor?: string, replace = false) => {
    const seq = ++loadingRef.current;
    const current = epoch.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({ filter, project: search, creditRequest: focusId });
      if (cursor) params.set('cursor', cursor);
      const response = await fetch('/api/me/credit-requests?' + params, { headers: { 'x-app-session-user': owner! }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申请记录加载失败');
      if (current === epoch.current && seq === loadingRef.current) {
        if (result.selected?.id === sessionStorage.getItem(receiptKey)) clearReceipt(receiptKey);
        paged.current = Boolean(cursor);
        setData((previous) => {
          if (!previous || replace || (filter === 'pending' && !cursor)) return result;
          const rows: RequestRow[] = cursor ? [...previous.requests, ...result.requests] : [...result.requests, ...previous.requests];
          const unique = rows.filter((item, index) => rows.findIndex((row) => row.id === item.id) === index);
          return { ...result, requests: unique, nextCursor: cursor ? result.nextCursor : previous.nextCursor };
        });
        await refreshCredits({ force: true });
      }
    } catch (err) {
      if (current === epoch.current && seq === loadingRef.current) setError(err instanceof Error ? err.message : '加载失败，请重试');
    } finally { if (seq === loadingRef.current && current === epoch.current) setLoading(false); }
  }, [refreshCredits, owner, filter, search, focusId, receiptKey]);

  useEffect(() => { epoch.current++; setData(null); setPurpose(''); setConfirmation(null); setError(''); setNotice(''); setBusy(false); }, [user?.id]);
  const hasPending = Boolean(data?.pendingCount);
  useEffect(() => {
    if ((!open && !hasPending) || !user) return;
    if (open && !page) dialog.current?.showModal();
    void load();
    const refresh = () => {
      if (document.visibilityState === 'visible' && !(filter === 'pending' && paged.current)) void load();
    };
    const interval = setInterval(refresh, 15000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, [open, hasPending, user, load, page, filter]);
  useEffect(() => {
    if (!user) return;
    const refresh = () => { if (document.visibilityState === 'visible') void refreshCredits({ force: true }); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [user, refreshCredits]);

  const close = () => { if (busy) return; setOpen(false); setView('summary'); setConfirmation(null); setDecision(null); dialog.current?.close(); };
  useDialogDismiss({ open: open && !page, dialogRef: dialog, nativeDialog: true, onDismiss: close });
  useEffect(() => { setDecision(null); setDecisionReason(''); }, [user?.id]);
  async function act(body: Record<string, unknown>) {
    if (busy) return;
    const current = epoch.current;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/me/credit-requests', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': owner! },
        body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
      const result = await response.json();
      if (current !== epoch.current) return;
      if (!response.ok) {
        if (body.action === 'submitProject' && response.status < 500) clearReceipt(receiptKey);
        throw new Error(result.error || '操作未完成');
      }
      if (body.action === 'prepare' && result.confirmationNonce) {
        setConfirmation({ applicant: result.applicant, project: result.project, revision: result.revision, requestId: String(body.requestId), confirmationNonce: result.confirmationNonce, amount: result.amount, available: result.available });
      } else {
        setConfirmation(null); setDecision(null); setView('summary');
        if (body.action === 'submitProject') {
          clearReceipt(receiptKey);
          setProjectId(''); setReason(''); setTemporary(''); setRequested(''); setData(null);
          setFilter(''); setSearch(''); setFocusId(result.id);
        }
        if (body.action === 'submit') setPurpose('');
        setNotice(result.message || '申请已保存，等待审批');
      }
      if (body.action !== 'submitProject' || focusId === result.id) await load(undefined, true);
    } catch (err) { if (current === epoch.current) {
      const unknown = body.action === 'submitProject' && sessionStorage.getItem(receiptKey);
      if (unknown) { setFocusId(unknown); setView('summary'); setNotice('提交结果待确认，请刷新查看原申请。'); }
      else setError(err instanceof Error ? err.message : '未拿到结果，请刷新申请记录后重试');
    } }
    finally { if (current === epoch.current) setBusy(false); }
  }
  const pending = data?.pendingRequest;
  const selected = filter === 'pending' && data?.selected?.status !== 'pending' ? null : data?.selected;
  const visibleRequests = selected ? [selected, ...(data?.requests || []).filter(row => row.id !== selected.id)] : filter !== 'special' && filter !== 'pending' && pending && !data?.requests.some((item) => item.id === pending.id)
    ? [pending, ...(data?.requests || [])] : (data?.requests || []);
  const eligible = data?.enabled && credits && canRequestCredits(credits.available) && !pending;
  if (!user) return page ? <p role="status">正在加载积分申请…</p> : null;
  const content = <>
      <header className={styles.header}>
        {(view !== 'summary' || confirmation || decision) && <button type="button" aria-label="返回积分" title="返回积分" disabled={busy} onClick={() => { setView('summary'); setConfirmation(null); setDecision(null); }}><ArrowLeft size={18} /></button>}
        <h2 id={page ? undefined : 'credit-request-title'}>{decision ? decision.action === 'withdraw' ? '撤回申请' : '不予发放' : confirmation ? '确认发放' : view === 'project' ? '特殊项目申请' : view === 'apply' ? '申请积分' : data?.canApprove ? '积分申请与审批' : '我的积分'}</h2>
        {!page && <button type="button" aria-label="关闭" title="关闭" disabled={busy} onClick={close}><X size={20} /></button>}
      </header>
      <div className={styles.body}>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {decision ? <form onSubmit={(event) => {
          event.preventDefault();
          if (decision.action === 'reject' && (!decisionReason.trim() || decisionReason.trim().length > 300)) return;
          void act({ action: decision.action, requestId: decision.item.id, revision: decision.item.revision, ...(decision.action === 'reject' ? { reason: decisionReason } : {}) });
        }}>
          <UserIdentityBadge user={decision.item.requester} size="sm" />
          {decision.item.project && <p>{projectLabel(decision.item.project)} · 申请 {decision.item.project.requested} 点</p>}
          <p>{decision.item.purpose}</p>
          {decision.action === 'withdraw' ? <p>确认撤回这条积分申请？</p> : <>
            <label htmlFor="credit-decision-reason">不予发放的原因</label>
            <textarea id="credit-decision-reason" rows={4} value={decisionReason} disabled={busy} required onChange={event => setDecisionReason(event.target.value)} />
            {decisionReason.trim().length > 300 && <p role="alert" className={styles.error}>最多 300 字，请缩短后再提交。</p>}
          </>}
          <div className={styles.actions}>
            <button ref={safeButton} type="button" className="btn btn-secondary" disabled={busy} onClick={() => setDecision(null)}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={busy || (decision.action === 'reject' && (!decisionReason.trim() || decisionReason.trim().length > 300))}>{busy ? '处理中…' : decision.action === 'withdraw' ? '确认撤回' : '确认不予发放'}</button>
          </div>
        </form> : confirmation ? <>
          {!confirmation.project && <p>申请人 · {confirmation.applicant}</p>}
          {confirmation.project && <p>{confirmation.applicant} · {projectLabel(confirmation.project)} · 申请 {confirmation.project.requested} 点</p>}
          <p>当前可用 {confirmation.available} 点，本次增加 <strong>{confirmation.amount} 点</strong>个人长期积分。</p>
          <button className="btn btn-primary" disabled={busy} onClick={() => void act({ action: 'confirm', ...confirmation })}>{busy ? '处理中…' : '确认发放'}</button>
        </> : view === 'project' ? <form onSubmit={event => {
          event.preventDefault();
          const fingerprint = JSON.stringify([projectId, projectId === 'temporary' ? temporary.trim() : '', Number(requested), reason.trim()]);
          const prior = sessionStorage.getItem(receiptKey);
          const operationId = prior && sessionStorage.getItem(receiptKey + ':input') === fingerprint
            ? prior.slice(-36) : crypto.randomUUID();
          sessionStorage.setItem(receiptKey + ':input', fingerprint);
          sessionStorage.setItem(receiptKey, 'special:' + owner + ':' + operationId);
          void act({ action: 'submitProject', operationId, purpose: reason, requested: Number(requested),
            ...(projectId === 'temporary' ? { projectName: temporary } : { projectId }) });
        }}>
          <small>不限当前余额。积分发到个人账户，项目仅用于记录。</small>
          <label htmlFor="special-project">项目</label>
          <select id="special-project" required value={projectId} disabled={busy} onChange={e => setProjectId(e.target.value)}>
            <option value="">选择项目</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="temporary">临时项目（手动填写）</option>
          </select>
          {projectError && <small>{projectError}</small>}
          {projectId === 'temporary' && <input aria-label="临时项目名称" placeholder="临时项目名称" required disabled={busy} maxLength={80} value={temporary} onChange={e => setTemporary(e.target.value)} />}
          <label htmlFor="special-points">申请增加的积分</label>
          <input id="special-points" inputMode="numeric" pattern="[0-9]+" placeholder="1 至 100000 的整数" required disabled={busy} value={requested} onChange={e => setRequested(e.target.value)} />
          <label htmlFor="special-reason">申请理由</label>
          <textarea id="special-reason" rows={3} maxLength={300} required disabled={busy} value={reason} onChange={e => setReason(e.target.value)} />
          <div className={styles.actions}><button className="btn btn-primary" disabled={busy || !reason.trim() || !projectId || (projectId === 'temporary' && !temporary.trim()) || !validProjectAmount(Number(requested), SPECIAL_LIMIT)}>{busy ? '提交中…' : '提交特殊审批'}</button></div>
        </form> : view === 'apply' ? <form onSubmit={(event) => { event.preventDefault(); void act({ action: 'submit', purpose }); }}>
          <p>当前可用 {credits?.available ?? '—'} 点。发放额度由管理员审批。</p>
          <label htmlFor="credit-purpose">用途</label>
          <textarea id="credit-purpose" value={purpose} maxLength={300} required rows={4} onChange={(event) => setPurpose(event.target.value)} disabled={busy} />
          <div className={styles.actions}><button type="submit" className="btn btn-primary" disabled={busy || !eligible || !purpose.trim()}>{busy ? '提交中…' : '提交申请'}</button></div>
        </form> : <>
          <div className={styles.balance}><span>可用 <strong>{credits?.available ?? '—'}</strong> 点</span><span>冻结 {credits?.frozen_credits ?? '—'} 点</span>
            <button type="button" title="刷新积分和记录" aria-label="刷新积分和记录" disabled={loading || busy} onClick={() => void load()}><RefreshCw size={16} /></button></div>
          <div className={styles.actions}><button type="button" className="btn btn-primary" disabled={!eligible || busy || loading} onClick={() => { setView('apply'); setNotice(''); }}>普通申请</button>
            <button className="btn btn-primary" disabled={busy || !data?.enabled} onClick={() => {
              setError(''); setNotice('');
              if (data?.canApprove) { setError('当前没有其他指定审批人，无法审批本人申请'); return; }
              setView('project');
            }}>特殊项目申请</button>
            <Link className="btn btn-secondary" href="/points/claim" aria-disabled={busy} onClick={event => { if (busy) event.preventDefault(); else close(); }}><Gift size={16} />领取积分</Link>
            <span>{!data ? '正在确认申请状态…' : !data.enabled ? '申请暂未开放，请联系管理员' : pending ? '已有一条申请待审批' : !credits ? '积分加载失败，请刷新重试' : !canRequestCredits(credits.available) ? '仅普通申请需低于 500 点' : '由管理员审批发放'}</span></div>
          <h3>{data?.canApprove ? '申请与审批' : '申请记录'}</h3>
          <div className={styles.actions}>
            <select aria-label="申请类型" value={filter} disabled={busy} onChange={e => { setData(null); setFocusId(''); setSearch(''); setFilter(e.target.value); }}>
              <option value="">全部申请</option>
              <option value="pending">{data?.canApprove ? '待我审批' : '待审批'}</option>
              <option value="normal">普通申请</option><option value="special">特殊项目</option>
            </select>
            {filter === 'special' && <>
              <input aria-label="项目名称前缀" placeholder="按项目名称开头筛选" maxLength={80} value={search} onChange={e => { setData(null); setSearch(e.target.value); }} />
              {data && <small>筛选范围已发放 {data.grantedTotal} 点</small>}
            </>}
          </div>
          {focusId && data && !data.selected && <p>暂未查到这条申请，请核对登录账号或刷新记录。</p>}
          {data?.canApprove && data.pendingCount > 0 && (filter === 'pending'
            ? <p>待审批 {data.pendingCount} 条</p>
            : <Link className="btn btn-secondary" href="/points?filter=pending" onClick={event => {
                if (busy) { event.preventDefault(); return; }
                if (page) { setFocusId(''); setSearch(''); setFilter('pending'); setData(null); }
                else close();
              }}>待我审批（{data.pendingCount}）</Link>)}
          {data && !visibleRequests.length && <p>{filter === 'pending' ? '暂无待审批申请' : '暂无申请记录'}</p>}
          <ul className={styles.list}>{visibleRequests.map((item) => <li key={item.id}>
            <div className={styles.row}><UserIdentityBadge user={item.requester} size="sm" /><strong>{statusLabels[item.status] || item.status}{item.amount ? ` ${item.amount} 点` : ''}</strong></div>
            {item.project && <p className={styles.project}>特殊项目 · {projectLabel(item.project)} · 申请 {item.project.requested} 点</p>}
            {item.project && data?.canApprove && (item.id === selected?.id && data.history
              ? <small>该申请人其他特殊待审 {data.history.otherPending} 单 · 近 30 天特殊获批 {data.history.recent} 点</small>
              : <button type="button" className="btn btn-secondary" onClick={() => setFocusId(item.id)}>查看申请人近期额度</button>)}
            <p>{item.purpose}</p>
            <small>{new Date(item.created_at).toLocaleString('zh-CN')}{item.decision_reason ? ` · ${item.decision_reason}` : ''}</small>
            {item.deliveries.some((delivery) => delivery.status === 'retry') && <p className={styles.error}>飞书通知暂未送达，系统会重试。申请状态不受影响。</p>}
            {item.status === 'pending' && <div className={styles.actions}>
              {item.user_id === user.id && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setDecision({ action: 'withdraw', item }); setError(''); setNotice(''); }}>撤回申请</button>}
              {data?.canApprove && data.enabled && item.approver_id === user.id && <>
                <form className={styles.grant} onSubmit={e => {
                  e.preventDefault();
                  const amount = Number(new FormData(e.currentTarget).get('points'));
                  if (validProjectAmount(amount, item.project?.requested ?? MAX_FEISHU_GRANT)) void act({ action: 'prepare', requestId: item.id, revision: item.revision, amount });
                }}>
                  <input name="points" type="number" inputMode="numeric" aria-label="拟发积分" min={1} max={item.project?.requested ?? MAX_FEISHU_GRANT} placeholder="自定义积分" step={1} required disabled={busy} defaultValue={item.project?.requested} />
                  <button className="btn btn-primary" disabled={busy}>核对发放</button>
                </form>
                {!item.project && CREDIT_GRANT_AMOUNTS.map((amount) => <button type="button" key={amount} className="btn btn-secondary" disabled={busy} onClick={() => void act({ action: 'prepare', requestId: item.id, amount })}>发放 {amount}</button>)}
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setDecision({ action: 'reject', item }); setDecisionReason(''); setError(''); setNotice(''); }}>不予发放</button>
              </>}
            </div>}
          </li>)}</ul>
          {data?.nextCursor && <button type="button" className="btn btn-secondary" disabled={loading || busy} onClick={() => void load(data.nextCursor!)}>{loading ? '加载中…' : '加载更多'}</button>}
        </>}
      </div>
  </>;
  if (page) return <section className={styles.dialog + ' ' + styles.page}>{content}</section>;
  return <>
    <button type="button" className="composer-topbar-credit" onClick={() => setOpen(true)} aria-haspopup="dialog" title="查看积分与申请记录">
      可用 {credits ? Math.floor(credits.available) : '—'}
    </button>
    {open && createPortal(<dialog ref={dialog} className={styles.dialog} aria-labelledby="credit-request-title" onCancel={(event) => { event.preventDefault(); close(); }}>
      {content}
    </dialog>, document.body)}
  </>;
}
