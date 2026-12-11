'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import type { AssetWorkShare } from '@/app/api/assets/library/share/route';
import { endWorkOperation, pendingWorkOperations, queryWorkOperation, WorksClientError, worksMutate, worksRead, type PendingWorkOperation } from '@/lib/works/client';
import { notifyWorkWithdrawal } from '@/components/works/work-withdrawal';
import styles from './assets.module.css';

type ShareRead = { share: AssetWorkShare | null; reason?: string | null };

export function readAssetPlazaShare(viewerId: string, itemId: string, signal?: AbortSignal) {
  return worksRead<ShareRead>(`/api/assets/library/share?content=${encodeURIComponent(itemId)}`, viewerId,
    signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : undefined);
}

export async function saveAssetPlazaShare(viewerId: string, share: AssetWorkShare, next: boolean) {
  const result = await worksMutate(viewerId, `work:${share.workId}`, `/api/works/${encodeURIComponent(share.workId)}/lifecycle`, {
    ...(next ? { action: 'set-audience', audience: share.enableAudience } : { action: 'withdraw' }),
    expectedRevision: share.revision,
    expectedMediaVersion: share.mediaVersion,
  });
  notifyWorkWithdrawal(viewerId, result);
  return result;
}

export async function confirmAssetPlazaShare(viewerId: string, pending: PendingWorkOperation) {
  notifyWorkWithdrawal(viewerId, await queryWorkOperation(viewerId, pending));
}

export async function endAssetPlazaShare(viewerId: string, pending: PendingWorkOperation) {
  const operation = await endWorkOperation(viewerId, pending);
  if (operation.state === 'committed') notifyWorkWithdrawal(viewerId, operation.result);
  return operation.state;
}

const audienceLabel = { team: '全体同事可预览', project: '项目组可预览' };

export default function AssetPlazaShare({ viewerId, itemId }: { viewerId: string; itemId: string }) {
  const descriptionId = useId();
  const [status, setStatus] = useState<ShareRead | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const readShare = useCallback((signal?: AbortSignal) => readAssetPlazaShare(viewerId, itemId, signal), [viewerId, itemId]);

  useEffect(() => {
    const controller = new AbortController();
    readShare(controller.signal).then(result => {
      if (!controller.signal.aborted) setStatus(result);
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof WorksClientError && error.code === 'WORK_PREVIEW_UNAVAILABLE') {
        setStatus({ share: null });
      } else {
        setMessage(error instanceof WorksClientError ? error.message : '分享状态读取失败');
      }
    });
    return () => controller.abort();
  }, [readShare]);

  const share = status?.share;
  const operationKey = share ? `work:${share.workId}` : '';
  const pending = operationKey ? pendingWorkOperations(viewerId).find(item => item.key === operationKey) : undefined;

  async function save(next?: boolean, end = false) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (pending) {
        if (end) {
          const resolution = await endAssetPlazaShare(viewerId, pending);
          setMessage(resolution === 'ended' ? '原操作已结束' : '原操作已保存');
        } else {
          await confirmAssetPlazaShare(viewerId, pending);
        }
      } else if (share && next !== undefined) {
        if (next && !share.enableAudience) return;
        const result = await saveAssetPlazaShare(viewerId, share, next);
        if (!next && result.workId === share.workId && result.withdrawn === true) setMessage('已关闭分享');
      }
      setStatus(null);
      setStatus(await readShare());
    } catch (error) {
      setMessage(error instanceof WorksClientError ? error.message
        : end ? '结束操作尚未确认，请核对原操作' : '分享状态读取失败，请重试');
      if (error instanceof WorksClientError && error.code === 'WORK_OPERATION_ENDED') {
        setStatus(null);
        try { setStatus(await readShare()); } catch { setMessage('原操作已结束，分享状态读取失败'); }
      } else if (error instanceof WorksClientError && ['WORKS_VERSION_CHANGED', 'WORKS_AUDIENCE_CEILING'].includes(error.code)) {
        setStatus(null);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!status) return (
    <span className={styles.plazaShare} role="status">
      {message || (busy ? '正在核对分享状态' : '正在读取分享状态')}
      {message && <button type="button" onClick={() => void save()} disabled={busy}>重试</button>}
    </span>
  );
  if (!share) return status.reason ? <small role="status">{status.reason}</small> : null;

  const audience = share.sharedAudience || share.enableAudience;
  const description = share.sharedAudience ? audienceLabel[share.sharedAudience]
    : [
        share.canWithdraw ? '沿用原有可见范围，可关闭分享' : null,
        share.enableAudience ? `开启后${audienceLabel[share.enableAudience]}` : share.reason,
      ].filter(Boolean).join('，');
  return (
    <span className={styles.plazaShare}>
      <label className={styles.plazaShareLabel}>
        <span>分享到广场</span>
        <span className="toggle-switch">
          <input type="checkbox" role="switch" checked={Boolean(share.sharedAudience)}
            disabled={busy || Boolean(pending) || !audience} aria-busy={busy || undefined} aria-describedby={descriptionId}
            onChange={event => void save(event.target.checked)} />
          <span className="toggle-slider" />
        </span>
      </label>
      <small role="status" id={descriptionId}>{busy ? '正在核对分享状态' : pending ? '分享结果待确认'
        : [message, description].filter(Boolean).join('，')}</small>
      {!share.sharedAudience && share.canWithdraw && !pending && <button type="button" onClick={() => void save(false)} disabled={busy}>关闭分享</button>}
      {pending && <button type="button" onClick={() => void save()} disabled={busy}>核对结果</button>}
      {pending && <button type="button" onClick={() => void save(undefined, true)} disabled={busy}>结束本次操作</button>}
    </span>
  );
}
