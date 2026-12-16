'use client';

import { useRouter } from 'next/navigation';
import { LibraryBig, ListChecks, Wrench } from 'lucide-react';
import { useProductDialog } from '@/components/useProductDialog';
import { getPageExitRisk } from '@/lib/hooks/page-exit-guard';
import { SkillCatalog, SkillHistory } from './catalog';
import SkillEditor from './editor';
import { SkillExecution, SkillReceipt } from './execution';
import { skillBase, type NavigateSkill, type SkillView } from './client';
import style from './skills.module.css';

const sections = [
  { view: 'library', label: '技能库', icon: LibraryBig },
  { view: 'mine', label: '我的技能', icon: Wrench },
  { view: 'runs', label: '运行记录', icon: ListChecks },
] as const;

export default function SkillWorkspace({ view, id, accountId }: { view: SkillView; id: string; accountId: string }) {
  const router = useRouter();
  const { confirm, productDialog } = useProductDialog();
  const section = view === 'mine' || view === 'edit' || view === 'trial' ? 'mine'
    : view === 'runs' || view === 'receipt' ? 'runs' : 'library';
  const navigate: NavigateSkill = async (next, selected, replace) => {
    if (view === next && id === (selected || '')) return;
    const risk = getPageExitRisk();
    // Saving keeps the current form visible until the returned revision is known.
    if (!replace && risk.busy.length) return;
    if (!replace && risk.unsaved.length && !await confirm('当前编辑尚未保存。离开后，本次改动会丢失。', {
      title: '离开编辑', confirmLabel: '放弃本次改动',
    })) return;
    const params = new URLSearchParams();
    if (next !== 'library') params.set('view', next);
    if (selected) params.set('id', selected);
    const href = params.size ? `${skillBase}?${params}` : skillBase;
    if (replace) router.replace(href);
    else router.push(href);
  };
  return <div className={style.workspace}>
    <div className={style.wrap}>
      <div className={style.shellHead}>
        <h1>AI Skill</h1>
        <nav aria-label="AI Skill 页面" className={style.tabs}>
          {sections.map(({ view: next, label, icon: Icon }) => <button key={next} type="button"
            aria-current={section === next ? 'page' : undefined} onClick={() => void navigate(next)}>
            <Icon size={17} aria-hidden="true" />{label}
          </button>)}
        </nav>
      </div>
      {view === 'edit' ? <SkillEditor key={id || 'new'} id={id} navigate={navigate} />
        : (view === 'run' || view === 'trial') && id ? <SkillExecution key={`${view}:${id}`} id={id} accountId={accountId} trial={view === 'trial'} navigate={navigate} />
        : view === 'receipt' && id ? <SkillReceipt key={id} id={id} navigate={navigate} />
        : section === 'runs' ? <SkillHistory navigate={navigate} />
        : <SkillCatalog key={section} owned={section === 'mine'} accountId={accountId} navigate={navigate} />}
    </div>
    {productDialog}
  </div>;
}
