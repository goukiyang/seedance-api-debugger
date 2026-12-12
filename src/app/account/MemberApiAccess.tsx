'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { isClientSessionBlocked } from '@/lib/auth/client-session-boundary';
import { useProductDialog } from '@/components/useProductDialog';
import styles from './MemberApiAccess.module.css';

type Product = 'video' | 'image' | 'model3d';
type AccountKey = { id: string; prefix: string; expires_at: string; copyable?: boolean };
type ProductStatus = {
  eligible: boolean;
  status: string;
  decisionReason: string | null;
  canCreate: boolean;
};
type Renewal = { dueAt: string; status: 'active' | 'expired' | 'offboarded'; canRenew: boolean };
type Snapshot = { available: number; accountKey: AccountKey | null; products: Record<Product, ProductStatus>; renewal?: Renewal };
type Action = 'apply' | 'claim' | 'revoke';
type CopyTarget = { kind: 'key' } | { kind: 'config'; product: Product; path: string };

const endpoint = '/api/me/api-access';
const PRODUCTS: Array<{ id: Product; name: string; path: string; noun: string }> = [
  { id: 'video', name: '视频 API', path: '/api/v1', noun: '视频' },
  { id: 'image', name: '图片 API', path: '/api/v1/images', noun: '图片' },
  { id: 'model3d', name: '3D API', path: '/api/v1/3d', noun: '3D 模型' },
];
const RUNNING: Record<Action, string> = { apply: '申请中…', claim: '领取中…', revoke: '吊销中…' };

type Tone = 'muted' | 'warning' | 'success' | 'danger';
function rowState(item: ProductStatus, keyReady: boolean, renewal?: Renewal): { label: string; tone: Tone; action: 'apply' | null; actionLabel?: string } {
  if (item.status === 'pending') return { label: '审批中', tone: 'warning', action: null };
  if (item.status === 'rejected') return { label: '未通过', tone: 'danger', action: 'apply', actionLabel: '重新申请' };
  if (item.status !== 'approved') return { label: '未开通', tone: 'muted', action: 'apply', actionLabel: '申请开通' };
  if (renewal?.status === 'offboarded') return { label: '已停用', tone: 'muted', action: null };
  if (renewal?.status === 'expired') return { label: '待续约', tone: 'warning', action: null };
  if (!item.canCreate) return { label: '暂停新建', tone: 'warning', action: null };
  return { label: keyReady ? '使用中' : '已通过', tone: 'success', action: null };
}

