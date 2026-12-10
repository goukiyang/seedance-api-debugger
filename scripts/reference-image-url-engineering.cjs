require('tsx/cjs');
require('./server-runtime.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { buildSeedanceVideoPayload } = require('../src/lib/provider/jimeng.ts');
const source = fs.readFileSync('src/lib/provider/reference-image-transport.ts', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const moduleFixture = { exports: {} };
const transfers = [];
const load = name => {
  if (name === '@/lib/assets/public-storage') return { uploadPublicAsset: async (bytes, filename, mime, options) => {
    assert.equal(options.providerReference, true);
    transfers.push({ bytes, mime }); return { publicUrl: `https://objects.fixture.invalid/${transfers.length}` };
  } };
  if (name === '@/lib/assets/site-url') return require('../src/lib/assets/site-url.ts');
  if (name === './jimeng') return { buildSeedanceVideoPayload };
  return require(name);
};
vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { Buffer, console }).call(null, load, moduleFixture, moduleFixture.exports);
const transport = moduleFixture.exports.seedanceLocalReferenceTransport;
const original = Buffer.from('reference-original');
const local = '/uploads/assets/fixture.png';
const authorized = [{ url: local, asset: { original_url: local, type: 'image', status: 'active', mime_type: 'image/png', file_size: original.length } }];
const base = { model: 'dreamina-seedance-2-0-260128', prompt: 'fixture' };
(async () => {
  for (const [mode, fields] of [
    ['all_in_one_reference', { reference_image_urls: [local, 'https://remote.fixture.invalid/image.png', local] }],
    ['first_last_frame', { first_frame_url: local, last_frame_url: local }],
    ['smart_multi_frame', { frame_image_urls: [local, local] }],
  ]) {
    const before = transfers.length;
    const input = { ...base, generation_mode: mode, ...fields, reference_image_base64_data: ['data:image/png;base64,AA=='] };
    const patch = await transport(input, authorized, async () => original);
    assert.equal(transfers.length - before, 1, 'Duplicate references upload once per request');
    assert.equal(transfers.at(-1).bytes, original);
    const payload = JSON.stringify(buildSeedanceVideoPayload({ ...input, ...patch }));
    assert.ok(!payload.includes('base64,')); assert.ok(payload.includes('objects.fixture.invalid'));
    if (mode === 'all_in_one_reference') assert.deepEqual(Array.from(patch.reference_image_urls), [`https://objects.fixture.invalid/${transfers.length}`, 'https://remote.fixture.invalid/image.png', `https://objects.fixture.invalid/${transfers.length}`]);
  }
  const before = transfers.length;
  await assert.rejects(transport({ ...base, generation_mode: 'all_in_one_reference', reference_image_urls: [local] }, [], async () => { throw new Error('Unauthorized bytes were read'); }), /未获授权/);
  await assert.rejects(transport({ ...base, generation_mode: 'all_in_one_reference', reference_image_urls: [local] }, authorized, async () => Buffer.from('changed')), /大小与记录不一致/);
  assert.equal(transfers.length, before);
  console.log('PASS A3 actual transport preserves original bytes, order, duplicates, all three image modes, and authorization/size checks without inline data');
})().catch(error => { console.error(error); process.exitCode = 1; });
