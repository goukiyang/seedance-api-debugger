'use client';
import { useState } from 'react';
import Link from '../lib/navigation';
import { useLocalMode } from './Workspace';
import { brand, showGuide } from '../lib/workspace';
import { Icon, LogoGlyph, NavGlyph } from './Icon';
import AccountChip from './AccountChip';
import { NAV, RecentProjects } from './Sidebar';

export default function MobileBar({ active = 'home' }) {
  const [open, setOpen] = useState(false);
  const local = useLocalMode();
  return (
    <>
      <div className="mobile-bar">
        <button className="icon-btn" aria-label="打开菜单" onClick={() => setOpen(true)}>
          <Icon name="menu" size={18} />
        </button>
        <Link prefetch={false} href="/" aria-label={`${brand} 首页`} className="mb-logo">
          <LogoGlyph size={18} />
        </Link>
      </div>

      <div className={`drawer-overlay${open ? ' open' : ''}`} onClick={() => setOpen(false)}>
        <div className="drawer" role="dialog" aria-modal="true" aria-label="导航菜单" onClick={(e) => e.stopPropagation()}>
          <div className="drawer-scroll">
            <div className="sb-logo" style={{ marginBottom: 24 }}>
              <span className="logo-mark" style={{ width: 26, height: 26 }}>
                <LogoGlyph size={26} />
              </span>
              <span className="logo-word">{brand}</span>
            </div>
            <nav className="drawer-nav">
              {NAV.map((item) => (
                <Link
                  prefetch={false}
                  key={item.test}
                  href={local && item.test === 'new' ? '/canvas/' : item.href}
                  className={active === item.test ? 'active' : ''}
                  onClick={() => setOpen(false)}
                >
                  <NavGlyph name={item.icon} size={18} />
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
            {open && <RecentProjects onNavigate={() => setOpen(false)} />}
          </div>
          <div className="sb-actions">
            <AccountChip />
            <button className="btn-square" aria-label="使用说明" onClick={() => { setOpen(false); showGuide(); }}>?</button>
          </div>
        </div>
      </div>
    </>
  );
}
