'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const workflow = require('../public/tools/ultimate-canvas/generation-node-workflow.js');
const interactions = require('../public/tools/ultimate-canvas/generation-node-interactions.js');
const commands = require('../public/tools/ultimate-canvas/canvas-commands.js');
const backend = require('../public/tools/ultimate-canvas/backend-contract.js');
const root = path.resolve(__dirname, '..');
function functions(file, names, context) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.JS);
  const found = new Map();
  const visit = node => { if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) found.set(node.name.text, node.getText(ast).replace(/^export\s+/, '')); ts.forEachChild(node, visit); };
  visit(ast); assert.equal(found.size, names.length, 'all tests invoke real named consumer functions');
  const code = [...found.values()].join('\n') + '\nthis.actual = {' + names.join(',') + '};';
  vm.runInContext(ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.actual;
}
const tests = [], test = (name, run) => tests.push({ name, run });
const plain = value => JSON.parse(JSON.stringify(value));
test('canvas draft recovery keeps other pages and legacy data after a successful save', () => {
  const localStorage = Object.create(null, {
    getItem: { value(key) { return this[key] ?? null; } },
    setItem: { value(key, value) { this[key] = value; } },
    removeItem: { value(key) { delete this[key]; } }
  });
  const page = (canvasDraftPageId, projectId = 'project') => {
    const context = vm.createContext({ canvasDraftPageId, localStorage, showCanvasNotice: assert.fail,
      canvasRuntime: { bootstrap: { user: { id: 'designer' } }, selectedProjectId: projectId,
        documentId: 'canvas', documentRevision: 3 } });
    return functions('public/tools/ultimate-canvas/app.js', ['draftStorageKey', 'canvasPageDraftKey',
      'clearCanvasPageDraft', 'readCanvasRecoveryDrafts', 'clearRecoveredCanvasDraft', 'cacheCanvasDraft'], context);
  };
  const snapshot = text => ({ request: { document_id: 'canvas', project_id: 'project', document_json: text } });
  const pageA = page('page-a');
  const pageB = page('page-b');
  assert.ok(pageA.cacheCanvasDraft(snapshot('A')));
  assert.ok(pageB.cacheCanvasDraft(snapshot('B')));
  const legacyKey = pageA.draftStorageKey();
  localStorage.setItem(legacyKey, JSON.stringify({ ...snapshot('legacy'), baseRevision: 3, savedAt: 0 }));
  pageA.clearCanvasPageDraft();
  assert.equal(localStorage.getItem(pageA.canvasPageDraftKey()), null);
  assert.ok(localStorage.getItem(legacyKey));
  const reopened = page('reopened');
  const recovery = reopened.readCanvasRecoveryDrafts('canvas', 'A');
  assert.deepEqual(Array.from(recovery, item => item.request.document_json), ['legacy', 'B']);
  assert.equal(page('other', 'other-project').readCanvasRecoveryDrafts('canvas', 'A').length, 0);
  pageB.cacheCanvasDraft(snapshot('B changed after recovery was offered'));
  reopened.clearRecoveredCanvasDraft(recovery.at(-1));
  assert.ok(localStorage.getItem(pageB.canvasPageDraftKey()));
  const latest = reopened.readCanvasRecoveryDrafts('canvas', 'A').at(-1);
  assert.ok(reopened.cacheCanvasDraft(latest));
  reopened.clearRecoveredCanvasDraft(latest);
  assert.equal(localStorage.getItem(pageB.canvasPageDraftKey()), null);
  assert.equal(JSON.parse(localStorage.getItem(reopened.canvasPageDraftKey())).request.document_json,
    'B changed after recovery was offered');
});
test('a running video leaves independent assets writable while shared graph changes stay protected', () => {
  const canvasRuntime = { documentWritable: true, pendingGenerationSubmissions: { size: () => 0 } };
  const node = { id: 'video', data: { generationStatus: 'running' } };
  const nextShot = { id: 'next-shot', data: {} };
  const context = vm.createContext({ canvasRuntime, engine: { nodes: new Map([[node.id, node]]) },
    roleJoinPending: () => false, workflowHub: null, hasCurrentGenerationSubmission: () => false,
    CSS: { escape: id => id }, document: { querySelector: () => null } });
  const { canvasWriteAllowed, graphEditAllowed, nodeEditAllowed } = functions('public/tools/ultimate-canvas/app.js',
    ['canvasWriteAllowed', 'graphEditAllowed', 'nodeHasActiveGeneration', 'nodeEditAllowed'], context);
  assert.equal(canvasWriteAllowed(), true);
  assert.equal(graphEditAllowed(), false);
  assert.equal(nodeEditAllowed(node), false);
  assert.equal(nodeEditAllowed(nextShot), true);
  for (const blocked of ['contextSwitching', 'documentRestoring', 'documentOperation', 'failedSaveRequest', 'saveConflict', 'uploadsInFlight']) {
    canvasRuntime[blocked] = true;
    assert.equal(canvasWriteAllowed(), false, blocked);
    delete canvasRuntime[blocked];
  }
  canvasRuntime.documentWritable = false;
  assert.equal(canvasWriteAllowed(), false);
});
test('story reentry reads authorized saved video tasks without changing the draft or original receipt', async () => {
  const user = { id: 'author' };
  const run = { requestId: 'original', taskId: 'old-video', provider: 'seedance', status: 'running' };
  const openDraft = { id: 'story', type: 'text', data: {
    storyWorkflow: { shots: [{ id: 'existing' }, { id: 'unknown' }] },
    storyMediaNodes: { unknown: 'other-video-node' },
    storyPreparation: { videoRuns: { removed: { ...run, taskId: 'removed-video' }, existing: run,
      unknown: { requestId: 'older-request', taskId: 'older-adopted', status: 'succeeded' } } }
  } };
  const document = { status: 'active', project_id: 'project', revision: 9,
    document_json: JSON.stringify({ canvas: { nodes: [openDraft, { id: 'other-video-node', type: 'video', data: {
      taskId: 'older-adopted', generationStatus: 'succeeded', videoSubmission: { requestId: 'pending', state: 'unconfirmed' }
    } }] } }) };
  const task = { id: 'old-video', source_type: 'web', local_status: 'succeeded', public_video_url: 'existing-file' };
  const scope = vm.createContext({ USER_VISIBLE_TASK_RETENTION_STATUSES: ['active', 'retained'],
    readCanvasDocument: async (actor, id) => { assert.equal(actor, user); assert.equal(id, 'doc'); return document; },
    prisma: { videoTask: { findMany: async ({ where }) => {
      assert.deepEqual(plain(where), { id: { in: ['old-video'] }, project_id: 'project',
        retention_status: { in: ['active', 'retained'] }, OR: [{ source_type: { not: 'customer_api' } }, { user_id: 'author' }] });
      return [task];
    } } }
  });
  Object.assign(scope, functions('src/app/story-studio/story-video-result.ts', ['videoReceptionStatus', 'storyVideoForDisplay', 'storyVideoRunForNode'], scope));
  Object.assign(scope, functions('src/lib/video/delivery-status.ts', ['videoDeliveryStageForTask', 'videoPlayableAvailableForTask', 'hasPreview', 'isInternalOnlyResultUrl'], scope));
  scope.H3_INTERNAL_OUTPUT_SCHEME = 'h3-internal-output://';
  const { readStoryVideoResults } = functions('src/app/story-studio/page.tsx', ['readStoryVideoResults'], scope);
  const state = await readStoryVideoResults(user, 'doc', 'story');
  assert.deepEqual(plain(state), { revision: 9, results: { 'old-video': { status: 'succeeded', previewAvailable: true, stableDownloadReady: true } } });
  assert.deepEqual(plain(scope.storyVideoForDisplay(run, state.results)), { ...run, status: 'succeeded', previewAvailable: true, stableDownloadReady: true });
  assert.equal(run.status, 'running');
  const later = { ...run, taskId: 'new-video' };
  assert.equal(scope.storyVideoForDisplay(later, state.results), later);
  const unresolved = { requestId: 'pending', status: 'unconfirmed' };
  assert.equal(scope.storyVideoForDisplay(unresolved, state.results), unresolved);
});
test('restoring a text or script body also restores its story entry', () => {
  const body = {
    entry: null,
    set innerHTML(text) { this.content = text; this.entry = null; },
    appendChild(entry) { this.entry = entry; }
  };
  const card = { querySelector(selector) { return selector === '.node-body' ? body : body.entry; } };
  const node = { id: 'story', type: 'text', data: { authoredText: '已保存的镜头构思' } };
  const runtime = { documentWritable: true, contextSwitching: false };
  const context = vm.createContext({
    engine: { nodes: new Map([[node.id, node]]) }, canvasRuntime: runtime,
    CSS: { escape: value => value }, window: { UltimateCanvasIcons: () => '' }, escapeHtml: value => value,
    document: { querySelector: () => card, createElement: () => ({ dataset: {} }) }
  });
  const { renderTextNodeBody } = functions('public/tools/ultimate-canvas/app.js', ['renderStoryEntry', 'renderTextNodeBody'], context);
  renderTextNodeBody(card, node);
  assert.match(body.content, /已保存的镜头构思/);
  assert.equal(body.entry?.dataset.storyEntry, 'story');
  assert.equal(body.entry?.disabled, false);
  runtime.documentWritable = false;
  node.type = 'script';
  renderTextNodeBody(card, node);
  assert.equal(body.entry?.dataset.storyEntry, 'story');
  assert.equal(body.entry?.disabled, true);
});
test('ordinary canvas model choices intersect the active directory without rewriting the saved choice', async () => {
  const text = { enabled: true, model: 'gpt-5.5', model_options: [{ value: 'gpt-5.5' }, { value: 'gpt-5.6-luna' }] };
  const bootstrap = { capabilities: { text } };
  let refreshed = false;
  const context = vm.createContext({ canvasRuntime: { bootstrap },
    requestJson: async path => {
      assert.equal(backend.resolveApiEndpoint(path, '', 'https://canvas.test'), '/api/llm/models');
      return { models: [{ id: 'gpt-5.6-luna' }, { id: 'unknown-model' }] };
    },
    updateGenerationLabels: data => { refreshed = data === bootstrap; }
  });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['canvasTextModelOptions', 'refreshCanvasTextModelDirectory'], context);
  assert.equal(actual.canvasTextModelOptions(text).length, 2);
  await actual.refreshCanvasTextModelDirectory(bootstrap);
  assert.deepEqual(plain(actual.canvasTextModelOptions(text)), [{ value: 'gpt-5.6-luna' }]);
  assert.equal(text.model, 'gpt-5.5');
  assert.equal(refreshed, true);
});
test('canvas restores the default resolution and lets an allowed unknown channel use the model directory', () => {
  const model = 'gemini-nano-banana-2.1';
  const modelDirectory = { value: model, ready: true, capabilities: { size_options: ['1K', '2K', '4K'] } };
  const configured = { resolutions: null, canvas: { allowsUnknownParameters: true } };
  const channel = { id: 'managed', models: { [model]: configured } };
  const context = vm.createContext({
    canvasRuntime: { bootstrap: { capabilities: { image: { model, model_options: [modelDirectory] } } } },
    canvasImageChannels: () => [channel],
    selectedImageChannel: () => ({ id: 'original', channel }),
    usesLegacyImageRoute: () => false,
    effectiveImageChannelId: () => channel.id,
    availableGenerationReferenceItems: () => [],
    generationSettingsLockReason: () => '',
    window: { UltimateCanvasGenerationInteractions: interactions }
  });
  const { generationSettingsForNode, applyGenerationSettingChoice } = functions('public/tools/ultimate-canvas/app.js',
    ['generationSettingsForNode', 'applyGenerationSettingChoice'], context);
  const node = { id: 'image', type: 'image', data: {} };
  assert.equal(generationSettingsForNode(node).resolution, '1K');
  assert.equal(generationSettingsForNode(node).sizeOptionsFromModelDirectory, true);
  assert.deepEqual(plain(generationSettingsForNode(node).sizeOptions), modelDirectory.capabilities.size_options);
  assert.equal(applyGenerationSettingChoice(node, 'resolution', '4K', { draft: true }), true);
  assert.equal(generationSettingsForNode(node).resolution, '4K');
  configured.resolutions = ['1K'];
  assert.deepEqual(plain(generationSettingsForNode(node).sizeOptions), ['1K']);
  assert.equal(generationSettingsForNode(node).resolution, '4K', 'channel switch keeps existing selected value');
  assert.equal(applyGenerationSettingChoice(node, 'resolution', '2K', { draft: true }), false);
  configured.resolutions = [];
  assert.deepEqual(plain(generationSettingsForNode(node).sizeOptions), [], 'an explicit empty capability never uses platform options');
});
test('a returning canvas reads model availability for its account through the exact same-origin route', async () => {
  const initial = { user: { id: 'designer' }, modelAvailabilityRevision: 'old', capabilities: {} };
  const runtime = { bootstrap: initial, bootstrapLoaded: true, selectedProjectId: 'project', documentRevision: 8 };
  const authorizations = [];
  const context = vm.createContext({ canvasRuntime: runtime, modelAvailabilityRefreshPending: false,
    window: { location: { origin: 'https://canvas.test' } }, URL, uploadContextKey: () => runtime.selectedProjectId,
    requestJson: async (url, options) => {
      const path = backend.resolveApiEndpoint(String(url), '', 'https://canvas.test');
      authorizations.push(path);
      if (path === '/api/model-availability') {
        assert.equal(options.headers['x-app-session-user'], 'designer');
        return { menuRevision: 'new' };
      }
      assert.equal(path, '/api/tools/ultimate-canvas/bootstrap?project_id=project');
      return { user: initial.user, modelAvailabilityRevision: 'new', capabilities: { video: { enabled: false } } };
    }, showCanvasNotice: message => assert.fail(message), updateGenerationLabels: () => {}, refreshCanvasTextModelDirectory: () => {} });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['refreshCanvasModelAvailability'], context);
  await actual.refreshCanvasModelAvailability();
  assert.equal(runtime.bootstrap.modelAvailabilityRevision, 'new');
  assert.equal(runtime.bootstrap.capabilities.video.enabled, false);
  assert.equal(runtime.documentRevision, 8);
  assert.equal(backend.resolveApiEndpoint('https://elsewhere.test/api/model-availability', '', 'https://canvas.test'), '');
  assert.equal(backend.resolveApiEndpoint('/api/model-availability/admin', '', 'https://canvas.test'), '');
  assert.equal(authorizations.length, 2);
});
test('canvas opening leaves the library idle and the visible pane rejects data from the previous project', async () => {
  const runtime = { bootstrapLoaded: true, documentLoaded: true, selectedProjectId: 'old', bootstrap: { user: { id: 'designer' } }, libraryReads: new Map() };
  const panels = { 'assets-panel-body': {}, 'history-panel-body': {} };
  const requests = [];
  const context = vm.createContext({ canvasRuntime: runtime, activePanel: null,
    canvasWorkspaceKey: () => '',
    document: { getElementById: id => panels[id] },
    fetchLibraryItems: query => new Promise(resolve => requests.push({ query, resolve })),
    renderLibraryItems: (panel, items) => { panel.rows = items; } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['loadLibraryPanels'], context);
  await actual.loadLibraryPanels();
  await actual.loadLibraryPanels(true);
  assert.equal(requests.length, 0);
  context.activePanel = 'assets-panel';
  const old = actual.loadLibraryPanels();
  await actual.loadLibraryPanels();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].query.type, 'all');
  runtime.selectedProjectId = 'new';
  const current = actual.loadLibraryPanels();
  requests[0].resolve(['old project asset']);
  await old;
  assert.equal(panels['assets-panel-body'].rows, undefined);
  requests[1].resolve(['current asset']);
  await current;
  assert.deepEqual(plain(panels['assets-panel-body'].rows), ['current asset']);
  context.activePanel = 'history-panel';
  const history = actual.loadLibraryPanels();
  assert.equal(requests[2].query.type, 'video');
  requests[2].resolve(['current task']);
  await history;
  assert.deepEqual(plain(panels['history-panel-body'].rows), ['current task']);
});
test('opening a canvas queries the original save receipt and retains edits after it', async () => {
  const document = { id: 'canvas', project_id: 'project', document_json: '{}', title: 'Board' };
  const acknowledged = { attempt: { mutationId: 'save-7', editSequence: 7 }, editSequence: 7, request: { title: 'Saved at 7' } };
  const newer = { attempt: acknowledged.attempt, editSequence: 8, request: { title: 'Draft 8' } };
  const cleared = [];
  let draft = acknowledged;
  let receipt = { mutation_id: 'save-7', revision: 17 };
  const context = vm.createContext({ URLSearchParams, readCanvasRecoveryDrafts: () => [draft], clearRecoveredCanvasDraft: item => cleared.push(item),
    requestJson: async (url, options) => {
      assert.equal(url, '/api/tools/ultimate-canvas/document?document_id=canvas&project_id=project&save_receipt=save-7');
      assert.equal(options.method, undefined);
      return { receipt };
    } });
  const { resolveCanvasRecoveryDraft } = functions('public/tools/ultimate-canvas/app.js', ['resolveCanvasRecoveryDraft'], context);
  assert.equal(await resolveCanvasRecoveryDraft(document), null);
  assert.deepEqual(cleared, [acknowledged]);
  draft = newer;
  assert.deepEqual(plain(await resolveCanvasRecoveryDraft(document)), { ...newer, baseRevision: 17 });
  receipt = null;
  assert.equal(await resolveCanvasRecoveryDraft(document), newer);
  assert.equal(cleared.length, 1);
});
test('consecutive moves and undos preserve all nine existing story shot identities', () => {
  const original = Array.from({ length: 9 }, (_, index) => ({ id: String(index + 1).padStart(2, '0') }));
  const runtime = { current: { draft: { shots: original } } };
  let history = [];
  const context = vm.createContext({ current: runtime, previousShotOrder: [], updateDraft: draft => { runtime.current.draft = draft; },
    setShotOrderHistory: update => { history = update(history); context.previousShotOrder = history.at(-1) || []; } });
  const { moveShot, undoShotMove } = functions('src/app/story-studio/story-studio.tsx', ['moveShot', 'undoShotMove'], context);
  moveShot(7, -6);
  const firstMove = ['01', '08', '02', '03', '04', '05', '06', '07', '09'];
  assert.deepEqual(plain(runtime.current.draft.shots.map(shot => shot.id)), firstMove);
  assert.equal(runtime.current.draft.shots[1], original[7]);
  moveShot(8, -8);
  assert.equal(runtime.current.draft.shots[0], original[8]);
  undoShotMove();
  assert.deepEqual(plain(runtime.current.draft.shots.map(shot => shot.id)), firstMove);
  undoShotMove();
  assert.deepEqual(plain(runtime.current.draft.shots), original);
  original.forEach((shot, index) => assert.equal(runtime.current.draft.shots[index], shot));
});
test('the actual canvas text route rejects a withdrawn model before sending the prompt', async () => {
  const calls = [];
  class MuskError extends Error {
    constructor(message, status, code) { super(message); this.status = status; this.code = code; }
  }
  const context = vm.createContext({
    SUPPORTED_TEXT_KINDS: new Set(['text', 'script']), MAX_PROMPT_LENGTH: 12000,
    getSession: async () => ({ id: 'test-admin', role: 'admin' }), assertInternalOnly() {},
    NextResponse: { json: (body, options) => ({ body, status: options?.status || 200 }) },
    getMuskApiSettings: async () => ({ default_model: 'gpt-5.5' }), isMuskApiReady: () => true,
    assertSupplementaryModelEnabled() {}, fetchMuskUpstreamModels: async () => ['gpt-5.6-luna'],
    resolveMuskChatModels: async (_settings, directory) => directory,
    Error, MuskApiError: MuskError, AuthError: class extends Error {}, writeCanvasLog() {},
    createMuskChatCompletion(...args) { calls.push(args); }
  });
  const { POST } = functions('src/app/api/tools/ultimate-canvas/generate/route.ts', [
    'POST', 'cleanString', 'normalizeKind', 'compactSourceNodes', 'trimForPrompt', 'assertCanUseCanvasDocument'
  ], context);
  const result = await POST({ json: async () => ({ kind: 'text', prompt: '旧构思' }) });
  assert.equal(result.status, 409);
  assert.match(result.body.error, /原稿已保留/);
  assert.deepEqual(calls, []);
});
test('rechecking a finished video saves only when its delivery or original request state changes', () => {
  const saves = [];
  const taskId = 'old-video';
  const node = { data: { taskId, generationStatus: 'running', videoSubmission: { taskId, state: 'accepted' } } };
  const context = vm.createContext({
    engine: { nodes: new Map([['video', node]]) }, window: { UltimateCanvasGenerationNodes: workflow },
    CSS: { escape: value => value }, document: { querySelector() {} },
    beginVideoRead() {}, decorateGeneratedNode() {}, taskDescription() {}, renderGenerationNodeControls() {},
    setNodeGenerationStatus() {}, notifyRoleMediaChanged() {}, scheduleCanvasSave: reason => saves.push(reason)
  });
  const { applyVideoTaskStatus } = functions('public/tools/ultimate-canvas/app.js', [
    'applyVideoTaskStatus', 'videoTaskForNode', 'videoPreviewForTask'
  ], context);
  const prepared = { id: taskId, provider_task_id: 'provider-old-video', local_status: 'succeeded', playable_available: true, delivery_stage: 'preparing' };
  const ready = { ...prepared, stable_download_ready: true, delivery_stage: 'ready' };
  applyVideoTaskStatus('video', prepared);
  assert.deepEqual(saves.splice(0), ['video_status']);
  applyVideoTaskStatus('video', ready);
  assert.deepEqual(saves.splice(0), ['video_status']);
  assert.equal(node.data.videoDownloadUrl, '/api/video/download/old-video');
  applyVideoTaskStatus('video', ready);
  assert.deepEqual(saves.splice(0), []);
  node.data.videoSubmission.state = 'unconfirmed';
  applyVideoTaskStatus('video', ready);
  assert.deepEqual(saves.splice(0), ['video_status']);
  assert.equal(node.data.videoSubmission.state, 'accepted');
  for (const status of ['failed', 'cancelled']) {
    const terminal = { id: taskId, provider_task_id: prepared.provider_task_id, local_status: status };
    applyVideoTaskStatus('video', terminal);
    assert.deepEqual(saves.splice(0), ['video_status']);
    applyVideoTaskStatus('video', terminal);
    assert.deepEqual(saves.splice(0), []);
  }
});
test('actual collector retains connected video/audio identity and clears disconnected references', () => {
  const engine = { nodes: new Map([
    ['target', { id: 'target', type: 'video', data: { mode: 'all-reference-video' } }],
    ['video', { id: 'video', type: 'video', data: { taskId: 'task-a', selectedVideoResult: { taskId: 'task-a' } } }],
    ['audio', { id: 'audio', type: 'audio', data: { assetId: 'audio-a', sourceVersion: 'a'.repeat(64) } }],
  ]), connections: [{ from: 'video', to: 'target' }, { from: 'audio', to: 'target' }] };
  const ctx = vm.createContext({ engine, window: { UltimateCanvasGenerationNodes: workflow, UltimateCanvasGenerationInteractions: interactions } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['generationReferenceState', 'generationReferenceItems', 'canvasReferencesForNode', 'referenceIdsFromNodeData', 'referenceUrlsFromNodeData', 'uniqueList'], ctx);
  const result = plain(actual.canvasReferencesForNode('target'));
  assert.deepEqual(result.items.map(item => item.kind), ['video', 'audio']);
  assert.equal(result.items[0].taskId, 'task-a'); assert.equal(result.items[0].sourceNodeId, 'video');
  engine.nodes.get('target').data.canvas_references = result;
  engine.connections = engine.connections.filter(edge => edge.from !== 'video');
  assert.deepEqual(plain(actual.canvasReferencesForNode('target')).items.map(item => item.kind), ['audio']);
  engine.nodes.get('audio').data.assetId = 'audio-b'; delete engine.nodes.get('audio').data.sourceVersion;
  assert.equal(actual.canvasReferencesForNode('target').items[0].sourceVersion, undefined, 'old version is not borrowed by a replacement source');
});
test('same asset retains separate library and connected origins while quoting only one input', () => {
  const target = { id: 'target', type: 'video', data: { planReferences: [
    { nodeId: 'library-a', kind: 'image', assetId: 'asset-a', referenceImageId: 'ref-a' }
  ] } };
  const source = { id: 'source', type: 'image', data: { assetId: 'asset-a', referenceImageId: 'ref-a' } };
  const engine = { nodes: new Map([[target.id, target], [source.id, source]]), connections: [{ from: source.id, to: target.id }] };
  const context = vm.createContext({ engine, window: { UltimateCanvasGenerationNodes: workflow, UltimateCanvasGenerationInteractions: interactions } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['generationReferenceState', 'generationReferenceItems',
    'canvasReferencesForNode', 'referenceIdsFromNodeData', 'referenceUrlsFromNodeData', 'uniqueList'], context);
  assert.deepEqual(plain(actual.generationReferenceItems(target.id).map(item => item.origins)), [['素材库', '画布连线']]);
  assert.equal(actual.canvasReferencesForNode(target.id).items.length, 1);
  engine.connections = [];
  assert.deepEqual(plain(actual.generationReferenceItems(target.id).map(item => item.origins)), [['素材库']]);
  assert.equal(actual.canvasReferencesForNode(target.id).items[0].assetId, source.data.assetId);
});
test('actual workspace consumer accepts server scope only and isolates account/document', () => {
  const runtime = { selectedProjectId: 'p', documentId: 'd', bootstrap: { user: { id: 'u' } },
    workspaceContext: { owner_id: 'u', project_id: 'p', document_id: 'd', workspace_key: 'uc2_' + 'a'.repeat(64) } };
  const ctx = vm.createContext({ canvasRuntime: runtime });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['canvasWorkspaceKey'], ctx);
  assert.equal(actual.canvasWorkspaceKey(), runtime.workspaceContext.workspace_key);
  runtime.selectedProjectId = 'other'; assert.equal(actual.canvasWorkspaceKey(), '');
  runtime.selectedProjectId = 'p';
  runtime.documentId = 'other'; assert.equal(actual.canvasWorkspaceKey(), '');
  runtime.documentId = 'd'; runtime.bootstrap.user.id = 'other'; assert.equal(actual.canvasWorkspaceKey(), '');
  runtime.bootstrap.user.id = 'u'; runtime.workspaceContext = null; assert.equal(actual.canvasWorkspaceKey(), '', 'no historical/default key invention');
});
test('actual workspace consumer rejects absent identity and malformed keys', () => {
  const scope = { project_id: 'p', document_id: 'd', workspace_key: 'uc2_' + 'a'.repeat(64) };
  const runtime = { selectedProjectId: 'p', documentId: 'd', bootstrap: null, workspaceContext: scope };
  const actual = functions('public/tools/ultimate-canvas/app.js', ['canvasWorkspaceKey'], vm.createContext({ canvasRuntime: runtime }));
  for (const bootstrap of [null, {}, { user: {} }, { user: { id: '' } }]) {
    runtime.bootstrap = bootstrap;
    assert.equal(actual.canvasWorkspaceKey(), '', 'missing identity must not match a missing owner');
  }
  runtime.bootstrap = { user: { id: 'u' } }; scope.owner_id = 'u';
  for (const key of ['', 'legacy-workspace', 'uc2_short']) {
    scope.workspace_key = key;
    assert.equal(actual.canvasWorkspaceKey(), '');
  }
});
test('actual initial reads reach fetch without an uninitialized workspace header', async () => {
  const runtime = { selectedProjectId: null, documentId: null, bootstrap: null, workspaceContext: null };
  const requests = [];
  const ctx = vm.createContext({ canvasRuntime: runtime, backendEndpoint: url => url,
    fetch: async (url, options) => { requests.push({ url, options }); return { ok: true, text: async () => '{"ok":true}' }; },
  });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['canvasWorkspaceKey', 'workspaceHeaders', 'requestJson'], ctx);
  for (const endpoint of ['/api/tools/ultimate-canvas/bootstrap', '/api/tools/ultimate-canvas/document?document_id=existing']) {
    assert.deepEqual(plain(await actual.requestJson(endpoint, { cache: 'no-store' })), { ok: true });
    const request = requests.at(-1);
    assert.equal(request.url, endpoint);
    assert.equal(request.options.method, 'GET');
    assert.equal(request.options.credentials, 'same-origin');
    assert.equal(request.options.headers['x-tab-id'], undefined);
    assert.equal(request.options.headers['x-canvas-project-id'], undefined);
    assert.ok(request.options.headers['x-canvas-capabilities'].includes('canvas.references.v1'));
  }
  assert.equal(requests.length, 2);
  assert.equal(runtime.bootstrap, null);
  assert.equal(runtime.workspaceContext, null);
});
test('actual duplicate preserves typed input task identity but strips execution state', () => {
  const references = { version: 1, items: [{ kind: 'video', role: 'reference', taskId: 'input-task', sourceNodeId: 'source', sourceVersion: 'a'.repeat(64) }] };
  const data = commands.duplicateNodeData({ type: 'video', data: { canvas_references: references,
    taskId: 'execution-task', videoSubmission: { state: 'unconfirmed' }, generationStatus: 'running', prompt: 'synthetic' } }, new Map([['source', 'copied-source']]), new Map());
  assert.equal(data.taskId, undefined); assert.equal(data.videoSubmission, undefined);
  assert.equal(data.canvas_references.items[0].taskId, 'input-task'); assert.equal(data.canvas_references.items[0].sourceNodeId, 'copied-source');
  assert.deepEqual(references.items[0].sourceNodeId, 'source');
});
test('actual image quote keeps its strict body while canvas writes retain capabilities', async () => {
  const requests = [];
  const ctx = vm.createContext({ backendEndpoint: url => url, workspaceHeaders: () => ({}), fetch: async (url, options) => {
    requests.push({ url, options }); return { ok: true, text: async () => '{}' };
  } });
  const { requestJson } = functions('public/tools/ultimate-canvas/app.js', ['requestJson'], ctx);
  const quote = { kind: 'image', project_id: 'project-a', model: 'gpt-image-2.6-sunburst', count: 1 };
  await requestJson('/api/tools/ultimate-canvas/quote', { method: 'POST', payload: quote });
  await requestJson('/api/tools/ultimate-canvas/document', { method: 'POST', payload: { document_id: 'document-a' } });
  assert.deepEqual(JSON.parse(requests[0].options.body), quote);
  assert.match(requests[0].options.headers['x-canvas-capabilities'], /canvas\.references\.v1/);
  assert.ok(JSON.parse(requests[1].options.body).required_capabilities.includes('canvas.references.v1'));
});
test('background video quote uses the same reference order and mode as the video node', () => {
  const engine = { nodes: new Map([
    ['target', { id: 'target', type: 'video', data: { mode: 'first-last-frame-video' } }],
    ['door', { id: 'door', type: 'image', data: { assetId: 'asset-door', referenceImageId: 'ref-door' } }],
    ['lamp', { id: 'lamp', type: 'image', data: { assetId: 'asset-lamp', referenceImageId: 'ref-lamp' } }],
  ]), connections: [{ from: 'door', to: 'target' }, { from: 'lamp', to: 'target' }] };
  const ctx = vm.createContext({ engine, canvasRuntime: { selectedProjectId: 'p', documentId: 'd', selectedVideoCardId: 'c' },
    canvasWorkspaceKey: () => '', promptWithConnectedText: payload => payload.prompt,
    window: { UltimateCanvasGenerationNodes: workflow, UltimateCanvasGenerationInteractions: interactions } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['videoGenerationRequestInput', 'generationReferenceState', 'generationReferenceItems',
    'generationReferenceImageIds', 'canvasReferencesForNode', 'referenceIdsFromNodeData', 'referenceUrlsFromNodeData', 'uniqueList'], ctx);
  const settings = { provider: 'seedance', model: 'dreamina-seedance-2-0-260128', ratio: '16:9', duration: 5, resolution: '480p' };
  const request = workflow.videoPricingRequest(actual.videoGenerationRequestInput({ nodeId: 'target', settings })).payload;
  assert.equal(request.generation_mode, 'first_last_frame');
  assert.deepEqual(plain(request.reference_image_ids), ['ref-door', 'ref-lamp']);
  assert.deepEqual(plain(request.canvas_references.items.map(item => item.role)), ['first', 'last']);
});
test('a library pick after an unsaved wire keeps the wire as first frame in the reopened canvas and quote', () => {
  const target = { id: 'target', type: 'video', data: { mode: 'first-last-frame-video' } };
  const engine = { nodes: new Map([
    ['target', target],
    ['door', { id: 'door', type: 'image', data: { assetId: 'asset-door', referenceImageId: 'ref-door' } }],
  ]), connections: [{ from: 'door', to: 'target' }] };
  const context = vm.createContext({ engine, canvasRuntime: { selectedProjectId: 'p', documentId: 'd', selectedVideoCardId: 'c' },
    canvasWorkspaceKey: () => '', promptWithConnectedText: payload => payload.prompt,
    window: { UltimateCanvasGenerationNodes: workflow, UltimateCanvasGenerationInteractions: interactions } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['appendGenerationPlanReferences', 'videoGenerationRequestInput',
    'generationReferenceState', 'generationReferenceItems', 'generationReferenceImageIds', 'canvasReferencesForNode', 'referenceIdsFromNodeData', 'referenceUrlsFromNodeData', 'uniqueList'], context);
  actual.appendGenerationPlanReferences(target, [{ nodeId: 'import-lamp', kind: 'image', assetId: 'asset-lamp', referenceImageId: 'ref-lamp' }]);
  const expected = [['ref-door', 'first'], ['ref-lamp', 'last']];
  assert.deepEqual(plain(actual.generationReferenceImageIds('target')), ['ref-door', 'ref-lamp']);
  target.data.canvas_references = plain(actual.canvasReferencesForNode('target'));
  engine.nodes.set('target', plain(target));
  const settings = { provider: 'seedance', model: 'dreamina-seedance-2-0-260128', ratio: '16:9', duration: 5, resolution: '480p' };
  const input = actual.videoGenerationRequestInput({ nodeId: 'target', settings });
  const quote = workflow.videoPricingRequest(input).payload;
  const request = workflow.videoRequest(input).payload;
  for (const payload of [quote, request]) {
    assert.deepEqual(plain(payload.reference_image_ids), ['ref-door', 'ref-lamp']);
    assert.deepEqual(plain(payload.canvas_references.items.map(item => [item.referenceImageId, item.role])), expected);
  }
});
test('a reopened copy adopts the copied source and removing its reference also removes the copy edge', () => {
  const engine = { nodes: new Map([
    ['target', { id: 'target', type: 'video', data: { mode: 'first-last-frame-video',
      planReferences: [
        { nodeId: 'snapshot-door', kind: 'image', referenceImageId: 'ref-door', sourceNodeId: 'old-door' },
        { nodeId: 'import-lamp', kind: 'image', assetId: 'asset-lamp', referenceImageId: 'ref-lamp' },
      ],
      canvas_references: { version: 1, items: [
        { kind: 'image', role: 'first', assetId: 'asset-door', referenceImageId: 'ref-door', sourceNodeId: 'door' },
        { kind: 'image', role: 'last', assetId: 'asset-lamp', referenceImageId: 'ref-lamp' },
      ] } } }],
    ['door', { id: 'door', type: 'image', data: { assetId: 'asset-door', referenceImageId: 'ref-door' } }],
  ]), connections: [{ from: 'door', to: 'target' }],
    disconnectNodes(from, to) {
      this.connections = this.connections.filter(edge => edge.from !== from || edge.to !== to);
      return true;
    },
    applyCommandSnapshot(snapshot) {
      this.nodes = new Map(snapshot.nodes.map(node => [node.id, node]));
      this.connections = snapshot.connections;
      return { removedNodeIds: [] };
    } };
  const graphCommands = commands.createCanvasCommands(engine);
  const context = vm.createContext({ engine, graphCommands, syncAllNodesFromDom() {}, syncReferenceSelection() {},
    renderGenerationNodeControls() {}, renderReferenceSelectionStatus() {}, scheduleCanvasSave() {},
    window: { UltimateCanvasGenerationNodes: workflow, UltimateCanvasGenerationInteractions: interactions } });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['removeGenerationReference', 'generationReferenceItems',
    'generationReferenceState', 'canvasReferencesForNode', 'generationReferenceImageIds',
    'referenceIdsFromNodeData', 'referenceUrlsFromNodeData', 'uniqueList'], context);
  const state = actual.generationReferenceState('target');
  assert.equal(state.imported[0].sourceNodeId, 'door');
  assert.equal(state.imported[0].assetId, 'asset-door');
  assert.deepEqual(plain(actual.canvasReferencesForNode('target', state.items)).items.map(item => [item.role, item.sourceNodeId ?? null]),
    [['first', 'door'], ['last', null]]);
  assert.deepEqual(plain(actual.generationReferenceImageIds('target')), ['ref-door', 'ref-lamp']);
  assert.equal(actual.removeGenerationReference('target', 'snapshot-door'), true);
  assert.equal(engine.connections.length, 0);
  assert.deepEqual(plain(actual.generationReferenceImageIds('target')), ['ref-lamp']);
  assert.ok(graphCommands.undo());
  assert.equal(engine.connections.length, 1);
  assert.deepEqual(plain(actual.generationReferenceImageIds('target')), ['ref-door', 'ref-lamp']);
  assert.equal(graphCommands.undo(), false, 'one gesture is one undo entry');
  assert.ok(graphCommands.redo());
  assert.equal(engine.connections.length, 0);
  assert.deepEqual(plain(actual.generationReferenceImageIds('target')), ['ref-lamp']);
});
test('first video request reaches readiness and an unresolved original still only recovers', async () => {
  const node = { data: {} }, checked = [], recovered = [];
  const ctx = vm.createContext({ engine: { nodes: new Map([['target', node]]) }, window: { CanvasGenerationAPI: {} },
    canvasRuntime: { unsentVideoRequests: new Map(), documentId: 'd', bootstrap: { user: { id: 'u' } } },
    recoverVideoSubmission: async id => recovered.push(id),
    generationReadiness: payload => { checked.push(payload.nodeId); return { ready: false }; }, showCanvasNotice() {} });
  const { submitNodeGeneration } = functions('public/tools/ultimate-canvas/app.js', ['submitNodeGeneration'], ctx);
  await submitNodeGeneration({}, {}, { kind: 'video', nodeId: 'target' });
  node.data.videoSubmission = { requestId: 'original', userId: 'u', documentId: 'd', state: 'unconfirmed' };
  await submitNodeGeneration({}, {}, { kind: 'video', nodeId: 'target' });
  assert.deepEqual(checked, ['target']);
  assert.deepEqual(recovered, ['target']);
});
test('single-video quote checks changes both before and after confirmation', async () => {
  for (const stage of ['before-confirmation', 'during-confirmation', 'unchanged']) {
    const node = { data: {}, settings: { provider: 'seedance', ratio: '16:9' } };
    const payload = { kind: 'video', nodeId: 'target', settings: { ...node.settings } };
    const notices = [];
    let confirmations = 0, submissions = 0;
    const changeRatio = () => { node.settings = { ...node.settings, ratio: '9:16' }; };
    const ctx = vm.createContext({
      engine: { nodes: new Map([['target', node]]) },
      window: { CanvasGenerationAPI: {}, UltimateCanvasGenerationNodes: workflow,
        UltimateCanvasGenerationInteractions: interactions },
      canvasRuntime: { bootstrap: { user: { id: 'u' } }, unsentVideoRequests: new Map(),
        pendingGenerationSubmissions: { start: () => { submissions++; return false; } } },
      generationReadiness: () => ({ ready: true }), hasCurrentGenerationSubmission: () => false,
      canvasVideoBatchScope: () => ({}), readCanvasVideoBatches: async () => {},
      canvasVideoBatchCurrent: () => true, videoBatchController: { peek: () => ({}), blocked: () => false },
      canvasVideoBatchInputSignature: item => item.settings.ratio, collectGenerationPayload: () => ({ settings: node.settings }),
      currentGenerationContext: () => ({ epoch: 1, documentId: 'd', nodeId: 'target', node }),
      videoEstimateSignature: settings => settings.ratio, generationSettingsForNode: () => node.settings,
      videoGenerationRequestInput: item => item, showCanvasNotice: message => notices.push(message),
      requestJson: async () => {
        if (stage === 'before-confirmation') changeRatio();
        return { estimatedCost: 25, pricing_revision: 'rate-v1', pricing_quote_token: 'synthetic' };
      },
      requestCanvasConfirmation: async () => {
        confirmations++;
        if (stage === 'during-confirmation') changeRatio();
        return stage !== 'unchanged';
      },
    });
    const { submitNodeGeneration } = functions('public/tools/ultimate-canvas/app.js', ['submitNodeGeneration'], ctx);
    await submitNodeGeneration({}, {}, payload);
    assert.equal(confirmations, stage === 'before-confirmation' ? 0 : 1, stage);
    assert.equal(submissions, 0, stage);
    assert.deepEqual(notices, stage === 'unchanged' ? [] : ['画布或参数已变化，请重新确认价格。'], stage);
    assert.equal(node._videoQuoteBusy, false);
  }
});
test('story document requests declare both supported canvas capabilities', async () => {
  const requests = [];
  const ctx = vm.createContext({ DOC_API: '/api/tools/ultimate-canvas/document', fetch: async (url, options) => {
    requests.push({ url, options }); return { ok: true, json: async () => ({}) };
  } });
  const { request } = functions('src/app/story-studio/story-studio.tsx', ['request'], ctx);
  await request('/api/tools/ultimate-canvas/document', { document_json: '{}' });
  await request('/api/tasks/estimate', { duration: 5 });
  assert.deepEqual(requests[0].options.headers['x-canvas-capabilities'].split(','), ['canvas_video_batch_v1', 'canvas.references.v1']);
  assert.equal(requests[1].options.headers['x-canvas-capabilities'], undefined);
});
test('story replacement mounts only the selected old image in the server-confirmed canvas workspace', async () => {
  const shared = functions('src/components/canvas-workspace-client.ts', ['canvasWorkspaceHeaders', 'isCanvasWorkspaceKey'], vm.createContext({}));
  const workspace = { version: 2, owner_id: 'user-a', document_id: 'doc-a', project_id: 'project-a',
    video_card_id: 'card-a', workspace_key: 'uc2_' + '8'.repeat(64) };
  const old = { type: 'image', identity: 'asset:old', assetId: 'old', referenceImageId: 'old-ref' };
  const next = { type: 'image', identity: 'asset:new', assetId: 'new' };

  for (const outcome of ['mounted', 'different-asset', 'different-document', 'already-linked']) {
    const current = { current: { draft: { shots: [{ id: 'shot-04' }] }, references: { 'shot-04': old } } };
    const calls = [];
    let saves = 0;
    const context = vm.createContext({ ...shared, current, userId: 'user-a', nodeId: 'story-a', failedSave: { current: null },
      documentRef: { current: { id: 'doc-a', project_id: 'project-a',
        workspace_context: outcome === 'different-document' ? { ...workspace, document_id: 'doc-b' } : workspace } },
      assertCurrentContext() {}, change(work) { current.current = work; }, async save() { saves++; }, setNotice() {},
      async fetch(path, options) {
        calls.push({ path, options });
        return { ok: true, async json() {
          return { success: true, items: [{ kind: 'image', assetId: outcome === 'different-asset' ? 'other' : 'new', referenceImageId: 'linked-new' }] };
        } };
      },
    });
    const { selectReference } = functions('src/app/story-studio/story-studio.tsx', ['selectReference'], context);
    const replacing = selectReference('shot-04', outcome === 'already-linked' ? { ...next, referenceImageId: 'existing-new' } : next);
    if (outcome === 'different-document' || outcome === 'different-asset') {
      await assert.rejects(replacing, outcome === 'different-document' ? /画布工作区未能确认/ : /原图未能关联/);
      assert.equal(current.current.references['shot-04'], old);
      assert.equal(saves, 0);
    } else {
      await replacing;
      assert.equal(current.current.references['shot-04'].referenceImageId, outcome === 'mounted' ? 'linked-new' : 'existing-new');
      assert.equal(saves, 1);
    }
    assert.equal(calls.length, outcome === 'different-document' || outcome === 'already-linked' ? 0 : 1);
    if (calls.length) {
      const [{ path, options }] = calls;
      assert.equal(path, '/api/workspace/assets');
      assert.equal(options.headers['x-tab-id'], workspace.workspace_key);
      assert.equal(options.headers['x-canvas-document-id'], 'doc-a');
      assert.equal(options.headers['x-canvas-project-id'], 'project-a');
      assert.equal(options.headers['x-canvas-card-id'], 'card-a');
      assert.equal(options.headers['x-canvas-node-id'], 'story-a');
      assert.equal(options.headers['x-upload-owner-id'], 'user-a');
      assert.deepEqual(JSON.parse(options.body), { selection: [{ assetId: 'new' }], role: 'reference_image' });
    }
  }
});
test('actual upload recovery keeps original request and never resends unknown bytes; stale account stops', async () => {
  const saved = new Map(); let rawUploads = 0, queries = 0;
  const identity = { hash: 'a'.repeat(64), fileSize: 10, mimeType: 'image/png' };
  const ctx = vm.createContext({
    validId: value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value), URLSearchParams,
    canvasHeaders: () => ({ 'x-canvas-capabilities': 'canvas.references.v1' }), UploadNotAcceptedError: class extends Error {},
    localStorage: { getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) },
    uploadFileAsAsset: async (_file, options) => { const existing = await options.beforeUpload(identity); if (existing) return existing; rawUploads++; throw Error('raw boundary must not be used'); },
    fetch: async url => { queries++; const query = new URL('https://synthetic.invalid' + url).searchParams; assert.equal(query.get('request_id'), 'original-request'); return { ok: true }; },
    readJsonResponse: async () => ({ found: true, associated: true, asset: { id: 'asset-a' } }),
  });
  const actual = functions('src/app/tools/ultimate-canvas/CanvasFrame.tsx', ['uploadCanvasOriginal'], ctx);
  const context = { userId: 'user-a', projectId: 'project-a', documentId: 'document-a', nodeId: 'node-a', cardId: 'card-a', requestId: 'current-request' };
  const key = `sd2_canvas_upload:${context.userId}:${context.projectId}:${context.cardId}:${context.documentId}:${identity.hash}`;
  saved.set(key, JSON.stringify({ requestId: 'original-request', ...identity }));
  const result = await actual.uploadCanvasOriginal({}, context, () => true);
  assert.equal(result.requestId, 'original-request'); assert.equal(rawUploads, 0); assert.equal(queries, 1); assert.ok(saved.has(key));
  await assert.rejects(() => actual.uploadCanvasOriginal({}, context, () => false));
  assert.equal(queries, 1); assert.ok(saved.has(key));
});
test('actual upload tray finds only this document and card, and clears markers after node save', () => {
  const hash = 'a'.repeat(64);
  const runtime = { bootstrap: { user: { id: 'owner' } }, documentId: 'canvas-a', selectedProjectId: 'project-a', selectedVideoCardId: 'card-a' };
  const storage = Object.create(null);
  Object.defineProperties(storage, {
    getItem: { value: key => storage[key] },
    removeItem: { value: key => delete storage[key] },
  });
  const add = (suffix, extra = {}, owner = 'owner', documentId = 'canvas-a') => {
    const marker = { requestId: 'original-' + suffix, nodeId: 'node-upload-' + suffix, hash, fileSize: 10, mimeType: 'image/png', ...extra };
    const key = ['sd2_canvas_upload', 'v3', owner, documentId, marker.nodeId, marker.requestId, marker.hash].join(':');
    storage[key] = JSON.stringify(marker);
    return key;
  };
  const original = add('a', { projectId: 'project-a', cardId: 'card-a', fileName: 'original.png' });
  const legacy = add('legacy');
  const otherCard = add('other-card', { projectId: 'project-a', cardId: 'different' });
  const otherOwner = add('other-owner', {}, 'another-owner');
  const otherDocument = add('other-document', {}, 'owner', 'another-canvas');
  add('invalid', { fileSize: 0 });
  const ctx = vm.createContext({ canvasRuntime: runtime, canvasWorkspaceKey: () => 'from-server', localStorage: storage });
  const actual = functions('public/tools/ultimate-canvas/app.js', ['canvasUploadMarkers', 'clearSavedCanvasUploadMarkers'], ctx);
  assert.deepEqual(plain(actual.canvasUploadMarkers().map(({ key, scopeRecorded }) => ({ key, scopeRecorded }))), [
    { key: original, scopeRecorded: true }, { key: legacy, scopeRecorded: false },
  ]);
  actual.clearSavedCanvasUploadMarkers([{ id: 'node-upload-a', data: { assetId: 'original-asset' } }]);
  assert.ok(storage[original], 'a graph node without an upload identity cannot clear the marker');
  actual.clearSavedCanvasUploadMarkers([{ id: 'node-upload-a', data: { source: 'upload', assetId: 'original-asset' } }]);
  assert.equal(storage[original], undefined);
  for (const key of [legacy, otherCard, otherOwner, otherDocument]) assert.ok(storage[key]);
});
test('actual reopened upload follows the original file, receipt and target without sending bytes', async () => {
  const marker = { requestId: 'original', nodeId: 'node-upload-a', hash: 'a'.repeat(64), fileSize: 10, mimeType: 'image/png', scopeRecorded: true };
  const asset = { id: 'original-asset', fileName: 'original.png' };
  for (const outcome of ['modern', 'legacy-receipt', 'legacy-unknown-scope', 'unknown-file', 'stale']) {
    const operations = [];
    let sameContext = true;
    const ctx = vm.createContext({ URLSearchParams, AbortSignal,
      canvasRuntime: { documentId: 'canvas-a', selectedProjectId: 'project-a', selectedVideoCardId: 'card-a' },
      engine: { nodes: new Map(), performUserEdit: (_name, operation) => operation() },
      uploadContextKey: () => sameContext ? 'original-context' : 'new-context',
      canvasWriteAllowed: () => true, canvasWorkspaceKey: () => 'from-server',
      workspaceHeaders: node => ({ 'x-canvas-node-id': node }),
      requestJson: async url => {
        operations.push('lookup');
        const query = new URL('https://synthetic.invalid' + url).searchParams;
        assert.equal(query.get('request_id'), marker.requestId);
        assert.equal(query.get('canvas_node_id'), marker.nodeId);
        assert.equal(query.get('video_card_id'), 'card-a');
        assert.equal(query.get('hash'), marker.hash);
        if (outcome === 'stale') sameContext = false;
        if (outcome === 'unknown-file') return { found: false };
        return { found: true, associated: outcome === 'legacy-receipt', receipt: { workspace_asset_id: 'existing-link' }, asset };
      },
      postJson: async (url, payload, options) => {
        operations.push('associate');
        assert.equal(url, '/api/tools/ultimate-canvas/upload');
        assert.equal(payload.asset_id, asset.id);
        assert.equal(payload.request_id, marker.requestId);
        assert.equal(payload.canvas_node_id, marker.nodeId);
        assert.equal(payload.canvas_document_id, 'canvas-a');
        assert.equal(options.headers['x-canvas-node-id'], marker.nodeId);
        return { success: true, workspace_asset_id: 'first-link', asset };
      },
      document: { getElementById: () => ({ getBoundingClientRect: () => ({ x: 0, y: 0, width: 20, height: 20 }) }) },
      canvasFilePosition: (x, y) => ({ x, y }),
      createUploadedNode: (result, _x, _y, _connection, nodeId) => {
        operations.push('node');
        assert.equal(nodeId, marker.nodeId);
        assert.equal(result.asset.id, asset.id);
        assert.equal(result.workspace_asset_id, outcome === 'legacy-receipt' ? 'existing-link' : 'first-link');
        return nodeId;
      },
    });
    const actual = functions('public/tools/ultimate-canvas/app.js', ['recoverCanvasUpload'], ctx);
    const invoke = () => actual.recoverCanvasUpload({ ...marker, scopeRecorded: !outcome.startsWith('legacy') }, 'original-context',
      name => { operations.push('name'); assert.equal(name, asset.fileName); });
    if (outcome === 'stale' || outcome === 'unknown-file') {
      await assert.rejects(invoke);
      assert.deepEqual(operations, ['lookup']);
    } else if (outcome === 'legacy-unknown-scope') {
      assert.match(await invoke(), /从素材库选用/);
      assert.deepEqual(operations, ['lookup', 'name']);
    } else {
      assert.match(await invoke(), /已加入画布/);
      assert.deepEqual(operations, outcome === 'modern' ? ['lookup', 'name', 'associate', 'node'] : ['lookup', 'name', 'node']);
    }
  }
});
(async () => {
  let failed = 0;
  for (const { name, run } of tests) { try { await run(); console.log('ok ' + name); } catch (error) { failed++; console.log('FAIL ' + name + ': ' + error.stack); } }
  console.log(JSON.stringify({ suite: 'f24-actual-consumers', total: tests.length, failed, nativePrisma: false, providerCalls: 0, browser: false }));
  if (failed) process.exitCode = 1;
})();
