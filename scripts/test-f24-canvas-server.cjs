'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const baseline = process.argv.includes('--baseline');
const sourceRef = baseline ? '24e4c097bcea877135c40c6bf14eba48a5ecc055' : process.env.F24_SOURCE_REF;
class AuthError extends Error { constructor(message, status = 403) { super(message); this.status = status; } }
let activeMutationDb = null;
const forbidden = new Proxy({}, { get: (_, key) => {
  if (key === '$transaction' && activeMutationDb) return async work => work(activeMutationDb);
  if (activeMutationDb && ['canvasDocumentMutation', 'canvasDocumentRevision'].includes(key)) return activeMutationDb[key];
  throw Error('unexpected global database access: ' + String(key));
} });
const cache = new Map();
const noCall = new Proxy({}, { get: (_, key) => { if (key === '__esModule') return false; return () => { throw Error('unexpected dependency: ' + String(key)); }; } });
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const name = path.relative(root, file).replaceAll(path.sep, '/');
  let source = sourceRef ? execFileSync('git', ['show', sourceRef + ':' + name], { cwd: root, encoding: 'utf8' }) : fs.readFileSync(file, 'utf8');
  if (name === 'src/lib/canvas-documents.ts') source += '\nexport { duplicateSnapshot as f24DuplicateSnapshot };';
  const module = { exports: {} }; cache.set(file, module);
  const local = id => {
    if (id === '@prisma/client') return { Prisma: { PrismaClientKnownRequestError: class extends Error {} } };
    if (id.endsWith('/prisma') || id === './prisma') return { prisma: forbidden };
    if (id.endsWith('/auth/session') || id === './auth/session') return { AuthError };
    if (id.endsWith('/access/feature-guard')) return { assertInternalOnly: user => { if (user.account_type !== 'internal') throw new AuthError('internal', 403); }, isFeatureAllowed: () => true };
    if (id.endsWith('/image-studio/protected-assets') || id === './image-studio/protected-assets') return { canReadStudioAsset: async (_user, asset, db) => { assert.equal(db, activeDb); return !asset.syntheticProtected; }, studioHiddenAssetUrls: async () => [] };
    if (id.endsWith('/canvas-roles/guard')) return { isRoleCollaborationReadOnly: () => false };
    if (id === 'uuid') return { v4: () => 'synthetic-workspace' };
    if (id.startsWith('node:') || ['crypto', 'fs', 'path', 'dotenv'].includes(id)) return require(id);
    let next = id.startsWith('@/') ? path.join(root, 'src', id.slice(2)) : id.startsWith('.') ? path.resolve(path.dirname(file), id) : null;
    if (!next) return noCall;
    next += path.extname(next) === '.ts' ? '' : '.ts';
    if (['canvas-documents.ts', 'canvas-workspace.ts', 'canvas-reference-inputs.ts', 'canvas-references.ts', 'workspace.ts',
      'permissions.ts', 'site-url.ts', 'public-storage.ts', 'reference-media-policy.ts', 'reference-video-delivery.server.ts',
      'reference-video-delivery-build-mode.ts', 'seedance-models.ts', 'multiview-task-privacy.ts', 'retention.ts',
      'canvas-video-batches-guards.ts', 'canvas-video-batch-contract.ts', 'canvas-video-batches-build-mode.ts',
      'workflow-schema.ts', 'types.ts', 'text-models.ts', 'quality-routing.ts', 'shared-capabilities.ts', 'model-catalog.ts',
      'resolution.ts', 'ratios.ts', 'limits.ts'].includes(path.basename(next))) return load(next);
    return noCall;
  };
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInThisContext('(function(require,module,exports){' + js + '\n})', { filename: file })(local, module, module.exports);
  return module.exports;
}
let activeDb;
const user = { id: 'user-a', role: 'user', account_type: 'internal', status: 'active' };
const snapshot = () => ({ schema: 'ultimate_canvas.v1', schemaVersion: 2, canvas: { nodes: [{ id: 'target', type: 'video', x: 0, y: 0, data: {} }], connections: [] }, context: { project_id: 'project-a', video_card_id: null } });
const document = graph => ({ id: 'document-a', owner_user_id: user.id, project_id: 'project-a', title: 'synthetic',
  status: 'active', revision: 1, schema_version: 2, protocol_version: 2, created_at: new Date(0), updated_at: new Date(0), document_json: JSON.stringify(graph) });
