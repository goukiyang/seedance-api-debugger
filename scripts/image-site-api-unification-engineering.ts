import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { IMAGE_STUDIO_MODELS, IMAGE_STUDIO_MODEL_LABELS, normalizeImageStudioQuality } from '../src/lib/image-studio/model-catalog';
import { MAX_REFERENCE_IMAGES } from '../src/lib/image-studio/limits';

// Load the complete production route, including its local helpers. Only imported
// I/O boundaries are substituted; no production database or provider is loaded.
const routeFile = path.resolve('src/app/api/assets/generate/route.ts');
const routeSource = fs.readFileSync(routeFile, 'utf8');
const compiled = ts.transpileModule(routeSource, {
  reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});
assert.deepEqual(compiled.diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error), []);

class AuthError extends Error {
  constructor(message: string, public status = 403) { super(message); }
}
class StudioError extends AuthError {}
class ImageGenerationApiError extends AuthError {}
class ImageGenerationChannelError extends AuthError {}
class ImageGenerationQualityRouteError extends AuthError {}
class QueueMaintenanceError extends AuthError {}
class QueueCapacityError extends AuthError {}
class CanvasPromptReferenceError extends AuthError {}

type Actor = { id: string; account_type: string; status: string; canGenerate: boolean };
type Body = Record<string, any>;
const owner = 'fixture-owner-a';
const model = 'gpt-image-2.5-flare';
const channel = { channelId: 'original', configRevision: 'fixture-channel-version' };
const quote = { billingQuoteId: 'fixture-billing-quote', estimatedCredits: 0.6, pricingRevision: 'fixture-pricing-revision' };
const clone = <T,>(value: T): T => structuredClone(value);

