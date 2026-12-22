import { storageKey } from '../lib/base';
import { useEffect, useState } from 'react';
import { prepareLayer } from './media';
import { uid } from './layers';

// Pinned legacy key (same reason as lib/auth.js): a rename here would orphan
// every draft and recent-project list already sitting in a visitor's browser.
const KEY = storageKey('lovart_projects');
const MAX = 12;
let works = [];
const hiddenWorks = () => JSON.parse(localStorage.getItem(storageKey('hidden_works')) || '[]');
export function setWorks(items) {
  const hidden = new Set(hiddenWorks());
  works = items.map(work => ({
    ...work, id: 'sd2-' + work.taskId, pages: [{ id: work.taskId, image: work.image, meta: work }],
  })).filter(item => !hidden.has(item.id));
}

function listProjects() {
  let list = [];
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) list = parsed.filter(item => item?.id);
  } catch { /* Server works remain available when local storage is full. */ }
  const known = new Set(list.flatMap(p => [p.image, ...((p.pages || []).map(page => page?.image))]));
  return [...list, ...works.filter(work => !known.has(work.image) && !list.some(item => item.id === work.id))]
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

// The first view a returning visitor opens may be the home sidebar. Migrate
// there too, then track changes from this tab, other tabs and back navigation.
export function useProjects() {
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    const refresh = () => setProjects(listProjects());
    const onStorage = (event) => {
      if (event.key === KEY || event.key === null) refresh();
    };
    const onShow = (event) => {
      if (event.persisted) refresh();
    };
    setProjects(seedFromChatHistory());
    window.addEventListener('lovart-projects', refresh);
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('lovart-projects', refresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  return projects;
}

function getProject(id) {
  if (!id) return null;
  return listProjects().find((p) => p.id === id) || null;
}

// The sidebar, direct project URLs and the in-canvas history picker all open
// the same snapshot. Older single-image projects only stored a cover.
export function getConversation(id) {
  const saved = getProject(id);
  return saved ? restoreConversation(saved) : null;
}

function restoreConversation(saved) {
  const title = String(saved.title || '').trim() || '未命名';
  const messages = Array.isArray(saved.thread) ? saved.thread.filter(Boolean) : [];
  const results = messages.filter((m) => m.role === 'result');
  // Keep the original positions until the cards have been matched. An older
  // result may have lost its image while a later one still has a cover.
  let frames = Array.isArray(saved.pages) ? saved.pages : [];
  if (!frames.length) {
    frames = results.map((result, i) => ({
      id: result.pageId,
      image: i === results.length - 1 && saved.image ? saved.image : result.image,
      meta: { model: result.model || '历史项目', title },
    }));
    if (!frames.length && saved.image) frames.push({ image: saved.image, meta: { model: '历史项目', title } });
  }
  const slots = frames.map((p, i) => typeof p?.image === 'string' && p.image
    ? { ...p, id: p.id || results[i]?.pageId || `p${i + 1}` }
    : null);
  const pages = slots.filter(Boolean);
  const linked = new Set();
  let index = 0;
  const thread = messages.map((m) => {
    if (m.role !== 'result') return m;
    const page = m.pageId ? pages.find((p) => p.id === m.pageId) : slots[index];
    index += 1;
    if (!page || m.missingImage) return { ...m, pageId: null, image: null, missingImage: true };
    linked.add(page.id);
    return { ...m, pageId: page.id, image: page.image };
  });
  // Image-only records and pasted pages also need a way to select the picture
  // on narrow screens, where the stage and its page tabs are hidden.
  for (const p of pages) {
    if (!linked.has(p.id)) {
      thread.push({ id: `saved-${p.id}`, role: 'result', pageId: p.id, image: p.image, model: '已保存的图片' });
    }
  }
  if (saved.pendingPrompt) {
    thread.push({ id: `pending-${saved.updatedAt}`, role: 'user', text: saved.pendingPrompt });
  }
  return {
    id: saved.id,
    title,
    pages,
    thread,
    draftText: !messages.length ? saved.pendingPrompt || saved.prompt || '' : '',
    missingThread: !messages.length && !saved.pendingPrompt,
    interrupted: Boolean(saved.pendingPrompt),
  };
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.filter(item => !works.includes(item))));
    window.dispatchEvent(new Event('lovart-projects'));
    return true;
  } catch (e) {
    return false;
  }
}

