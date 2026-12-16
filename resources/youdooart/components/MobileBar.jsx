'use client';
import { useState } from 'react';
import Link from '../lib/navigation';
import { useLocalMode } from './Workspace';
import { showGuide } from '../lib/workspace';
import { Icon, LogoGlyph, NavGlyph } from './Icon';
import AccountChip from './AccountChip';
import { Logo, NAV, RecentProjects, ReturnToSD2 } from './Sidebar';

export default function MobileBar({ active = 'home' }) {
  const [open, setOpen] = useState(false);
  const local = useLocalMode();
  return (
    <>
      <div className="mobile-bar">
        <button className="icon-btn" aria-label="打开菜单" onClick={() => setOpen(true)}>
          <Icon name="menu" size={18} />
        </button>
        <a href="/" className="sb-logo" aria-label="返回 SD2 首页">
          <LogoGlyph size={18} />
          <span>返回 SD2</span>
        </a>
      </div>

      <div className={`drawer-overlay${open ? ' open' : ''}`} onClick={() => setOpen(false)}>
        <div className="drawer" role="dialog" aria-modal="true" aria-label="导航菜单" onClick={(e) => e.stopPropagation()}>
          <div className="drawer-scroll">
            <Logo />
            <nav className="drawer-nav">
              <ReturnToSD2 />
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
