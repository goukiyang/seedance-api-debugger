'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { isClientSessionBlocked } from '@/lib/auth/client-session-boundary';
import { useProductDialog } from '@/components/useProductDialog';
import styles from './MemberApiAccess.module.css';

type Product = 'video' | 'image' | 'model3d' | 'sound';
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

const endpoint = '/api/me/api-access';
const PRODUCTS: Array<{ id: Product; name: string; path: string; noun: string }> = [
  { id: 'video', name: '视频 API', path: '/api/v1', noun: '视频' },
  { id: 'image', name: '图片 API', path: '/api/v1/images', noun: '图片' },
  { id: 'sound', name: '音效 API', path: '/api/v1/sounds', noun: '音效' },
  { id: 'model3d', name: '3D API', path: '/api/v1/3d', noun: '3D 模型' },
];
type CopyMode = 'key' | 'agent';

const checks: Record<Product, [string, string]> = {
  video: ['/models', '读 models。按 quote_id 和相同 input 创建，遵守幂等与付费意图头，按 next_action 查单取件。'],
  image: ['/images/models', '读 models。按 quote_id 和相同 input 创建，遵守幂等与付费意图头，按 images 逐张取件。'],
  model3d: ['/3d/models', '读 tools、ai_model、formats，单列 runner.ready。用 quoteId 和幂等头创建，区分 requestId 与 taskId，待核看 reviewRequired，成功后按 downloadUrl 取 GLB。'],
  sound: ['/sounds?limit=1', '只接搜索和试听，核 total、items。用 preview 取 MP3，无需报价下单。'],
};

function agentSetup(origin: string, token: string, snapshot: Snapshot, soundOnly: boolean) {
  const products = PRODUCTS.filter(({ id }) => {
    const product = snapshot.products[id];
    return (!soundOnly || id === 'sound') && product?.eligible && product.status === 'approved' && product.canCreate;
  });
  if (!products.length) throw new Error('暂无可接入的 API，请检查开通状态。');
  const base = origin + '/api/v1';
  const lines = products.map(({ id }) => 'SD2_CHECK_' + (id === 'model3d' ? '3D' : id.toUpperCase()) + '=' + base + checks[id][0]);
  return [
    '请直接在当前项目接入 SD2，一次完成配置、排错和验证。不要只给教程或让我手动运行。仅接入下列产品。',
    'SD2_API_BASE=' + origin, 'SD2_API_KEY=' + token, 'SD2_OPENAPI=' + base + '/openapi.json', ...lines,
    ...products.map(({ id, name }) => name + '：' + checks[id][1]),
    '当前工作目录就是已授权的交付位置。已有项目沿用技术栈和客户端；空目录或没有客户端时直接创建最小可运行项目、SDK 和自检脚本（优先用已安装的 Node.js 或 Python 标准库），不需要 Git 仓库，不要等我提供脚手架。必须写入项目文件并运行，临时 HTTP 探测不算完成。',
    '密钥仅放本项目私密配置或本地不入库的环境文件。不要回显、提交、写入前端或日志，不覆盖冲突凭据。',
    '匿名读 SD2_OPENAPI。仅向 SD2_API_BASE 同源 /api/v1/ 业务接口发送 Authorization: Bearer 凭据，不使用 Cookie。上面的 GET 地址直接用。协议路径接在 servers[0].url 后，返回的 /api/v1/ 路径从站点根解析。',
    ...(products.some(({ id }) => id !== 'sound') ? ['生成类实现报价、创建、原号查询和下载，涉及素材时支持上传。提交未知只查原号，不换号重发。写入流程仅用本地模拟验证。'] : []),
    '本次线上只允许读协议和 GET 所列检查地址，禁止下单、付费或改账号。用新进程重新加载项目配置，通过实际客户端逐项检查响应字段。自行修复本地错误并复测失败项。',
    '简报各项实测结果、未验环节和项目自检命令。空目录或执行器未就绪须说明，不能把目录可读当作生成成功。',
  ].join('\n');
}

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

