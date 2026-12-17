'use client';

import Link from 'next/link';
import { useState } from 'react';
import { SKILL_IMPORT_MAX_BYTES, SKILL_IMPORT_MAX_KB } from '@/lib/ai-skills/limits';
import { skillBase, skillError, skillRequest, type ManagedCard, type ManagedSkill } from './client';
import style from './skills.module.css';

type ImportSource = { file: string; fileName: string };
type ImportPreview = Pick<ManagedSkill, 'name' | 'description' | 'definition'>;

export function SkillImport({ onImported }: { onImported?: (id: string) => void }) {
  const [importing, setImporting] = useState(false);
  const [upload, setUpload] = useState<{ source: ImportSource; preview: ImportPreview } | null>(null);
  const [created, setCreated] = useState<ManagedCard | null>(null);
  const [notice, setNotice] = useState('');

  async function previewFile(file: File) {
    setUpload(null); setCreated(null); setNotice('');
    if (file.size > SKILL_IMPORT_MAX_BYTES) { setNotice(`配置文件不能超过 ${SKILL_IMPORT_MAX_KB} KB`); return; }
    setImporting(true);
    try {
      const source = { file: await file.text(), fileName: file.name };
      const preview = await skillRequest<ImportPreview>('/api/skills', { method: 'POST', body: { action: 'preview-import', ...source } });
      setUpload({ source, preview });
    } catch (error) { setNotice(skillError(error)); }
    finally { setImporting(false); }
  }

  async function importFile() {
    if (!upload) return;
    setImporting(true); setNotice('');
    try {
      const draft = await skillRequest<ManagedCard>('/api/skills', { method: 'POST', body: { action: 'import', ...upload.source } });
      setCreated(draft); setUpload(null);
      onImported?.(draft.id);
    } catch (error) { setNotice(skillError(error)); }
    finally { setImporting(false); }
  }

  const preview = upload?.preview;
  const instruction = preview?.definition.instruction ?? '';
  return <details className={style.panel}>
    <summary>导入技能</summary>
    <label className={style.stack}>Markdown（.md）或平台 JSON（最大 {SKILL_IMPORT_MAX_KB} KB）
      <input aria-label="选择 Skill 配置" type="file" accept=".md,.json" disabled={importing} onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = '';
        void previewFile(file);
      }} />
    </label>
    {preview && <div className={style.actions}>
      <div>
        <strong>{preview.name}</strong>
        {preview.description && <p>{preview.description}</p>}
        <p className={style.caption}>{instruction.slice(0, 160)}{instruction.length > 160 && '…'}</p>
      </div>
      <button type="button" className={style.btn} disabled={importing} onClick={() => void importFile()}>确认导入为草稿</button>
    </div>}
    {created && <p role="status">已导入「{created.name}」为草稿。{!onImported && <>
      {' '}<Link className={style.link} href={`${skillBase}?view=edit&id=${encodeURIComponent(created.id)}`}
        target="_blank" rel="noopener">在新标签页编辑与发布</Link>
    </>}</p>}
    {notice && <p className={style.warning} role="status">{notice}</p>}
  </details>;
}
