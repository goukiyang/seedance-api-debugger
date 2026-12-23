'use client';
import { useProductDialog } from '@/components/useProductDialog';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { RelativeTime } from '@/components/RelativeTime';
import PageBanner from '@/components/PageBanner';
import UserIdentityBadge from '@/components/UserIdentityBadge';
import { showVideoCardManagementUi } from '@/lib/navigation';
import { isClientSessionBlocked } from '@/lib/auth/client-session-boundary';
import { useAppSession } from '@/lib/context/AppSessionContext';

type ApprovalUser = {
  id: string;
  name: string;
  username: string;
  email?: string;
  avatar_url?: string | null;
  account_type?: string | null;
};

type ApprovalItem = {
  id: string;
  requester_user_id: string;
  revision: number; can_manage?: boolean; creation_intent_id?: string | null; scope_json?: string | null; used_count?: number; usage_limit?: number | null; authorized_cost_cents?: number; used_cost_cents?: number;
  type: string;
  status: string;
  project_id: string | null;
  video_card_id: string | null;
  task_id: string | null;
  reason: string | null;
  decision_reason: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  expires_at: string | null;
  created_at: string;
  project?: { id: string; name: string; type: string; status: string } | null;
  videoCard?: { id: string; title: string; status: string; project_id: string } | null;
  task?: { id: string; prompt: string; local_status: string } | null;
  requester?: ApprovalUser | null;
  approver?: ApprovalUser | null;
};

const APPROVAL_TYPE_OPTIONS = [
  ['resolution_1080p', '1080p 生成'],
  ['budget_increase', '追加预算'],
  ['ratio_change', '比例变更'],
  ['video_card_reopen', '视频卡重开'],
  ['project_create', '公共项目立项'],
] as const;

const APPROVAL_TYPE_VALUES = APPROVAL_TYPE_OPTIONS.map(([value]) => value);

function isApprovalTypeValue(value: string | null): value is typeof APPROVAL_TYPE_VALUES[number] {
  return Boolean(value && APPROVAL_TYPE_VALUES.includes(value as typeof APPROVAL_TYPE_VALUES[number]));
}

function typeLabel(type: string, scopeJson?: string | null) {
  if (type === 'member_sound_api_access') return '音效 API 使用权限';
  if (['member_api_access', 'member_3d_api_access'].includes(type)) {
    let image = false;
    try { image = JSON.parse(scopeJson || '{}')?.product === 'image'; } catch { /* Older records are video approvals. */ }
    return type === 'member_3d_api_access' ? '3D API 使用权限' : image ? '图片 API 使用权限' : '视频 API 使用权限';
  }
  if (type === 'video_creation_1080p') return '本次高清创作';
  if (type === 'video_delivery_reopen') return '交付重开';
  return APPROVAL_TYPE_OPTIONS.find(([value]) => value === type)?.[1] || type;
}

function statusLabel(status: string) {
  if (status === 'pending') return '待审批';
  if (status === 'approved') return '已通过';
  if (status === 'rejected') return '已拒绝';
  if (status === 'expired') return '已失效';
  if (status === 'cancelled') return '已取消';
  return status;
}

function formatTime(value?: string | null) {
  return value ? new Date(value).toLocaleString('zh-CN') : '-';
}

