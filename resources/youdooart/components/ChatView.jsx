import { requestAI } from '../lib/auth';
import { pendingImageRequests, queryImageRequest, forgetImageRequest } from '../lib/image-requests';
import { storageKey } from '../lib/base';
'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon, LogoGlyph } from './Icon';
import ModelPicker from './ModelPicker';
import StageBoard from './StageBoard';
import { prepareRef, pickAssets } from '../lib/media';
import { useServiceStatus } from './Workspace';
import { showGuide } from '../lib/workspace';
import { ensureSession, saveAuth, clearAuth, useAuth } from '../lib/auth';
import { beginProject, finishProject, saveProjectThread, updateProjectImage, useProjects } from '../lib/projects';
import { parseSize, probeSize } from '../lib/layers';
import { readLayers as readClipboardLayers } from '../lib/clipboard';
import { IMAGE_MODES, MODE_ORDER, modeInfo, currentMode, referenceIssue } from '../lib/models';

// A short, human title for the canvas layer that receives this picture.
function shortTitle(text) {
  const clean = String(text || '')
    .replace(/^[#\s]+/, '')
    .replace(/^(帮我|请|给我|生成|画一张|画一幅|画|设计|制作|做)(一张|一幅|一个|一组)?/, '')
    .trim();
  const line = clean.split(/[。！？!?\n]/)[0].trim();
  return (line || '生成图片').slice(0, 18);
}

const RATIOS = [
  { key: 'A', label: '竖版 3:4' },
  { key: 'B', label: '竖版 9:16' },
  { key: 'C', label: '横版 16:9' },
  { key: 'D', label: '方版 1:1' },
];

// The three tiers select real relay models (see lib/models.js), and each one
// also carries a quality knob so the upstream call matches the label.
const MODES = IMAGE_MODES;

function requestedRatio(mode, answer) {
  const selected = modeInfo(mode);
  const ratio = answer?.match(/\d+:\d+/)?.[0];
  return selected.ratios?.includes(ratio) ? ratio : selected.ratio;
}

function buildQuestions(prompt) {
  const poster = /海报|婚礼|邀请函|贺卡|封面|主视觉|banner|Banner/.test(prompt);
  const styles = poster
    ? ['电影质感叙事风', '清新自然花艺', '中式典雅', '极简现代']
    : ['质感写实', '插画扁平', '3D 渲染', '极简留白'];
  return [
    {
      id: 'ratio',
      title: '交付画幅选哪个？',
      options: RATIOS.map(({ key, label }) => ({ key, label })),
    },
    {
      id: 'style',
      title: '风格方向倾向哪一路？',
      options: styles.map((s, i) => ({ key: 'ABCD'[i], label: s })),
    },
    {
      id: 'copy',
      title: poster ? '海报上需要出现哪些真实信息？' : '画面里要出现文字吗？',
      options: poster
        ? [
            { key: 'A', label: '只做纯视觉氛围海报' },
            { key: 'B', label: '用示例占位文案' },
            { key: 'C', label: '保留文案区留白' },
            { key: 'D', label: '稍后我提供真实信息', muted: true },
          ]
        : [
            { key: 'A', label: '不要文字' },
            { key: 'B', label: '用示例占位文案' },
            { key: 'C', label: '留出文字区域' },
          ],
    },
  ];
}

function thinkingSteps(prompt, answers, mode, refCount, turnCount) {
  const ratio = requestedRatio(mode, answers?.ratio);
  const style = answers?.style || '自动匹配';
  const copy = answers?.copy || '未指定，按画面留白处理';
  const size = `${modeInfo(mode).resolution} · ${ratio}`;
  const quality = MODES[mode]?.quality || 'high';
  return [
    { label: '理解需求', text: `任务：「${prompt}」。归类为视觉生成，输出单张静态图片。` },
    {
      label: '检查上下文',
      text: `随需求提交 ${refCount} 张参考图和 ${turnCount} 条历史消息，用于设计分析。`,
    },
    { label: '信息完备性', text: `画幅 ${ratio}，风格 ${style}，文案 ${copy}。` },
    { label: '编排 Prompt', text: `主体「${prompt}」；规格 ${size}；风格 ${style}；文案 ${copy}。` },
    {
      label: '调用模型',
      text: `${modeInfo(mode).model} · ${size} · quality ${quality} · n=1（${modeInfo(mode).label}模式）`,
    },
  ];
}

function editSteps(text, source, context, mode) {
  return [
    { label: '理解修改', text: `在原图「${source.title || '上一张画面'}」上执行：「${text}」。` },
    {
      label: '沿用上下文',
      text: context.length
        ? `结合此前 ${context.length} 条对话，保留主体、构图和风格，只改你指定的部分。`
        : '保留原图的主体、构图和风格，只改你指定的部分。',
    },
    { label: '核对原图', text: '以选中的那张生成图为底图，不裁切、不换主体，其余像素保持原样。' },
    {
      label: '调用模型',
      text: `${modeInfo(mode).model} · 图像编辑 · n=1（${modeInfo(mode).label}模式）`,
    },
  ];
}

async function sizeForEdit(source) {
  let size = parseSize(source.meta?.size);
  if (!size) size = await probeSize(source.image);
  const ar = size ? size.w / size.h : 1;
  if (ar > 1.15) return '1536x1024';
  if (ar < 0.87) return '1024x1536';
  return '1024x1024';
}

function composePrompt(text, answers) {
  if (!answers) return text;
  const lines = [text];
  if (answers.ratio) lines.push(`交付画幅：${answers.ratio}。`);
  if (answers.style) lines.push(`风格方向：${answers.style}。`);
  if (answers.copy) lines.push(`画面文字：${answers.copy}。`);
  return lines.join('\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function Thumb({ up = true }) {
  return (
    <button className="chat-thumb" aria-label={up ? '有帮助' : '没帮助'}>
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {up ? (
          <path d="M7 10.5V21m0-10.5 3.2-6.3c.4-.8 1.2-1.2 2-1.2.9 0 1.6.7 1.6 1.6V9h4.1c1.2 0 2.1 1.1 1.8 2.3l-1.5 6.5A2.5 2.5 0 0 1 15.7 20H7" />
        ) : (
          <path d="M17 13.5V3m0 10.5-3.2 6.3c-.4.8-1.2 1.2-2 1.2-.9 0-1.6-.7-1.6-1.6V15H6.1c-1.2 0-2.1-1.1-1.8-2.3l1.5-6.5A2.5 2.5 0 0 1 8.3 4H17" />
        )}
      </svg>
    </button>
  );
}

// "运行耗时 N 秒" row: the caret opens the reasoning trace behind the run.
function RunRow({ m, open, onToggle, now }) {
  const end = m.endedAt || now;
  const secs = Math.max(1, Math.round((end - m.startedAt) / 1000));
  const live = !m.endedAt && m.status !== 'awaiting' && m.status !== 'error' && m.status !== 'uncertain';
  const statusLabel =
    m.status === 'thinking'
      ? '思考中'
      : m.status === 'analyzing'
        ? '分析需求中'
        : m.status === 'awaiting'
          ? '等待你的选择'
          : m.status === 'running'
            ? '生成中'
            : m.status === 'uncertain'
              ? '原图结果待核对'
              : m.status === 'error'
              ? '已中断'
              : '思考完成';
  return (
    <>
      <button
        type="button"
        className={`chat-time wk-time${open ? ' open' : ''}`}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span>{!m.endedAt && !live ? statusLabel : live ? `运行中 ${secs} 秒` : `运行耗时 ${secs} 秒`}</span>
        <Icon name="chevronRight" size={12} className="wk-caret" />
      </button>
      {open && (
        <div className="wk-think">
          <span className="wk-think-rail" aria-hidden="true" />
          <div className="wk-think-body">
            <div className={`wk-think-title${live ? ' live' : ''}`}>
              <span className="wk-think-glyph" aria-hidden="true" />
              {statusLabel}
            </div>
            {m.steps.slice(0, m.revealed).map((s, i) => (
              <p key={i} className="wk-think-line">
                <b>{s.label}</b>：{s.text}
              </p>
            ))}
            {m.revealed < m.steps.length && <p className="wk-think-line pending">…</p>}
          </div>
        </div>
      )}
    </>
  );
}

function AskCard({ m, onAnswer, onPage, onSubmit, onSkip }) {
  const q = m.questions[m.page];
  const answered = Object.keys(m.answers || {}).length;
  return (
    <div className="wk-ask" role="group" aria-label="提问">
      <div className="wk-ask-head">
        <Icon name="comment" size={14} />
        <span>提问</span>
        <div className="wk-ask-nav">
          <button type="button" onClick={() => onPage(-1)} disabled={m.page === 0} aria-label="上一问">
            <Icon name="chevronRight" size={12} className="wk-flip" />
          </button>
          <span className="wk-ask-count">{m.page + 1} / {m.questions.length}</span>
          <button
            type="button"
            onClick={() => onPage(1)}
            disabled={m.page === m.questions.length - 1}
            aria-label="下一问"
          >
            <Icon name="chevronRight" size={12} />
          </button>
        </div>
      </div>
      <div className="wk-ask-body">
        <div className="wk-ask-q">{q.title}</div>
        <div className="wk-ask-opts">
          {q.options.map((o) => (
            <button
              type="button"
              key={o.key}
              className={`wk-opt${m.answers?.[q.id] === o.label ? ' on' : ''}${o.muted ? ' muted' : ''}`}
              onClick={() => onAnswer(q.id, o.label)}
            >
              <span className="wk-opt-key">{o.key}</span>
              <span>{o.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="wk-ask-foot">
        <span className="wk-ask-progress">{answered} / {m.questions.length} 已选</span>
        <button type="button" className="wk-skip" onClick={onSkip}>跳过</button>
        <button type="button" className="wk-submit" onClick={onSubmit}>
          提交
          <kbd>↵</kbd>
        </button>
      </div>
    </div>
  );
}

function Message({ m, openRuns, onToggleRun, now, askHandlers, onOpenPage, currentPageId, onEditPage, editPageId, onCheckOriginal, checkingOriginal }) {
  if (m.role === 'user') {
    return (
      <div className="chat-user">
        {m.refs?.some((ref) => ref.dataUrl) ? (
          <div className="chat-refs">
            {m.refs.filter((ref) => ref.dataUrl).map((ref, i) => (
              <img
                key={i}
                className="chat-ref-thumb"
                src={ref.dataUrl}
                alt={ref.name || `参考图 ${i + 1}`}
              />
            ))}
          </div>
        ) : null}
        {m.text.split('\n\n').map((para, i) => (
          <p key={i}>
            {typeof m.image === 'string' && m.image && i === 0 && (
              <span className="chat-chip">
                <img src={m.image} alt="" />
                <span>参考图</span>
              </span>
            )}
            {para}
          </p>
        ))}
      </div>
    );
  }
  if (m.role === 'run') {
    const open = openRuns[m.id] ?? !m.endedAt;
    return <RunRow m={m} open={open} now={now} onToggle={() => onToggleRun(m.id, !open)} />;
  }
  if (m.role === 'ask') {
    if (m.done) {
      return (
        <div className="wk-qa">
          {m.questions.map((q) => {
            const a = m.answers?.[q.id];
            if (!a) return null;
            return (
              <div className="wk-qa-row" key={q.id}>
                <span className="wk-qa-q">Q：{q.title}</span>
                <span className="wk-qa-a">A：{a}</span>
              </div>
            );
          })}
          {!Object.keys(m.answers || {}).length && (
            <div className="wk-qa-row">
              <span className="wk-qa-q">已跳过追问，按默认规格继续</span>
            </div>
          )}
        </div>
      );
    }
    return (
      <AskCard
        m={m}
        onAnswer={(qid, label) => askHandlers.answer(m.id, qid, label)}
        onPage={(d) => askHandlers.page(m.id, d)}
        onSubmit={() => askHandlers.submit(m.id)}
        onSkip={() => askHandlers.skip(m.id)}
      />
    );
  }
  if (m.role === 'plan') {
    const plan = m.plan || {};
    return (
      <div className={`wk-plan${m.pending ? ' pending' : ''}`} data-testid="wk-plan">
        <div className="wk-plan-head">
          <span className="wk-plan-dot" aria-hidden="true" />
          <span>需求理解</span>
          {m.model ? <span className="wk-plan-model">{m.model}</span> : null}
        </div>
        {m.pending ? (
          <div className="wk-plan-loading">正在理解你的需求…</div>
        ) : (
          <>
            {plan.understand ? <p className="wk-plan-text">{plan.understand}</p> : null}
            {plan.risks?.length ? (
              <div className="wk-plan-risks">
                <div className="wk-plan-sub">可能遇到的问题</div>
                <ul>
                  {plan.risks.map((risk, i) => (
                    <li key={i}>
                      <span className="wk-plan-bullet" aria-hidden="true" />
                      {risk}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  }
  if (m.role === 'result') {
    const linked = Boolean(m.pageId && onOpenPage);
    const here = linked && m.pageId === currentPageId;
    return (
      <>
        <div className="chat-model-tag">
          <Icon name="image" size={13} strokeWidth={1.5} />
          <span>{m.model || '图片模型'}</span>
        </div>
        {linked && (
          <div className="chat-shot-row">
            <button
              type="button"
              className={`chat-shot-link${here ? ' on' : ''}`}
              onClick={() => onOpenPage(m.pageId)}
            >
              <Icon name="image" size={12} strokeWidth={1.6} />
              <span>{here ? '正在查看这张画面' : '在画布中查看这张图'}</span>
            </button>
            {onEditPage && (
              <button
                type="button"
                className={`chat-shot-link edit${editPageId === m.pageId ? ' on' : ''}`}
                onClick={() => onEditPage(m.pageId)}
              >
                <Icon name="quickEdit" size={12} strokeWidth={1.6} />
                <span>{editPageId === m.pageId ? '已选为修改原图' : '基于这张修改'}</span>
              </button>
            )}
          </div>
        )}
        {m.missingImage && <p className="ch-resume-note">这张图片没有保存在当前浏览器中。</p>}
        {typeof m.image === 'string' && m.image && (
          <div className="wk-inline-shot">
            <img src={m.image} alt="生成的图片" />
          </div>
        )}
      </>
    );
  }
  if (m.role === 'reply') {
    return (
      <>
        <div className="chat-reply">
          {m.text.split('\n').map((line, i) => {
            if (!line) return <div className="chat-gap" key={i} />;
            if (line.startsWith('• ')) {
              return (
                <div className="chat-bullet" key={i}>
                  <span className="chat-dot" aria-hidden="true">·</span>
                  <span>{line.slice(2)}</span>
                </div>
              );
            }
            return <p key={i}>{line}</p>;
          })}
        </div>
        <div className="chat-actions">
          <Thumb />
          <Thumb up={false} />
          {m.imagePending && m.imageRequestId && <button type="button" className="chat-shot-link"
            disabled={checkingOriginal} title={'原号 ' + m.imageRequestId} onClick={() => onCheckOriginal(m.imageRequestId)}>
            {checkingOriginal ? '正在核对…' : '核对原任务'}
          </button>}
        </div>
      </>
    );
  }
  return null;
}

export default function ChatView({
  initialPrompt = null,
  initialReferences = [],
  onClose,
  initialArtifact = null,
  onArtifact,
  project = null,
  onSwitchChat,
  onProjectStarted,
}) {
  useAuth();
  const service = useServiceStatus();
  const local = service !== true;
  const history = useProjects();
  const [thread, setThread] = useState(() => project?.thread || []);
  const [liveTitle, setLiveTitle] = useState(project?.title || null);
  const projectRef = useRef(project?.id || null);
  const projectTitleRef = useRef(project?.title || null);
  const stageRef = useRef(null);
  const stageSaveRef = useRef({ timer: null, edits: new Map(), writing: Promise.resolve(true) });
  const [draft, setDraft] = useState(project?.draftText || '');
  const [refs, setRefs] = useState([]);
  const [readingRefs, setReadingRefs] = useState(false);
  const composerRef = useRef(null);
  const [editSource, setEditSource] = useState(null);
  const [busy, setBusy] = useState(Boolean(initialPrompt));
  const [checkingOriginal, setCheckingOriginal] = useState(false);
  const originalCheck = useRef(null);
  const busyRef = useRef(busy); busyRef.current = busy;
  const [now, setNow] = useState(Date.now());
  const [openRuns, setOpenRuns] = useState({});
  const [mode, setMode] = useState(currentMode);
  // The canvas stays folded away until a picture is actually being rendered.
  const [stageOn, setStageOn] = useState(Boolean(project?.pages.length || initialArtifact?.image));
  const [pasteSignal, setPasteSignal] = useState(0);
  const [pasteImage, setPasteImage] = useState(null);
  const [wide, setWide] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyQuery, setHistoryQuery] = useState('');
  const [toast, setToast] = useState('');
  const [pages, setPages] = useState(() => project?.pages.length ? project.pages : [
    { id: 'p1', image: initialArtifact?.image || null, meta: initialArtifact?.meta || null },
  ]);
  const [page, setPage] = useState(() => pages.length - 1);
  const [zoom, setZoom] = useState(90);
  const endRef = useRef(null);
  const startedRef = useRef(false);
  const firstScrollRef = useRef(true);
  const askedRef = useRef(false);
  const threadRef = useRef(thread);
  threadRef.current = thread;

  const pageRef = useRef(page);
  pageRef.current = page;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storageKey('lovart_mode'));
      if (saved && MODE_ORDER.includes(saved)) setMode(saved);
    } catch (e) {
      /* no stored preference */
    }
  }, []);

  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  // Pasting is handled at the conversation level: it can unfold the canvas and
  // feed the stage even while the composer has focus. Text fields only receive
  // the paste when it carries no picture.
  useEffect(() => {
    const reveal = () => {
      setWide(false);
      setStageOn(true);
    };
    const pasteLayers = () => {
      reveal();
      setPasteSignal((n) => n + 1);
    };
    const editable = (node) =>
      Boolean(node && (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.isContentEditable));
    const onKey = (e) => {
      if (editable(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'v' && readClipboardLayers().length) {
        e.preventDefault();
        pasteLayers();
      }
    };
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      let file = null;
      if (items) {
        for (const it of items) {
          if (it.kind === 'file' && /^image\//.test(it.type)) {
            file = it.getAsFile();
            break;
          }
        }
      }
      if (file) {
        e.preventDefault();
        if (readClipboardLayers().length) {
          pasteLayers();
          return;
        }
        reveal();
        const reader = new FileReader();
        reader.onload = () => {
          const src = String(reader.result || '');
          if (src) setPasteImage({ src, key: Date.now() });
        };
        reader.readAsDataURL(file);
        return;
      }
      if (!editable(e.target) && readClipboardLayers().length) {
        e.preventDefault();
        pasteLayers();
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('paste', onPaste);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('paste', onPaste);
    };
  }, []);

  useEffect(() => {
    if (!historyOpen) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.chat-history, .chat-title-btn')) setHistoryOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setHistoryOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [historyOpen]);

  useEffect(() => {
    if (busy || !projectRef.current || thread === project?.thread) return;
    const last = thread[thread.length - 1];
    if ((last?.role === 'ask' && !last.done) || last?.role === 'reply') {
      if (!saveProjectThread(projectRef.current, thread)) setToast('对话保存失败，请检查浏览器存储空间');
    }
  }, [thread, busy, project]);

  const prepareToLeave = async () => {
    if (busy || stageRef.current?.busy) {
      setToast('正在生成，请稍后切换对话');
      return false;
    }
    return await flushStageEdit() || window.confirm('画布修改未能保存。离开后可能丢失本次修改，仍要离开吗？');
  };

  const switchConversation = async (id) => {
    setHistoryOpen(false);
    setHistoryQuery('');
    if (id && id === projectRef.current) return;
    if (await prepareToLeave() && !onSwitchChat(id)) setToast('这条对话已删除或无法读取');
  };

  const newChat = () => switchConversation(null);
  const query = historyQuery.trim().toLowerCase();
  const filteredHistory = history.filter((item) => !query ||
    [item.title, item.prompt, item.pendingPrompt].some((s) => String(s || '').toLowerCase().includes(query)) ||
    item.thread?.some((m) => m?.role === 'user' && m.text?.toLowerCase().includes(query))
  );

  useEffect(() => {
    if (firstScrollRef.current) {
      firstScrollRef.current = false;
      if (project?.thread.length) endRef.current?.scrollIntoView({ block: 'end' });
      return;
    }
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [thread]);

  // Follow-ups must know what came before ("把刚才那张换成蓝色").
  const buildContext = () => {
    const turns = [];
    for (const m of threadRef.current) {
      if (!m) continue;
      if (m.role === 'user' && m.text) turns.push({ role: 'user', text: m.text });
      else if (m.role === 'reply' && m.text) turns.push({ role: 'assistant', text: m.text });
      else if (m.role === 'plan' && m.plan?.prompt) turns.push({ role: 'assistant', text: `出图提示：${m.plan.prompt}` });
      else if (m.role === 'result') turns.push({ role: 'assistant', text: m.editedFrom ? '在上一张图的基础上生成了修改版本。' : '生成了一张图片。' });
    }
    return turns
      .map((t) => ({ role: t.role, text: String(t.text).replace(/\s+/g, ' ').trim().slice(0, 300) }))
      .filter((t) => t.text)
      .slice(-10);
  };

  const patch = (id, changes) =>
    setThread((t) => t.map((m) => (m.id === id ? { ...m, ...changes } : m)));

  const reveal = (runId, count) =>
    setThread((t) => t.map((m) => (m.id === runId ? { ...m, revealed: count } : m)));

  const imageRecoveryScope = (runId, editedFrom = null) => ({
    kind: 'chat', projectId: projectRef.current, runId, editedFrom,
    beforeSubmit: (requestId) => {
      const next = threadRef.current.map(m => m.id === runId ? { ...m, imageRequestId: requestId, imagePending: true } : m);
      if (!saveProjectThread(projectRef.current, next)) return false;
      threadRef.current = next; setThread(next);
      return true;
    },
  });

  const showImageIssue = (runId, error) => {
    const pending = error.imagePending === true;
    const next = threadRef.current.filter(m => m.id !== `e-${runId}`).map(m => m.id === runId
      ? { ...m, status: pending ? 'uncertain' : 'error', imagePending: pending, endedAt: Date.now() } : m);
    next.push({ id: `e-${runId}`, role: 'reply', text: error.message || '本次未交付图片，请核对原任务',
      imageRequestId: error.imageRequestId, imagePending: pending });
    threadRef.current = next; setThread(next);
    saveProjectThread(projectRef.current, next);
  };

  const saveResult = async (image, nextThread) => {
    await flushStageEdit();
    const saved = await finishProject({
      id: projectRef.current,
      title: projectTitleRef.current,
      image,
      thread: nextThread,
      pages: pagesRef.current,
    }).catch(() => false);
    if (!saved) setToast('项目保存失败，请先下载图片再离开');
    return saved;
  };

  const checkImageOriginal = async (requestId, alive = () => true) => {
    if (busyRef.current || originalCheck.current) return;
    const request = pendingImageRequests({ kind: 'chat', projectId: projectRef.current }).find(item => item.id === requestId);
    if (!request) return;
    const operation = {}; originalCheck.current = operation;
    setCheckingOriginal(true);
    try {
      const result = await queryImageRequest(requestId);
      if (!alive() || busyRef.current || projectRef.current !== request.context.projectId) return;
      const { runId, editedFrom } = request.context;
      if (!result.delivered) {
        showImageIssue(runId, Object.assign(new Error(result.body.error), { imageRequestId: requestId, imagePending: result.body.pending }));
        if (!result.body.pending) forgetImageRequest(requestId);
        return;
      }
      const data = result.body, pageId = `original-${requestId}`;
      const existing = pagesRef.current.find(p => p.id === pageId || p.meta?.requestId === requestId);
      if (!existing) {
        pagesRef.current = [...pagesRef.current, { id: pageId, image: data.image, meta: { ...data, editedFrom } }];
        setPages(pagesRef.current);
      }
      const next = threadRef.current.filter(m => m.id !== `e-${runId}`).map(m => m.id === runId
        ? { ...m, status: 'done', imagePending: false, endedAt: Date.now() } : m);
      if (!next.some(m => m.id === `r-${runId}`)) next.push({ id: `r-${runId}`, role: 'result',
        image: data.image, model: data.model, pageId: existing?.id || pageId, editedFrom, imageRequestId: requestId });
      threadRef.current = next; setThread(next); setStageOn(true);
      if (await saveResult(data.image, next)) forgetImageRequest(requestId);
    } catch {
      if (alive()) setToast('原号查询暂不可用，原记录保持，请勿重新生成');
    } finally {
      if (originalCheck.current === operation) { originalCheck.current = null; setCheckingOriginal(false); }
    }
  };

  useEffect(() => {
    originalCheck.current = null; setCheckingOriginal(false);
    if (!project?.id) return undefined;
    let alive = true;
    const requests = pendingImageRequests({ kind: 'chat', projectId: project.id });
    void (async () => {
      for (const request of requests) {
        if (!alive) break;
        await checkImageOriginal(request.id, () => alive);
      }
    })();
    return () => { alive = false; originalCheck.current = null; setCheckingOriginal(false); };
  }, [project?.id]);

  const generate = async (runId, text, answers, refList = [], context = []) => {
    const current = await ensureSession();
    if (!current) {
      patch(runId, { status: 'error', endedAt: Date.now() });
      setThread((t) => [
        ...t,
        { id: `e-${runId}`, role: 'reply', text: '暂时无法获取 SD2 账号，请刷新页面后重试。' },
      ]);
      setBusy(false);
      return;
    }
    setBusy(true);
    patch(runId, { status: 'running' });
    const composed = composePrompt(text, answers);
    let imagePrompt = composed;
    // Ask the chat model what the user actually wants first: its summary and
    // risk list fill the block above the result, and its rewritten prompt is
    // the one the image model renders.
    if (sessionStorage.getItem(storageKey('plan')) === '1') {
      const planId = `plan-${runId}`;
      setThread((t) => [...t, { id: planId, role: 'plan', pending: true }]);
      try {
        const planRes = await requestAI('/api/plan', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            uid: current.id,
            prompt: composed,
            answers: answers || {},
            mode,
            references: refList.map((r) => r.dataUrl).filter(Boolean),
            context,
          }),
        });
        const planData = await planRes.json().catch(() => ({}));
        if (planRes.ok && planData.plan) {
          setThread((t) =>
            t.map((m) =>
              m.id === planId
                ? { ...m, pending: false, plan: planData.plan, model: planData.model }
                : m
            )
          );
          if (planData.plan.prompt) imagePrompt = planData.plan.prompt;
          if (planData.credits != null) {
            saveAuth({
              ...current,
              credits: planData.credits,
              spentCredits: planData.spentCredits,
              spentTokens: planData.spentTokens,
            });
          }
        } else {
          setThread((t) => t.filter((m) => m.id !== planId));
          setToast(planData.error || '策划未完成');
        }
      } catch (e) {
        setThread((t) => t.filter((m) => m.id !== planId));
      }
    }
    // The canvas slides in only now: the picture is about to be rendered.
    setStageOn(true);
    try {
      const res = await requestAI('/api/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          uid: current.id,
          prompt: imagePrompt,
          references: refList.map(r => r.dataUrl).filter(Boolean),
          aspect_ratio: requestedRatio(mode, answers?.ratio),
          quality: MODES[mode]?.quality || 'high',
          mode,
        }),
      }, imageRecoveryScope(runId));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) clearAuth();
        // A gateway timeout has no JSON body, so it used to surface as a bare
        // "生成失败（504）". Say what happened and what to try instead.
        const fallback =
          res.status === 504 || res.status === 502
            ? '生成结果待核对，请核对原任务，勿重复提交。'
            : `生成失败（${res.status}）`;
        throw Object.assign(new Error(data.error || fallback), { imageRequestId: data.requestId, imagePending: data.pending === true });
      }
      saveAuth({
        ...current,
        credits: data.credits,
        spentCredits: data.spentCredits,
        spentTokens: data.spentTokens,
      });
      // A new picture gets its own page unless the current frame is still
      // blank. Earlier results stay on their own tabs instead of disappearing.
      const at = pageRef.current;
      const cur = pagesRef.current[at];
      const fill = Boolean(cur && !cur.image);
      const pageId = fill ? cur.id : `p${Date.now()}`;
      const nextPages = fill
        ? pagesRef.current.map((p, i) => (i === at ? { ...p, image: data.image, meta: data } : p))
        : [...pagesRef.current, { id: pageId, image: data.image, meta: data }];
      pagesRef.current = nextPages;
      setPages(nextPages);
      setPage(fill ? at : nextPages.length - 1);
      // Hand the picture to the workspace so it survives closing the chat.
      onArtifact?.({ image: data.image, meta: { ...data, title: shortTitle(text) } });
      const nextThread = [
        ...threadRef.current.map((m) => (m.id === runId ? { ...m, status: 'done', endedAt: Date.now() } : m)),
        {
          id: `r-${runId}`,
          role: 'result',
          image: data.image,
          model: data.model,
          pageId,
        },
      ];
      setThread(nextThread);
      // Save the picture, every page and the whole conversation as history.
      if (await saveResult(data.image, nextThread)) forgetImageRequest(data.requestId);
    } catch (err) {
      showImageIssue(runId, err);
    } finally {
      setBusy(false);
    }
  };

  const finishRun = async (runId, text, answers, refList = [], context = buildContext()) => {
    setBusy(true);
    const steps = thinkingSteps(text, answers, mode, refList.length, context.length);
    setThread((t) => t.map((m) => (m.id === runId ? { ...m, steps, revealed: 2 } : m)));
    for (let i = 3; i <= steps.length; i += 1) {
      await sleep(520);
      reveal(runId, i);
    }
    await generate(runId, text, answers, refList, context);
  };

  // Let the chat model decide what still needs clarification for this exact
  // request. Returns null when the call fails (callers fall back to the
  // built-in questions) and [] when the request is already clear enough.
  const fetchQuestions = async (text, refList = [], context = buildContext()) => {
    try {
      const current = await ensureSession();
      if (!current) return null;
      const res = await requestAI('/api/questions', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          uid: current.id,
          prompt: text,
          references: refList.map((r) => r.dataUrl).filter(Boolean),
          context,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setToast(data.error || '追问未完成'); return null; }
      if (data.credits != null) {
        saveAuth({
          ...current,
          credits: data.credits,
          spentCredits: data.spentCredits,
          spentTokens: data.spentTokens,
        });
      }
      return Array.isArray(data.questions) ? data.questions : null;
    } catch (e) {
      return null;
    }
  };

  const editImage = async (runId, text, source, context) => {
    patch(runId, { status: 'running' });
    try {
      const current = await ensureSession();
      if (!current) throw new Error('会话尚未就绪，请稍后重试');
      const size = await sizeForEdit(source);
      const res = await requestAI('/api/edit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          uid: current.id,
          tool: 'edit',
          image: source.image,
          prompt: text,
          size,
          quality: MODES[mode]?.quality || 'high',
          mode,
          context,
        }),
      }, imageRecoveryScope(runId, source.pageId || null));
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) clearAuth();
        throw Object.assign(new Error(data.error || `修改失败（${res.status}）`), { imageRequestId: data.requestId, imagePending: data.pending === true });
      }
      saveAuth({
        ...current,
        credits: data.credits,
        spentCredits: data.spentCredits,
        spentTokens: data.spentTokens,
      });
      // Edits become a new version page: the source picture is never overwritten.
      const pageId = `p${Date.now()}`;
      const nextPages = [
        ...pagesRef.current,
        {
          id: pageId,
          image: data.image,
          meta: { ...data, title: shortTitle(text), editedFrom: source.pageId || null },
        },
      ];
      pagesRef.current = nextPages;
      setPages(nextPages);
      setPage(nextPages.length - 1);
      onArtifact?.({ image: data.image, meta: { ...data, title: shortTitle(text) } });
      const nextThread = [
        ...threadRef.current.map((m) => (m.id === runId ? { ...m, status: 'done', endedAt: Date.now() } : m)),
        {
          id: `r-${runId}`,
          role: 'result',
          image: data.image,
          model: data.model || '图像编辑',
          pageId,
          editedFrom: source.pageId || null,
        },
      ];
      setThread(nextThread);
      if (await saveResult(data.image, nextThread)) { forgetImageRequest(data.requestId); setToast('已生成修改版本'); }
    } catch (err) {
      showImageIssue(runId, err);
    } finally {
      setBusy(false);
    }
  };

  const begin = async (text, { ask, refs: refList = [], editSource: source = null }) => {
    setBusy(true);
    const runId = `run-${Date.now()}`;
    // Every task is a project: file it immediately so history never loses work.
    const taskTitle = projectTitleRef.current || shortTitle(text);
    projectTitleRef.current = taskTitle;
    projectRef.current = beginProject({ id: projectRef.current, title: taskTitle, prompt: text });
    onProjectStarted(projectRef.current);
    setLiveTitle(taskTitle);
    const context = buildContext();
    const steps = source ? editSteps(text, source, context, mode) : thinkingSteps(text, null, mode, refList.length, context.length);
    const displayRefs = source ? [{ name: '修改原图', pageId: source.pageId, dataUrl: source.image }, ...refList] : refList;
    setThread((t) => [
      ...t,
      { id: `u-${runId}`, role: 'user', text, refs: displayRefs },
      { id: runId, role: 'run', steps, revealed: 0, status: 'thinking', startedAt: Date.now() },
    ]);
    if (!MODES[mode]) {
      patch(runId, { status: 'error', endedAt: Date.now() });
      setToast('暂无可用的图片模型，请刷新后重试');
      setBusy(false);
      return;
    }
    await sleep(700);
    reveal(runId, 1);
    await sleep(760);
    reveal(runId, 2);
    if (source) {
      // Edits skip the question round: the instruction and source are enough.
      for (let i = 3; i <= steps.length; i += 1) {
        await sleep(520);
        reveal(runId, i);
      }
      await editImage(runId, text, source, context);
      return;
    }
    if (ask && sessionStorage.getItem(storageKey('plan')) === '1') {
      await sleep(400);
      patch(runId, { status: 'analyzing' });
      const generated = await fetchQuestions(text, refList, context);
      const questions = generated === null ? buildQuestions(text) : generated;
      if (questions.length) {
        patch(runId, { status: 'awaiting' });
        setThread((t) => [
          ...t,
          {
            id: `ask-${runId}`,
            role: 'ask',
            runId,
            text,
            refs: refList,
            questions,
            answers: {},
            page: 0,
            done: false,
          },
        ]);
        setBusy(false);
        return;
      }
    }
    await finishRun(runId, text, null, refList, context);
  };

  const askHandlers = {
    // Answering a question advances to the next one; the last page stays put.
    answer: (askId, qid, label) =>
      setThread((t) =>
        t.map((m) =>
          m.id === askId
            ? {
                ...m,
                answers: { ...m.answers, [qid]: label },
                page: Math.min(m.questions.length - 1, m.page + 1),
              }
            : m
        )
      ),
    page: (askId, delta) =>
      setThread((t) =>
        t.map((m) =>
          m.id === askId
            ? { ...m, page: Math.min(m.questions.length - 1, Math.max(0, m.page + delta)) }
            : m
        )
      ),
    submit: (askId) => {
      if (local) { showGuide(); return; }
      const card = threadRef.current.find((m) => m.id === askId);
      if (!card) return;
      askedRef.current = true;
      setThread((t) => t.map((m) => (m.id === askId ? { ...m, done: true } : m)));
      finishRun(card.runId, card.text, card.answers, card.refs || []);
    },
    skip: (askId) => {
      if (local) { showGuide(); return; }
      const card = threadRef.current.find((m) => m.id === askId);
      if (!card) return;
      askedRef.current = true;
      setThread((t) => t.map((m) => (m.id === askId ? { ...m, done: true, answers: {} } : m)));
      finishRun(card.runId, card.text, null, card.refs || []);
    },
  };

  useEffect(() => {
    if (service === null || !initialPrompt || startedRef.current) return undefined;
    const t = setTimeout(() => {
      startedRef.current = true;
      if (local) {
        setBusy(false);
        setDraft(initialPrompt);
        setRefs(initialReferences);
      } else begin(initialPrompt, { ask: true, refs: initialReferences });
    }, 100);
    return () => clearTimeout(t);
  }, [initialPrompt, mode, service]);

  const send = () => {
    const text = draft.trim();
    if (checkingOriginal) { setToast('正在核对原任务，当前输入已保留'); return; }
    if (!text || busy || readingRefs) return;
    if (local) { showGuide(); return; }
    const issue = referenceIssue(mode, editSource ? 1 : refs.length);
    if (issue) { setToast(issue); return; }
    const attach = refs.slice();
    const source = editSource;
    setDraft('');
    setRefs([]);
    setEditSource(null);
    begin(text, { ask: !source, refs: attach, editSource: source });
  };

  const addRefFiles = async (files) => {
    const list = Array.from(files || []).filter((file) => file.src || /^image\//i.test(file.type || ''));
    if (!list.length) return;
    const issue = referenceIssue(mode, refs.length + list.length);
    if (issue) {
      setToast(issue);
      return;
    }
    if (readingRefs) return;
    setReadingRefs(true);
    try {
      const prepared = [];
      for (const file of list) prepared.push(await prepareRef(file));
      setRefs((prev) => [...prev, ...prepared]);
    } catch (err) {
      setToast(err.message || '参考图读取失败');
    } finally { setReadingRefs(false); }
  };

  // Selecting a picture puts it in the composer as the base of the next edit.
  const chooseEditSource = (source) => {
    if (!source?.image) return;
    setEditSource(source);
    setToast('已选为修改原图，描述要怎么改');
    setTimeout(() => composerRef.current?.focus(), 60);
  };

  const handleStageSend = (artifact) => {
    if (!artifact?.image) return;
    const pg = pagesRef.current[pageRef.current];
    setStageOn(true);
    chooseEditSource({
      pageId: pg?.id || null,
      image: artifact.image,
      meta: pg?.meta || artifact.meta || null,
      title: pg?.meta?.title || '画布图片',
    });
  };

  // A result card can bring its own frame back into the stage.
  const openPageForResult = (pageId) => {
    const idx = pagesRef.current.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    setStageOn(true);
    setPage(idx);
  };

  // …or become the source of the next modification.
  const selectPageForEdit = (pageId) => {
    const idx = pagesRef.current.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    const pg = pagesRef.current[idx];
    setStageOn(true);
    setPage(idx);
    chooseEditSource({
      pageId: pg.id,
      image: pg.image,
      meta: pg.meta || null,
      title: pg.meta?.title || `页面 ${idx + 1}`,
    });
  };

  // Keep the latest edit per page and finish pending writes before switching.
  const flushStageEdit = async () => {
    await stageRef.current?.flush();
    const pending = stageSaveRef.current;
    clearTimeout(pending.timer);
    if (!pending.edits.size) return pending.writing;
    pending.writing = pending.writing.then(async () => {
      for (const [id, edit] of pending.edits) {
        // Keep failed edits for retry and do not remove a newer edit made
        // during JPEG conversion.
        if (await updateProjectImage(edit) && pending.edits.get(id) === edit) pending.edits.delete(id);
      }
      return pending.edits.size === 0;
    }).catch(() => false);
    return pending.writing;
  };

  const saveStageEdit = (image, info) => {
    if (!projectRef.current || !image) return;
    const pending = stageSaveRef.current;
    clearTimeout(pending.timer);
    pending.edits.set(info.pageId, { id: projectRef.current, image, ...info });
    pending.timer = setTimeout(flushStageEdit, 1200);
  };

  const title = history.find((item) => item.id === projectRef.current)?.title || liveTitle ||
    (initialPrompt ? shortTitle(initialPrompt) : '新对话');
  const current = pages[page] || pages[0];
  // Paste from the composer: unfold the canvas, then let the stage place it.
  const pasteToStage = () => {
    setWide(false);
    setStageOn(true);
    setPasteSignal((n) => n + 1);
  };
  // solo: canvas not needed yet; wide: the user maximised the conversation.
  const layout = wide ? 'wide' : stageOn ? 'split' : 'solo';

  return (
    <div className={`wk-app ${layout}`}>
      <aside className="wk-side">
        <header className="chat-top">
          <button className="chat-logo" aria-label="返回 SD2 首页" title="返回 SD2" onClick={async () => {
            if (await prepareToLeave()) window.location.assign('/');
          }}><LogoGlyph size={16} /></button>
          <h1 className="chat-title">{title}</h1>
          <div className="chat-top-actions">
            <button className="chat-title-btn" aria-label="新建对话" data-testid="chat-new" onClick={newChat}>
              <Icon name="chatPlus" size={15} />
            </button>
            <button
              className={`chat-title-btn${historyOpen ? ' on' : ''}`}
              aria-label="历史对话"
              aria-expanded={historyOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setHistoryQuery('');
                setHistoryOpen((v) => !v);
              }}
            >
              <Icon name="chevronDown" size={14} />
            </button>
            <button
              className={`chat-title-btn${wide ? ' on' : ''}`}
              aria-label={wide ? '还原对话区' : '最大化对话区'}
              aria-pressed={wide}
              onClick={() => setWide((v) => !v)}
            >
              <Icon name="expand" size={15} />
            </button>
            <button className="chat-title-btn" aria-label="收起对话区" onClick={async () => {
              if (await prepareToLeave()) onClose(pagesRef.current, pageRef.current, title);
            }}>
              <Icon name="panel" size={16} />
            </button>
          </div>
        </header>

        {historyOpen && (
          <div className="chat-history" role="dialog" aria-label="历史对话">
            <div className="ch-title">历史对话</div>
            <label className="ch-search">
              <Icon name="search" size={14} />
              <input
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="请输入搜索关键词"
                aria-label="搜索历史对话"
              />
            </label>
            <div className="ch-list">
              <button type="button" className="ch-item new" onClick={newChat}>
                <Icon name="chatPlus" size={14} />
                <span>新对话</span>
              </button>
              {filteredHistory.map((item) => {
                const active = projectRef.current === item.id;
                const label = item.title || '未命名';
                const incomplete = !item.thread?.length && !item.pendingPrompt;
                return (
                  <button
                    type="button"
                    className="ch-item"
                    key={item.id}
                    data-project-id={item.id}
                    aria-current={active ? 'true' : undefined}
                    onClick={() => switchConversation(item.id)}
                    title={label}
                  >
                    {item.image ? <img className="ch-cover" src={item.image} alt="" /> : <Icon name="chat" size={16} />}
                    <span className="ch-item-title">{label}</span>
                    {!active && item.pendingPrompt && <span className="ch-detail">未完成</span>}
                    {incomplete && <span className="ch-detail">{item.image ? '仅图片' : item.prompt ? '仅描述' : '仅标题'}</span>}
                    {active && <span className="ch-detail">当前</span>}
                  </button>
                );
              })}
              {filteredHistory.length === 0 && (
                <div className="ch-empty">{query ? '没有匹配的对话' : '暂无历史对话'}</div>
              )}
            </div>
          </div>
        )}

        <main className="chat-scroll">
          <div className="chat-thread">
            {project?.missingThread && thread === project.thread && (
              <div className="chat-empty legacy">
                <div className="chat-empty-icon"><Icon name="clock" size={18} /></div>
                <h2>{project.pages.length ? '这条记录只保留了图片' : '这条历史任务没有保存结果'}</h2>
                <p>{project.pages.length
                  ? '原对话没有被保存，可以选择下方的图片继续修改。'
                  : project.draftText
                    ? '图片和回复没有被保存。原始描述已放回输入框，你可以修改后再发送。'
                    : '这条记录只保留了项目名称。输入设计需求后就可以继续。'}</p>
              </div>
            )}
            {!thread.length && !project?.missingThread && (
              <div className="chat-empty">
                <div className="chat-empty-icon"><Icon name="spark" size={18} /></div>
                <h2>开始一个新的设计任务</h2>
                <p>描述你想要的设计，或者从下面挑一个开始。生成结果会自动保存到项目里。</p>
                  <div className="chat-empty-chips">
                    {['圣诞品牌海报', '高转化电商主图', '宠物头像插画', '社交媒体封面'].map((t) => (
                      <button key={t} type="button" onClick={() => setDraft(t)}>
                        {t}
                      </button>
                    ))}
                  </div>
              </div>
            )}
            {thread.map((m) => (
              <Message
                key={m.id}
                m={m}
                openRuns={openRuns}
                now={now}
                onToggleRun={(id, next) => setOpenRuns((s) => ({ ...s, [id]: next }))}
                askHandlers={askHandlers}
                onOpenPage={openPageForResult}
                currentPageId={current?.id || null}
                onEditPage={selectPageForEdit}
                editPageId={editSource?.pageId || null}
                onCheckOriginal={checkImageOriginal}
                checkingOriginal={checkingOriginal || busy}
              />
            ))}
            {project?.interrupted && thread === project.thread && (
              <p className="ch-resume-note">上次请求尚未保存结果。你可以继续发送消息。</p>
            )}
            <div ref={endRef} />
          </div>
        </main>

        <div className="chat-dock">
          {service === false && <button className="local-chat" onClick={showGuide}>本地模式 · 了解如何启用 AI 或打开画布</button>}
          <div className="chat-composer">
            {editSource && (
              <div className="chat-edit-src">
                <img src={editSource.image} alt="" />
                <div className="chat-edit-src-text">
                  <b>基于这张图修改</b>
                  <span>{editSource.title}</span>
                </div>
                <button
                  type="button"
                  aria-label="取消基于这张修改"
                  onClick={() => setEditSource(null)}
                >
                  <Icon name="close" size={11} />
                </button>
              </div>
            )}
            {refs.length > 0 && (
              <div className="chat-attach-row">
                {refs.map((ref, i) => (
                  <div className="chat-attach" key={i}>
                    <img src={ref.dataUrl} alt={ref.name || `参考图 ${i + 1}`} />
                    <button
                      type="button"
                      className="chat-attach-x"
                      aria-label="移除参考图"
                      onClick={() => setRefs((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Icon name="close" size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <textarea
              ref={composerRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              maxLength={2000}
              rows={2}
              placeholder={
                editSource
                  ? '描述要怎么改这张图，例如「把背景换成海边」'
                  : '描述设计需求，Shift + Enter 换行'
              }
              aria-label="请描述你的设计需求"
            />
            <div className="chat-composer-bar">
              <button
                className="chat-plus"
                aria-label="添加参考图"
                onClick={() => pickAssets(modeInfo(mode).maxReferences - refs.length).then(addRefFiles).catch(e => setToast(e.message))}
              >
                <Icon name="plus" size={18} />
              </button>
              <button
                className="chat-plus chat-paste"
                aria-label="粘贴图片"
                title="粘贴剪贴板中的图片"
                onClick={pasteToStage}
              >
                <Icon name="image" size={16} strokeWidth={1.7} />
              </button>
              <div className="chat-composer-right">
                <ModelPicker
                  placement="up"
                  mode={mode}
                  onModeChange={setMode}
                />
                <button
                  className="chat-send"
                  disabled={busy || checkingOriginal || readingRefs || !draft.trim()}
                  aria-label={checkingOriginal ? '正在核对原任务' : busy ? '生成中' : '发送'}
                  onClick={send}
                >
                  <Icon name={busy ? 'clock' : 'sendUp'} size={18} strokeWidth={1.8} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>

      <section className="wk-stage" aria-label="画布">
        <div className="wk-stage-top">
          <div className="wk-pages" role="tablist" aria-label="页面">
            {pages.map((p, i) => (
              <button
                key={p.id}
                role="tab"
                aria-selected={page === i}
                className={`wk-page-tab${page === i ? ' on' : ''}`}
                onClick={() => setPage(i)}
              >
                <Icon name="pageTile" size={13} strokeWidth={2} />
                页面 {i + 1}
              </button>
            ))}
            <button
              className="wk-stage-icon"
              aria-label="新建页面"
              onClick={() => {
                const id = `p${Date.now()}`;
                setPages((ps) => [...ps, { id, image: null, meta: null }]);
                setPage(pages.length);
              }}
            >
              <Icon name="plus" size={16} />
            </button>
          </div>
          <div className="wk-stage-top-right">
            {current?.image && (
              <a
                className="wk-stage-icon"
                href={current.image}
                download={`design-${page + 1}.${current.image.startsWith('data:image/jpeg') ? 'jpg' : 'png'}`}
                aria-label="下载图片"
              >
                <Icon name="download" size={16} />
              </a>
            )}
          </div>
        </div>
        <div className="wk-stage-canvas">
          <StageBoard
            ref={stageRef}
            image={current?.image || null}
            meta={current?.meta || null}
            zoom={zoom}
            sourceKey={current?.id || 'none'}
            pasteSignal={pasteSignal}
            pasteImage={pasteImage}
            caption={current?.meta
              ? [current.meta.model, current.meta.size, MODES[mode] && `${MODES[mode].label}模式`].filter(Boolean).join(' · ')
              : ''}
            onCommit={(nextImage, nextMeta) => {
              const pageId = current.id;
              const next = pagesRef.current.map((p) => p.id === pageId
                ? { ...p, image: nextImage, meta: nextMeta || p.meta }
                : p);
              pagesRef.current = next;
              setPages(next);
              if (nextImage) saveStageEdit(nextImage, { pageId, index: page, meta: nextMeta });
            }}
            onSendToChat={handleStageSend}
            onToast={setToast}
          />
        </div>
        <div className="wk-stage-bottom">
          <div className="wk-tools">
            {[
              ['cursor', '选择'],
              ['comment', '评论'],
              ['brush', '涂鸦'],
              ['imageGen', '图像生成'],
            ].map(([icon, label], i) => (
              <button key={label} className={`wk-tool${i === 0 ? ' on' : ''}`} onClick={async () => {
                if (i === 0) { setToast('点击图片选择图层，右键查看更多操作'); return; }
                if (i === 3) { composerRef.current?.focus(); return; }
                if (await prepareToLeave()) onClose(pagesRef.current, pageRef.current, title, i);
              }}>
                <Icon name={icon} size={17} />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <span className="wk-ai">{current?.meta?.model || '画布'}</span>
          <div className="wk-zoom" aria-label="缩放">
            <button
              className="wk-stage-icon"
              aria-label="缩小"
              onClick={() => setZoom((z) => Math.max(30, z - 10))}
            >
              <span className="wk-zoom-glyph">−</span>
            </button>
            <span className="wk-zoom-val">{zoom}%</span>
            <button
              className="wk-stage-icon"
              aria-label="放大"
              onClick={() => setZoom((z) => Math.min(150, z + 10))}
            >
              <span className="wk-zoom-glyph">＋</span>
            </button>
          </div>
        </div>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
