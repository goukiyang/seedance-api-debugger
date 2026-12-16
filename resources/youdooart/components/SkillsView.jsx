import { storageKey } from '../lib/base';
'use client';
import { useEffect, useState } from 'react';
import { useRouter } from '../lib/navigation';
import Sidebar from './Sidebar';
import MobileBar from './MobileBar';
import { Icon } from './Icon';
import { artUri } from './Art';
import { SKILLS, SCENES } from '../lib/data';
import { templateText, matchesScene } from '../lib/workspace';

const KEY = storageKey('lovart_favorites');
export default function SkillsView() {
  const router = useRouter();
  const [saved, setSaved] = useState([]);
  const [onlySaved, setOnlySaved] = useState(false);
  const [scene, setScene] = useState(SCENES[0]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const sync = () => {
      try { const titles = JSON.parse(localStorage.getItem(KEY)); setSaved(Array.isArray(titles) ? titles : []); } catch {}
    };
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function toggle(title) {
    const next = saved.includes(title) ? saved.filter((t) => t !== title) : [...saved, title];
    try { localStorage.setItem(KEY, JSON.stringify(next)); setSaved(next); setError(''); }
    catch { setError('无法保存收藏，请检查浏览器存储空间'); }
  }
  function pick(s) {
    try { sessionStorage.setItem(storageKey('lovart_template'), templateText(s)); router.push('/'); }
    catch { setError('请允许浏览器临时存储后再使用模板'); }
  }
  const list = SKILLS.filter((s) => (!onlySaved || saved.includes(s.title)) && matchesScene(s.title, scene) &&
    `${s.title} ${s.desc}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="app">
    <MobileBar active="skills" />
    <div className="shell">
      <Sidebar active="skills" />
      <main className="skills-main">
        <div className="skills-head">
          <div className="skills-top"><h1 className="skills-title">技能</h1>
            <label className="project-search"><Icon name="search" size={16} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索技能" aria-label="搜索技能" /></label>
          </div>
          <div className="skills-sub"><div className="skills-tabs">
            {[false, true].map((value) => <button key={String(value)} className={`skills-tab${onlySaved === value ? ' active' : ''}`} onClick={() => setOnlySaved(value)}>{value ? `收藏 (${saved.length})` : '探索'}</button>)}
          </div></div>
          <div className="skills-chips">{SCENES.map((c) => <button key={c} className={`chip-pill${scene === c ? ' active' : ''}`} onClick={() => setScene(c)}>{c}</button>)}</div>
        </div>
        {error && <p role="alert" className="workspace-error">{error}</p>}
        {!list.length && <div className="pg-empty">{onlySaved && !saved.length ? '还没有收藏的技能' : '没有匹配的技能'}
          <button className="btn-secondary" onClick={() => { setQuery(''); setScene(SCENES[0]); setOnlySaved(false); }}>查看全部</button>
        </div>}
        <div className="skills-grid">
          {list.map((s) => <article className="card skill-card" key={s.title}>
            <button className="skill-media" aria-label={`使用${s.title}`} onClick={() => pick(s)}>
              <img className="skill-cover" loading="lazy" src={s.img || artUri(s.art)} alt="" />
              <span className="art-hover" /><span className="skill-hover"><span className="skill-try">使用此模板</span></span>
            </button>
            <div className="skill-info">
              <button className="save-skill" aria-label={`收藏${s.title}`} aria-pressed={saved.includes(s.title)} onClick={() => toggle(s.title)}>{saved.includes(s.title) ? '★ 已收藏' : '☆ 收藏'}</button>
              <button className="skill-title" onClick={() => pick(s)}>{s.title}</button>
              <div className="skill-desc">{s.desc}</div>
            </div>
          </article>)}
        </div>
      </main>
    </div>
  </div>;
}
