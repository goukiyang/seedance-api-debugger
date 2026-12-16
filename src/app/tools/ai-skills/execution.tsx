'use client';

import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Copy, Play, RefreshCw } from 'lucide-react';
import type { SkillTextField } from '@/lib/ai-skills/definition';
import { skillHighReasoningModel } from '@/lib/ai-skills/model-options';
import { resultLabels, skillError, skillModelLabel, skillRequest, SkillRequestError, type ManagedSkill,
  type ModelList, type NavigateSkill, type SkillCard, type SkillResult } from './client';
import style from './skills.module.css';

type Target = { name: string; description: string; fields: SkillTextField[]; versionId?: string; draftRevision?: number;
  canCopy?: boolean; canView?: boolean; canEdit?: boolean; videoTrial?: boolean };
type Pending = { key: string; digest: string };
type VideoTestInput = { model: string; duration: number; referenceMode: string; ratio: string; resolution: string };
type SavedCase = { id: string; name: string; model: string; reasoningEffort: string | null;
  input: Record<string, string>; testContext?: VideoTestInput };
const highReasoningChoice = `${skillHighReasoningModel}#high`;

function rememberPending(key: string, value: Pending | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch { /* The active original request remains available on this page. */ }
}

async function inputDigest(key: string, input: Record<string, string>) {
  const normalized = Object.entries(input).map(([field, value]) => [field, value.trim()] as const)
    .filter(([, value]) => value).sort(([left], [right]) => left.localeCompare(right));
  const data = new TextEncoder().encode(JSON.stringify([key, normalized]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function awaitingResult(run: SkillResult | null) {
  return !run || run.status === 'running' || run.status === 'unknown';
}

function ResultPanel({ run, notice, busy, onCheck, title = '结果' }: {
  run: SkillResult | null; notice?: string; busy: boolean; onCheck?: () => void; title?: string;
}) {
  const [copyState, setCopyState] = useState('');
  async function copy() {
    if (!run?.output) return;
    try { await navigator.clipboard.writeText(run.output); setCopyState('已复制'); }
    catch { setCopyState('可手动选择并复制结果'); }
  }
  return <section className={style.panel} aria-label={title === '结果' ? '运行结果' : title}>
    <div className={style.listRow}>
      <h3>{title}</h3>
      <div className={style.actions}>
        {onCheck && awaitingResult(run) && <button type="button" className={style.btn} disabled={busy} onClick={onCheck}>
          <RefreshCw size={15} aria-hidden="true" />核对原运行</button>}
        {run?.output && <button type="button" className={style.btn} onClick={() => void copy()}><Copy size={16} />复制结果</button>}
      </div>
    </div>
    {busy && <p role="status" className={style.muted}>正在处理当前运行…</p>}
    {notice && <p role="status" className={style.warning}>{notice}</p>}
    {run && <div className={style.actions}>
      <span className={style.pill}>{resultLabels[run.status]}</span>
      <span className={style.meta}>{skillModelLabel(run.reportedModel || run.model, run.reasoningEffort)}</span>
      {run.usage?.total_tokens != null && <span className={style.meta}>{run.usage.total_tokens} tokens</span>}
    </div>}
    {run?.output ? <pre className={style.output}>{run.output}</pre>
      : !notice && !busy ? <p className={style.muted}>{run?.status === 'unknown'
        ? '原请求结果尚未确认，可回查原运行。' : run?.status === 'invalid_output'
          ? '可以缩短目标输出，再发起一次独立执行。' : run?.status === 'running'
            ? '请稍后核对原运行。' : '执行后在这里查看结果。'}</p> : null}
    {!!copyState && <p role="status" className={style.muted}>{copyState}</p>}
  </section>;
}

export function SkillExecution({ id, accountId, trial, navigate }: {
  id: string; accountId: string; trial: boolean; navigate: NavigateSkill;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [models, setModels] = useState<ModelList | null>(null);
  const [model, setModel] = useState('');
  const [modelBusy, setModelBusy] = useState(true);
  const [modelError, setModelError] = useState('');
  const [input, setInput] = useState<Record<string, string>>({});
  const [testContext, setTestContext] = useState<VideoTestInput>({ model: 'seedance', duration: 4, referenceMode: 'all_in_one_reference',
    ratio: '16:9', resolution: '720p' });
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [run, setRun] = useState<SkillResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [caseName, setCaseName] = useState('');
  const [cases, setCases] = useState<SavedCase[]>([]);
  const [caseId, setCaseId] = useState('');
  const [caseReload, setCaseReload] = useState(0);
  const [baseline, setBaseline] = useState<SkillResult | null>(null);
  const [baselineNotice, setBaselineNotice] = useState('');
  const [comparing, setComparing] = useState(false);
  const [baselinePending, setBaselinePending] = useState<string>('');
  const active = useRef(false);
  const restoredRead = useRef<AbortController | null>(null);
  const storageKey = `ai-skill-run:${accountId}:${id}:${trial ? 'draft' : 'published'}`;
  const modelKey = `ai-skill-model:${accountId}`;
  const reasoningEffort = model === highReasoningChoice ? 'high' : undefined;
  const modelId = reasoningEffort ? skillHighReasoningModel : model;
  const selected = models?.models.some(item => item.id === modelId);
  const endpoint = `/api/skills/${encodeURIComponent(id)}`;

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    const lookup = new URLSearchParams({ view: 'published' });
    const load = trial
      ? skillRequest<ManagedSkill>(`${endpoint}?view=owned`, { signal }).then(item => ({
          name: item.name, description: item.description, fields: item.definition.fields, draftRevision: item.revision,
          videoTrial: Boolean(item.definition.video), versionId: item.publishedVersionId || undefined,
        }))
      : skillRequest<SkillCard>(`${endpoint}?${lookup}`, { signal });
    load.then(item => { if (!signal.aborted) setTarget(item); })
      .catch(error => { if (!signal.aborted) setLoadError(skillError(error)); });
    return () => controller.abort();
  }, [endpoint, trial]);

  useEffect(() => {
    if (!trial) return;
    const controller = new AbortController();
    skillRequest<SavedCase[]>(`/api/skill-runs?testCases=${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(items => { if (!controller.signal.aborted) setCases(items); })
      .catch(error => { if (!controller.signal.aborted) setNotice(skillError(error)); });
    return () => controller.abort();
  }, [id, trial, caseReload]);

  useEffect(() => {
    const controller = new AbortController();
    let stored = '';
    try { stored = sessionStorage.getItem(modelKey) || ''; } catch { /* Model setting is optional. */ }
    if (stored) setModel(stored);
    skillRequest<ModelList>('/api/llm/models?scope=ai-skill', { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setModels(result);
      if (!stored) setModel(result.default);
    }).catch(error => { if (!controller.signal.aborted) setModelError(skillError(error)); })
      .finally(() => { if (!controller.signal.aborted) setModelBusy(false); });
    return () => controller.abort();
  }, [modelKey]);

  useEffect(() => {
    let saved: Pending | null = null;
    try {
      const value = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
      if (value && /^[a-zA-Z0-9_-]{16,80}$/.test(value.key) && /^[a-f0-9]{64}$/.test(value.digest)) saved = value;
    } catch { /* An invalid local receipt is ignored. */ }
    if (!saved) return;
    const controller = new AbortController();
    restoredRead.current = controller;
    setPending(saved);
    skillRequest<SkillResult>(`/api/skill-runs?requestKey=${encodeURIComponent(saved.key)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRun(result); })
      .catch(error => { if (!controller.signal.aborted) setNotice(`原运行暂未查到结果。 ${skillError(error)}`); });
    return () => controller.abort();
  }, [storageKey]);

  async function refreshModels() {
    if (modelBusy) return;
    setModelBusy(true); setModelError('');
    try { setModels(await skillRequest<ModelList>('/api/llm/models?scope=ai-skill&refresh=1')); }
    catch (error) { setModelError(skillError(error)); }
    finally { setModelBusy(false); }
  }

  async function checkOriginal() {
    if (!pending || active.current) return;
    active.current = true; setBusy(true); setNotice('');
    try { setRun(await skillRequest<SkillResult>(`/api/skill-runs?requestKey=${encodeURIComponent(pending.key)}`)); }
    catch (error) { setNotice(`原运行暂未查到结果。 ${skillError(error)}`); }
    finally { active.current = false; setBusy(false); }
  }

  async function execute(event: FormEvent) {
    event.preventDefault();
    if (!target || !selected || active.current) return;
    active.current = true; setBusy(true); setNotice('');
    let fresh: Pending | null = null;
    try {
      if (pending && awaitingResult(run) && await inputDigest(pending.key, input) === pending.digest) {
        setNotice('这份输入已有待核对的运行，请先查原运行。');
        return;
      }
      const key = crypto.randomUUID();
      fresh = { key, digest: await inputDigest(key, input) };
      restoredRead.current?.abort();
      rememberPending(storageKey, fresh);
      setPending(fresh);
      const answer = await skillRequest<{ run: SkillResult }>('/api/skill-runs', { method: 'POST', body: {
        skillId: id, versionId: target.versionId, draftRevision: target.draftRevision,
        model: modelId, reasoningEffort, input, requestKey: fresh.key,
        ...(target.videoTrial ? { testContext } : {}),
        ...(trial && caseName.trim() ? { caseName } : {}),
      } });
      setRun(answer.run);
      if (trial && caseName.trim()) {
        setCaseId(answer.run.id);
        setCaseReload(value => value + 1);
      }
    } catch (error) {
      if (error instanceof SkillRequestError && [400, 409, 413, 415].includes(error.status)) {
        setPending(pending);
        rememberPending(storageKey, pending);
        setNotice(error.message);
      } else if (fresh) {
        setRun(null);
        setNotice('没有收到本次结果，已保留原请求。请先核对原运行。');
      } else setNotice('无法生成请求号。请通过站点正式地址或本机测试入口打开。');
    } finally { active.current = false; setBusy(false); }
  }

  async function comparePublished() {
    if (active.current || !caseId) return;
    active.current = true; setComparing(true); setBaselineNotice('');
    try {
      setRun(await skillRequest<SkillResult>(`/api/skill-runs/${encodeURIComponent(caseId)}`));
    } catch (error) {
      setBaselineNotice(skillError(error));
      active.current = false; setComparing(false);
      return;
    }
    const comparisonStorage = `${storageKey}:comparison:${caseId}`;
    let retained = baselinePending;
    try { retained = sessionStorage.getItem(comparisonStorage) || retained; } catch { /* Keep the active receipt on this page. */ }
    const requestKey = retained || crypto.randomUUID();
    setBaselinePending(requestKey);
    try {
      try { sessionStorage.setItem(comparisonStorage, requestKey); } catch { /* Keep the active receipt on this page. */ }
      const result = retained
        ? await skillRequest<SkillResult>(`/api/skill-runs?requestKey=${encodeURIComponent(requestKey)}`)
        : (await skillRequest<{ run: SkillResult }>('/api/skill-runs', { method: 'POST',
            body: { compareRunId: caseId, requestKey } })).run;
      setBaseline(result);
      if (!awaitingResult(result)) {
        setBaselinePending('');
        try { sessionStorage.removeItem(comparisonStorage); } catch { /* Local receipt is optional. */ }
      }
    } catch (error) {
      if (!retained && error instanceof SkillRequestError && [400, 403, 404, 409].includes(error.status)) {
        setBaselinePending('');
        try { sessionStorage.removeItem(comparisonStorage); } catch { /* Local receipt is optional. */ }
      }
      setBaselineNotice(skillError(error));
    } finally { active.current = false; setComparing(false); }
  }

  return <section className={style.detail}>
    <button type="button" className={style.link} onClick={() => void navigate(trial ? 'edit' : 'library', trial ? id : undefined)}>
      <ArrowLeft size={16} aria-hidden="true" />{trial ? '返回编辑' : '返回技能库'}</button>
    <div className={style.contentHead}><div>
      <h2>{target?.name || '打开技能'}</h2>
      {target?.description && <p>{target.description}</p>}
      {trial && <p>试跑已保存的草稿。</p>}
    </div></div>
    {!trial && target && <div className={style.actions}>
      {target.canEdit && <button type="button" className={style.btn} onClick={() => void navigate('edit', id)}>编辑草稿</button>}
      {target.canView && target.versionId && <button type="button" className={style.btn} onClick={async () => {
        try {
          const current = await skillRequest<{ definition: { instruction: string } }>(`${endpoint}?versionId=${target.versionId}`);
          setInstruction(current.definition.instruction);
        } catch (error) { setNotice(skillError(error)); }
      }}>查看发布指令</button>}
      {target.canCopy && <button type="button" className={style.btn} disabled={busy} onClick={async () => {
        if (active.current) return;
        active.current = true; setBusy(true);
        try {
          const created = await skillRequest<{ id: string }>(endpoint, { method: 'PATCH', body: { action: 'duplicate' } });
          setBusy(false);
          await navigate('edit', created.id, true);
        } catch (error) { setNotice(skillError(error)); }
        finally { active.current = false; setBusy(false); }
      }}>复制为我的草稿</button>}
    </div>}
    {instruction && <pre className={style.output}>{instruction}</pre>}
    {loadError && <p role="status" className={style.warning}>{loadError}</p>}
    {!target && !loadError && <p role="status" className={style.notification}>正在读取技能…</p>}
    {target && <div className={style.execution}>
      <form className={style.panel} onSubmit={execute}>
        <h3>执行输入</h3>
        <fieldset className={style.frame} disabled={busy || comparing}>
          {target.videoTrial && <fieldset className={style.frame}>
            <legend>目标视频参数</legend>
            <label className={style.field}><span>生成模型 ID</span><input value={testContext.model} required
              onChange={event => setTestContext({ ...testContext, model: event.target.value })} /></label>
            <label className={style.field}><span>时长（秒）</span><input type="number" min={1} max={3600} value={testContext.duration} required
              onChange={event => setTestContext({ ...testContext, duration: Number(event.target.value) })} /></label>
            <label className={style.field}><span>参考模式 ID</span><input value={testContext.referenceMode} required
              onChange={event => setTestContext({ ...testContext, referenceMode: event.target.value })} /></label>
            <label className={style.field}><span>比例</span><input value={testContext.ratio} required
              onChange={event => setTestContext({ ...testContext, ratio: event.target.value })} /></label>
            <label className={style.field}><span>分辨率</span><input value={testContext.resolution} required
              onChange={event => setTestContext({ ...testContext, resolution: event.target.value })} /></label>
          </fieldset>}
          {target.fields.map(field => <label key={field.key} className={style.field}>
            <span>{field.label} {!field.required && <small>选填</small>}</span>
            <textarea rows={4} maxLength={8000} required={field.required} value={input[field.key] || ''}
              onChange={event => setInput(current => ({ ...current, [field.key]: event.target.value }))} />
          </label>)}
          {trial && <label className={style.field}><span>保存为测试用例 <small>选填，填写名称后保存本次输入</small></span>
            <input value={caseName} maxLength={80} onChange={event => setCaseName(event.target.value)} />
          </label>}
          <div className={style.actions}>
            <label className={style.field}><span>文字模型</span><select value={model} required
              onChange={event => {
                setModel(event.target.value);
                try { sessionStorage.setItem(modelKey, event.target.value); } catch { /* Current choice remains valid. */ }
              }}>
              <option value="">{modelBusy ? '正在读取模型' : '选择模型'}</option>
              {model && !selected && <option value={model} disabled>{skillModelLabel(modelId, reasoningEffort)}（暂不可选）</option>}
              {models?.models.map(item => <Fragment key={item.id}>
                <option value={item.id}>{item.label}</option>
                {item.id === skillHighReasoningModel && <option value={highReasoningChoice}>{skillModelLabel(item.label, 'high')}</option>}
              </Fragment>)}
            </select></label>
            <button className={style.btn} type="button" disabled={modelBusy} onClick={() => void refreshModels()}>更新</button>
          </div>
          {modelError && <p className={style.warning} role="status">{modelError}</p>}
          <div className={style.actions}><button className={style.primary} type="submit" disabled={!selected || busy}>
            <Play size={16} aria-hidden="true" />{trial ? '试跑' : '执行技能'}</button></div>
        </fieldset>
      </form>
      <div className={style.detail}>
        <ResultPanel key={run?.id || 'empty'} run={run} notice={notice} busy={busy}
          onCheck={pending ? () => void checkOriginal() : undefined} />
        {trial && cases.length > 0 && <section className={style.panel} aria-label="测试用例">
          <h3>已保存的测试用例</h3>
          <label className={style.field}><span>选择用例</span><select value={caseId} disabled={busy || comparing} onChange={event => {
            setCaseId(event.target.value); setBaseline(null); setBaselineNotice(''); setBaselinePending('');
          }}>
            <option value="">请选择</option>
            {cases.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <div className={style.actions}>
            <button className={style.btn} type="button" disabled={!caseId || busy || comparing} onClick={async () => {
              const saved = cases.find(item => item.id === caseId);
              if (!saved) return;
              setInput(Object.fromEntries(target.fields.map(field => [field.key, saved.input[field.key] ?? ''])));
              if (saved.testContext) setTestContext(saved.testContext);
              setModel(saved.reasoningEffort === 'high' ? highReasoningChoice : saved.model);
              setCaseName(saved.name);
              try { setRun(await skillRequest<SkillResult>(`/api/skill-runs/${encodeURIComponent(saved.id)}`)); }
              catch (error) { setNotice(skillError(error)); }
            }}>载入用例与结果</button>
            <button className={style.btn} type="button" disabled={!caseId || !target.versionId || busy || comparing}
              onClick={() => void comparePublished()}>{baselinePending ? '核对正式版结果' : '用同一输入试跑正式版'}</button>
          </div>
        </section>}
        {(baseline || baselineNotice || comparing) && <ResultPanel key={baseline?.id || 'published-comparison'}
          title="当前正式版结果" run={baseline} notice={baselineNotice} busy={comparing} />}
      </div>
    </div>}
  </section>;
}

export function SkillReceipt({ id, navigate }: { id: string; navigate: NavigateSkill }) {
  const [run, setRun] = useState<SkillResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true); setError('');
    skillRequest<SkillResult>(`/api/skill-runs/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setRun(result); })
      .catch(cause => { if (!controller.signal.aborted) { setRun(null); setError(skillError(cause)); } })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [id, refresh]);
  return <section className={style.detail}>
    <button type="button" className={style.link} onClick={() => void navigate('runs')}><ArrowLeft size={16} />运行记录</button>
    <div className={style.contentHead}><div><h2>运行详情</h2></div></div>
    <ResultPanel run={run} notice={error} busy={busy} onCheck={() => setRefresh(value => value + 1)} />
  </section>;
}
