'use client';

import { useEffect, useRef, useState } from 'react';
import { ResourceLibraryPicker } from '@/components/ResourceLibraryPicker';
import { uploadFileAsAsset } from '@/lib/http/file-upload';
import type { PickerItem } from '@/lib/assets/picker-types';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const PICK_TITLES = { source: '添加原画或视图', texture: '选择纹理图片', sky: '选择天空图片' } as const;
type PickPurpose = keyof typeof PICK_TITLES;
type PickRequest = { requestId: string; multiple: boolean; purpose: PickPurpose };

// Hosts the FormLab studio; every image it adds comes through the site's shared picker or uploader.
export default function FormLabFrame({ ownerId }: { ownerId: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [pick, setPick] = useState<PickRequest | null>(null);
  const reply = (requestId: string, value: { files?: File[]; assetIds?: Array<string | null>; error?: string }) =>
    frame.current?.contentWindow?.postMessage({ type: 'sd2-formlab-files', requestId, ...value }, location.origin);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      const data = event.data;
      if (typeof data?.requestId !== 'string') return;
      if (data.type === 'sd2-formlab-pick') {
        const purpose: PickPurpose = data.purpose === 'texture' || data.purpose === 'sky' ? data.purpose : 'source';
        setPick({ requestId: data.requestId, multiple: purpose === 'source' && data.multiple === true, purpose });
      }
      if (data.type === 'sd2-formlab-upload') {
        const files: File[] = (Array.isArray(data.files) ? data.files : []).filter((file: unknown): file is File => file instanceof File);
        try {
          if (!files.length || files.some(file => !IMAGE_TYPES.has(file.type))) throw new Error('支持 PNG、JPEG 和 WebP 图片');
          const assetIds = [];
          for (const file of files) {
            const asset = await uploadFileAsAsset(file, { ownerId });
            if (!asset.id) throw new Error('素材上传结果待确认，请稍后查看素材库');
            assetIds.push(asset.id);
          }
          reply(data.requestId, { files, assetIds });
        } catch (error) { reply(data.requestId, { error: error instanceof Error ? error.message : '图片上传失败，请重试' }); }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [ownerId]);

  const close = () => { if (pick) reply(pick.requestId, { files: [] }); setPick(null); };
  const confirm = async (items: PickerItem[]) => {
    if (!pick) return false;
    try {
      const files: File[] = [];
      const assetIds: Array<string | null> = [];
      for (const item of items) {
        if (item.type !== 'image' || !item.originalUrl) throw new Error('所选原图不可用，请重新选择');
        const response = await fetch(item.originalUrl, { cache: 'no-store', credentials: 'same-origin' });
        if (!response.ok) throw new Error('所选原图无法读取，请重新选择');
        const blob = await response.blob();
        if (!IMAGE_TYPES.has(blob.type.split(';')[0])) throw new Error('请选择 PNG、JPEG 或 WebP 原图');
        files.push(new File([blob], item.fileName || 'image.png', { type: blob.type.split(';')[0] }));
        assetIds.push(item.assetId ?? null);
      }
      reply(pick.requestId, { files, assetIds });
      setPick(null);
      return true;
    } catch (error) { return { success: false, message: error instanceof Error ? error.message : '图片读取失败' }; }
  };

  return <>
    <iframe ref={frame} title="形场 3D 拆件" src="/tools/formlab/workbench.html" className="ultimate-canvas-frame"
      referrerPolicy="no-referrer" allow="fullscreen" onLoad={() => setPick(null)} />
    {pick && <ResourceLibraryPicker key={pick.requestId} open imageOnly target="workspace" title={PICK_TITLES[pick.purpose]}
      confirmLabel={pick.purpose === 'source' ? '放到画布' : '使用这张图片'} purpose="formlab-source" maxSelection={pick.multiple ? 12 : 1} currentCount={0} currentAssetIds={[]}
      onClose={close} onUploadFile={(file, onProgress) => uploadFileAsAsset(file, { ownerId, onProgress })}
      onConfirm={async () => false} onConfirmSelection={confirm} />}
  </>;
}