// Retry a full store by dropping only redundant copies. A result card may be
// the only place an older image exists, and unrelated projects must survive.
function writeSnapshots(list) {
  if (write(list)) return true;
  return write(list.map((project) => {
    if (!Array.isArray(project.thread)) return project;
    const last = project.thread.findLast((m) => m?.role === 'result');
    const thread = project.thread.map((m) => {
      if (m?.role !== 'result' || !m.image) return m;
      const source = project.pages?.length
        ? project.pages.find((p) => m.pageId && p?.id === m.pageId)?.image
        : m === last && project.image;
      return source === m.image ? { ...m, image: undefined } : m;
    });
    return { ...project, thread };
  }));
}

// Called when a task starts: the project shows up in history immediately,
// even before (or without) a picture.
export function beginProject({ id, title, prompt }) {
  const pid = id || uid('prj');
  const now = Date.now();
  const list = listProjects();
  const existing = list.find((p) => p.id === pid);
  const entry = existing
    ? { ...existing, title: existing.title || title || '未命名', updatedAt: now }
    : { id: pid, title: title || '未命名', image: null, thread: null, updatedAt: now };
  // A page reload can interrupt any turn, including a follow-up. Keep the
  // actual request separate until the corresponding messages are committed.
  if (prompt) entry.pendingPrompt = prompt;
  const next = [entry, ...list.filter((p) => p.id !== pid)].slice(0, MAX);
  writeSnapshots(next);
  return pid;
}

// A stored thread must not carry full-size images around. Each result card is
// tied to the page it was rendered on, so earlier pictures stay recognizable.
function compactThread(thread, pages) {
  if (!Array.isArray(thread)) return [];
  return thread.map((m) => {
    const copy = { ...m };
    if (copy.role === 'result') {
      // Both restored and newly generated cards have explicit page IDs. Never
      // substitute the next retained page for a result outside the window.
      const page = copy.pageId && pages.find((p) => p.id === copy.pageId);
      copy.image = page?.image || null;
      if (!page) copy.missingImage = true;
    }
    if (Array.isArray(copy.refs)) {
      copy.refs = copy.refs.map((r) => {
        const source = r?.pageId && pages.find((p) => p.id === r.pageId);
        const preview = r?.pageId ? source?.image : r?.thumbnail || r?.dataUrl;
        return { name: r?.name || '参考图', pageId: r?.pageId, assetId: r?.assetId, dataUrl: preview?.startsWith('/api/') ? preview : null };
      });
    }
    copy.pending = false;
    if (copy.status === 'running' || copy.status === 'thinking' || copy.status === 'analyzing') {
      copy.status = copy.imageRequestId ? 'uncertain' : 'error';
      copy.endedAt ||= Date.now();
    }
    if (Array.isArray(copy.steps)) {
      copy.steps = copy.steps.map((s) => ({ ...s, status: s.status === 'running' ? 'done' : s.status }));
    }
    return copy;
  });
}

// Awaiting clarification and failed turns have no final image to trigger
// finishProject. Persist the transcript without replacing the saved artwork.
export function saveProjectThread(id, thread) {
  const list = listProjects();
  const entry = list.find((p) => p.id === id);
  if (!entry) return false;
  entry.thread = compactThread(thread, restoreConversation(entry).pages);
  delete entry.pendingPrompt;
  delete entry.prompt;
  entry.updatedAt = Date.now();
  return writeSnapshots(list);
}

const MAX_PAGES = 6;

function storedFrame(id, image, meta) {
  return {
    id,
    image,
    meta: meta ? { taskId: meta.taskId, assetId: meta.assetId, model: meta.model || '', size: meta.size || '', title: meta.title || '' } : null,
  };
}

async function storePages(pages) {
  const list = Array.isArray(pages) ? pages.filter((p) => p?.image).slice(-MAX_PAGES) : [];
  const out = [];
  for (const p of list) {
    out.push(storedFrame(p.id, await prepareLayer(p.image), p.meta));
  }
  return out;
}

