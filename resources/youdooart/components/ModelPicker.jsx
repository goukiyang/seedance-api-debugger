import { storageKey } from '../lib/base';
'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { IMAGE_MODES, MODE_ORDER, presets, currentMode, modeInfo } from '../lib/models';

function Spark() {
  return (
    <span className="mp-spark" aria-hidden="true">
      <svg width="8" height="8" viewBox="0 0 8 8">
        <path d="M4 0.6 4.9 3.1 7.4 4 4.9 4.9 4 7.4 3.1 4.9 0.6 4 3.1 3.1Z" fill="currentColor" />
      </svg>
    </span>
  );
}

export default function ModelPicker({
  placement = 'down',
  mode: modeProp,
  onModeChange,
}) {
  const [open, setOpen] = useState(false);
  const [modeState, setModeState] = useState(currentMode);
  const mode = modeProp || modeState;
  const setMode = (key) => {
    try { sessionStorage.setItem(storageKey('lovart_mode'), key); } catch {}
    setModeState(key);
    setSelection(modeInfo(key));
    onModeChange?.(key);
  };
  const ref = useRef(null);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey('lovart_mode'));
      if (IMAGE_MODES[saved]) setModeState(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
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

  const [spec, setSelection] = useState(() => modeInfo(mode));
  const setSpec = (field, value) => {
    sessionStorage.setItem(storageKey(field), value);
    setSelection(modeInfo(mode));
  };
  const current = spec.key === mode ? spec : modeInfo(mode);
  if (!current.model) return <span>暂无可用模型</span>;

  return (
    <div className="mp-wrap" ref={ref}>
      <button
        type="button"
        className="mp-pill"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {current.label} · {current.quality}
        <Icon name="chevronUp" size={12} strokeWidth={1.8} />
      </button>

      {open && (
        <div className={`mp-pop ${placement}`} role="menu" aria-label="选择模型">
          <div className="mp-card">
            <div className="mp-tabs" role="tablist">
              {Object.values(presets).map((m) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={m.key === mode}
                  key={m.key}
                  className={`mp-tab${m.key === mode ? ' on' : ''}`}
                  onClick={() => setMode(m.key)}
                >
                  {m.label}
                  {m.label !== '快速' && <Spark />}
                </button>
              ))}
            </div>
            <p className="mp-desc">按 SD2 默认通道报价 · {current.maxReferences ? `参考图最多 ${current.maxReferences} 张` : '仅文生图'}</p>
            <select aria-label="SD2 模型和画质" style={{ width: '100%' }} value={mode} onChange={e => setMode(e.target.value)}>
              {MODE_ORDER.map(key => <option value={key} key={key}>{IMAGE_MODES[key].label} · {IMAGE_MODES[key].quality}</option>)}
            </select>
            <div className="mp-row">
              <select aria-label="分辨率" value={current.resolution} onChange={e => setSpec('resolution', e.target.value)}>
                {current.resolutions.map(value => <option key={value}>{value}</option>)}
              </select>
              <select aria-label="生图比例" value={current.ratio} onChange={e => setSpec('ratio', e.target.value)}>
                {current.ratios.map(value => <option key={value} value={value}>{value === 'auto' ? '自动比例' : value}</option>)}
              </select>
            </div>
            <label className="mp-row">
              <input type="checkbox" defaultChecked={sessionStorage.getItem(storageKey('plan')) === '1'}
                onChange={e => sessionStorage.setItem(storageKey('plan'), e.target.checked ? '1' : '0')} />
              AI 追问和策划（按次确认扣分）
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
