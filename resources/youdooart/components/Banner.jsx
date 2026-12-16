'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

function pad(n) {
  return String(n).padStart(2, '0');
}

const START = 24 * 3600 + 5 * 3600 + 14 * 60 + 26;

export default function Banner({ onUpgrade, onInstall }) {
  const [left, setLeft] = useState(START);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const t = setInterval(() => setLeft((v) => (v > 0 ? v - 1 : START)), 1000);
    return () => clearInterval(t);
  }, []);

  if (!open) return null;
  const parts = [
    pad(Math.floor(left / 86400)),
    pad(Math.floor((left % 86400) / 3600)),
    pad(Math.floor((left % 3600) / 60)),
    pad(left % 60),
  ];
  const digits = (str, key) => (
    <div className="cd-group" key={key}>
      {str.split('').map((d, i) => (
        <div className="cd-digit" key={i}>{d}</div>
      ))}
    </div>
  );

  return (
    <div className="banner" role="banner">
      <div className="banner-inner">
        <div className="countdown" aria-hidden="true">
          {parts.map((p, i) => (
            <span className="cd-unit" key={i}>
              {digits(p, i)}
              {i < parts.length - 1 && <span className="cd-colon">:</span>}
            </span>
          ))}
        </div>
        <div className="banner-text">
          🎉 Seedance 2.5 重磅上线！ 升级立享 5 折起， 新<br className="br-390" />人首单限时 56 折， 30 天无限生成。
        </div>
        <button className="banner-cta" onClick={onUpgrade}>立即升级</button>
      </div>
      <button className="banner-close" aria-label="关闭横幅" onClick={() => setOpen(false)}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
