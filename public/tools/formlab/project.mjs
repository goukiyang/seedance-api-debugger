import { roles, orientations } from './routing.mjs';
import { validateFlow } from './workflow.mjs';
import { restoreImageGeneration } from './flow-status.mjs';
import { matchDirection, matchLabels, interruptMatches } from './cross-view.mjs';
export const uid = () => crypto.randomUUID();
const defaults = {
  faces: 'auto',
  texture: 'auto',
  uv: 'auto',
  priority: 'detail',
  scope: 'auto',
  modelService: 'auto',
  viewsService: 'auto',
  region: 'global',
};
export const newProject = (title = '未命名项目') => ({
  version: 1,
  canvasVersion: 2,
  id: uid(),
  title,
  assets: [],
  parts: [],
  models: [],
  jobs: [],
  settings: { ...defaults },
  stage: 'concept',
  active: null,
  group: null,
  part: null,
});
const demoLayout = {
  concept: [0, 0, 328],
  front: [438, 28, 272],
  right: [732, 28, 272],
  back: [1026, 28, 272],
  line: [0, 900, 250],
};
const demoNotes = {
  body: ['机体中央', '承载传感器和行走机构的外壳。'],
  optics: ['机体正面', '朝前的镜头与传感组件。'],
  pack: ['机体背面', '安装在背部的动力模块。'],
  legs: ['机身下方', '连接机体与足部的关节和支架。'],
  feet: ['底部', '与地面接触的支撑部件。'],
  antenna: ['机体顶部', '顶部伸出的通信组件。'],
};
export async function example() {
  const base = './assets/demo/character/';
  const response = await fetch(base + 'manifest.json');
  if (!response.ok) throw new Error('角色示例素材未能加载，请重新打开示例。');
  const manifest = await response.json();
  const p = newProject(manifest.title);
  p.example = 'cartographer';
  p.group = 'cartographer';
  let x = 0;
  for (const role of ['concept', 'front', 'right', 'back', 'line']) {
    const view = role === 'line' ? 'concept' : role;
    const size = role === 'concept' ? 390 : role === 'line' ? 270 : 352;
    p.assets.push({
      id: 'cartographer-' + role,
      group: p.group,
      role,
      name: role === 'concept' ? manifest.title + ' · 角色原画' : roles[role],
      src: base + role + '.png',
      w: manifest.width,
      h: manifest.height,
      x: role === 'line' ? 0 : x,
      y: role === 'line' ? 550 : role === 'concept' ? 0 : 19,
      size,
      ext: 'PNG',
      proposals: manifest.parts
        .filter((part) => manifest.visible[view].includes(part.code))
        .map((part) => ({
          semantic: part.key,
          name: part.name,
          position: part.position,
          description: part.description,
          mask: { map: base + 'masks/' + view + '.png', code: part.code },
        })),
    });
    x += Math.ceil((size * manifest.width) / manifest.height) + (role === 'concept' ? 90 : 28);
  }
  p.active = p.assets[0].id;
  return p;
}
let dbPromise;
function database() {
  if (!dbPromise)
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('formlab-workshop-v1', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('workspace');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return dbPromise;
}
export async function getSaved(key = 'project') {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace'), store = tx.objectStore('workspace');
    const record = store.get(key);
    const focus = key.startsWith('doc/') ? store.get('focus/' + key.slice(4)) : null;
    tx.oncomplete = () => {
      const value = record.result;
      if (value && focus?.result) Object.assign(value, focus.result);
      resolve(value);
    };
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
export async function saveWorkspace(snapshot, recent, lastId, focusId = null) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite'),
      store = tx.objectStore('workspace');
    // A selection change writes four fields. The next full save folds them back into the document.
    if (focusId) store.put(snapshot, 'focus/' + focusId);
    else {
      store.put(snapshot, 'doc/' + snapshot.id);
      store.delete('focus/' + snapshot.id);
    }
    store.put(recent, 'recent');
    store.put(lastId, 'last');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
export async function putSaved(value, key = 'project') {
  const db = await database();
  return new Promise((r, j) => {
    const tx = db.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put(value, key);
    tx.oncomplete = () => r();
    tx.onerror = () => j(tx.error);
    tx.onabort = () => j(tx.error);
  });
}
export const current = (p) => p.assets.find((a) => a.id === p.active);
export const family = (p) => p.assets.filter((a) => a.group === p.group);
export const partsOf = (p) => p.parts.filter((a) => a.group === p.group);
export const viewsOf = (p) => family(p).filter((a) => orientations.includes(a.role));
export function addAsset(p, source, role, group, name) {
  const size = orientations.includes(role) ? 272 : role === 'line' ? 250 : 328;
  const siblings = p.assets.filter((a) => a.group === group && !a.generatedPiece);
  // Keep each reference family in its own horizontal lane.
  const y = siblings[0]?.y ?? (p.assets.length ? Math.max(...p.assets.map((a) => a.y + a.size)) + 130 : 0);
  const row = p.assets.filter((a) => a.y < y + size + 30 && a.y + a.size > y - 30);
  const x = row.length ? Math.max(...row.map((a) => a.x + a.size * Math.min(1, a.w / a.h))) + 46 : 0;
  const asset = {
    ...source,
    id: uid(),
    role,
    group,
    name,
    x,
    y,
    size,
  };
  p.assets.push(asset);
  return asset;
}
export function validateProject(raw) {
  if (
    !raw ||
    raw.version !== 1 ||
    !Array.isArray(raw.assets) ||
    !Array.isArray(raw.parts) ||
    !Array.isArray(raw.models) ||
    !Array.isArray(raw.jobs)
  )
    throw new Error('请选择 FormLab 导出的 .formlab 工程文件');
  const image =
    /^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+|\.\/assets\/demo\/(?:character\/)?(?:concept|line|front|right|back)\.png)$/;
  const validMask = (m) => {
    if (!m || typeof m !== 'object') return false;
    if (m.fillSrc != null && (typeof m.fillSrc !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(m.fillSrc))) return false;
    if (m.src) return image.test(m.src);
    if (m.map)
      return (
        /^\.\/assets\/demo\/(?:character\/)?masks\/(concept|front|right|back)\.png$/.test(m.map) &&
        Number.isInteger(m.code)
      );
    return (
      Array.isArray(m.polygons) &&
      m.polygons.every(
        (ring) =>
          Array.isArray(ring) &&
          ring.every(
            (pt) =>
              Array.isArray(pt) && pt.length === 2 && pt.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
          ),
      )
    );
  };
  const ids = new Set();
  for (const a of raw.assets) {
    if (
      !image.test(a.src) ||
      !Object.hasOwn(roles, a.role) ||
      !a.id ||
      ids.has(a.id) ||
      !a.group ||
      ![a.x, a.y, a.w, a.h, a.size].every(Number.isFinite) ||
      a.w <= 0 ||
      a.h <= 0 ||
      a.size <= 0
    )
      throw new Error('工程图像或画布坐标无效');
    if (a.proposals != null && (!Array.isArray(a.proposals) || a.proposals.some((v) => !validMask(v?.mask))))
      throw new Error('候选轮廓数据无效');
    if (a.splitLog?.kind === 'part-images' &&
        ![a.splitLog.pieceIds, a.splitLog.pendingIds].every((list) =>
          Array.isArray(list) && list.every((id) => typeof id === 'string')))
      throw new Error('部件生成记录无效');
    ids.add(a.id);
  }
  for (const part of raw.parts) {
    if (!part.id || !part.masks || typeof part.masks !== 'object') throw new Error('部件数据无效');
    for (const [id, mask] of Object.entries(part.masks))
      if (!ids.has(id) || !validMask(mask)) throw new Error('部件蒙版无效');
    const session = part.viewMatch;
    if (session) {
      const front = raw.assets.find(
        (a) =>
          a.id === session.sourceId &&
          a.group === part.group &&
          a.role === 'front' &&
          !a.partId &&
          !a.generatedPiece,
      );
      if (!front || !part.masks[front.id]) {
        delete part.viewMatch;
        continue;
      }
      if (!session.views || typeof session.views !== 'object' || Array.isArray(session.views))
        throw new Error('跨视图核对数据无效');
      for (const [id, entry] of Object.entries(session.views)) {
        const a = raw.assets.find(
          (v) => v.id === id && v.group === front.group && !v.partId && !v.generatedPiece,
        );
        if (!a || !['right', 'left', 'side', 'back'].includes(matchDirection(a))) {
          delete session.views[id];
          continue;
        }
        if (!entry || !Object.hasOwn(matchLabels, entry.state) || (entry.mask && !validMask(entry.mask)))
          throw new Error('跨视图候选选区无效');
        if (part.masks[id] && !entry.edited) session.views[id] = { state: 'confirmed' };
        else if ((entry.state === 'ready' && !entry.mask) || (entry.state === 'confirmed' && !part.masks[id]))
          session.views[id] = { state: 'retry' };
      }
    }
  }
  if (
    raw.models.some(({ format, src }) => {
      if (format === 'fbx') return !/^data:application\/octet-stream;base64,[A-Za-z0-9+/=]+$/.test(src);
      if (format !== undefined && format !== 'glb') return true;
      return src !== './assets/demo/robot.glb' &&
        !/^data:(?:model\/gltf-binary|application\/octet-stream);base64,[A-Za-z0-9+/=]+$/.test(src);
    })
  )
    throw new Error('模型文件格式不受支持');
  const validVector = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  if (raw.models.some(({ assembly }) => assembly && (
    !Array.isArray(assembly.components) || assembly.components.length < 2 ||
    assembly.components.some((part) => typeof part?.name !== 'string' || typeof part.partId !== 'string' ||
      !Array.isArray(part.views) || !part.views.every((view) => ['front', 'right', 'back', 'left'].includes(view)) ||
      !validVector(part.center) || !validVector(part.size))
  ))) throw Error('工程组装部件数据无效');
  const clean = { ...newProject(), ...raw, settings: { ...defaults, ...raw.settings } };
  if (!['concept', 'views', 'model'].includes(clean.stage)) clean.stage = 'concept';
  if (raw.canvasVersion !== 2) {
    clean.assets = clean.assets.map((a) => ({ ...a }));
    clean.parts = clean.parts.map((v) => ({ ...v }));
    const legacyDemo = {
      concept: [0, 0, 344],
      line: [421, 66, 204],
      front: [0, 0, 235],
      right: [285, 0, 235],
      back: [570, 0, 235],
    };
    const untouchedDemo =
      clean.assets.length === 5 &&
      clean.assets.every(
        (a) => a.id === 'demo-' + a.role && legacyDemo[a.role]?.every((v, i) => v === [a.x, a.y, a.size][i]),
      );
    if (untouchedDemo) {
      for (const a of clean.assets) [a.x, a.y, a.size] = demoLayout[a.role];
    } else {
      // Old projects used separate coordinate spaces for artwork and each view group.
      const placed = clean.assets.filter((a) => !orientations.includes(a.role));
      const views = clean.assets.filter((a) => orientations.includes(a.role));
      for (const g of new Set(views.map((a) => a.group))) {
        const row = views.filter((a) => a.group === g);
        const right = placed.length ? Math.max(...placed.map((a) => a.x + a.size)) + 75 : 0;
        const shift = right - Math.min(...row.map((a) => a.x));
        for (const a of row) a.x += shift;
        placed.push(...row);
      }
    }
    clean.canvasVersion = 2;
    for (const part of clean.parts) {
      if (part.origin === '示例标注' && demoNotes[part.id])
        [part.position, part.description] = demoNotes[part.id];
    }
  }
  for (const a of clean.assets) {
    const log = a.splitLog;
    if (!log?.running) continue;
    if (log.kind === 'part-images') {
      log.running = false;
      log.text = '部件生图已中断，已完成 ' + log.pieceIds.length + ' 张';
      log.error = log.pendingIds.length
        ? '已完成的部件图已保留。' + (log.inFlight ? '上次请求可能已计费，请核对 Gemini 用量后继续。' : '')
        : '';
      delete log.inFlight;
    } else Object.assign(log,{running:false,text:'识别已中断',error:'重新识别可继续处理这张图片。'});
  }
  if (raw.active !== null && !ids.has(clean.active)) clean.active = clean.assets[0]?.id ?? null;
  const groupExists = clean.assets.some((a) => a.group === raw.group) || clean.models.some((m) => m.group === raw.group);
  clean.group = current(clean)?.group ?? (groupExists ? raw.group : null);
  for (const j of clean.jobs)
    if (j.state === 'preparing' || j.state === 'submitting')
      Object.assign(j, {
        state: 'uncertain',
        error: '提交曾中断，请先在供应商任务记录中确认，避免重复计费。',
      });
  validateFlow(clean);
  for (const n of clean.flow?.nodes || []) {
    if (n.type === 'generate') { n.generation = restoreImageGeneration(n.generation); continue; }
    if (n.generation?.state !== 'running') continue;
    if (n.type === 'assemble')
      n.generation = { state: 'paused', label: '组装已中断', detail: '可以重新执行自动对齐并组装。' };
    if (n.type === 'split')
      Object.assign(n.generation,{state:'paused',label:'拆件处理已中断',detail:'请打开图片拆件查看已有结果并继续。'});
  }
  interruptMatches(clean);
  return clean;
}
