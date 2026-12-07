'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isClientSessionBlocked } from '@/lib/auth/client-session-boundary';
import { useProductDialog } from '@/components/useProductDialog';
import styles from './MemberApiAccess.module.css';

type Product = 'video' | 'image';
type ProductStatus = {
  eligible: boolean;
  status: string;
  decisionReason: string | null;
  canCreate: boolean;
  key: { id: string; prefix: string; expires_at: string } | null;
};
type Renewal = { dueAt: string; status: 'active' | 'expired' | 'offboarded'; canRenew: boolean };
type Snapshot = { available: number; products: Record<Product, ProductStatus>; renewal?: Renewal };
type Action = 'apply' | 'claim' | 'revoke';

const endpoint = '/api/me/api-access';
const PRODUCTS: Array<{ id: Product; name: string; path: string; noun: string }> = [
  { id: 'video', name: '视频 API', path: '/api/v1', noun: '视频' },
  { id: 'image', name: '图片 API', path: '/api/v1/images', noun: '图片' },
];
const RUNNING: Record<Action, string> = { apply: '申请中…', claim: '领取中…', revoke: '吊销中…' };

type Tone = 'muted' | 'warning' | 'success' | 'danger';
/** One label and at most one next step per product (account UX decision 2026-12-04). */
function rowState(item: ProductStatus, renewal?: Renewal): { label: string; tone: Tone; action: Action | null; actionLabel?: string } {
  const expired = item.key && new Date(item.key.expires_at).getTime() <= Date.now();
  if (item.status === 'pending') return { label: '审批中', tone: 'warning', action: null };
  if (item.status === 'rejected') return { label: '未通过', tone: 'danger', action: 'apply', actionLabel: '重新申请' };
  if (item.status !== 'approved') return { label: '未开通', tone: 'muted', action: 'apply', actionLabel: '申请开通' };
  if (renewal?.status === 'offboarded') return { label: '已停用', tone: 'muted', action: null };
  if (renewal?.status === 'expired') return { label: '待续约', tone: 'warning', action: null };
  if (expired) return { label: '已过期', tone: 'muted', action: item.canCreate ? 'claim' : null, actionLabel: '领取新 Key' };
  if (item.key) return { label: item.canCreate ? '使用中' : '暂停新建', tone: item.canCreate ? 'success' : 'warning', action: 'revoke', actionLabel: '吊销' };
  if (!item.canCreate) return { label: '暂停新建', tone: 'warning', action: null };
  return { label: '可领取', tone: 'success', action: 'claim', actionLabel: '领取 Key' };
}

