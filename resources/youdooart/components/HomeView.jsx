'use client';
import { useState } from 'react';
import Link from '../lib/navigation';
import Sidebar from './Sidebar';
import MobileBar from './MobileBar';
import Composer from './Composer';
import ToolStudio from './ToolStudio';
import AssetLibrary from './AssetLibrary';
import { ToolsRow, ExplorePanel } from './HomeSections';
import { brand, showGuide } from '../lib/workspace';
import { useLocalMode } from './Workspace';

export default function HomeView({ moreFeed = false }) {
  const [tab, setTab] = useState('explore');
  const [studio, setStudio] = useState(null);
  const [template, setTemplate] = useState(null);
  const local = useLocalMode();
  return (
    <div className="app">
      <MobileBar active="home" />
      <div className="shell">
        <Sidebar active="home" />
        <main className="home-main">
          <div className="home-hero">
            <h2 className="home-greeting">欢迎来到 {brand}</h2>
            <Composer template={template} />
          </div>
          <div className="home-lower">
            <ToolsRow onOpenTool={(name) => local && name !== '延长视频' ? showGuide() : setStudio(name)} />
            <div className="tabs-block">
              <div className="tabbar">
                {[['explore', '探索'], ['assets', '我的素材']].map(([id, name]) => (
                  <button key={id} data-testid={`home-v3-nav-tab-${id}`} className={`tab${tab === id ? ' active' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>
                ))}
                <Link className="tab" href="/skills/">全部技能</Link>
                <button className="tab" onClick={showGuide}>使用说明</button>
              </div>
              <div className="tab-panel">
                {tab === 'explore' ? <ExplorePanel onPick={(item) => setTemplate({ ...item })} more={moreFeed} /> : <AssetLibrary />}
              </div>
            </div>
          </div>
        </main>
      </div>
      {studio && <ToolStudio open tool={studio} onClose={() => setStudio(null)} />}
    </div>
  );
}
