import { storageKey } from '../lib/base';
'use client';
import Link from '../lib/navigation';
import { useLocalMode } from './Workspace';
import { useState, useEffect } from 'react';
import { brand, portable, showGuide } from '../lib/workspace';
import { usePathname } from '../lib/navigation';
import { Icon, LogoGlyph, NavGlyph } from './Icon';
import AccountChip from './AccountChip';
import { useProjects } from '../lib/projects';
import { useProjectMenu } from './ProjectMenu';

export const NAV = [
  { label: '新建项目', href: '/canvas?newProject=true', icon: 'navCreate', test: 'new', cls: 'sb-item sb-new' },
  { label: '首页', href: '/', icon: 'navHome', test: 'home' },
  { label: '项目', href: '/projects', icon: 'navProjects', test: 'projects' },
  { label: '技能', href: '/skills', icon: 'navSkills', test: 'skills' },
  { label: '我的素材', href: '/asset-library', icon: 'navAssets', test: 'assets' },
  { label: '个人主页', href: '/profile', icon: 'navProfile', test: 'profile' },
  { label: '设计委托', href: '/schedules', icon: 'navSchedules', test: 'schedules' },
  { label: 'Arti', href: '/arti', icon: 'navArti', test: 'arti', badge: 'Beta' },
].filter((item) => !portable || !['schedules', 'arti'].includes(item.test));

export function Logo({ size = 26, wordSize = 19 }) {
  return (
    <a href="/" className="sb-logo" aria-label={`${brand} · 返回 SD2 首页`}>
      <span className="logo-mark" style={{ width: size, height: size }}>
        <LogoGlyph size={size} />
      </span>
      <span className="logo-word" style={{ fontSize: wordSize }}>{brand}</span>
    </a>
  );
}

export function ReturnToSD2() {
  return (
    <a href="/" className="sb-item" title="返回 SD2" aria-label="返回 SD2">
      <Icon name="arrowLeft" size={18} />
      <span>返回 SD2</span>
    </a>
  );
}

export function RecentProjects({ onNavigate }) {
  const recent = useProjects().slice(0, 8);
  const { openMenu, menu, activeId } = useProjectMenu(recent);

  return (
    <nav className="sb-recent" aria-label="最近项目">
      <Link prefetch={false} href="/projects" className="sb-recent-head" title="查看全部项目" onClick={onNavigate}>
        最近项目
      </Link>
      {recent.length === 0 && <span className="sb-recent-empty">暂无项目</span>}
      {recent.map((project) => {
        const title = String(project.title || '').trim() || '未命名';
        const open = project.id === activeId;
        return (
          <div
            key={project.id}
            className={`sb-recent-row${open ? ' open' : ''}`}
            onContextMenu={(event) => openMenu(event, project)}
          >
            <Link
              prefetch={false}
              href={`/canvas?project=${encodeURIComponent(project.id)}`}
              className="sb-recent-item"
              title={title}
              onClick={onNavigate}
            >
              {title}
            </Link>
            <button
              type="button"
              className="sb-recent-more"
              aria-label={`更多操作，${title}`}
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={(event) => openMenu(event, project)}
            >
              <Icon name="ellipsis" size={18} />
            </button>
          </div>
        );
      })}
      {menu}
    </nav>
  );
}

export default function Sidebar({ active = 'home', onMenu, menuOpen = false }) {
  const pathname = usePathname();
  const local = useLocalMode();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try { setCollapsed(localStorage.getItem(storageKey('lovart_nav_compact')) === '1'); } catch {}
  }, []);
  const toggle = () => {
    setCollapsed(!collapsed);
    try { localStorage.setItem(storageKey('lovart_nav_compact'), collapsed ? '0' : '1'); } catch {}
  };

  const isActive = (test) => {
    if (active) return active === test;
    if (test === 'home') return pathname === '/';
    return pathname.startsWith('/' + test);
  };

  return (
    <aside className={`sidebar${collapsed ? ' compact' : ''}`}>
      <div className="sb-scroll">
        <div className="sb-head">
          <Logo />
          <button className="sb-collapse" aria-label={collapsed ? '展开侧边栏' : '收起侧边栏'} onClick={toggle} aria-expanded={!collapsed}>
            <Icon name="panel" size={20} />
          </button>
        </div>
        <nav className="sb-nav">
          <ReturnToSD2 />
          {NAV.map((item) => (
            <Link
              prefetch={false}
              key={item.test}
              href={local && item.test === 'new' ? '/canvas/' : item.href}
              aria-label={item.label} title={collapsed ? item.label : undefined}
              className={`${item.cls || 'sb-item'}${isActive(item.test) ? ' active' : ''}`}
            >
              <NavGlyph name={item.icon} size={18} />
              <span>{item.label}</span>
              {item.badge ? <span className="sb-badge">{item.badge}</span> : null}
            </Link>
          ))}
        </nav>
        <RecentProjects />
      </div>
      <div className="sb-foot">
        <div className="sb-actions">
          <AccountChip />
          <button
            className="btn-square"
            aria-haspopup={onMenu ? 'menu' : 'dialog'}
            aria-expanded={onMenu ? menuOpen : undefined}
            data-testid="nav-guest-menu-trigger"
            title="使用说明" aria-label="使用说明"
            onClick={onMenu || showGuide}
          >
            <Icon name="menu" size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
