import { storageKey } from '../lib/base';
'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from '../lib/navigation';
import Link from '../lib/navigation';
import { Icon } from './Icon';
import { currentMode, modeInfo, referenceIssue } from '../lib/models';
import ModelPicker from './ModelPicker';
import { useLocalMode } from './Workspace';
import { pickAssets, prepareRef } from '../lib/media';
import { showGuide, templateText } from '../lib/workspace';

const PROMPTS = ['设计一张美丽的婚礼海报', '制作一张高转化的电商产品图'];
const CHIPS = [
  ['营销素材', 'bolt', '为新品设计一组营销素材'],
  ['社媒内容', 'image', '做一组社交媒体内容图'],
  ['品牌视觉', 'grid', '为品牌设计一套视觉系统'],
  ['创意风格', 'brush', '用创意风格做一张海报'],
  ['产品设计', 'imageGen', '为产品做一组展示图'],
];

export default function Composer({ template }) {
  const [value, setValue] = useState('');
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState(currentMode);
  const [refs, setRefs] = useState([]);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const [sending, setSending] = useState(false);
  const ref = useRef(null);
  const router = useRouter();
  const local = useLocalMode();

  const insert = (text) => {
    setValue(text);
    ref.current?.focus();
    ref.current?.scrollIntoView({ block: 'center' });
  };
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem(storageKey('lovart_template'));
      if (draft) { sessionStorage.removeItem(storageKey('lovart_template')); insert(draft); }
    } catch {}
    const t = setInterval(() => setIndex((i) => (i + 1) % PROMPTS.length), 4200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (template) insert(templateText(template)); }, [template]);
  const add = async (items) => {
    if (!items.length || reading) return;
    const issue = referenceIssue(mode, refs.length + items.length);
    if (issue) { setError(issue); return; }
    setError('');
    setReading(true);
    try {
      const prepared = await Promise.all(items.map((a) => prepareRef(a.src || a, a.name)));
      setRefs((current) => [...current, ...prepared]);
    } catch (e) { setError(e.message); }
    finally { setReading(false); }
  };
  const submit = () => {
    const prompt = value.trim();
    if (!prompt || reading || sending) return;
    if (local) { showGuide(); return; }
    const issue = referenceIssue(mode, refs.length);
    if (issue) { setError(issue); return; }
    try {
      sessionStorage.setItem(storageKey('lovart_pending_design'), JSON.stringify({ prompt, refs }));
    } catch { setError('浏览器临时空间不足。请减小图片或直接在新对话添加。'); return; }
    setSending(true);
    router.push('/canvas/');
  };
  return (
    <div className="composer-wrap">
      <div className="composer" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
        if (e.dataTransfer.files.length) { e.preventDefault(); add(Array.from(e.dataTransfer.files)); }
      }}>
        {refs.length > 0 && <div className="chat-attach-row">{refs.map((r, i) => (
          <div className="chat-attach" key={i}>
            <img src={r.dataUrl} alt={r.name} />
            <button className="chat-attach-x" aria-label={`移除参考图 ${i + 1}`} onClick={() => { setError(''); setRefs((rs) => rs.filter((_, j) => j !== i)); }}><Icon name="close" size={10} /></button>
          </div>
        ))}</div>}
        <div className="composer-input">
          <textarea ref={ref} className="composer-textarea" value={value} maxLength={2000}
            onChange={(e) => setValue(e.target.value)}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add(Array.from(e.clipboardData.files)); } }}
            onKeyDown={(e) => {
              if (e.key === 'Tab' && !e.shiftKey && !value) { e.preventDefault(); insert(PROMPTS[index]); }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
            }} rows={2} spellCheck={false} aria-label="描述你的设计需求" />
          {!value && <div className="composer-placeholder" data-testid="agent-rotating-placeholder" data-current-text={PROMPTS[index]}>
            <span className="ph-stack"><span className="ph-sug on">{PROMPTS[index]}<span className="ph-tab">Tab</span></span></span>
          </div>}
        </div>
        {error && <span className="workspace-error" role="alert">{error}</span>}
        <div className="composer-bar">
          <button className="c-icon" aria-label="添加参考图" disabled={reading} title="添加参考图，也可以拖入或粘贴图片" data-testid="agent-input-bottom-more-button" aria-haspopup="dialog" onClick={() => pickAssets(modeInfo(mode).maxReferences - refs.length).then(add).catch(e => setError(e.message))}><Icon name="plus" size={18} /></button>
          {reading && <span className="prep-label" role="status">正在处理图片…</span>}
          <div className="composer-right">
            <ModelPicker placement="down" mode={mode} onModeChange={setMode} />
            <button className={`send-btn${value.trim() ? '' : ' idle'}`} aria-label="发送" disabled={!value.trim() || reading || sending} onClick={submit}>
              <Icon name="sendUp" size={18} strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </div>
      {local && <div className="local-note"><span>本地模式</span><Link href="/canvas/">打开画布</Link><button onClick={showGuide}>如何启用 AI？</button></div>}
      <div className="chip-row">{CHIPS.map(([label, icon, text]) => (
        <button key={label} className="chip" onClick={() => insert(text)}><span className="chip-ico"><Icon name={icon} size={18} /></span><span className="chip-label">{label}</span></button>
      ))}</div>
    </div>
  );
}
