import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { build } from 'esbuild';

// Actual controller; isolate only project, upload and HTTP boundaries.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.crypto ||= webcrypto;
const model = { id: 'gemini-nano-banana-2.1', label: 'Banana 2.1', default_quality: 'auto', qualities: ['auto'],
  aspect_ratios: ['1:1'], quality_options: [{ quality: 'auto', resolutions: ['1K'], max_reference_images: 10 }] };
const stubs = {
  './project.mjs': 'export const addAsset=()=>{throw Error("Unexpected media write")};',
  './image-tools.mjs': 'export const asBlob=async()=>new Blob(["fixture"],{type:"image/png"});export const asData=async()=>{throw Error("Unexpected media read")};export const loadImage=async()=>{throw Error("Unexpected decode")};export const raster=async()=>({width:1,height:1});',
  './sd2-bridge.mjs?v=3': 'export const uploadImageAssets=async files=>files.map(file=>({file,assetId:"asset-ref-0001"}));',
  './workflow.mjs': 'export const inputImages=p=>p.images;export const wiredNodes=g=>g.prompt;export const assetKey=id=>"asset:"+id;export const syncFlow=()=>{};',
};
const output = await build({ entryPoints: [root + '/public/tools/formlab/site-images.mjs'], bundle: true,
  format: 'esm', platform: 'node', write: false, logLevel: 'silent',
  plugins: [{ name: 'isolated-boundaries', setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => stubs[args.path] ? { path: args.path, namespace: 'stub' } : undefined);
    builder.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'js' }));
  } }],
});
const { createSiteImages } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64'));
const originalFetch = globalThis.fetch;
let env;
const quote = fresh => ({ id: fresh ? 'new-quote' : 'old-quote', count: 1, inputHash: 'frozen-input',
  amount: fresh ? 4.2 : 3.1, expiresAt: new Date(Date.now() + 60000).toISOString() });
globalThis.fetch = async (url, init = {}) => {
  assert.equal(url, '/api/tools/formlab/image', 'No real transport is allowed');
  if (!init.method) return Response.json({ account: 'owner-a', models: [model] });
  const body = JSON.parse(init.body); env.operations.push(body);
  if (body.operation === 'quote') return Response.json({ quote: quote(body.requote === true) });
  if (body.operation === 'submit') {
    if (env.mode === 'unknown') throw Error('isolated submit response lost');
    if (env.mode === 'changed' && body.quoteId === 'old-quote') return Response.json({ notSubmitted: true,
      error: '收费规则已变化，请重新获取报价' }, { status: 409 });
    return Response.json({ accepted: true, requestId: body.requestId });
  }
  if (body.operation === 'result') return Response.json({ accepted: true, pending: true, done: false, poll: false,
    items: [{ ordinal: 1, taskId: 'original-task', status: 'uncertain', pending: true,
      running: false, error: '网关超时（524），结果待核对，请勿重复提交' }] });
  throw Error('Unexpected operation ' + body.operation);
};
async function setup(mode) {
  const node = { id: 'node-a', type: 'generate', imageModel: model.id,
    imageOptions: { count: 1, quality: 'auto', size: '1K', ratio: '1:1' } };
  const project = { id: 'project-a', assets: [], images: [{ id: 'source', src: 'data:image/png;base64,AA==', name: 'source' }],
    flow: { nodes: [node], edges: [], prompt: [{ text: 'engineering fixture' }] } };
  env = { mode, operations: [], modals: [], reply: async () => ({ choice: 'ok' }) };
  const controller = createSiteImages({ project: () => project, render() {}, notice() {}, checkpoint() {}, busy() {},
    save: async () => {}, modal: async (title, html) => { env.modals.push({ title, html }); return env.reply(); } });
  await controller.refresh();
  return { node, project, controller };
}
const calls = name => env.operations.filter(body => body.operation === name);
async function modalReady(count) {
  for (let n = 0; n < 100 && env.modals.length < count; n++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(env.modals.length, count);
}
try {
  let { node, project, controller } = await setup('changed');
  await assert.rejects(controller.generate(node, project.images), /收费规则已变化/);
  const originalId = node.generation.requestId;
  assert.equal(node.generation.requoteRequired, true);
  assert.equal(node.generation.submitAttempted, false);
  let reply;
  env.reply = () => new Promise(resolve => { reply = resolve; });
  const continuing = controller.resumeQuote(node);
  await modalReady(2);
  assert.equal(calls('quote')[1].requote, true, 'Continue after notSubmitted must request a fresh quote');
  assert.match(env.modals[1].html, /4\.2/);
  assert.doesNotMatch(env.modals[1].html, /3\.1/);
  assert.equal(calls('submit').length, 1, 'No submit before the new price is confirmed');
  reply({ choice: 'cancel' }); await continuing;
  assert.equal(calls('submit').length, 1, 'Declining the new quote never submits');
  env.reply = async () => ({ choice: 'ok' });
  await controller.resumeQuote(node);
  assert.equal(calls('quote').length, 2, 'A valid fresh quote remains reusable');
  assert.equal(calls('submit').length, 2);
  assert.equal(calls('submit')[1].quoteId, 'new-quote');
  assert.ok(env.operations.every(body => body.requestId === originalId));

  ({ node, project, controller } = await setup('unknown'));
  await assert.rejects(controller.generate(node, project.images), /response lost/);
  const unknownId = node.generation.requestId, previous = env.operations.length;
  assert.equal(node.generation.submitAttempted, true);
  await assert.rejects(controller.resumeQuote(node), /只查原号/);
  await assert.rejects(controller.generate(node, project.images), /勿重复提交/);
  assert.equal(env.operations.length, previous, 'Unknown request cannot quote or submit again');
  await controller.recover(node, false);
  assert.equal(calls('quote').length, 1); assert.equal(calls('submit').length, 1);
  assert.equal(calls('result').length, 1); assert.equal(calls('result')[0].requestId, unknownId);

  ({ node, project, controller } = await setup('normal'));
  await controller.generate(node, project.images);
  assert.equal(calls('quote').length, 1); assert.equal(calls('submit').length, 1);
  assert.equal(calls('submit')[0].quoteId, 'old-quote');
  console.log('PASS actual FormLab controller: notSubmitted 409; continue fetches fresh price and reconfirms; cancel never submits; confirmed fresh quote submits once; unknown only reads original ID; normal quote unchanged. Real requests=0.');
} finally { globalThis.fetch = originalFetch; }