const tests = [], test = (name, run) => tests.push({ name, run });
const docs = load(path.join(root, 'src/lib/canvas-documents.ts'));
if (!baseline && !sourceRef) test('canvas save receipts and revision previews stay read-only and scoped', async () => {
  const graph = snapshot();
  graph.canvas.nodes[0].data = { title: 'Shot 8', prompt: 'new', assetId: 'secret-asset' };
  const archived = snapshot();
  archived.canvas.nodes[0].data = { title: 'Shot 8', prompt: 'old', assetId: 'other-secret-asset' };
  const row = document(graph);
  activeMutationDb = {
    canvasDocumentMutation: { findUnique: async ({ where }) => {
      const key = where.actor_user_id_mutation_id;
      return key.actor_user_id === user.id && key.mutation_id === 'original-save'
        ? { document_id: row.id, response_json: JSON.stringify({ document: { revision: 1 } }), created_at: new Date() } : null;
    } },
    canvasDocumentRevision: { findUnique: async ({ where }) => where.document_id_revision.document_id === row.id
      ? { title: 'Earlier', document_json: JSON.stringify(archived) } : null },
  };
  try {
    assert.deepEqual(await docs.readCanvasSaveReceipt(user, row, 'original-save'), { mutation_id: 'original-save', revision: 1 });
    assert.equal(await docs.readCanvasSaveReceipt({ ...user, id: 'other' }, row, 'original-save'), null);
    assert.equal(await docs.readCanvasSaveReceipt(user, { ...row, id: 'other-document' }, 'original-save'), null);
    const preview = await docs.previewCanvasRevision(row, 0);
    assert.deepEqual(preview.changes, [{ title: 'Shot 8', kind: 'video', change: '内容或引用有变化' }]);
    assert.doesNotMatch(JSON.stringify(preview), /secret-asset/);
    assert.equal(row.revision, 1);
  } finally { activeMutationDb = null; }
});
test('actual lossless document read preserves typed fields without client capability and writes nothing', () => {
  const graph = snapshot(); graph.canvas.nodes[0].data.canvas_references = { version: 1, items: [] };
  const saved = document(graph), before = JSON.stringify(saved);
  assert.equal(docs.canvasDetail(saved, []).document_json, saved.document_json);
  assert.equal(JSON.stringify(saved), before);
  if (!baseline) assert.equal(docs.canvasDetail(saved, []).reference_capability.client_supported, false);
});
test('actual duplicate writer must not discard typed input identity', () => {
  const graph = snapshot(); graph.canvas.nodes[0].data.canvas_references = { version: 1, items: [{ kind: 'audio', role: 'reference', assetId: 'audio-a', sourceVersion: 'a'.repeat(64) }] };
  assert.deepEqual(docs.f24DuplicateSnapshot(graph).canvas.nodes[0].data.canvas_references, graph.canvas.nodes[0].data.canvas_references);
});
if (!baseline) test('copy remaps linked plan and typed references without changing independent assets or the original', () => {
  const graph = snapshot();
  const [target] = graph.canvas.nodes;
  graph.canvas.nodes.push({ id: 'original-source', type: 'image', x: 100, y: 0, data: { assetId: 'linked-image' } });
  graph.canvas.connections.push({ from: 'original-source', to: target.id });
  target.data.planReferences = [
    { nodeId: 'snapshot-scene', kind: 'image', assetId: 'linked-image', sourceNodeId: 'original-source' },
    { nodeId: 'library-material', kind: 'image', assetId: 'independent-image' },
  ];
  target.data.canvas_references = { version: 1, items: [
    { kind: 'image', role: 'reference', assetId: 'linked-image', sourceNodeId: 'original-source' },
    { kind: 'image', role: 'reference', assetId: 'independent-image' },
  ] };
  const before = JSON.stringify(graph);
  const copy = docs.f24DuplicateSnapshot(graph);
  const [copiedTarget, copiedSource] = copy.canvas.nodes;
  assert.notEqual(copiedSource.id, 'original-source');
  assert.deepEqual(copy.canvas.connections, [{ from: copiedSource.id, to: copiedTarget.id }]);
  const expected = [['linked-image', copiedSource.id], ['independent-image', undefined]];
  assert.deepEqual(copiedTarget.data.planReferences.map(item => [item.assetId, item.sourceNodeId]), expected);
  assert.deepEqual(copiedTarget.data.canvas_references.items.map(item => [item.assetId, item.sourceNodeId]), expected);
  assert.equal(JSON.stringify(graph), before);
});
if (!baseline) {
  const contract = load(path.join(root, 'src/lib/canvas-references.ts'));
  const workspace = load(path.join(root, 'src/lib/canvas-workspace.ts'));
  const inputs = load(path.join(root, 'src/lib/canvas-reference-inputs.ts'));
  const channels = load(path.join(root, 'src/lib/image-studio/shared-capabilities.ts'));
  const caps = ['canvas.references.v1'];
  function fixture(graph = snapshot()) {
    const state = { user: { ...user, expires_at: null }, document: document(graph), project: { id: 'project-a', owner_user_id: user.id, status: 'active', type: 'personal', members: [] },
      assets: new Map(), references: new Map(), tasks: new Map(), workspaces: [], bindings: new Map(), writes: 0, balance: 1234, unknown: { request_id: 'unknown-original', state: 'unknown' },
      userReads: [], documentWrites: [], history: [], mutations: new Map(), hasBatch: false, sealScans: 0 };
    const db = new Proxy({
      user: { findUnique: async query => { state.userReads.push(query); return state.user; } },
      project: { findUnique: async () => state.project },
      canvasDocument: {
        findUnique: async ({ where }) => where.id === state.document.id ? { ...state.document } : null,
        updateMany: async ({ where, data }) => {
          if (where.id !== state.document.id || where.revision !== state.document.revision || where.protocol_version !== state.document.protocol_version) return { count: 0 };
          state.documentWrites.push(data); const { revision, ...metadata } = data;
          state.document = { ...state.document, ...metadata, revision: state.document.revision + revision.increment };
          return { count: 1 };
        },
      },
      canvasDocumentRevision: { create: async ({ data }) => { state.history.push(data); return data; }, findMany: async () => [] },
      canvasDocumentMutation: {
        findUnique: async ({ where }) => state.mutations.get(where.actor_user_id_mutation_id.mutation_id) || null,
        deleteMany: async () => ({ count: 0 }),
        create: async ({ data }) => { state.mutations.set(data.mutation_id, { ...data, created_at: new Date() }); return data; },
      },
      canvasVideoBatch: { findFirst: async () => state.hasBatch ? { id: 'original-batch' } : null,
        findMany: async () => { state.sealScans++; return []; } },
      asset: {
        findUnique: async ({ where }) => state.assets.get(where.id) || null,
        findMany: async ({ where }) => Array.from(state.assets.values()).filter(asset =>
          where.original_url.in.includes(asset.original_url) && asset.type === where.type && asset.status !== where.status.not),
      },
      referenceImage: { findFirst: async ({ where }) => state.references.get(where.id) || null },
      platformSetting: { findUnique: async ({ where }) => state.bindings.get(where.key) || null },
      workspace: {
        findFirst: async ({ where }) => state.workspaces.find(row => (!where.id || row.id === where.id) && row.owner_id === where.owner_id && row.status === where.status && (!where.name || row.name === where.name)) || null,
        findMany: async ({ where, take }) => state.workspaces.filter(row => row.owner_id === where.owner_id && row.status === where.status && where.name.in.includes(row.name)).slice(0, take),
      },
      videoTask: { findFirst: async ({ where }) => {
        const task = state.tasks.get(where.id);
        return task && task.local_status === where.local_status && where.retention_status.in.includes(task.retention_status)
          && where.OR.some(owner => Object.entries(owner).every(([key, value]) => task[key] === value)) ? task : null;
      } },
    }, { get(target, key) { if (key in target) return target[key]; throw Error('unexpected DB operation ' + String(key)); } });
    activeDb = db;
    const add = (id, type = 'image', owner = user.id) => {
      const asset = { id, type, owner_id: owner, status: 'active', original_url: 'https://synthetic.invalid/' + id, hash: 'a'.repeat(64),
        file_size: 10, mime_type: type + '/synthetic', created_at: new Date(0) };
      state.assets.set(id, asset); return { kind: type, role: 'reference', assetId: id };
    };
    const body = items => ({ provider: 'seedance', model: 'seedance_2.0', project_id: 'project-a', canvas_document_id: 'document-a', canvas_node_id: 'target',
      generation_mode: 'all_in_one_reference', canvas_references: { version: 1, items }, required_capabilities: caps });
    const mutate = async (body, method = 'PATCH', capabilities = []) => {
      activeMutationDb = db;
      try { return await docs.mutateCanvasDocument(user, body, method, capabilities); }
      finally { activeMutationDb = null; }
    };
    return { db, state, add, body, mutate };
  }
  test('correction: explicit nonexistent assetId cannot fall through to a valid own task', async () => {
    const f = fixture();
    f.state.tasks.set('task-video', { id: 'task-video', owner_user_id: user.id, user_id: user.id, project_id: 'project-a',
      local_status: 'succeeded', retention_status: 'active', public_video_url: 'https://synthetic.invalid/video' });
    const item = { kind: 'video', role: 'reference', taskId: 'task-video', assetId: 'missing-asset' };
    const original = JSON.stringify(item);
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([item]), f.db), error => error.status === 403);
    assert.equal(JSON.stringify(item), original); assert.equal(f.state.balance, 1234); assert.equal(f.state.writes, 0);
  });
  test('correction: valid single/matching identities remain valid, explicit absent task/reference identities reject', async () => {
    const f = fixture(), item = f.add('video', 'video');
    f.state.tasks.set('task-video', { id: 'task-video', owner_user_id: user.id, user_id: user.id, project_id: 'project-a',
      local_status: 'succeeded', retention_status: 'active', public_video_url: f.state.assets.get('video').original_url });
    f.state.references.set('ref-video', { id: 'ref-video', asset_id: 'video', asset: f.state.assets.get('video'),
      album: { owner_user_id: user.id, project_id: null, album_type: 'personal', visibility: 'private', shares: [] } });
    for (const value of [{ kind: 'video', role: 'reference', taskId: 'task-video' }, item,
      { ...item, referenceImageId: 'ref-video' }, { ...item, taskId: 'task-video', referenceImageId: 'ref-video' }]) {
      const resolved = (await inputs.resolveCanvasReferenceInputs(user, f.body([value]), f.db)).references.items[0];
      for (const [key, identity] of Object.entries(value)) assert.equal(resolved[key], identity);
    }
    for (const value of [{ ...item, taskId: 'absent-task' }, { ...item, referenceImageId: 'absent-reference' },
      { kind: 'video', role: 'reference', assetId: 'absent-asset' }, { ...item, taskId: 'task-video', referenceImageId: 'absent-reference' }]) {
      await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([value]), f.db), error => [403, 404].includes(error.status));
    }
    assert.equal(f.state.balance, 1234); assert.equal(f.state.writes, 0);
  });
  test('correction: marked-document metadata-only rename/archive/restore keep exact original JSON without new capability', async () => {
    const graph = snapshot(); graph.canvas.nodes[0].data.canvas_references = { version: 1, items: [] };
    graph.canvasReferenceVersion = 1; graph.requiredCapabilities = caps;
    const f = fixture(graph); f.state.document.document_json = ' \n' + JSON.stringify(graph, null, 2) + '\n';
    const original = f.state.document.document_json;
    let rename;
    for (const action of ['rename', 'archive', 'restore']) {
      const body = { action, document_id: 'document-a', protocol_version: 2, base_revision: f.state.document.revision, mutation_id: 'metadata-' + action,
        document_json: JSON.stringify(snapshot()),
        ...(action === 'rename' ? { title: 'Renamed' } : {}) };
      await f.mutate(body);
      if (action === 'rename') rename = body;
      assert.equal(f.state.document.document_json, original);
      assert.equal(f.state.document.status, action === 'archive' ? 'archived' : 'active');
      assert.equal(Object.hasOwn(f.state.documentWrites.at(-1), 'document_json'), false);
    }
    assert.equal(f.state.sealScans, 1, 'archive still invokes actual batch sealing');
    const writes = f.state.documentWrites.length;
    assert.equal((await f.mutate(rename)).replayed, true);
    assert.equal(f.state.documentWrites.length, writes);
    assert.equal(f.state.document.document_json, original); assert.equal(f.state.balance, 1234);
  });
  test('correction: metadata-only operations still enforce owner/project/CAS/batch; JSON-rewriting actions still require capability', async () => {
    const graph = snapshot(); graph.canvas.nodes[0].data.canvas_references = { version: 1, items: [] };
    graph.canvasReferenceVersion = 1; graph.requiredCapabilities = caps;
    const f = fixture(graph), original = f.state.document.document_json;
    const body = { action: 'rename', title: 'Renamed', document_id: 'document-a', protocol_version: 2, base_revision: 1, mutation_id: 'denied' };
    await assert.rejects(() => f.mutate({ ...body, base_revision: 0 }), error => error.code === 'revision_conflict');
    f.state.document.owner_user_id = 'other'; await assert.rejects(() => f.mutate(body), error => error.status === 403); f.state.document.owner_user_id = user.id;
    f.state.project.status = 'archived'; await assert.rejects(() => f.mutate(body), error => error.status === 403); f.state.project.status = 'active';
    f.state.hasBatch = true;
    await assert.rejects(() => f.mutate(body), error => error.code === 'canvas_video_batch_capability_required');
    f.state.hasBatch = false;
    for (const action of ['duplicate', 'restore_revision']) await assert.rejects(() => f.mutate({ ...body, action }), error => error.status === 426 && error.code === 'canvas_references_capability_required');
    await assert.rejects(() => f.mutate({ ...body, document_json: JSON.stringify(snapshot()) }, 'POST'), error => error.status === 426 && error.code === 'canvas_references_capability_required');
    await assert.rejects(() => f.mutate({ ...body, document_id: undefined, project_id: 'project-a', base_revision: 0, document_json: JSON.stringify(graph) }, 'POST'), error => error.status === 426 && error.code === 'canvas_references_capability_required');
    f.state.document.status = 'archived';
    await assert.rejects(() => f.mutate({ ...body, document_json: original }, 'POST', caps), error => error.code === 'document_archived');
    assert.equal(f.state.document.document_json, original); assert.equal(f.state.documentWrites.length, 0);
  });
  test('correction: scope freshly rejects expired actors for read/upload/generate and accepts null/future expiry', async () => {
    const f = fixture(), request = { projectId: 'project-a', documentId: 'document-a' };
    for (const purpose of ['read', 'upload', 'generate']) {
      f.state.user.expires_at = new Date(Date.now() - 1000);
      await assert.rejects(() => workspace.resolveCanvasWorkspaceScope(user, { ...request, purpose }, f.db), error => error.status === 403);
      for (const expires of [null, new Date(Date.now() + 60000)]) {
        f.state.user.expires_at = expires;
        assert.equal((await workspace.resolveCanvasWorkspaceScope(user, { ...request, purpose }, f.db)).owner_id, user.id);
      }
    }
    assert.ok(f.state.userReads.every(query => query.select.expires_at === true)); assert.equal(f.state.writes, 0);
  });
  test('correction: resolver with prevalidated scope freshly rejects expired actor without global DB or input changes', async () => {
    const f = fixture(), body = f.body([f.add('video', 'video')]);
    const scope = await workspace.resolveCanvasWorkspaceScope(user, { projectId: 'project-a', documentId: 'document-a' }, f.db);
    const original = JSON.stringify(body);
    f.state.user.expires_at = new Date(0);
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, body, f.db, { scope }), error => error.status === 403);
    f.state.user.expires_at = null;
    assert.equal((await inputs.resolveCanvasReferenceInputs(user, body, f.db, { scope })).references.items.length, 1);
    assert.equal(JSON.stringify(body), original); assert.equal(f.state.balance, 1234); assert.equal(f.state.writes, 0);
  });
  test('server key binds full user/project/document tuple, fits old96 and rejects foreign document', async () => {
    const f = fixture(); const scope = await workspace.resolveCanvasWorkspaceScope(user, { projectId: 'project-a', documentId: 'document-a' }, f.db);
    assert.match(scope.workspace_key, /^uc2_[a-f0-9]{64}$/); assert.ok(scope.workspace_key.length <= 96);
    assert.notEqual(scope.workspace_key, workspace.canvasWorkspaceKey('user-b', 'project-a', 'document-a'));
    assert.notEqual(scope.workspace_key, workspace.canvasWorkspaceKey(user.id, 'project-a', 'document-b'));
    f.state.document.owner_user_id = 'user-b'; await assert.rejects(() => workspace.resolveCanvasWorkspaceScope(user, { projectId: 'project-a', documentId: 'document-a' }, f.db), error => error.status === 403);
  });
  test('legacy exact constructors/truncation are read-only; ambiguous records conflict', async () => {
    const f = fixture(); const scope = { owner_id: user.id, project_id: 'p'.repeat(90), document_id: 'd'.repeat(80), video_card_id: 'card', snapshot: snapshot() };
    const keys = workspace.legacyCanvasWorkspaceKeys(scope, 'node'); assert.equal(keys.length, 2);
    assert.equal(keys[0], `ultimate-canvas:${scope.project_id}:card`);
    f.state.workspaces.push({ id: 'old-1', owner_id: user.id, status: 'active', name: '默认工作台:' + keys[0].slice(0, 96) });
    assert.equal((await workspace.readLegacyCanvasWorkspace(scope, 'node', undefined, f.db)).id, 'old-1');
    f.state.workspaces.push({ id: 'old-2', owner_id: user.id, status: 'active', name: '默认工作台:' + keys[1].slice(0, 96) });
    await assert.rejects(() => workspace.readLegacyCanvasWorkspace(scope, 'node', undefined, f.db), error => error.status === 409);
    assert.equal((await workspace.readLegacyCanvasWorkspace(scope, 'node', 'old-1', f.db)).id, 'old-1');
    assert.equal(f.state.writes, 0);
  });
  test('actual typed resolver preserves mixed order/version and same tx; strict old/new equality', async () => {
    const f = fixture(); const items = [f.add('image'), f.add('audio', 'audio'), f.add('video', 'video')];
    const result = await inputs.resolveCanvasReferenceInputs(user, f.body(items), f.db);
    assert.deepEqual(result.references.items.map(item => item.kind), ['image', 'audio', 'video']);
    assert.ok(result.references.items.every(item => /^[a-f0-9]{64}$/.test(item.sourceVersion)));
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, { ...f.body(items), reference_audio_urls: [] }, f.db), error => error.status === 409);
    const canonical = inputs.applyCanvasReferenceInputs(f.body(items), result);
    assert.deepEqual((await inputs.resolveCanvasReferenceInputs(user, canonical, f.db)).references, result.references);
    assert.equal(f.state.balance, 1234); assert.deepEqual(f.state.unknown, { request_id: 'unknown-original', state: 'unknown' }); assert.equal(f.state.writes, 0);
  });
  test('Seedance canvas quotes gate undersized images and private audio, and check authorized local video without signing', async () => {
    const f = fixture();
    const image = f.add('scene-image');
    const video = f.add('motion-video', 'video');
    const audio = f.add('reference-audio', 'audio');
    const dimensions = f.state.assets.get(image.assetId);
    Object.assign(dimensions, { width: 720, height: 480, file_name: 'scene.png' });
    const quote = items => inputs.resolveCanvasReferenceInputs(user, f.body(items), f.db, { target: 'video', forVideoQuote: true });
    await assert.rejects(() => quote([image]), error => error.status === 400 && /scene\.png.*720x480.*409600/.test(error.message));
    assert.equal((await inputs.resolveCanvasReferenceInputs(user, f.body([image]), f.db)).references.items.length, 1);

    dimensions.width = 1024;
    const audioAsset = f.state.assets.get(audio.assetId);
    const originalAudioUrl = audioAsset.original_url;
    audioAsset.original_url = '/uploads/assets/owned-audio.mp3';
    await assert.rejects(() => quote([image, audio]), error => error.status === 400 && /音频.*原参考保留/.test(error.message));
    audioAsset.original_url = originalAudioUrl;

    const videoAsset = f.state.assets.get(video.assetId);
    const originalVideo = { ...videoAsset };
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'sd2-canvas-quote-video-'));
    const cwd = process.cwd();
    const settings = { NODE_ENV: 'test', PROVIDER_REFERENCE_MEDIA_ORDINARY_ENABLED: '1',
      SESSION_SECRET: 'synthetic-canvas-video-reference-secret-not-production', SITE_PUBLIC_BASE_URL: 'https://canvas-quote.fixture.invalid' };
    const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
    try {
      process.chdir(scratch);
      Object.assign(process.env, settings);
      fs.mkdirSync('public/uploads/assets', { recursive: true });
      fs.writeFileSync('public/uploads/assets/owned-video.mp4', 'local-fixture-only');
      Object.assign(videoAsset, { original_url: '/uploads/assets/owned-video.mp4', file_size: 18, hash: 'a'.repeat(64) });
      const prepared = await quote([image, video]);
      assert.deepEqual(prepared.referenceVideoUrls, [videoAsset.original_url]);
      process.env.PROVIDER_REFERENCE_MEDIA_ORDINARY_ENABLED = '0';
      await assert.rejects(() => quote([image, video]), error => error.status === 409 && /安全交付.*原参考保留/.test(error.message));
      process.env.PROVIDER_REFERENCE_MEDIA_ORDINARY_ENABLED = '1';
      videoAsset.file_size++;
      await assert.rejects(() => quote([image, video]), error => error.status === 409 && /安全交付.*原参考保留/.test(error.message));
    } finally {
      process.chdir(cwd);
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      Object.assign(videoAsset, originalVideo);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
    assert.deepEqual((await quote([image, video, audio])).references.items.map(item => item.assetId), [image.assetId, video.assetId, audio.assetId]);
    dimensions.width = null;
    assert.equal((await quote([image])).references.items.length, 1);
    assert.equal(f.state.writes, 0);
    assert.equal(f.state.balance, 1234);
    assert.deepEqual(f.state.unknown, { request_id: 'unknown-original', state: 'unknown' });
  });
  test('no-field legacy generation needs no new capability; missing-cap generation on typed document is denied', async () => {
    const f = fixture();
    const old = { project_id: 'project-a', canvas_document_id: 'document-a', canvas_node_id: 'target' };
    assert.equal(await inputs.resolveCanvasReferenceInputs(user, old, f.db), null);
    const marked = snapshot(); marked.canvas.nodes[0].data.canvas_references = { version: 1, items: [] };
    f.state.document.document_json = JSON.stringify(marked);
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, old, f.db), error => error.status === 426);
    assert.equal(docs.canvasDetail(f.state.document).document_json, f.state.document.document_json);
    assert.equal(f.state.writes, 0);
  });
  test('real resolver refuses foreign/protected/type/version/source-node and revoked project', async () => {
    const f = fixture(); const item = f.add('image');
    const resolved = await inputs.resolveCanvasReferenceInputs(user, f.body([item]), f.db);
    f.state.assets.get('image').hash = 'b'.repeat(64);
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body(resolved.references.items), f.db), error => error.status === 409);
    for (const bad of [{ ...item, kind: 'video' }, { ...item, sourceNodeId: 'missing' }, f.add('foreign', 'image', 'user-b')]) await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([bad]), f.db));
    f.state.assets.get('image').syntheticProtected = true;
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([item]), f.db), error => error.status === 403);
    f.state.project.status = 'archived'; await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([]), f.db));
  });
  test('ordinary9/3/3 and visual-audio differ from IP2.5 30/10/10/audioOnly', async () => {
    const f = fixture(); const images = Array.from({ length: 10 }, (_, i) => f.add('image-' + i));
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body(images), f.db), error => error.status === 400);
    const audio = [f.add('audio', 'audio')]; await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body(audio), f.db), error => error.status === 400);
    const model = load(path.join(root, 'src/lib/provider/seedance-models.ts')).SEEDANCE_2_5_IP_MODEL_ID;
    const videos = Array.from({ length: 4 }, (_, i) => f.add('video-' + i, 'video'));
    const ip = await inputs.resolveCanvasReferenceInputs(user, { ...f.body([...images, ...videos, ...audio]), provider: 'volcengine_ip', model }, f.db);
    assert.equal(ip.references.items.length, 15);
    assert.equal((await inputs.resolveCanvasReferenceInputs(user, { ...f.body(audio), provider: 'volcengine_ip', model }, f.db)).referenceAudioUrls.length, 1);
  });
  test('source kind is verified from actual asset, frame roles and image limits are not truncated', async () => {
    const graph = snapshot(); graph.canvas.nodes[0].type = 'image'; const f = fixture(graph);
    await assert.rejects(() => inputs.resolveCanvasReferenceInputs(user, f.body([f.add('audio', 'audio')]), f.db), error => error.status === 400);
    const frameFixture = fixture(); const frames = [frameFixture.add('first'), frameFixture.add('last')].map((item, i) => ({ ...item, role: i ? 'last' : 'first' }));
    const result = await inputs.resolveCanvasReferenceInputs(user, { ...frameFixture.body(frames), generation_mode: 'first_last_frame' }, frameFixture.db);
    assert.deepEqual(result.references.items.map(item => item.role), ['first', 'last']);
    assert.equal(result.firstFrameUrl, 'https://synthetic.invalid/first'); assert.equal(result.lastFrameUrl, 'https://synthetic.invalid/last');
  });
  test('parse/read sticky capability and canonical metadata survive clear and malformed reference is rejected', () => {
    const old = snapshot(); assert.equal(docs.canvasDetail(document(old)).document_json, JSON.stringify(old));
    assert.equal(contract.canvasReferencesRequired(docs.parseCanvasSnapshot(JSON.stringify(old), 'project-a', true)), false);
    const graph = snapshot(); graph.canvas.nodes[0].data.canvas_references = { version: 1, items: [] };
    const parsed = docs.parseCanvasSnapshot(JSON.stringify(graph), 'project-a', true);
    assert.equal(parsed.canvasReferenceVersion, 1);
    assert.equal(contract.retainCanvasReferencesCapability(snapshot(), parsed).canvasReferenceVersion, 1);
    const detail = docs.canvasDetail(document(parsed), caps);
    assert.equal(detail.workspace_context.owner_id, user.id); assert.deepEqual(detail.canvas_references_by_node.target, { version: 1, items: [] });
    assert.throws(() => contract.requireCanvasReferencesCapability(parsed, []), error => error.status === 426);
    graph.canvas.nodes[0].data.canvas_references.items = [{ kind: 'audio', role: 'first', assetId: 'audio' }];
    assert.throws(() => docs.parseCanvasSnapshot(JSON.stringify(graph), 'project-a', true));
  });
  test('capability null is unknown, 0 denies, positive clamps; only lawful Gemini DTO exception permits unknown', () => {
    const model = 'gemini-3-pro-image-preview';
    const channel = max => ({ id: 'fluxport', enabled: true, configured: true, ready: true, models: { [model]: { ready: true, billingMode: 'fixed', fixedPoints: 10, qualities: null, resolutions: null, ratios: null, maxReferences: max, allowsUnconfirmedParameters: true } } });
    assert.equal(channels.canvasImageChannelProjection(channel(null), model).referenceLimit, 10);
    assert.equal(channels.canvasImageChannelProjection(channel(0), model).referenceLimit, 0);
    assert.match(channels.sharedImageStudioChannelIssue(channel(0), model, { referenceCount: 1 }), /最多使用 0/);
    assert.equal(channels.canvasImageChannelProjection(channel(3), model).referenceLimit, 3);
    const denied = channel(null); denied.models[model].allowsUnconfirmedParameters = false;
    assert.notEqual(channels.canvasImageChannelProjection(denied, model).issue, null);
    const empty = channel(null); empty.models[model].qualities = [];
    assert.notEqual(channels.canvasImageChannelProjection(empty, model).issue, null);
  });
}
(async () => {
  let failed = 0;
  for (const { name, run } of tests) { try { await run(); console.log('ok ' + name); } catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.stack); } }
  console.log(JSON.stringify({ suite: baseline ? 'f24-copy-24e-RED' : 'f24-server-helper', total: tests.length, failed, nativePrisma: false, providerCalls: 0,
    limits: 'Synthetic repository; protected-assets boundary is injected, not private-policy acceptance' }));
  if (failed) process.exitCode = 1;
})();
