'use client';
import { useState } from 'react';
import Link from '../lib/navigation';
import { Icon } from './Icon';
import { Art } from './Art';
import { TOOLS, QUICK_START, SKILLS, FEED, FEED_EXTRA, SCENES } from '../lib/data';
import { matchesScene } from '../lib/workspace';

export function ToolsRow({ onOpenTool }) {
  return <div className="tools">
    <div className="tools-head">
      <div className="section-title">实用工具</div>
      <Link className="more-tools" href="/canvas/" data-testid="home-v3-tools-more">打开完整画布<Icon name="chevronRight" size={14} /></Link>
    </div>
    <div className="tools-row">
      {TOOLS.map((t) => <button className="tool-card" key={t.name} onClick={() => onOpenTool(t.name)}>
        <div className="tool-media"><img className="card-photo" src={t.img} alt="" /></div>
        <div className="tool-name"><span>{t.name}</span></div>
      </button>)}
    </div>
  </div>;
}

export function ExplorePanel({ onPick, more = false }) {
  const [scene, setScene] = useState(SCENES[0]);
  const feed = more ? FEED.map((col, i) => col.concat(FEED_EXTRA[i] || [])) : FEED;
  const quick = scene === SCENES[0] ? QUICK_START : SKILLS.filter((s) => matchesScene(s.title, scene)).slice(0, 6);
  const cards = feed.flat().filter((card) => matchesScene(card.title, scene));
  const columns = scene === SCENES[0] ? feed : feed.map((_, i) => cards.filter((card, j) => j % feed.length === i));
  return <div className="explore-panel">
    <div className="scene-bar">
      {SCENES.map((s) => <button key={s} aria-pressed={scene === s} className={`scene${s === scene ? ' active' : ''}`} onClick={() => setScene(s)}>{s}</button>)}
    </div>
    <div className="quick-start">
      <Link href="/skills/" className="section-title qs-title">用 Skill 快速开始<Icon name="chevronRight" size={20} /></Link>
      <div className="qs-grid">
        {quick.map((q) => <button className="card qs-card" key={q.title} onClick={() => onPick(SKILLS.find((s) => s.title === q.title) || q)}>
          <div className="qs-media">
            {q.img ? <img className="card-photo" src={q.img} alt="" /> : <Art variant={q.art} />}
            <span className="art-hover" /><span className="media-badge"><Icon name="image" size={14} /></span>
          </div>
          <div className="qs-label"><span>{q.title}</span></div>
        </button>)}
      </div>
    </div>
    {cards.length > 0 && <div className="featured">
      <div className="section-title">精选灵感</div>
      <div className="feed">
        {columns.map((col, i) => <div className="feed-col" key={i}>
          {col.map((card) => <button className="card fcard" key={card.id} onClick={() => onPick(card)}>
            <div className="fcard-media" style={{ height: card.h - 34 }}>
              {card.img ? <img className="card-photo" loading="lazy" src={card.img} alt="" /> : <Art variant={card.art} />}
              <span className="art-hover" /><span className="try-btn">使用此主题</span>
            </div>
            <div className="fcard-meta"><span className="fcard-title">{card.title}</span>{card.tag && <span className="tag">{card.tag}</span>}</div>
          </button>)}
        </div>)}
      </div>
    </div>}
  </div>;
}