export default function MemberApiAccess({ actorId, soundOnly = false }: { actorId: string; soundOnly?: boolean }) {
  const [selectedProduct, setSelectedProduct] = useState<Product>(soundOnly ? 'sound' : 'video');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const [mode, setMode] = useState<CopyMode>('key');
  const [copying, setCopying] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [importing, setImporting] = useState(false);
  const [originalKey, setOriginalKey] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Product, string>>>({});
  const [busy, setBusy] = useState<{ product: Product; action: Action } | null>(null);
  const [renewing, setRenewing] = useState(false);
  const [renewalError, setRenewalError] = useState('');
  const active = useRef(true);
  const running = useRef(new Set<Product>());
  const secretInput = useRef<HTMLTextAreaElement>(null);
  const currentActor = useRef(actorId);
  currentActor.current = actorId;
  const currentKey = useRef(snapshot?.accountKey?.id);
  currentKey.current = snapshot?.accountKey?.id;
  const { confirm, productDialog } = useProductDialog();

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
    setKeyError('');
    setCopying(false);
    setMode('key');
    void load();
    return () => { active.current = false; };
  }, [load]);

  useEffect(() => { if (secret) secretInput.current?.select(); }, [secret]);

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

  async function copyKey(kind: CopyMode, original?: string) {
    const keyId = snapshot?.accountKey?.id;
    if (!keyId || copying || isClientSessionBlocked()) return;
    const current = () => active.current && currentActor.current === actorId
      && currentKey.current === keyId && !isClientSessionBlocked();
    setMode(kind);
    setSecret(null);
    setCopying(true);
    setCopied('');
    setKeyError('');
    const token = (async () => {
      let fresh: Snapshot | undefined;
      if (kind === 'agent') {
        const status = await fetch(endpoint, { cache: 'no-store' });
        const info = await status.json();
        if (!current() || !status.ok || info.actor_id !== actorId || info.accountKey?.id !== keyId || !info.products
          || (info.renewal && info.renewal.status !== 'active')) throw new Error('请刷新页面核对 API 状态。');
        fresh = info;
        setSnapshot(info);
      }
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-app-session-user': actorId },
        body: JSON.stringify({ action: original === undefined ? 'copy-key' : 'save-original-key', key_id: keyId, ...(original === undefined ? {} : { token: original }) }),
      });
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
      return fresh ? agentSetup(window.location.origin, data.token, fresh, soundOnly) : data.token as string;
    })();
    try {
      try {
        // Safari requires the clipboard request to start within the original click.
        if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': token.then(value => new Blob([value], { type: 'text/plain' })) })]);
        } else {
          const value = await token;
          if (!navigator.clipboard?.writeText) throw new Error();
          await navigator.clipboard.writeText(value);
        }
        if (current()) {
          setSecret(null);
          setCopied('已复制');
          window.setTimeout(() => { if (current()) setCopied(''); }, 2000);
        }
      } catch {
        const value = await token;
        if (current()) { setSecret(value); setCopied('复制受限，请手动复制（已选中）'); }
      }
    } catch (error) {
      if (current()) setKeyError(error instanceof Error ? error.message : '暂时无法复制，请重试。');
    } finally {
      if (current()) setCopying(false);
    }
  }

  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const rows = snapshot ? PRODUCTS.filter(product => (!soundOnly || product.id === 'sound') && snapshot.products[product.id]?.eligible) : [];
  const renewal = snapshot?.renewal;
  const key = snapshot?.accountKey;
  const expired = Boolean(key && new Date(key.expires_at).getTime() <= Date.now());
  const keyReady = Boolean(key && !expired);
  const claimProduct = rows.find(product => snapshot?.products[product.id].canCreate);
  const copyDisabled = copying || Boolean(busy) || !keyReady || Boolean(renewal && renewal.status !== 'active');
  const copyButton = (kind: CopyMode, label: string) => (
    <button type="button" className="btn btn-secondary" disabled={copyDisabled}
      onClick={() => void copyKey(kind)}>
      <Copy size={15} aria-hidden="true" />
      {mode === kind && copying ? '复制中…' : mode === kind && copied === '已复制' ? '已复制' : label}
    </button>
  );
  const shownSecret = secret && !isClientSessionBlocked() ? secret : '';

  return <section className="card">
    <div className={styles.header}>
      <h2 className="section-title">API 使用权限</h2>
      {!soundOnly && snapshot && <span className={styles.credits}>可用积分 {snapshot.available.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 点</span>}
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
            {pending ? RUNNING.apply : product.id === 'sound' ? '免费申请' : state.actionLabel}
          </button>}
        </div>
        {product.id === 'sound' && <p className={styles.note}>免费搜索和试听，申请自动通过。与已开通的其他 API 共用账号 Key。</p>}
        {product.id === 'model3d' && item.status === 'approved' && <p className={styles.note}><a href="/works?medium=model3d" className="link">查看 3D 作品</a></p>}
        {item.status === 'rejected' && item.decisionReason && <p className={styles.note}>原因：{item.decisionReason}</p>}
        {product.id === 'sound' && item.status === 'approved' && !item.canCreate && (!renewal || renewal.status === 'active') && <p className={styles.note}>账号 API 暂不可用，请联系管理员。</p>}
        {product.id !== 'sound' && item.status === 'approved' && !item.canCreate && (!renewal || renewal.status === 'active') && <p className={styles.note}>新建暂未开放，已有{product.noun}可在资产管理查看。</p>}
        {item.status === 'approved' && item.canCreate && !expired && <p className={styles.note}>
          接口地址 <code>{origin}{product.path}</code> · <a className="link" href="/api/v1/openapi.json">接入协议</a>
        </p>}
      </div>;
    })}
    {(!soundOnly || snapshot?.products.sound?.status === 'approved') && (key || claimProduct) && <div className={styles.product}>
      <div className={`${styles.row} ${styles.keyRow}`}>
        <span className={styles.name}>API Key</span>
        {key && <div className={styles.keyValue}>
          <code>{key.prefix}…</code>
          {copyButton('key', '复制 Key')}
          {copyButton('agent', '复制给 Agent')}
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
      {keyReady && <p className={styles.note}>复制给 Agent 包含完整账号 Key，仅限可信私聊。</p>}
      {keyError && <p className={styles.note} role="status">{keyError}</p>}
      {importing && <form className={styles.secret} onSubmit={event => { event.preventDefault(); void copyKey(mode, originalKey); }}>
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
          <textarea ref={secretInput} rows={mode === 'agent' ? 6 : 1} className={`input ${styles.secretInput}`} aria-label={mode === 'agent' ? '手动复制接入配置' : '手动复制 API Key'} readOnly value={shownSecret} />
        </div>
        {copied && copied !== '已复制' && <p className={styles.note} role="status">{copied}</p>}
        <button type="button" className={styles.textButton} onClick={() => setSecret(null)}>收起</button>
      </div>}
      {copied === '已复制' && <span className={styles.copyStatus} role="status">{mode === 'agent' ? '接入配置已复制' : 'Key 已复制'}</span>}
    </div>}
    {Object.entries(errors).map(([product, message]) => message && <p key={product} className={styles.error} role="status">{message}</p>)}
    {productDialog}
  </section>;
}
