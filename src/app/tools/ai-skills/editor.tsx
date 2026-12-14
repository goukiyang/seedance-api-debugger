'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { RelativeTime } from '@/components/RelativeTime';
import { useProductDialog } from '@/components/useProductDialog';
import { usePageExitRisk } from '@/lib/hooks/page-exit-guard';
import type { SkillTextField, TextSkillDefinition } from '@/lib/ai-skills/definition';
import { skillError, skillRequest, skillStateLabels, type ManagedCard, type ManagedSkill, type NavigateSkill } from './client';
import style from './skills.module.css';

type Draft = { name: string; description: string; instruction: string; fields: SkillTextField[]; triggers: string };
type Mutation = 'save' | 'publish' | 'disable' | 'delete' | 'restore' | 'restore-version' | 'share' | 'revoke';
const emptyDraft: Draft = { name: '', description: '', instruction: '', triggers: '',
  fields: [{ key: 'text', label: '输入内容', required: true }] };

function toDraft(record: ManagedSkill): Draft {
  return { name: record.name, description: record.description, instruction: record.definition.instruction,
    fields: record.definition.fields, triggers: record.definition.triggers.join('，') };
}

function draftBody(draft: Draft) {
  return { name: draft.name, description: draft.description, definition: {
    type: 'text', instruction: draft.instruction, fields: draft.fields,
    triggers: draft.triggers.split(/[，,\n]+/).map(value => value.trim()).filter(Boolean),
  } };
}

