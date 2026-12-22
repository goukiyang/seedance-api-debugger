import { AuthError, type SessionUser } from '@/lib/auth/session';
import { kvImageBytes, kvImageReference, kvUseAsset, registerKvImage } from './media';
import { kvId, listKvDocuments, listKvVersions, readKvDocument, restoreKvVersion, saveKvDocument } from './store';
import type { JsonObject, KvImageReference } from './types';

const recordKinds = new Set(['work', 'draft', 'tpl', 'role', 'combo']);

function kind(value: unknown) {
  if (typeof value !== 'string' || !recordKinds.has(value)) throw new AuthError('作品记录类型无效', 400);
  return value;
}

function rowFrom(document: Awaited<ReturnType<typeof readKvDocument>>) {
  return { ...document.data, _revision: document.revision };
}

function references(value: unknown, found: KvImageReference[] = []) {
  if (!value || typeof value !== 'object') return found;
  if (Array.isArray(value)) {
    for (const item of value) references(item, found);
    return found;
  }
  const object = value as JsonObject;
  if (object.$pic) {
    if (typeof object.$pic !== 'string' || object.$referenceImageId !== undefined && typeof object.$referenceImageId !== 'string') {
      throw new AuthError('图片引用无效，已保留上一版本', 400);
    }
    found.push({ $pic: object.$pic, ...(object.$referenceImageId ? { $referenceImageId: object.$referenceImageId } : {}) });
    return found;
  }
  for (const item of Object.values(object)) references(item, found);
  return found;
}

function cleanRow(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AuthError('记录内容无效', 400);
  const row = { ...(value as JsonObject) };
  delete row._revision;
  return row;
}

async function documentById(user: SessionUser, idValue: unknown, kindValue?: unknown) {
  const id = kvId(idValue);
  const candidates = typeof kindValue === 'string' ? [kind(kindValue)]
    : recordKinds.has(id.split(':', 1)[0]) ? [id.split(':', 1)[0], ...Array.from(recordKinds)]
      : Array.from(recordKinds);
  for (const recordKind of Array.from(new Set(candidates))) {
    try { return await readKvDocument(user.id, recordKind, id); }
    catch (error) { if ((error as { status?: number }).status !== 404) throw error; }
  }
  throw new AuthError('设计记录不存在或无权读取', 404);
}

// A combo is a reusable selection, never a work snapshot or a generation receipt.
function comboRow(row: JsonObject): JsonObject {
  const f = row.fields;
  const invalid = () => new AuthError('组合信息不完整，请保留当前草稿并重新选择', 400);
  if (row.schema !== 1 || !row.id.startsWith('combo:') || typeof row.name !== 'string' || !row.name.trim() ||
      !f || !Array.isArray(f.heroes) || !Array.isArray(f.refs) || f.refs.length > 8 || f.heroes.length + f.refs.length > 10 ||
      !Array.isArray(f.comboLocks) || f.comboLocks.length !== 3 || !f.comboLocks.every((v: unknown) => typeof v === 'boolean') ||
      !Number.isInteger(f.tpl) || f.tpl < 0 || f.tpl >= 12 || !Number.isInteger(Number(f.size)) || +f.size < 0 || +f.size >= 12) throw invalid();
  const asset = (r: KvImageReference) => {
    if (!r || typeof r.$pic !== 'string' || !r.$pic) throw invalid();
    return { $pic: r.$pic, ...(r.$referenceImageId ? { $referenceImageId: r.$referenceImageId } : {}) };
  };
  const fields: JsonObject = {
    heroes: f.heroes.map(asset),
    refs: f.refs.map((r: JsonObject) => ({ type: String(r.type || '意向').slice(0, 24), src: asset(r.src) })),
    comboLocks: f.comboLocks,
    title: String(f.title ?? '').slice(0, 80), sub: String(f.sub ?? '').slice(0, 120),
    titleLocal: !!f.titleLocal, ideas: Array.isArray(f.ideas) ? f.ideas.filter((v: unknown) => typeof v === 'string') : [],
    tpl: f.tpl, size: +f.size, custom: null, temp: null, hall: !!f.hall, autoLayout: !!f.autoLayout,
  };
  for (const key of ['rx', 'edition', 'style', 'theme', 'autoStyle', 'medium', 'strength', 'brand', 'lettering']) {
    if (['string', 'number', 'boolean'].includes(typeof f[key])) fields[key] = f[key];
  }
  if (f.custom) {
    if (!Array.isArray(f.custom) || f.custom.length !== 2 ||
        !f.custom.every((n: number) => Number.isInteger(n) && n > 0 && n <= 4096) || f.custom[0] * f.custom[1] > 12e6) throw invalid();
    fields.custom = f.custom;
  }
  if (f.temp) {
    if (!Array.isArray(f.temp.boxes) || f.temp.boxes.length !== 5 ||
        !f.temp.boxes.every((box: unknown) => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite))) throw invalid();
    fields.temp = { name: String(f.temp.name || '个人构图'), description: String(f.temp.description || ''),
      boxes: f.temp.boxes, saved: true, hallLayout: !!f.temp.hallLayout };
  }
  return { id: row.id, kind: 'combo', schema: 1, time: row.time, operation: kvId(row.operation), name: row.name.trim().slice(0, 50), fields };
}