export default function ApprovalsPage() {
  const { prompt, productDialog } = useProductDialog();
  const session = useAppSession();
  const [actorId, setActorId] = useState('');
  const decisionActor = useRef<string | null>(null);
  decisionActor.current = session.hasLoadedUser && !session.userLoadError && !session.sessionChanged ? session.user?.id || null : null;
  const canDecide = Boolean(actorId && decisionActor.current === actorId);
  const isOwnApiApproval = (approval: ApprovalItem) =>
    ['member_api_access', 'member_3d_api_access'].includes(approval.type) && approval.requester_user_id === actorId;
  const approvalSessionStatus = session.userLoadError || (session.hasLoadedUser
    ? '请重新打开审批页核对当前账号' : '正在确认登录账号…');
  const { hasLoadedUser, loadingUser, refreshUser, sessionChanged } = session;
  useEffect(() => {
    if (!hasLoadedUser && !loadingUser && !sessionChanged) void refreshUser();
  }, [hasLoadedUser, loadingUser, refreshUser, sessionChanged]);
  useEffect(() => () => { decisionActor.current = ''; }, []);
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [type, setType] = useState('resolution_1080p');
  const [projectId, setProjectId] = useState('');
  const [videoCardId, setVideoCardId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [reason, setReason] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [amountCredits, setAmountCredits] = useState('');
  const [budgetPurpose, setBudgetPurpose] = useState('');
  const [quotaCount, setQuotaCount] = useState('1');
  const [estimatedBudgetCredits, setEstimatedBudgetCredits] = useState('');
  const [intendedUse, setIntendedUse] = useState('');
  const [targetRatio, setTargetRatio] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [targetStatus, setTargetStatus] = useState('active');
  const [submitting, setSubmitting] = useState(false);

  const revoke = async (approval: ApprovalItem) => {
    if (!actorId) return;
    const key = `sd2-approval-revoke:${actorId}:${approval.id}`;
    try {
      const retained = sessionStorage.getItem(key);
      if (retained) {
        const original = JSON.parse(retained) as { request_id: string };
        const response = await fetch(`/api/approvals/${approval.id}/revoke?request_id=${encodeURIComponent(original.request_id)}`, { cache: 'no-store' });
        const data = await response.json();
        if (!response.ok || !data.operation?.state) throw new Error('原撤销操作仍待确认，只查询原号，不会再次提交');
        sessionStorage.removeItem(key); await load(); return;
      }
      const input = { request_id: crypto.randomUUID(), expected_revision: approval.revision, expected_status: approval.status };
      sessionStorage.setItem(key, JSON.stringify(input));
      const response = await fetch(`/api/approvals/${approval.id}/revoke`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId }, body: JSON.stringify(input) });
      const data = await response.json();
      if (!response.ok) { if (response.status < 500) sessionStorage.removeItem(key); throw new Error(data.error || '撤销结果暂未确认'); }
      if (!data.operation?.state) throw new Error('撤销回执待确认，请查询原操作');
      sessionStorage.removeItem(key); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : '请重新读取审批'); }
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams(window.location.search);
      const id = query.get('id');
      const memberRequests = query.get('api') === 'pending';
      const endpoint = id ? `/api/approvals?id=${encodeURIComponent(id)}`
        : memberRequests ? '/api/approvals?type=member_api_access&status=pending' : '/api/approvals';
      const res = await fetch(endpoint, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.href = '/login';
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || data.message || '审批加载失败');
        return;
      }
      setActorId(data.actor_id || ''); setApprovals(data.approvals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '审批加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedType = params.get('type');
    const requestedReason = params.get('reason');
    const requestedProjectName = params.get('project_name');
    const requestedProjectDescription = params.get('project_description');
    const requestedInitialBudget = params.get('initial_budget_credits');
    const requestedVideoCardId = params.get('video_card_id');
    const requestedTaskId = params.get('task_id');
    const requestedTargetRatio = params.get('target_ratio');
    const requestedTargetStatus = params.get('target_status');
    if (isApprovalTypeValue(requestedType)) setType(requestedType);
    if (requestedReason) setReason(requestedReason);
    if (requestedProjectName) setProjectName(requestedProjectName);
    if (requestedProjectDescription) setProjectDescription(requestedProjectDescription);
    if (requestedInitialBudget) setAmountCredits(requestedInitialBudget);
    if (requestedVideoCardId) setVideoCardId(requestedVideoCardId);
    if (requestedTaskId) setTaskId(requestedTaskId);
    if (requestedTargetRatio) setTargetRatio(requestedTargetRatio);
    if (requestedTargetStatus) setTargetStatus(requestedTargetStatus);
  }, []);

  const createApproval = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const numericAmount = amountCredits.trim() ? Number(amountCredits.trim()) : 0;
      const payload: Record<string, unknown> = { source: 'approvals_page' };
      if (type === 'project_create') {
        payload.project_name = projectName.trim();
        payload.project_description = projectDescription.trim() || null;
        payload.initial_budget_credits = Number.isFinite(numericAmount) ? numericAmount : 0;
        payload.budget_purpose = budgetPurpose.trim() || null;
      }
      if (type === 'budget_increase') {
        payload.amount = numericAmount;
        payload.budget_purpose = budgetPurpose.trim();
      }
      if (type === 'resolution_1080p') {
        payload.quota_count = quotaCount.trim() ? Number(quotaCount.trim()) : 1;
        payload.estimated_budget_credits = estimatedBudgetCredits.trim() ? Number(estimatedBudgetCredits.trim()) : 0;
        payload.intended_use = intendedUse.trim();
      }
      if (type === 'ratio_change') {
        payload.target_ratio = targetRatio.trim();
        payload.change_reason = changeReason.trim();
      }
      if (type === 'video_card_reopen') {
        payload.reopen_reason = reopenReason.trim();
        payload.target_status = targetStatus;
      }
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          project_id: type === 'project_create' ? null : projectId.trim() || null,
          video_card_id: videoCardId.trim() || null,
          task_id: taskId.trim() || null,
          reason: reason.trim() || null,
          payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || data.message || '审批发起失败');
        return;
      }
      setMessage('审批已发起');
      setReason('');
      if (type !== 'project_create') setAmountCredits('');
      setBudgetPurpose('');
      setIntendedUse('');
      setChangeReason('');
      setReopenReason('');
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const decide = async (approval: ApprovalItem, action: 'approve' | 'reject') => {
    if (!approval.can_manage || !canDecide || isClientSessionBlocked()) return;
    setError('');
    setMessage('');
    const label = action === 'approve' ? '通过' : '拒绝';
    const owner = actorId;
    await prompt(`${label}审批：${typeLabel(approval.type, approval.scope_json)}`, action === 'approve' ? '审批通过' : '审批拒绝', { title: '审批理由', confirmLabel: `确认${label}`, allowEmpty: true, multiline: true, maxLength: null, onSubmit: async decisionReason => {
      if (!owner || decisionActor.current !== owner || isClientSessionBlocked()) throw new Error('账号已变化，请返回原账号核对审批。');
      const res = await fetch(`/api/approvals/${approval.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-app-session-user': owner },
        body: JSON.stringify({ action, reason: decisionReason }),
      });
      const data = await res.json();
      if (decisionActor.current !== owner || isClientSessionBlocked()) throw new Error('账号已变化，请返回原账号核对审批结果。');
      if (!res.ok) throw new Error(data.error || data.message || `${label}审批失败`);
      setMessage(`审批已${label}`);
      await load();
    } });
  };

  return (
    <div>
      {productDialog}
      <PageBanner
        eyebrow="审批中心"
        title="成本与规格审批"
        description="集中处理生成规格、预算、视频卡和 API 使用权限。"
        actions={<>
          {session.user?.role === 'admin' && <Link className="btn btn-primary" href="/points?filter=pending">待审批的积分申请</Link>}
          <Link className="btn btn-secondary" href="/generate">返回生成页</Link>
        </>}
      />

      {(message || error) && (
        <div className="card" style={{ borderColor: error ? 'var(--border-color)' : 'rgba(74,222,128,0.35)' }}>
          <p className={error ? 'text-gray' : 'text-green'}>{error || message}</p>
        </div>
      )}

      <div className="card">
        <h2 className="section-title">发起审批</h2>
        <form className="approval-form" onSubmit={createApproval}>
          <select className="input" value={type} onChange={(event) => setType(event.target.value)}>
            {APPROVAL_TYPE_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          {type === 'project_create' && (
            <>
              <p className="approval-form-hint">
                公共项目立项通过后会创建预算记账项目，并把申请人设为项目负责人。
              </p>
              <input className="input" value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="公共项目名称" />
              <input className="input" value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="项目说明，可选" />
              <input
                className="input"
                value={amountCredits}
                onChange={(event) => setAmountCredits(event.target.value)}
                placeholder="初始项目预算点数，可选"
                inputMode="decimal"
              />
              <input className="input" value={budgetPurpose} onChange={(event) => setBudgetPurpose(event.target.value)} placeholder="预算用途，初始预算大于 0 时必填" />
            </>
          )}
          {type !== 'project_create' && (
            <input className="input" value={projectId} onChange={(event) => setProjectId(event.target.value)} placeholder="项目 ID" />
          )}
          {type === 'budget_increase' && (
            <>
              <input
                className="input"
                value={amountCredits}
                onChange={(event) => setAmountCredits(event.target.value)}
                placeholder="追加预算点数"
                inputMode="decimal"
              />
              <input className="input" value={budgetPurpose} onChange={(event) => setBudgetPurpose(event.target.value)} placeholder="预算用途" />
            </>
          )}
          {type === 'resolution_1080p' && (
            <>
              <input
                className="input"
                value={quotaCount}
                onChange={(event) => setQuotaCount(event.target.value)}
                placeholder="1080p 额度次数"
                inputMode="numeric"
              />
              <input
                className="input"
                value={estimatedBudgetCredits}
                onChange={(event) => setEstimatedBudgetCredits(event.target.value)}
                placeholder="预计额度预算点数"
                inputMode="decimal"
              />
              <input className="input" value={intendedUse} onChange={(event) => setIntendedUse(event.target.value)} placeholder="预计用途" />
            </>
          )}
          {type === 'ratio_change' && (
            <>
              <input className="input" value={targetRatio} onChange={(event) => setTargetRatio(event.target.value)} placeholder="目标比例，例如 16:9" />
              <input className="input" value={changeReason} onChange={(event) => setChangeReason(event.target.value)} placeholder="比例变更原因" />
            </>
          )}
          {type === 'video_card_reopen' && (
            <>
              <select className="input" value={targetStatus} onChange={(event) => setTargetStatus(event.target.value)}>
                <option value="active">恢复为可生成</option>
                <option value="reviewing">恢复为评审中</option>
                <option value="draft">恢复为草稿</option>
              </select>
              <input className="input" value={reopenReason} onChange={(event) => setReopenReason(event.target.value)} placeholder="重开原因" />
            </>
          )}
          <input className="input" value={videoCardId} onChange={(event) => setVideoCardId(event.target.value)} placeholder="视频卡 ID，可选" />
          <input className="input" value={taskId} onChange={(event) => setTaskId(event.target.value)} placeholder="任务 ID，可选" />
          <input className="input" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="申请理由" />
          <button className="btn btn-primary" type="submit" disabled={submitting}>{submitting ? '提交中...' : '提交审批'}</button>
        </form>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-4" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 className="section-title mb-0">审批记录</h2>
            <p className="text-gray text-sm mt-2">待审批、我发起的、已通过和已拒绝记录集中在这里。</p>
          </div>
          <div className="flex" style={{ gap: 8 }}>
            {session.user?.role === 'admin' && <a className="btn btn-secondary" href="/approvals?api=pending">待审批的 API 申请</a>}
            <button className="btn btn-secondary" type="button" onClick={load}>刷新</button>
          </div>
        </div>

        {loading ? (
          <p className="text-gray">加载中...</p>
        ) : approvals.length === 0 ? (
          <p className="text-gray">暂无审批记录。</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>类型</th>
                <th>项目 / 视频卡</th>
                <th>申请人</th>
                <th>状态</th>
                <th>原因</th>
                <th>有效期</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {approvals.map((approval) => (
                <tr key={approval.id}>
                  <td>{typeLabel(approval.type, approval.scope_json)}</td>
                  <td>
                    {approval.project ? (
                      <Link className="link" href={`/projects/${approval.project.id}`}>{approval.project.name}</Link>
                    ) : approval.project_id || '-'}
                    {approval.videoCard && (
                      <div className="text-gray text-sm">
                        {showVideoCardManagementUi ? (
                          <Link className="link" href={`/projects/${approval.videoCard.project_id}/video-cards/${approval.videoCard.id}`}>{approval.videoCard.title}</Link>
                        ) : approval.videoCard.title}
                      </div>
                    )}
                  </td>
                  <td><UserIdentityBadge user={approval.requester} size="sm" /></td>
                  <td>{statusLabel(approval.status)}</td>
                  <td style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{approval.reason || '-'}{approval.decision_reason && <p>{approval.decision_reason}</p>}{approval.creation_intent_id && <p className="text-gray text-sm">数量 {approval.usage_limit || 0} · 已受理 {approval.used_count || 0} · 尚可授权 {Math.max(0, ((approval.authorized_cost_cents || 0) - (approval.used_cost_cents || 0)) / 100).toFixed(1)} 点</p>}</td>
                  <td>{approval.expires_at ? <RelativeTime value={approval.expires_at} /> : '-'}</td>
                  <td>
                    {approval.status === 'pending' && isOwnApiApproval(approval) && !approval.can_manage ? (
                      <span className="text-gray">{canDecide && session.user?.role === 'admin' ? '需由其他管理员审批' : '待管理员审批'}</span>
                    ) : approval.status === 'pending' && approval.can_manage && canDecide ? (
                      <div className="approval-actions">
                        <button className="btn btn-secondary" type="button" onClick={() => decide(approval, 'approve')}>通过</button>
                        {!isOwnApiApproval(approval) && <button className="btn btn-secondary" type="button" onClick={() => decide(approval, 'reject')}>拒绝</button>}
                      </div>
                    ) : approval.status === 'pending' && approval.can_manage ? (
                      <span className="text-gray">{approvalSessionStatus}</span>
                    ) : (
                      <span className="text-gray">{approval.approver ? `处理人：${approval.approver.name}` : statusLabel(approval.status)}</span>
                    )}
                    {approval.can_manage && ['video_creation_1080p','video_delivery_reopen'].includes(approval.type) && ['pending','approved'].includes(approval.status) && <button type="button" className="btn btn-secondary" onClick={() => void revoke(approval)}>撤销未用额度</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