export default function SkillEditor({ id, navigate }: { id: string; navigate: NavigateSkill }) {
  const [record, setRecord] = useState<ManagedSkill | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [preview, setPreview] = useState<{ version: number; definition: TextSkillDefinition } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const { confirm, productDialog } = useProductDialog();
  const endpoint = `/api/skills/${encodeURIComponent(id)}`;
  const readOnly = record?.status === 'deleted';
  const dirty = !readOnly && JSON.stringify(draft) !== JSON.stringify(record ? toDraft(record) : emptyDraft);
  usePageExitRisk({ unsaved: dirty ? ['技能草稿'] : [], busy: busy ? ['正在更新技能'] : [] });

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    skillRequest<ManagedSkill>(`${endpoint}?view=owned`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setRecord(result); setDraft(toDraft(result)); }
    }).catch(cause => { if (!controller.signal.aborted) setError(skillError(cause)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, id]);

  async function reload() {
    if (dirty && !await confirm('读取服务器最新草稿会放弃本页尚未保存的编辑。', {
      title: '重新读取草稿', confirmLabel: '放弃编辑并读取',
    })) return;
    setLoading(true); setError(''); setNotice(''); setPreview(null);
    try {
      const current = await skillRequest<ManagedSkill>(`${endpoint}?view=owned`);
      setRecord(current); setDraft(toDraft(current)); setNeedsReload(false);
    } catch (cause) { setError(skillError(cause)); }
    finally { setLoading(false); }
  }

  async function change(action: Mutation, extra: Record<string, unknown> = {}) {
    if (!record || busy || needsReload) return;
    setBusy(true); setNotice(''); setError('');
    let confirmed = false;
    try {
      const changed = await skillRequest<ManagedCard>(endpoint, {
        method: 'PATCH', body: { ...extra, action, revision: record.revision },
      });
      confirmed = true;
      setRecord(previous => previous ? { ...previous, ...changed } : null);
      const latest = await skillRequest<ManagedSkill>(`${endpoint}?view=owned`);
      setRecord(latest);
      if (!dirty || action === 'save' || action === 'restore-version') setDraft(toDraft(latest));
      setNotice(action === 'publish' ? '已发布。' : action === 'save' ? '草稿已保存。'
        : action === 'restore-version' ? '已把历史版本载入草稿。' : '已更新。');
      if (action === 'share') setRecipient('');
    } catch (cause) {
      if (confirmed) setNeedsReload(true);
      setError(confirmed ? '操作已保存，最新状态暂时未读回。请重新读取后继续。' : skillError(cause));
    }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || readOnly || needsReload) return;
    if (record) { await change('save', draftBody(draft)); return; }
    if (id) return;
    setBusy(true); setError('');
    try {
      const created = await skillRequest<ManagedCard>('/api/skills', { method: 'POST', body: draftBody(draft) });
      await navigate('edit', created.id, true);
    } catch (cause) { setError(skillError(cause)); }
    finally { setBusy(false); }
  }

  async function deleteSkill() {
    if (await confirm('删除后，技能将从可用列表移除，原共享会撤回。可以恢复为草稿。', {
      title: '删除技能', confirmLabel: '删除技能', danger: true,
    })) await change('delete');
  }

  async function restoreVersion(versionId: string) {
    if (await confirm('历史版本会替换当前草稿。已发布的版本不会随之变化。', {
      title: '恢复历史版本', confirmLabel: '载入草稿',
    })) await change('restore-version', { versionId });
  }

  async function inspectVersion(versionId: string) {
    setError(''); setPreview(null);
    try { setPreview(await skillRequest<{ version: number; definition: TextSkillDefinition }>(
      `${endpoint}?versionId=${encodeURIComponent(versionId)}`,
    )); } catch (cause) { setError(skillError(cause)); }
  }

  function updateField(index: number, changeField: Partial<SkillTextField>) {
    setDraft(current => ({ ...current, fields: current.fields.map((field, position) => position === index ? { ...field, ...changeField } : field) }));
  }

  function addField() {
    setDraft(current => {
      let index = current.fields.length + 1;
      while (current.fields.some(field => field.key === `field_${index}`)) index++;
      return { ...current, fields: [...current.fields, { key: `field_${index}`, label: '', required: false }] };
    });
  }

  return <section className={style.detail}>
    <button type="button" className={style.link} onClick={() => void navigate('mine')}><ArrowLeft size={16} />我的技能</button>
    <div className={style.contentHead}>
      <div><h2>{record?.name || (id ? '管理技能' : '新建技能')}</h2>
        {record && <p><span className={style.pill}>{skillStateLabels[record.status]}</span></p>}</div>
    </div>
    {loading && <p role="status" className={style.notification}>正在读取草稿…</p>}
    {error && <div role="status" className={style.warning}>{error}{id && <button type="button" className={style.link}
      disabled={busy || loading} onClick={() => void reload()}>重新读取</button>}</div>}
    {notice && <p role="status" className={style.notification}>{notice}</p>}
    {!loading && (record || !id) && <div className={style.editor}>
      <form className={style.panel} onSubmit={save}>
        <h3>技能配置</h3>
        <fieldset className={style.frame} disabled={busy || readOnly || needsReload}>
          <label className={style.field}><span>技能名称</span><input required maxLength={80} value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className={style.field}><span>简介 <small>选填</small></span><input maxLength={300} value={draft.description}
            onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
          <label className={style.field}><span>技能指令</span><textarea required rows={8} maxLength={8000} value={draft.instruction}
            onChange={event => setDraft({ ...draft, instruction: event.target.value })} /></label>
          <label className={style.field}><span>匹配词 <small>选填，用逗号分隔</small></span><input maxLength={500} value={draft.triggers}
            onChange={event => setDraft({ ...draft, triggers: event.target.value })} /></label>
          <fieldset className={style.frame}>
            <legend>使用者需要填写的字段</legend>
            {draft.fields.map((field, index) => <div className={style.fieldRow} key={index}>
              <label className={style.field}><span>名称</span><input required maxLength={60} value={field.label}
                onChange={event => updateField(index, { label: event.target.value })} /></label>
              <label className={style.field}><span>指令内标识</span><input required maxLength={32} value={field.key} pattern="[a-z][a-z0-9_]*"
                onChange={event => updateField(index, { key: event.target.value })} /></label>
              <label><input type="checkbox" checked={field.required}
                onChange={event => updateField(index, { required: event.target.checked })} />必填</label>
              <button type="button" className={style.btn} disabled={draft.fields.length <= 1} aria-label={`移除第 ${index + 1} 个字段`}
                onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, position) => index !== position) })}><Trash2 size={16} /></button>
            </div>)}
            <div className={style.actions}><button type="button" className={style.btn} disabled={draft.fields.length >= 8}
              onClick={addField}><Plus size={16} />添加字段</button></div>
          </fieldset>
          <div className={style.actions}>
            <button type="submit" className={style.primary} disabled={Boolean(id) && !dirty}>保存草稿</button>
            {record && <button type="button" className={style.btn} disabled={dirty || busy}
              onClick={() => void navigate('trial', record.id)}>试跑已保存草稿</button>}
          </div>
        </fieldset>
      </form>
      {record && <div className={style.stack}>
        <section className={style.panel}>
          <h3>发布与停用</h3>
          {dirty && <p className={style.muted}>先保存当前编辑，再发布或试跑。</p>}
          <div className={style.actions}>
            {readOnly ? <button type="button" className={style.primary} disabled={busy || needsReload} onClick={() => void change('restore')}>恢复为草稿</button>
              : <>
                <button type="button" className={style.primary} disabled={busy || dirty || needsReload} onClick={() => void change('publish')}>
                  {record.status === 'published' ? '发布新版本' : record.status === 'disabled' ? '重新发布' : '发布技能'}
                </button>
                {record.status === 'published' && <button type="button" className={style.btn} disabled={busy || needsReload} onClick={() => void change('disable')}>停用</button>}
              </>}
          </div>
        </section>
        {!readOnly && <section className={style.panel}>
          <h3>共享</h3>
          {record.status !== 'published' && <p className={style.muted}>发布后可向指定内部账号共享。</p>}
          {record.status === 'published' && <form className={style.actions} onSubmit={event => {
            event.preventDefault(); if (recipient.trim()) void change('share', { recipient: recipient.trim() });
          }}>
            <input aria-label="接收人账号" placeholder="输入对方的完整账号" maxLength={80} value={recipient}
              onChange={event => setRecipient(event.target.value)} required disabled={busy} />
            <button type="submit" className={style.btn} disabled={busy || needsReload || !recipient.trim()}>共享</button>
          </form>}
          {record.shares.length > 0 && <ul className={style.plainList}>{record.shares.map(share => <li key={share.username} className={style.listRow}>
            <span>{share.name || share.username} <small className={style.meta}>{share.name !== share.username ? share.username : ''}</small></span>
            <button type="button" className={style.btn} disabled={busy || needsReload}
              onClick={() => void change('revoke', { recipient: share.username })}>撤回共享</button>
          </li>)}</ul>}
        </section>}
        <section className={style.panel}>
          <h3>版本记录</h3>
          {!record.versions.length && <p className={style.muted}>发布后会保存对应版本。</p>}
          {!!record.versions.length && <ul className={style.plainList}>{record.versions.map(version => <li key={version.id} className={style.listRow}>
            <span>v{version.number} {version.name} {version.id === record.publishedVersionId && <span className={style.pill}>上线版</span>}</span>
            <div className={style.actions}><RelativeTime value={version.created_at} /><button type="button" className={style.link}
              onClick={() => void inspectVersion(version.id)}>查看</button>
              {!readOnly && <button type="button" className={style.btn} disabled={busy || needsReload}
                onClick={() => void restoreVersion(version.id)}>载入草稿</button>}
            </div>
          </li>)}</ul>}
          {preview && <div className={style.support}>
            <div className={style.listRow}><strong>v{preview.version} 指令</strong><button type="button" className={style.link}
              onClick={() => setPreview(null)}>关闭版本预览</button></div>
            <pre className={style.output}>{preview.definition.instruction}</pre>
          </div>}
        </section>
        {!readOnly && <div className={style.actions}><button type="button" className={style.danger} disabled={busy || needsReload}
          onClick={() => void deleteSkill()}>删除技能</button></div>}
      </div>}
    </div>}
    {productDialog}
  </section>;
}
