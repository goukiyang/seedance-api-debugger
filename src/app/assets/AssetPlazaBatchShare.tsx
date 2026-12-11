'use client';

import { useEffect, useRef, useState } from 'react';
import type { AssetWorkShare } from '@/app/api/assets/library/share/route';
import { pendingWorkOperations, WorksClientError } from '@/lib/works/client';
import { confirmAssetPlazaShare, readAssetPlazaShare, saveAssetPlazaShare } from './AssetPlazaShare';
import styles from './assets.module.css';

type ShareAction = 'share' | 'withdraw';
type Review = {
  action: ShareAction;
  targets: AssetWorkShare[];
  unchanged: number;
  unavailable: number;
  pending: number;
  failed: number;
};

function countText(count: number, label: string) {
  return count ? `${label} ${count} 项` : '';
}

export default function AssetPlazaBatchShare({ viewerId, itemIds, total, onComplete }: {
  viewerId: string;
  itemIds: string[];
  total: number;
  onComplete: (message: string) => void;
}) {
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState<'read' | 'write' | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function inspect(action: ShareAction) {
    if (request.current || !itemIds.length) return;
    const controller = new AbortController();
    request.current = controller;
    setReview(null);
    setBusy('read');
    const result: Review = { action, targets: [], unchanged: 0, unavailable: total - itemIds.length, pending: 0, failed: 0 };
    const seen = new Set<string>();
    try {
      for (let offset = 0; offset < itemIds.length && !controller.signal.aborted; offset += 4) {
        const ids = itemIds.slice(offset, offset + 4);
        const rows = await Promise.allSettled(ids.map(async id => {
          let row = await readAssetPlazaShare(viewerId, id, controller.signal);
          const workId = row.share?.workId;
          const pending = workId && pendingWorkOperations(viewerId).find(item => item.key === `work:${workId}`);
          if (pending && !controller.signal.aborted) {
            try { await confirmAssetPlazaShare(viewerId, pending); }
            catch (error) {
              if (!(error instanceof WorksClientError) || error.code !== 'WORK_OPERATION_ENDED') throw error;
            }
            row = await readAssetPlazaShare(viewerId, id, controller.signal);
          }
          return row.share;
        }));
        for (const row of rows) {
          if (row.status === 'rejected') {
            if (row.reason instanceof WorksClientError && row.reason.code === 'WORKS_UNKNOWN') result.pending++;
            else result.failed++;
            continue;
          }
          const target = row.value;
          if (!target) { result.unavailable++; continue; }
          if (seen.has(target.workId)) { result.unchanged++; continue; }
          seen.add(target.workId);
          const share = action === 'share';
          if (share ? Boolean(target.sharedAudience) : !(target.canWithdraw ?? Boolean(target.sharedAudience))) {
            result.unchanged++;
            continue;
          }
          if (share && !target.enableAudience) { result.unavailable++; continue; }
          result.targets.push(target);
        }
      }
      if (!controller.signal.aborted) setReview(result);
    } finally {
      if (!controller.signal.aborted) setBusy(null);
      request.current = null;
    }
  }

  async function apply(choice: Review) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setReview(null);
    setBusy('write');
    const share = choice.action === 'share';
    let success = 0, processed = 0, pending = choice.pending, failed = choice.failed;
    try {
      for (const target of choice.targets) {
        if (controller.signal.aborted) break;
        processed++;
        if (pendingWorkOperations(viewerId).some(item => item.key === `work:${target.workId}`)) {
          pending++;
          continue;
        }
        try {
          const result = await saveAssetPlazaShare(viewerId, target, share);
          if (result?.workId === target.workId && (share
            ? result.audience === target.enableAudience && result.withdrawn === false
            : result.withdrawn === true)) success++;
          else pending++;
        } catch (error) {
          if (error instanceof WorksClientError && error.code === 'WORKS_UNKNOWN') pending++;
          else failed++;
        }
      }
      onComplete([
        `${share ? '已分享' : '已关闭分享'} ${success} 项`,
        countText(choice.unchanged, '状态相同'),
        countText(choice.unavailable, '无法操作'), countText(failed, '未完成'), countText(pending, '待核对'),
        countText(choice.targets.length - processed, '尚未提交'),
      ].filter(Boolean).join('，'));
    } finally {
      if (!controller.signal.aborted) setBusy(null);
      request.current = null;
    }
  }

  const team = review?.targets.filter(item => item.enableAudience === 'team').length ?? 0;
  const project = review?.targets.filter(item => item.enableAudience === 'project').length ?? 0;
  const summary = review ? [
    review.action === 'share'
      ? [countText(team, '全体同事可预览'), countText(project, '项目组可预览')].filter(Boolean).join('，')
      : countText(review.targets.length, '将撤回广场分享'),
    countText(review.unchanged, '状态相同'), countText(review.unavailable, '无法操作'),
    countText(review.failed, '读取失败'), countText(review.pending, '待核对'),
    review.pending ? '可单选待核对的作品结束原操作' : '',
  ].filter(Boolean).join('，') : '';

  return <span className={styles.plazaShare}>
    <button type="button" onClick={() => void inspect('share')} disabled={Boolean(busy) || !itemIds.length}>分享到广场</button>
    <button type="button" onClick={() => void inspect('withdraw')} disabled={Boolean(busy) || !itemIds.length}>关闭分享</button>
    <small role="status">{busy === 'read' ? '正在核对选中作品' : busy === 'write' ? '正在保存分享设置'
      : summary || (!itemIds.length ? '所选项暂无可管理的作品' : '')}</small>
    {review && review.targets.length > 0 && <>
      <button type="button" onClick={() => void apply(review)}>
        {review.action === 'share' ? '确认分享' : '确认关闭'} {review.targets.length} 项
      </button>
      <button type="button" onClick={() => setReview(null)}>取消</button>
    </>}
  </span>;
}