export default function MemberApiAccess({ actorId }: { actorId: string }) {
  const [selectedProduct, setSelectedProduct] = useState<Product>('video');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [copiedTarget, setCopiedTarget] = useState<CopyTarget | null>(null);
  const [copying, setCopying] = useState(false);
  const [copyTarget, setCopyTarget] = useState<CopyTarget>({ kind: 'key' });
  const [keyError, setKeyError] = useState('');
  const [importing, setImporting] = useState(false);
  const [originalKey, setOriginalKey] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Product, string>>>({});
  const [busy, setBusy] = useState<{ product: Product; action: Action } | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [renewalError, setRenewalError] = useState('');
  const active = useRef(true);
  const running = useRef(new Set<Product>());
  const secretInput = useRef<HTMLInputElement>(null);
  const secretConfig = useRef<HTMLTextAreaElement>(null);
  const currentActor = useRef(actorId);
  currentActor.current = actorId;
  const currentKey = useRef(snapshot?.accountKey?.id);
  currentKey.current = snapshot?.accountKey?.id;
  const copyTargetRef = useRef<CopyTarget>({ kind: 'key' });
  const { confirm, productDialog } = useProductDialog();
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  const load = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      const data = await response.json();
      if (!active.current || currentActor.current !== actorId || isClientSessionBlocked()) return;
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
    setSnapshot(null);
    setSecret(null);
    setOriginalKey('');
    setImporting(false);
    setCopied('');
    setCopiedTarget(null);
    copyTargetRef.current = { kind: 'key' };
    setCopyTarget(copyTargetRef.current);
    setKeyError('');
    setCopying(false);
    void load();
    return () => { active.current = false; };
  }, [load]);

  useEffect(() => {
    if (!secret) return;
    (copyTarget.kind === 'config' ? secretConfig.current : secretInput.current)?.select();
  }, [secret, copyTarget]);

  async function update(product: Product, action: Action, keyId?: string) {
    if (running.current.has(product) || isClientSessionBlocked()) return;
    running.current.add(product);
    setBusy({ product, action });
    setErrors(current => ({ ...current, [product]: '' }));
    if (action === 'revoke') setSecret(null);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ action, product, key_id: keyId }),
      });
      const data = await response.json();
      if (!active.current || currentActor.current !== actorId || isClientSessionBlocked()) return;
      if (!response.ok || data.actor_id !== actorId) throw new Error(data.error?.message || '请重新打开个人页核对。');
      if (action === 'claim') {
        setSecret(null);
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

  async function revoke(key: AccountKey) {
    const ok = await confirm(`${key.prefix}… 会立即失效。已受理的生成任务会继续处理。吊销后可以重新领取。`,
      { title: '吊销 API Key？', confirmLabel: '吊销', danger: true });
    if (ok) void update('video', 'revoke', key.id);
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

  async function copyKey(original?: string, requestedTarget?: CopyTarget) {
    const keyId = snapshot?.accountKey?.id;
    if (!keyId || copying || isClientSessionBlocked()) return;
    const target = requestedTarget ?? copyTargetRef.current;
    copyTargetRef.current = target;
    setCopyTarget(target);
    const current = () => active.current && currentActor.current === actorId
      && currentKey.current === keyId && !isClientSessionBlocked();
    setCopying(true);
    setCopied('');
    setCopiedTarget(null);
    setSecret(null);
    setKeyError('');
    const textToCopy = (value: string) => target.kind === 'key' ? value : [
      `SD2_API_BASE=${origin}${target.path}`,
      `SD2_API_KEY=${value}`,
      `SD2_API_PROTOCOL_URL=${origin}/api/v1/openapi.json`,
      '# 先读取接入协议，再按协议调用。生成任务会按账号当前费率扣点，请核对报价并确认本次费用。',
    ].join('\n');
    const token = fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
      body: JSON.stringify({ action: original === undefined ? 'copy-key' : 'save-original-key', key_id: keyId, ...(original === undefined ? {} : { token: original }) }),
    }).then(async response => {
      const data = await response.json();
      if (!current()) throw new Error();
      if (!response.ok) {
        if (['KEY_ORIGINAL_REQUIRED', 'KEY_COPY_UNAVAILABLE'].includes(data.error?.code)) setImporting(true);
        throw new Error(data.error?.message || '暂时无法复制，请重试。');
      }
      if (data.actor_id !== actorId || data.key?.id !== keyId || typeof data.token !== 'string') throw new Error('账号状态已变化，请刷新个人页。');
      setImporting(false);
      setOriginalKey('');
      setSnapshot(value => value && ({ ...value, accountKey: data.key }));
      return data.token as string;
    });
    try {
      try {
        // Safari requires the clipboard request to start within the original click.
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': token.then(value => new Blob([textToCopy(value)], { type: 'text/plain' })) })]);
        } else {
          const value = await token;
          if (!navigator.clipboard?.writeText) throw new Error();
          await navigator.clipboard.writeText(textToCopy(value));
        }
        if (current()) {
          setSecret(null);
          setCopied('已复制');
          setCopiedTarget(target);
          window.setTimeout(() => {
            if (current() && copyTargetRef.current === target) {
              setCopied('');
              setCopiedTarget(null);
            }
          }, 2000);
        }
      } catch {
        const value = await token;
        if (current()) {
          setSecret(textToCopy(value));
          setCopied('复制受限，请手动复制（已选中）');
          setCopiedTarget(target);
        }
      }
    } catch (error) {
      if (current()) setKeyError(error instanceof Error ? error.message : '暂时无法复制，请重试。');
    } finally {
      if (current()) setCopying(false);
    }
  }

  const rows = snapshot ? PRODUCTS.filter(product => snapshot.products[product.id]?.eligible) : [];
  const renewal = snapshot?.renewal;
  const key = snapshot?.accountKey;
  const expired = Boolean(key && new Date(key.expires_at).getTime() <= Date.now());
  const keyReady = Boolean(key && !expired);
  const claimProduct = rows.find(product => snapshot?.products[product.id].canCreate);
  const selectedApiProduct = PRODUCTS.find(product => product.id === selectedProduct);
  const copyDisabled = copying || Boolean(busy) || !keyReady || Boolean(renewal && renewal.status !== 'active');
  const shownSecret = secret && !isClientSessionBlocked() ? secret : '';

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
    <div role="tablist" aria-label="API 类型" style={{ display: 'flex', gap: 8, marginBlock: 12, flexWrap: 'wrap' }}>
      {rows.map(product => <button key={product.id} type="button" role="tab" aria-selected={selectedProduct === product.id}
        className={selectedProduct === product.id ? 'btn btn-primary' : 'btn btn-secondary'}
        onClick={() => setSelectedProduct(product.id)}>{product.name}</button>)}
    </div>
    {rows.filter(product => product.id === selectedProduct).map(product => {
      const item = snapshot!.products[product.id];
      const state = rowState(item, keyReady, renewal);
      const pending = busy?.product === product.id && busy.action === 'apply';
      return <div key={product.id} className={styles.product}>
        <div className={styles.row}>
          <span className={styles.name}>{product.name}</span>
          <span className={`${styles.tag} ${styles[state.tone]}`}>{state.label}</span>
          {state.action && <button type="button" className={`btn btn-primary ${styles.action}`}
            disabled={pending} onClick={() => void update(product.id, 'apply')}>
            {pending ? RUNNING.apply : state.actionLabel}
          </button>}
        </div>
        {product.id === 'model3d' && item.status === 'approved' && <p className={styles.note}><a href="/works?medium=model3d" className="link">查看 3D 作品</a></p>}
        {item.status === 'rejected' && item.decisionReason && <p className={styles.note}>原因：{item.decisionReason}</p>}
        {item.status === 'approved' && !item.canCreate && (!renewal || renewal.status === 'active') && <p className={styles.note}>新建暂未开放，已有{product.noun}可在资产管理查看。</p>}
        {item.status === 'approved' && item.canCreate && !expired && <p className={styles.note}>
          接口地址 <code>{origin}{product.path}</code> · <a className="link" href="/api/v1/openapi.json">接入协议</a>
        </p>}
      </div>;
    })}
    {(key || claimProduct) && <div className={styles.product}>
      <div className={`${styles.row} ${styles.keyRow}`}>
        <span className={styles.name}>API Key</span>
        {key && <div className={styles.keyValue}>
          <code>{key.prefix}…</code>
          <div className={styles.keyActions}>
            <button type="button" className="btn btn-secondary" disabled={copyDisabled}
              onClick={() => void copyKey(undefined, { kind: 'key' })}><Copy size={15} aria-hidden="true" />{copying ? '复制中…' : copied === '已复制' && copiedTarget?.kind === 'key' ? '已复制' : '复制 Key'}</button>
            <button type="button" className="btn btn-secondary" disabled={copyDisabled || !selectedApiProduct}
              onClick={() => selectedApiProduct && void copyKey(undefined, { kind: 'config', product: selectedApiProduct.id, path: selectedApiProduct.path })}>
              <Copy size={15} aria-hidden="true" />{copying ? '复制中…' : copied === '已复制' && copiedTarget?.kind === 'config' && copiedTarget.product === selectedApiProduct?.id ? '已复制' : '复制接入配置'}
            </button>
          </div>
        </div>}
        {key && <span className={styles.note}>
          {expired ? '已过期' : '有效期至'} {new Date(key.expires_at).toLocaleDateString('zh-CN')}
        </span>}
        {!keyReady && claimProduct && <button type="button" className={`btn btn-primary ${styles.action}`}
          disabled={Boolean(busy)} onClick={() => void update(claimProduct.id, 'claim')}>
          {busy?.action === 'claim' ? RUNNING.claim : expired ? '领取新 Key' : '领取 Key'}
        </button>}
        {key && keyReady && (!renewal || renewal.status === 'active') &&
          <button type="button" className={`btn btn-secondary ${styles.action}`} disabled={Boolean(busy)} onClick={() => void revoke(key)}>
            {busy?.action === 'revoke' ? RUNNING.revoke : '吊销'}
          </button>}
      </div>
      {keyError && <p className={styles.note} role="status">{keyError}</p>}
      {importing && <form className={styles.secret} onSubmit={event => { event.preventDefault(); void copyKey(originalKey); }}>
        <p className={styles.note}>旧 Key 未留存可复制的原文。粘贴原 Key 核对并保存，原 Key 不会改变。</p>
        <div className={styles.secretRow}>
          <input className={`input ${styles.secretInput}`} aria-label="原 API Key" type="password" autoComplete="new-password" maxLength={200}
            required value={originalKey} disabled={copying} onChange={event => setOriginalKey(event.target.value)} />
          <button type="submit" className="btn btn-secondary" disabled={copying || !originalKey.trim()}>保存并复制</button>
        </div>
        <button type="button" className={styles.textButton} onClick={() => { setImporting(false); setOriginalKey(''); }}>取消</button>
      </form>}
      {shownSecret && <div className={styles.secret}>
        <div className={styles.secretRow}>
          {copyTarget.kind === 'config'
            ? <textarea ref={secretConfig} className={`input ${styles.secretInput}`} aria-label="手动复制 API 接入配置" readOnly rows={4} value={shownSecret} />
            : <input ref={secretInput} className={`input ${styles.secretInput}`} aria-label="手动复制 API Key" readOnly value={shownSecret} />}
        </div>
        {copied && copied !== '已复制' && <p className={styles.note} role="status">{copied}</p>}
        <button type="button" className={styles.textButton} onClick={() => setSecret(null)}>收起</button>
      </div>}
      {copied === '已复制' && copiedTarget && <span className={styles.copyStatus} role="status">
        {copiedTarget.kind === 'config'
          ? `${PRODUCTS.find(product => product.id === copiedTarget.product)?.name ?? 'API'} 接入配置已复制`
          : 'Key 已复制'}
      </span>}
    </div>}
    {Object.entries(errors).map(([product, message]) => message && <p key={product} className={styles.error} role="status">{message}</p>)}
    {productDialog}
  </section>;
}
