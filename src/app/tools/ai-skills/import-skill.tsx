'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SKILL_IMPORT_MAX_BYTES, SKILL_IMPORT_MAX_KB } from '@/lib/ai-skills/limits';
import { skillBase, skillError, skillRequest, type ManagedCard } from './client';
import style from './skills.module.css';

export function SkillImport({ onImported }: { onImported?: (id: string) => void }) {
  const [importing, setImporting] = useState(false);
  const [fileText, setFileText] = useState('');
  const [preview, setPreview] = useState<Pick<ManagedCard, 'name' | 'description'> | null>(null);
  const [created, setCreated] = useState<ManagedCard | null>(null);
  const [notice, setNotice] = useState('');

  async function previewFile(file: File) {
    setPreview(null); setFileText(''); setCreated(null); setNotice('');
    if (file.size > SKILL_IMPORT_MAX_BYTES) { setNotice(`配置文件不能超过 ${SKILL_IMPORT_MAX_KB} KB`); return; }
    setImporting(true);
    try {
      const contents = await file.text();
      setPreview(await skillRequest('/api/skills', { method: 'POST', body: { action: 'preview-import', file: contents } }));
      setFileText(contents);
    } catch (error) { setNotice(skillError(error)); }
    finally { setImporting(false); }
  }

  async function importFile() {
    setImporting(true); setNotice('');
    try {
      const draft = await skillRequest<ManagedCard>('/api/skills', { method: 'POST', body: { action: 'import', file: fileText } });
      setCreated(draft); setPreview(null); setFileText('');
      onImported?.(draft.id);
    } catch (error) { setNotice(skillError(error)); }
    finally { setImporting(false); }
  }

  return <details className={style.panel}>
    <summary>导入技能</summary>
    <label className={style.stack}>SKILL.md 或平台 JSON（最大 {SKILL_IMPORT_MAX_KB} KB）
      <input aria-label="选择 Skill 配置" type="file" accept=".md,.json" disabled={importing} onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = '';
        void previewFile(file);
      }} />
    </label>
    {preview && <div className={style.actions}>
      <div><strong>{preview.name}</strong><p>{preview.description}</p></div>
      <button type="button" className={style.btn} disabled={importing} onClick={() => void importFile()}>确认导入为草稿</button>
    </div>}
    {created && <p role="status">已导入「{created.name}」为草稿。{!onImported && <>
      {' '}<Link className={style.link} href={`${skillBase}?view=edit&id=${encodeURIComponent(created.id)}`}
        target="_blank" rel="noopener">在新标签页编辑与发布</Link>
    </>}</p>}
    {notice && <p className={style.warning} role="status">{notice}</p>}
  </details>;
}
