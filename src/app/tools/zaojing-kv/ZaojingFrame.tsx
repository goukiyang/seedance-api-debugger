'use client';
import { useEffect, useRef, useState } from 'react';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { ResourceLibraryPicker } from '@/components/ResourceLibraryPicker';
import { uploadFileAsAsset } from '@/lib/http/file-upload';
import type { PickerItem } from '@/lib/assets/picker-types';
type Selection = { requestId: string; draftId: string; target: string; capacity: number };
export default function ZaojingFrame({ userId }: { userId: string }) {
  const { user } = useAppSession(), frame = useRef<HTMLIFrameElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow || event.data?.type !== 'sd2:zaojing-kv:pick' || event.data.accountId !== userId || user?.id !== userId) return;
      const input = event.data;
      if (typeof input.requestId !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(input.requestId) || typeof input.draftId !== 'string' || !/^[a-zA-Z0-9:-]{1,160}$/.test(input.draftId) || !['hero', 'reference', 'bg', 'role', 'logo'].includes(input.target)) return;
      setSelection({ requestId: input.requestId, draftId: input.draftId, target: input.target, capacity: Math.min(10, Math.max(1, Math.floor(Number(input.capacity) || 1))) });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [userId, user?.id]);
  function reply(value: Record<string, unknown>) {
    if (!selection || user?.id !== userId) return;
    frame.current?.contentWindow?.postMessage({ type: 'sd2:zaojing-kv:picked', accountId: userId, ...selection, ...value }, location.origin);
  }
  async function apply(items: PickerItem[]) {
    if (!selection || user?.id !== userId) return false;
    const references = [];
    for (const item of items) {
      const response = await fetch('/api/tools/zaojing-kv/media', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Zaojing-Account': userId }, body: JSON.stringify({ assetId: item.assetId, referenceImageId: item.referenceImageId }) });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || '素材使用权限未确认');
      if (typeof value.dataUrl !== 'string') throw new Error('未取得原始图片，请重新读取');
      references.push({ assetId: item.assetId, referenceImageId: item.referenceImageId, label: item.fileName, dataUrl: value.dataUrl });
    }
    if (user?.id !== userId) return false;
    reply({ references });setSelection(null);return true;
  }
  if (user && user.id !== userId) return <p role="alert">账号已变化，请重新打开造境 KV。</p>;
  return <>
    <iframe ref={frame} key={userId} title="造境 KV" src={`/api/tools/zaojing-kv/runtime/index.html?account=${encodeURIComponent(userId)}`}
      style={{ width: '100%', height: 'calc(100dvh - var(--composer-topbar-height, 48px) - 48px)', border: 0, display: 'block' }} sandbox="allow-scripts allow-same-origin allow-downloads allow-forms allow-modals" />
    {/* Keep the feedback dock outside the editor and its recovery actions. */}
    <div aria-hidden="true" style={{ height: 48 }} />
    {selection && user?.id === userId && <ResourceLibraryPicker open imageOnly target="workspace" title="添加造境素材"
      contextKey={`${userId}:zaojing-kv:${selection.draftId}`} purpose="zaojing-kv-reference" maxSelection={selection.capacity}
      currentCount={0} currentAssetIds={[]} onClose={() => { reply({ references: [] });setSelection(null); }}
      onUploadFile={async (file, onProgress) => await uploadFileAsAsset(file, { onProgress })}
      onConfirm={async () => false} onConfirmSelection={apply} />}
  </>;
}
