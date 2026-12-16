'use client';

import { ResourceLibraryPicker } from '@/components/ResourceLibraryPicker';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { uploadFileToHistory } from '@/lib/http/file-upload';

export default function Picker({ owner, limit }: { owner: string | null; limit: number }) {
  const { user, hasLoadedUser, userLoadError } = useAppSession();
  const finish = (ids: string[]) => window.parent.postMessage({ type: 'youdooart-selection', owner, ids }, location.origin);
  // ResourceLibraryPicker starts the session read when mounted outside the navigation shell.
  if (!owner || (hasLoadedUser && !userLoadError && user?.id !== owner)) {
    return <button onClick={() => finish([])}>账号已变化，关闭并刷新工作台</button>;
  }
  return <ResourceLibraryPicker open imageOnly target="assets" currentCount={0} currentAssetIds={[]}
    maxSelection={limit} onClose={() => finish([])}
    onUploadFile={(file, onProgress) => uploadFileToHistory(file, { ownerId: owner, onProgress })}
    onConfirm={async ids => { finish(ids); return true; }} />;
}
