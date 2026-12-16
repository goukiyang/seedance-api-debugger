import { storageKey } from '../lib/base';
'use client';
import { useEffect, useState } from 'react';
import { useRouter } from '../lib/navigation';
import { Icon } from './Icon';
import { useAssets, removeAsset, uploadAssets, pickAssets } from '../lib/media';

export default function AssetLibrary({ onPick }) {
  const items = useAssets();
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = () => pickAssets(10).catch(e => setMessage(e.message));
  const router = useRouter();
  const selected = items.find((a) => a.id === preview);
  useEffect(() => {
    if (!preview) return;
    const escape = (e) => { if (e.key === 'Escape') setPreview(null); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [preview]);

  async function upload(files) {
    if (!files.length || busy) return;
    setBusy(true);
    setMessage('');
    try { await uploadAssets(files); }
    catch (e) { setMessage(e.message); }
    finally { setBusy(false); }
  }
  function openCanvas() {
    try {
      sessionStorage.setItem(storageKey('lovart_pending_artifact'), JSON.stringify({ image: selected.src, meta: { title: selected.name, model: '我的素材' } }));
      router.push('/canvas/?asset=true');
    } catch { setMessage('无法打开画布，请检查浏览器存储空间'); setPreview(null); }
  }
  function remove() {
    if (!window.confirm(`确认从本机最近记录移除「${selected.name}」吗？已有项目不受影响。`)) return;
    try { removeAsset(selected.id); } catch (e) { setMessage(e.message); }
    setPreview(null);
  }
  return (
    <section className="asset-library" onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
      e.preventDefault(); upload(Array.from(e.dataTransfer.files));
    }}>
      <div className="library-bar">
        <span>最近选择 {items.length} 张 · SD2 素材库</span>
        <button type="button" className="pg-btn" disabled={busy} onClick={() => choose()}>
          <Icon name="plus" size={15} />{busy ? '处理中…' : '选择或上传素材'}
        </button>
      </div>
      {message && <p className="workspace-error" role="alert">{message}</p>}
      {items.length ? (
        <div className="pg-grid assets">
          {items.map((a) => <button type="button" className="pg-card" key={a.id} onClick={() => onPick ? onPick(a) : setPreview(a.id)}>
            <div className="pg-thumb"><img src={a.src} alt="" /></div>
            <div className="pg-card-body">
              <div className="pg-card-title" title={a.name}>{a.name}</div>
              <div className="pg-card-meta">{onPick ? '添加为参考图' : a.folder || '我的素材'}</div>
            </div>
          </button>)}
        </div>
      ) : (
        <button className="asset-drop" disabled={busy} onClick={() => choose()}>
          <Icon name="image" size={28} />拖放图片到这里，或点击选择
          <small>PNG、JPG、WebP · 每张最多 20 MB · 保存时长边缩至 1200 像素以内</small>
        </button>
      )}
      {selected && <div className="overlay" onClick={() => setPreview(null)}>
        <div className="pg-preview" role="dialog" aria-modal="true" aria-label="素材预览" onClick={(e) => e.stopPropagation()}>
          <img src={selected.src} alt={selected.name} />
          <div className="pg-preview-bar">
            <span title={selected.name}>{selected.name}</span>
            <button className="btn-secondary" onClick={remove}>移除</button>
            <a className="btn-secondary" download={`${selected.name.replace(/\.[^.]+$/, '')}.${selected.src.split(';')[0].split('/')[1]}`} href={selected.src}>下载</a>
            <button className="pg-btn" onClick={openCanvas}>在画布中打开</button>
          </div>
          <button className="modal-close" aria-label="关闭预览" onClick={() => setPreview(null)}><Icon name="close" size={16} /></button>
        </div>
      </div>}
    </section>
  );
}