export default function MemberApiAccess({ actorId }: { actorId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [secret, setSecret] = useState<{ product: Product; token: string } | null>(null);
  const [copied, setCopied] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Product, string>>>({});
  const [busy, setBusy] = useState<{ product: Product; action: Action } | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [renewalError, setRenewalError] = useState('');
  const active = useRef(true);
  const running = useRef(new Set<Product>());
  const secretInput = useRef<HTMLInputElement>(null);
  const { confirm, productDialog } = useProductDialog();

  const load = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      const data = await response.json();
      if (!active.current || isClientSessionBlocked()) return;
      if (!response.ok || data.actor_id !== actorId || !data.products) throw new Error();
      setSnapshot(data);
      setLoadFailed(false);
    } catch {
      // Keep what is already shown; only an empty card turns into the retry line.
      if (active.current) setLoadFailed(true);
    }
  }, [actorId]);

  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; };
  }, [load]);

  async function update(product: Product, action: Action, keyId?: string) {
    if (running.current.has(product) || isClientSessionBlocked()) return;
    running.current.add(product);
    setBusy({ product, action });
    setErrors(current => ({ ...current, [product]: '' }));
    if (action === 'revoke' && secret?.product === product) setSecret(null);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ action, product, key_id: keyId }),
      });
      const data = await response.json();
      if (!active.current || isClientSessionBlocked()) return;
      if (!response.ok || data.actor_id !== actorId) throw new Error(data.error?.message || '请重新打开个人页核对。');
      if (action === 'claim') {
        setSecret({ product, token: data.token });
        setCopied('');
        await load();
      } else if (data.products) setSnapshot(data);
    } catch (error) {
      if (active.current) {
        setErrors(current => ({ ...current, [product]: error instanceof Error ? error.message : '请核对当前状态。' }));
        await load();
      }
    } finally {
      running.current.delete(product);
      if (active.current) setBusy(null);
    }
  }

  async function revoke(product: (typeof PRODUCTS)[number], key: ProductStatus['key']) {
    if (!key) return;
    const ok = await confirm(`${key.prefix}… 会立即失效，正在用它的程序会调用失败。已受理的${product.noun}任务会继续完成。吊销后可以重新领取。`,
      { title: `吊销${product.name} Key？`, confirmLabel: '吊销', danger: true });
    if (ok) void update(product.id, 'revoke', key.id);
  }

  async function renew(renewal: Renewal) {
    if (renewing || isClientSessionBlocked()) return;
    setRenewing(true);
    setRenewalError('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ action: 'renew', due_at: renewal.dueAt }),
      });
      const data = await response.json();
      if (!active.current || isClientSessionBlocked()) return;
      if (!response.ok || data.actor_id !== actorId || !data.renewal) throw new Error(data.error?.message || '暂时无法续约。');
      setSnapshot(data);
    } catch (error) {
      if (active.current) {
        setRenewalError(error instanceof Error ? error.message : '暂时无法续约。');
        await load();
      }
    } finally {
      if (active.current) setRenewing(false);
    }
  }

  function copySecret(token: string) {
    void navigator.clipboard.writeText(token).then(() => {
      setCopied('已复制');
      window.setTimeout(() => { if (active.current) setCopied(''); }, 2000);
    }, () => {
      secretInput.current?.select();
      setCopied('请手动复制（已选中）');
    });
  }

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const rows = snapshot ? PRODUCTS.filter(product => snapshot.products[product.id].eligible) : [];
  const renewal = snapshot?.renewal;

  return <section className="card">
    <div className={styles.header}>
      <h2 className="section-title">API 使用权限</h2>
      {snapshot && <span className={styles.credits}>可用积分 {snapshot.available.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 点</span>}
    </div>
    {renewal && <p className={styles.note}>
      {renewal.status === 'offboarded' ? 'API 使用权限已停用' :
        (renewal.status === 'expired' ? 'API 使用期限已到期 · ' : 'API 使用期限至 ')
        + new Date(renewal.dueAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })}
      {renewal.canRenew && <button type="button" className={styles.textButton} disabled={renewing}
        onClick={() => void renew(renewal)}>{renewing ? '续约中…' : '确认续约'}</button>}
    </p>}
    {renewalError && <p className={styles.error} role="status">{renewalError}</p>}
    {!snapshot && !loadFailed && <div aria-busy="true" aria-label="正在读取 API 状态">
      {PRODUCTS.map(product => <div key={product.id} className={styles.row}><span className={styles.skeleton} /><span className={styles.skeletonTag} /></div>)}
    </div>}
    {!snapshot && loadFailed && <p className={styles.note}>暂时读不到 API 状态 <button type="button" className={styles.textButton} onClick={() => void load()}>重试</button></p>}
    {rows.map(product => {
      const item = snapshot!.products[product.id];
      const state = rowState(item, renewal);
      const pending = busy?.product === product.id;
      const shownSecret = secret?.product === product.id && !isClientSessionBlocked() ? secret.token : '';
      const expired = item.key && new Date(item.key.expires_at).getTime() <= Date.now();
      return <div key={product.id} className={styles.product}>
        <div className={styles.row}>
          <span className={styles.name}>{product.name}</span>
          <span className={`${styles.tag} ${styles[state.tone]}`}>{state.label}</span>
          {state.action && <button type="button" className={`btn ${state.action === 'revoke' ? 'btn-secondary' : 'btn-primary'} ${styles.action}`}
            disabled={pending} onClick={() => state.action === 'revoke' ? void revoke(product, item.key) : void update(product.id, state.action!)}>
            {pending && busy ? RUNNING[busy.action] : state.actionLabel}
          </button>}
        </div>
        {item.status === 'rejected' && item.decisionReason && <p className={styles.note}>原因：{item.decisionReason}</p>}
        {item.status === 'approved' && item.key && <p className={styles.note}>
          Key <code>{item.key.prefix}…</code> · {expired ? '已于' : '有效期至'} {new Date(item.key.expires_at).toLocaleDateString('zh-CN')}{expired ? ' 过期' : ''}
        </p>}
        {item.status === 'approved' && !item.canCreate && (!renewal || renewal.status === 'active') && <p className={styles.note}>新建暂未开放，已有{product.noun}可在资产管理查看。</p>}
        {item.status === 'approved' && item.canCreate && !expired && <p className={styles.note}>
          接口地址 <code>{origin}{product.path}</code> · <a className="link" href={`${endpoint}?contract=1`}>接入协议</a>
        </p>}
        {shownSecret && <div className={styles.secret}>
          <p className={styles.note}>只显示这一次，离开页面后只剩前缀。</p>
          <div className={styles.secretRow}>
            <input ref={secretInput} className={`input ${styles.secretInput}`} aria-label={`新${product.name} Key`} readOnly value={shownSecret} />
            <button type="button" className="btn btn-primary" onClick={() => copySecret(shownSecret)}>{copied === '已复制' ? '已复制' : '复制'}</button>
          </div>
          {copied && copied !== '已复制' && <p className={styles.note} role="status">{copied}</p>}
          <button type="button" className={styles.textButton} onClick={() => setSecret(null)}>收起</button>
        </div>}
        {errors[product.id] && <p className={styles.error} role="status">{errors[product.id]}</p>}
      </div>;
    })}
    {productDialog}
  </section>;
}
