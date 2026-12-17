'use client';
import { createElement, useEffect, useState } from 'react';
import styles from './Model3DPreview.module.css';
import type { WorkCard } from '@/lib/works/types';

export function model3DCoverUrl(work: WorkCard) {
  return work.medium === 'model3d' && work.downloadUrl && work.previewStatus === 'ready'
    ? `/api/works/${encodeURIComponent(work.id)}/model3d-cover?version=${encodeURIComponent(work.mediaVersion)}`
    : null;
}

function Model3DListCover({ work }: { work: WorkCard }) {
  const [failed, setFailed] = useState(false);
  const url = model3DCoverUrl(work);
  return url && !failed ? <img src={url} width={40} height={40} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : null;
}

export function Model3DPreview({ work }: { work: WorkCard }) {
  const [ready, setReady] = useState(false), [error, setError] = useState('');
  const source = work.detailPreviewUrl || work.previewUrl;
  useEffect(() => {
    let active = true;
    import('@google/model-viewer').then(() => { if (active) setReady(true); }, () => { if (active) setError('3D 预览组件加载失败，请重新打开。'); });
    return () => { active = false; };
  }, []);
  return <div>
    {!source ? <p role="status">3D 原件暂不可用。</p> : error ? <p role="status">{error}</p> : ready
      ? createElement('model-viewer', { src: source, alt: work.title, 'camera-controls': true, 'touch-action': 'pan-y',
        style: { width: '100%', height: 'min(56vh, 520px)', minHeight: 280 }, onError: () => setError('原件预览失败，可下载 GLB 查看。') })
      : <p role="status">正在加载 3D 预览…</p>}
    <p>3D · API {work.model3d?.dryRun && '· 演练'}{work.model3d?.chargedPoints != null && ` · 实扣 ${work.model3d.chargedPoints} 点`}</p>
    {work.downloadUrl && <a className="btn btn-primary" href={work.downloadUrl}>下载 GLB</a>}
  </div>;
}
export function Model3DWorksPanel({ items }: { items: WorkCard[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const current = items.find(item => item.id === selected) || items[0];
  return <div className={styles.panel}>
    <div aria-label="3D 作品列表">{items.map(work => <button key={work.id} type="button" aria-pressed={current?.id === work.id}
      className={current?.id === work.id ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setSelected(work.id)}
      style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', marginBottom: 8, textAlign: 'left' }}>
      <Model3DListCover key={work.mediaVersion} work={work} />{work.title}</button>)}</div>
    {current && <section aria-label="3D 作品预览"><h2>{current.title}</h2><Model3DPreview key={current.mediaVersion} work={current} /></section>}
  </div>;
}