async function put(user: SessionUser, input: JsonObject, migrate = false) {
  let row = cleanRow(input.row);
  const id = kvId(row.id), recordKind = kind(row.kind);
  if (!Number.isSafeInteger(row.time) || !row.time || ['work', 'draft'].includes(recordKind) && (!row.st || !Array.isArray(row.batch))) {
    throw new AuthError('作品记录信息不完整', 400);
  }
  if (recordKind === 'combo') row = comboRow(row);
  for (const reference of references(row)) {
    await kvUseAsset(user, { assetId: reference.$pic, referenceImageId: reference.$referenceImageId });
  }
  let current = null;
  try { current = await readKvDocument(user.id, recordKind, id); } catch (error) {
    if ((error as { status?: number }).status !== 404) throw error;
  }
  if (recordKind === 'combo' && current?.archived) throw new AuthError('组合已移除，请另存为新组合', 409);
  if (recordKind === 'combo' && current && current.data.operation === row.operation) return rowFrom(current);
  if (migrate && current) return { ...rowFrom(current), skipped: true };
  if (current?.archived) return { ...row, _revision: current.revision, skipped: true };
  const revision = input.row?._revision;
  if (!Number.isSafeInteger(revision) || revision < 0) {
    if (current) throw new AuthError('此记录需要先读取最新版本，当前草稿保留', 409);
  }
  const saved = await saveKvDocument(user.id, recordKind, id, Number.isSafeInteger(revision) ? revision : 0, row);
  return rowFrom(saved);
}

async function remove(user: SessionUser, idValue: unknown, kindValue: unknown, revision?: number) {
  const id = kvId(idValue);
  let current;
  try { current = await documentById(user, id, kindValue); }
  catch (error) { if ((error as { status?: number }).status === 404) return { ok: true }; throw error; }
  if (current.kind === 'combo' && current.revision !== revision) throw new AuthError('组合已更新，请重新查看后再移除', 409);
  await saveKvDocument(user.id, current.kind, id, current.revision, current.data, true, true);
  return { ok: true };
}

export async function kvLibrary(user: SessionUser, input: JsonObject) {
  const op = input.op;
  if (op === 'media') {
    const registered = await registerKvImage(user, { dataUrl: input.src, name: input.name });
    return { $pic: registered.assetId };
  }
  if (op === 'attach') return kvImageReference(user, { assetId: input.assetId, referenceImageId: input.referenceImageId, src: input.src });
  if (op === 'image') {
    const { asset, bytes } = await kvImageBytes(user, input.hash, input.referenceImageId);
    return `data:${asset.mime_type};base64,${bytes.toString('base64')}`;
  }
  if (op === 'get') {
    try {
      const document = await documentById(user, input.id, input.kind);
      return document.archived ? null : rowFrom(document);
    } catch (error) { if ((error as { status?: number }).status === 404) return null; throw error; }
  }
  if (op === 'list') {
    const recordKind = kind(input.kind);
    // Finished workers may outlive the browser. Reconcile their already-created
    // outputs before showing history; this never submits another generation.
    if (recordKind === 'work') await import('./generation').then(module => module.syncKvDeliveries(user));
    const records = await listKvDocuments(user.id, recordKind);
    if (recordKind === 'combo') return records.map(({ id, data, revision }) => ({ id, name: data.name, time: data.time, _revision: revision }));
    return records.map(rowFrom);
  }
  if (op === 'put') return put(user, input);
  if (op === 'migrate') return put(user, input, true);
  if (op === 'delete') return remove(user, input.id, input.kind, input.revision);
  if (op === 'versions') {
    const recordKind = kind(input.kind), id = kvId(input.id), current = await readKvDocument(user.id, recordKind, id);
    if (current.archived) throw new AuthError('此记录已归档', 409);
    return (await listKvVersions(user.id, recordKind, id)).map(rowFrom);
  }
  if (op === 'restore') return rowFrom(await restoreKvVersion(user.id, kind(input.kind), kvId(input.id), input.version, input.revision));
  if (op === 'delivery-warnings') return import('./generation').then(module => module.listKvDeliveryWarnings(user));
  if (op === 'export') return registerKvImage(user, { dataUrl: input.src, name: input.name || '造境 KV 成品.png' });
  throw new AuthError('未知作品库操作', 400);
}
