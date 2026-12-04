'use client';

import { ChevronDown, LockKeyhole, Users } from 'lucide-react';
import { InlineActionFeedback, useInlineActionFeedback } from '@/components/InlineActionFeedback';
import { ProductActionMenu } from '@/components/ProductActionMenu';
import { workShareLabels, type WorkCard, type WorkShareAudience } from '@/lib/works/types';
import type { WorkOperate } from './WorkActions';
import styles from './Works.module.css';

const shortLabels = { team: '全体同事', project: '项目组', private: '仅自己' };
const audienceOptions = ['team', 'project', 'private'] as const;

export function WorkSharing({ work, busy, operate, compact = false }: {
  work: WorkCard; busy: boolean; operate: WorkOperate; compact?: boolean;
}) {
  const { feedback, setFeedback } = useInlineActionFeedback();
  if (!work.sharing) return null;
  const { audience, selection, maximum, teamProject } = work.sharing;
  const options = teamProject ? audienceOptions : ['team', 'private'] as const;
  const reason = maximum === 'private' ? teamProject ? '项目负责人设为仅本人，不能单独公开' : '这件作品当前只能由自己查看'
    : maximum === 'project' ? '项目负责人设为仅项目组，不能对全体同事公开' : '';
  const change = async (choice: WorkShareAudience, anchor: HTMLElement) => {
    anchor.focus({ preventScroll: true });
    setFeedback(null);
    const result = await operate(`work:${work.id}`, `/api/works/${encodeURIComponent(work.id)}/lifecycle`, {
      action: 'set-audience', audience: choice, expectedRevision: work.revision, expectedMediaVersion: work.mediaVersion,
    });
    if (result?.audience === choice) setFeedback({ text: `已设为${workShareLabels[choice]}` });
  };
  return <span className={styles.workSharing} data-work-action="sharing">
    <InlineActionFeedback feedback={feedback}>
      <ProductActionMenu label={`谁能看：${shortLabels[audience]}`} disabled={busy} actions={options.map(option => ({
        id: option, label: workShareLabels[option], disabled: option === selection && option === audience && !work.withdrawn || audienceOptions.indexOf(option) < audienceOptions.indexOf(maximum),
        onSelect: anchor => void change(option, anchor),
      }))}>
        {compact ? audience === 'private' ? <LockKeyhole size={14} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />
          : <>谁能看：{shortLabels[audience]} <ChevronDown size={14} aria-hidden="true" /></>}
      </ProductActionMenu>
    </InlineActionFeedback>
    {reason && !compact && <small>{reason}</small>}
  </span>;
}
