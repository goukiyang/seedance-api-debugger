'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocalMode } from './Workspace';
import { showGuide } from '../lib/workspace';
import { useAuth } from '../lib/auth';

// Sidebar account control: the guest state renders the login button; once
// signed in the credit pill opens a small balance card.
export default function AccountChip() {
  const auth = useAuth();
  const local = useLocalMode();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!auth) setOpen(false);
  }, [auth]);

  if (local) return <button className="btn-login is-authed" onClick={showGuide} title="了解本地模式"><span className="sb-user-name">本地模式</span><span className="sb-credit">使用说明</span></button>;
  if (!auth) return null;

  return (
    <div className="sb-account" ref={ref}>
      <button
        type="button"
        className={`btn-login is-authed${open ? ' open' : ''}`}
        data-testid="youdooart-nav-account"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`${auth.name} · ${auth.credits} 积分`}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sb-user-dot" aria-hidden="true">{auth.name.slice(0, 1)}</span>
        <span className="sb-user-name">{auth.name}</span>
        <span className="sb-credit">{auth.credits} 积分</span>
      </button>

      {open && (
        <div className="sb-points" role="dialog" aria-label="积分余额">
          <div className="sb-points-head">
            <span>{auth.name}</span>
            <button
              type="button"
              className="sb-points-close"
              aria-label="关闭"
              onClick={() => setOpen(false)}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" aria-hidden="true">
                <path d="M1 1l8 8M9 1L1 9" />
              </svg>
            </button>
          </div>
          <div className="sb-points-balance">
            <b>{auth.credits}</b>
            <span>积分</span>
          </div>
          <a className="sb-points-row" href="/account">查看 SD2 账户</a>
          <a className="sb-points-row" href="/">返回 SD2 首页</a>
          <p className="sb-points-note">生图和编辑按 SD2 报价扣分，文字对话不单独扣分。</p>
        </div>
      )}
    </div>
  );
}
