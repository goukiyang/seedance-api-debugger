'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { downloadDocument } from '../lib/canvasFile';
import { downloadCanvas, rasterize, stamp } from '../lib/layers';
import { copyImageToSystem } from '../lib/clipboard';

export default function ShareCanvas({ pages, page, board, onImport, onClose }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const visible = pages[page].layers.filter((l) => l.visible);
  const any = pages.some((p) => p.layers.length);
  useEffect(() => {
    const escape = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [onClose]);
  async function share(kind) {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      if (kind === 'file') {
        await downloadDocument(pages);
        setNote('已请求下载画布文件。对方可在完整画布中选择「导入画布」。');
      } else {
        const canvas = await rasterize(visible, board, { x: 0, y: 0, w: 1, h: 1 });
        if (kind === 'copy') {
          const ok = await copyImageToSystem(canvas.toDataURL('image/png'));
          setNote(ok ? '图片已复制，可以粘贴到聊天窗口。' : '浏览器未允许复制，请下载 PNG 后发送。');
        } else {
          downloadCanvas(canvas, `design-${page + 1}-${stamp()}.png`);
          setNote('已请求下载当前页 PNG。');
        }
      }
    } catch (e) { setNote(e.message || '无法导出，请检查图片后重试'); }
    finally { setBusy(false); }
  }
  return <div className="overlay" onClick={onClose}>
    <div className="small-dialog share-dialog" role="dialog" aria-modal="true" aria-label="分享画布" onClick={(e) => e.stopPropagation()}>
      <h2>分享画布</h2><p className="sd-sub">作品保存在本机。选择文件发送给对方，不需要公开网址。</p>
      <div className="help-topic"><b>分享图片 · 第 {page + 1} 页</b>
        <p>{visible.length ? '合并当前页的可见图层，不包含其他页面、评论或涂鸦。' : '当前页没有可见图层，请先导入图片或打开图层可见性。'}</p>
        <div className="share-options">
          <button className="pg-btn" autoFocus disabled={busy || !visible.length} onClick={() => share('png')}><Icon name="download" size={15} />下载 PNG</button>
          <button className="btn-secondary" disabled={busy || !visible.length} onClick={() => share('copy')}>复制图片</button>
        </div>
      </div>
      <div className="help-topic"><b>继续编辑 · 全部 {pages.length} 页</b>
        <p>画布文件包含所有页面和图层（含隐藏图层），不包含对话、评论、涂鸦或账户信息。</p>
        <div className="share-options">
          <button className="btn-secondary" disabled={busy || !any} onClick={() => share('file')}>导出画布文件</button>
          <button className="btn-secondary" disabled={busy} onClick={onImport}>导入画布</button>
        </div>
      </div>
      {note && <p className="share-result" role="status">{note}</p>}
      <button className="modal-close" aria-label="关闭分享" onClick={onClose}><Icon name="close" size={16} /></button>
    </div>
  </div>;
}