export async function finishProject({ id, title, image, thread, pages }) {
  if (!id || !image) return false;
  let stored = null;
  let storedPages = [];
  try {
    stored = await prepareLayer(image);
    storedPages = await storePages(pages);
  } catch (e) {
    return false;
  }
  const list = listProjects();
  const existing = list.find((p) => p.id === id) || { id, title: title || '未命名' };
  const entry = {
    ...existing,
    title: existing.title || title || '未命名',
    image: stored,
    prompt: undefined,
    pendingPrompt: undefined,
    // A single picture is already covered by `image`; several frames are kept
    // so every generated result can be reopened from the conversation.
    pages: storedPages.length > 0 ? storedPages : null,
    thread: compactThread(thread, storedPages),
    updatedAt: Date.now(),
  };
  return writeSnapshots([entry, ...list.filter((p) => p.id !== id)].slice(0, MAX));
}

export function removeProject(id) {
  const entry = getProject(id);
  const removed = [entry?.image, ...(entry?.pages || []).map(page => page.image)];
  const hidden = works.filter(work => removed.includes(work.image)).map(work => work.id);
  if (hidden.length) {
    localStorage.setItem(storageKey('hidden_works'), JSON.stringify([...hiddenWorks(), ...hidden]));
    works = works.filter(work => !hidden.includes(work.id));
  }
  const next = listProjects().filter((p) => p.id !== id);
  return write(next);
}

export function renameProject(id, title) {
  const name = String(title || '').trim().slice(0, 60);
  if (!id || !name) return false;
  const list = listProjects();
  const existing = list.find((p) => p.id === id);
  if (!existing) return false;
  const next = [{ ...existing, title: name }, ...list.filter((p) => p.id !== id)].slice(0, MAX);
  return write(next);
}

// Layer edits made on the conversation stage must survive a reload: store the
// uploaded composite and keep the matching frame and
// result card in step.
export async function updateProjectImage({ id, image, pageId, index, meta }) {
  if (!id || !pageId || !image) return false;
  let stored;
  try {
    stored = await prepareLayer(image);
  } catch (e) {
    return false;
  }
  const list = listProjects();
  const existing = list.find((p) => p.id === id);
  if (!existing) return false;
  // Start with exactly the same frames the user opened, including old records
  // with just a cover. An unknown ID is a new page, never a positional edit.
  const { pages, thread } = restoreConversation(existing);
  const at = pages.findIndex((p) => p.id === pageId);
  const frame = storedFrame(pageId, stored, meta || pages[at]?.meta);
  if (at < 0) pages.splice(index ?? pages.length, 0, frame);
  else pages[at] = frame;
  const retained = pages.slice(-MAX_PAGES);
  const entry = {
    ...existing,
    pages: retained,
    image: retained[retained.length - 1].image,
    updatedAt: Date.now(),
  };
  // Do not save synthetic cards or an interrupted user request as actual turns.
  if (Array.isArray(existing.thread)) {
    entry.thread = existing.thread.filter(Boolean).map((m, i) => {
      if (m.role !== 'result') return m;
      const key = thread[i].pageId;
      if (!retained.some((p) => p.id === key)) return { ...m, missingImage: true, image: null };
      return { ...m, pageId: key, image: key === pageId ? stored : m.image };
    });
  }
  return writeSnapshots([entry, ...list.filter((p) => p.id !== id)]);
}

// One-time backfill: chats that predate the project store still show up in
// the history list, using the prompts ChatView already remembers.
function seedFromChatHistory() {
  try {
    const list = listProjects();
    if (localStorage.getItem(storageKey('lovart_projects_seeded'))) return list;
    if (!list.length) {
      const hist = JSON.parse(localStorage.getItem(storageKey('lovart_history')) || '[]');
      if (!Array.isArray(hist) || !hist.length) return list;
      const seen = new Set();
      const entries = hist
        .filter((h) => typeof h?.prompt === 'string' && h.prompt.trim())
        .sort((a, b) => (b.time || 0) - (a.time || 0))
        .filter((h) => {
          const key = h.prompt.trim();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, MAX)
        .map((h) => ({
          id: `hp_${h.id || Math.random().toString(36).slice(2)}`,
          title: String(h.title || h.prompt).slice(0, 48),
          image: null,
          prompt: h.prompt,
          thread: null,
          updatedAt: h.time || 0,
        }));
      if (!entries.length || !write(entries)) return list;
      list.push(...entries);
    }
    // Once projects exist, deleting the last one must not bring old chats back.
    localStorage.setItem(storageKey('lovart_projects_seeded'), '1');
    return list;
  } catch (e) {
    return listProjects();
  }
}
