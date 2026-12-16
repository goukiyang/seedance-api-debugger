import { storageKey } from '../lib/base';
'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { IMAGE_MODES, MODE_ORDER } from '../lib/models';

const MODES = MODE_ORDER.map((key) => ({ key, ...IMAGE_MODES[key] }));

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
  const [modeState, setModeState] = useState('expert');
  const mode = modeProp || modeState;
  const setMode = (key) => {
    try { sessionStorage.setItem(storageKey('lovart_mode'), key); } catch {}
    setModeState(key);
    onModeChange?.(key);
  };
  const ref = useRef(null);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey('lovart_mode'));
      if (MODES.some((m) => m.key === saved)) setModeState(saved);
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

  const current = MODES.find((m) => m.key === mode) || MODES[2];

  return (
    <div className="mp-wrap" ref={ref}>
      <button
        type="button"
        className="mp-pill"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {current.label}
        <Icon name="chevronUp" size={12} strokeWidth={1.8} />
      </button>

      {open && (
        <div className={`mp-pop ${placement}`} role="menu" aria-label="选择模型">
          <div className="mp-card">
            <div className="mp-tabs" role="tablist">
              {MODES.map((m) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={m.key === mode}
                  key={m.key}
                  className={`mp-tab${m.key === mode ? ' on' : ''}`}
                  onClick={() => setMode(m.key)}
                >
                  {m.label}
                  {m.key !== 'fast' && <Spark />}
                </button>
              ))}
            </div>
            <p className="mp-desc">{current.desc}</p>
            <div className="mp-rows">
              {current.rows.map(([label, value, meter]) => (
                <div className="mp-row" key={label}>
                  <span className="mp-label">{label}</span>
                  <span className="mp-val">{value}</span>
                  {meter !== null && (
                    <span className="mp-meter" aria-hidden="true">
                      {[0, 1, 2].map((i) => (
                        <i key={i} className={i < meter ? 'on' : ''} />
                      ))}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