function fixture() {
  const state = {
    actor: { id: owner, account_type: 'internal', status: 'active', canGenerate: true } as Actor | null,
    defaultModel: model,
    provider: 'musk',
    canvasInput: null as any,
    calls: {
      prepare: [] as any[][], submit: [] as any[][], project: [] as Array<{ owner: string; id: string }>,
      references: [] as Array<{ owner: string; id: string }>, referenceInputs: [] as any[], capture: [] as any[][],
      provider: 0, network: 0, database: 0, files: 0,
    },
  };
  const fail = (kind: 'provider' | 'network' | 'database' | 'files') => {
    state.calls[kind]++;
    throw new Error(`Unexpected ${kind} I/O in isolated route check`);
  };
  const settings = (selectedModel = state.defaultModel) => ({ enabled: true, provider: state.provider,
    default_model: selectedModel, default_ratio: '16:9', default_size: '1K', max_outputs_per_request: 1,
    api_key: 'fixture-only', base_url: 'https://provider.fixture.invalid' });
  const prisma = new Proxy({}, { get: () => new Proxy({}, { get: () => () => fail('database') }) });
  const modules: Record<string, any> = {
    'next/server': { NextResponse: { json: (value: unknown, options: ResponseInit = {}) => Response.json(value, options) } },
    fs: { existsSync: () => fail('files'), readFileSync: () => fail('files') }, path,
    '@/lib/prisma': { prisma },
    '@/lib/auth/session': { AuthError, getSession: async () => state.actor },
    '@/lib/access/feature-guard': { assertInternalOnly: (actor: Actor, message: string) => {
      if (actor.account_type !== 'internal') throw new AuthError(message);
    } },
    '@/lib/canvas-documents': { assertCanEditCanvasDocument: async () => { throw new AuthError('无权编辑此画布'); } },
    '@/lib/canvas-reference-inputs': { resolveCanvasReferenceInputs: async (_actor: Actor, input: unknown) => {
      state.calls.referenceInputs.push(clone(input)); return clone(state.canvasInput);
    } },
    '@/lib/canvas-prompt-compatibility': { assertCanvasPromptCompatibility: async () => undefined },
    '@/lib/canvas-prompt-references': { CanvasPromptReferenceError, parseCanvasPromptMentions: () => null,
      compileCanvasPromptReferences: () => { throw new Error('Unexpected bound prompt fixture'); },
      validateCanvasBoundReferenceImageIds: (ids: string[]) => ids },
    '@/lib/integrations/image-generation': {
      ImageGenerationApiError, ImageGenerationChannelError,
      getImageGenerationChannels: async () => ({ shared: settings(), banana: settings() }),
      selectImageGenerationSettings: (_channels: unknown, selectedModel: string) => settings(selectedModel),
      isImageGenerationApiReady: () => true,
      captureImageGenerationChannel: async (...args: any[]) => { state.calls.capture.push(clone(args)); return clone(channel); },
      captureImageGenerationRequestChannel: async () => { throw new Error('Unexpected non-original channel'); },
      resolveImageGenerationChannelSnapshot: async () => settings(),
      validateImageGenerationChannel: () => ({ ok: true }),
      createImageGeneration: async () => fail('provider'),
    },
    '@/lib/image-studio/provider': { requestStudioImages: async () => fail('provider') },
    '@/lib/integrations/image-generation-defaults': { ImageGenerationQualityRouteError,
      resolveImageGenerationRequestChannel: async () => null },
    '@/lib/image-studio/access': { canUseCompanyTemplates: (actor: Actor) => actor.status === 'active' && actor.canGenerate },
    '@/lib/image-studio/settings': { getImageStudioSettings: async () => ({ revision: 7 }) },
    '@/lib/image-studio/limits': { MAX_REFERENCE_IMAGES },
    '@/lib/image-studio/modules': { defaultStudioModuleId: (id: string) => `default-${id}` },
    '@/lib/image-studio/tasks': { StudioError, submitStudioBatch: async (...args: any[]) => {
      state.calls.submit.push(clone(args)); return 'fixture-original-batch';
    } },
    '@/lib/image-studio/billing-quote-service': { prepareImageBillingQuote: async (...args: any[]) => {
      state.calls.prepare.push(clone(args)); return clone(quote);
    } },
    '@/lib/pricing/image': { withImagePricing: async (input: unknown) => ({ settings: input, quote: null }) },
    '@/lib/image-studio/queue-capacity': { QueueMaintenanceError, QueueCapacityError },
    '@/lib/projects/permissions': {
      getProjectForGeneration: async (actor: Actor, id: string) => {
        state.calls.project.push({ owner: actor.id, id });
        if (id !== `project-${actor.id}`) throw new AuthError('无权在此项目生成');
        return { id };
      },
      getProjectAccess: async () => { throw new Error('Unexpected canvas project lookup'); },
    },
    '@/lib/reference-albums/permissions': {
      uniquePreserveOrder: (ids: string[]) => Array.from(new Set(ids)),
      assertCanUseReferenceImage: async (actor: Actor, id: string) => {
        state.calls.references.push({ owner: actor.id, id });
        if (!id.startsWith(`${actor.id}-reference-`)) throw new AuthError('参考图不存在或无权使用');
        return { id, asset_id: `asset-${id}`, asset: { status: 'active', owner_id: actor.id,
          original_url: `https://media.fixture.invalid/${id}.png`, mime_type: 'image/png' } };
      },
    },
    '@/lib/video-cards/permissions': { assertCanGenerateInVideoCard: async () => { throw new Error('Unexpected legacy video card'); } },
    '@/lib/image-studio/model-catalog': { IMAGE_STUDIO_MODELS, IMAGE_STUDIO_MODEL_LABELS, normalizeImageStudioQuality },
    '@/lib/image-studio/ratios': { normalizeStudioRatio: (value: string) => value },
    '@/lib/image-generation/resolution': { isGeminiImageModel: (value: string) => value.startsWith('gemini-'),
      normalizeImageResolution: (_model: string, value: string) => value, IMAGE_RESOLUTION_OPTIONS: ['1K', '2K', '4K'] },
    '@/lib/image-studio/quality-routing': { assertImageQualityReferenceCount: () => undefined },
  };
  const module = { exports: {} as { POST?: (request: Request) => Promise<Response> } };
  vm.runInNewContext(compiled.outputText, {
    module, exports: module.exports, console, URL, Request, Response, Buffer,
    fetch: () => fail('network'),
    require: (name: string) => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected production import: ${name}`);
      return modules[name];
    },
  }, { filename: routeFile, timeout: 5000 });
  assert.equal(typeof module.exports.POST, 'function');
  return { ...state, state, post: module.exports.POST! };
}

function input(patch: Body = {}): Body {
  return { creation_contract_version: 2, project_id: `project-${owner}`, action: 'text_to_image_reference',
    requestId: 'fixture-image-request-0001', prompt: 'Fixture original prompt',
    input: { model, channelId: 'original', quality: 'medium', resolution: '1K', ratio: '16:9', count: 1,
      reference_image_ids: [] }, ...patch };
}
async function invoke(test: ReturnType<typeof fixture>, body: Body) {
  const before = JSON.stringify(body);
  const request = new Request('https://site.fixture.invalid/api/assets/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-user-id': owner }, body: JSON.stringify(body),
  });
  const response = await test.post(request);
  assert.equal(JSON.stringify(body), before, 'Caller input must remain unchanged');
  const value = await response.json();
  for (const kind of ['provider', 'network', 'database', 'files'] as const) assert.equal(test.state.calls[kind], 0, `${kind} must remain isolated`);
  return { status: response.status, value };
}
function noSubmission(test: ReturnType<typeof fixture>) {
  assert.equal(test.state.calls.prepare.length, 0); assert.equal(test.state.calls.submit.length, 0);
}
const checks: string[] = [];
async function check(label: string, run: () => Promise<void>) { await run(); checks.push(label); console.log('PASS', label); }

async function main() {
  await check('legacy Seedream quote=true is rejected without replacement, quote, task or provider call', async () => {
    const test = fixture(); test.state.defaultModel = 'doubao-seedream-5-0-pro-260628'; test.state.provider = 'seedream';
    const body = input({ quote: true }); delete body.input.model;
    const result = await invoke(test, body);
    assert.equal(result.status, 409); assert.equal(result.value.error, 'image_generation_model_requires_site_catalog');
    assert.equal(result.value.submitted, false); assert.equal(test.state.calls.capture.length, 0); noSubmission(test);
  });
  await check('explicit non-catalog model is rejected even when the configured default is supported', async () => {
    const test = fixture(), body = input({ quote: true }); body.input.model = 'doubao-seedream-5-0-pro-260628';
    assert.equal((await invoke(test, body)).status, 409); noSubmission(test);
  });
  for (const confirmation of [{}, { billingQuoteId: quote.billingQuoteId }, { maxEstimatedCost: 0.6 },
    { billingQuoteId: quote.billingQuoteId, maxEstimatedCost: -1 }]) {
    await check(`original channel requires complete explicit confirmation: ${Object.keys(confirmation).join(',') || 'missing both'}`, async () => {
      const test = fixture(), result = await invoke(test, input(confirmation));
      assert.equal(result.status, 409); assert.match(result.value.error, /确认.*报价/);
      assert.equal(test.state.calls.capture.length, 1); noSubmission(test);
    });
  }
  await check('quote prepares once, preserves prompt/reference order and creates no task', async () => {
    const test = fixture(), body = input({ quote: true });
    body.input.reference_image_ids = [`${owner}-reference-2`, `${owner}-reference-1`];
    const result = await invoke(test, body);
    assert.equal(result.status, 200); assert.deepEqual(result.value, quote);
    assert.equal(test.state.calls.prepare.length, 1); assert.equal(test.state.calls.submit.length, 0);
    const [actor, submission, , canvasUse] = test.state.calls.prepare[0];
    assert.equal(actor, owner); assert.equal(submission.prompt, body.prompt); assert.equal(submission.revision, 7);
    assert.equal(submission.model, model); assert.equal(submission.channelId, 'original'); assert.deepEqual(submission.imageChannel, channel);
    assert.deepEqual(submission.referenceIds, body.input.reference_image_ids.map((id: string) => `asset-${id}`));
    assert.deepEqual(canvasUse.referenceImageIds, body.input.reference_image_ids);
  });
  await check('confirmed original channel submits once through shared tasks and returns original-number result descriptor', async () => {
    const test = fixture(), body = input({ billingQuoteId: quote.billingQuoteId, maxEstimatedCost: 0.6, pricingRevision: quote.pricingRevision });
    const result = await invoke(test, body);
    assert.equal(result.status, 202); assert.equal(test.state.calls.prepare.length, 0); assert.equal(test.state.calls.submit.length, 1);
    const [actor, submission] = test.state.calls.submit[0];
    assert.equal(actor, owner); assert.equal(submission.requestId, body.requestId); assert.equal(submission.billingQuoteId, quote.billingQuoteId);
    assert.equal(submission.maxEstimatedCost, 0.6); assert.equal(submission.pricingRevision, quote.pricingRevision);
    assert.equal(submission.model, model); assert.equal(submission.channelId, 'original'); assert.deepEqual(submission.imageChannel, channel);
    assert.equal(result.value.pending, true); assert.equal(result.value.batchId, 'fixture-original-batch'); assert.equal(result.value.requestId, body.requestId);
    assert.equal(result.value.resultsEndpoint, '/api/tools/ultimate-canvas/styles/results');
    assert.equal(result.value.resultsInput.requestId, body.requestId); assert.equal(result.value.resultsInput.batchId, 'fixture-original-batch');
    assert.equal(result.value.resultsInput.moduleId, `default-${owner}`); assert.equal(result.value.resultsInput.projectId, body.project_id);
  });
  await check('signed-out and external sessions cannot quote or submit', async () => {
    for (const actor of [null, { id: owner, account_type: 'external', status: 'active', canGenerate: true }]) {
      const test = fixture(); test.state.actor = actor;
      assert.equal((await invoke(test, input({ quote: true }))).status, actor ? 403 : 401); noSubmission(test);
    }
  });
  await check('site image permission is required on the original channel', async () => {
    const test = fixture(); test.state.actor!.canGenerate = false;
    assert.equal((await invoke(test, input({ quote: true }))).status, 403); noSubmission(test);
  });
  await check('changed session cannot borrow request/header owner project or reference permissions', async () => {
    const test = fixture(); test.state.actor = { id: 'fixture-owner-b', account_type: 'internal', status: 'active', canGenerate: true };
    assert.equal((await invoke(test, input({ quote: true, userId: owner }))).status, 403); noSubmission(test);
    assert.equal(test.state.calls.project[0].owner, 'fixture-owner-b');
    const referenceTest = fixture(); referenceTest.state.actor = clone(test.state.actor);
    const body = input({ quote: true, project_id: 'project-fixture-owner-b' }); body.input.reference_image_ids = [`${owner}-reference-1`];
    assert.equal((await invoke(referenceTest, body)).status, 403); noSubmission(referenceTest);
    assert.deepEqual(referenceTest.state.calls.references, [{ owner: 'fixture-owner-b', id: `${owner}-reference-1` }]);
  });
  for (const selectedModel of [model, 'gemini-nano-banana-2.1']) {
    await check(`${selectedModel} over-limit references reject the full input rather than truncating`, async () => {
      const test = fixture(), body = input({ quote: true });
      body.input.model = selectedModel;
      body.input.reference_image_ids = Array.from({ length: MAX_REFERENCE_IMAGES + 1 }, (_, i) => `${owner}-reference-${i + 1}`);
      const result = await invoke(test, body);
      assert.equal(result.status, 400); assert.match(result.value.error, /超过.*上限|最多接收/); noSubmission(test);
      assert.equal(test.state.calls.references.length, 0);
      assert.deepEqual(test.state.calls.referenceInputs[0].reference_image_ids, body.input.reference_image_ids);
    });
  }
  await check('verified canvas reference input is also rejected over limit without task creation', async () => {
    const test = fixture(); test.state.canvasInput = { references: { items: Array.from({ length: MAX_REFERENCE_IMAGES + 1 }, (_, i) => ({ assetId: `asset-${i}` })) } };
    assert.equal((await invoke(test, input({ quote: true }))).status, 400); noSubmission(test);
    assert.equal(test.state.canvasInput.references.items.length, MAX_REFERENCE_IMAGES + 1);
  });
  console.log(JSON.stringify({ passed: checks.length, routeSha256: createHash('sha256').update(routeSource).digest('hex'),
    realDatabaseWrites: 0, networkRequests: 0, providerCalls: 0 }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
