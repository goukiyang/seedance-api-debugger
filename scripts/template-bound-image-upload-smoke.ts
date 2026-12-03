import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// The bound-image picker is the site-wide shared picker (project rule, 2026-10-25) plus one mapping
// from the picked item to a bound image. Render it with a fake JSX runtime and drive that mapping.
type Props = Record<string, any>;
const source = readFileSync('src/components/templates/TemplateBoundImagePicker.tsx', 'utf8');
const SharedPicker = Symbol('shared-picker');
const uploads: Array<{ file: unknown; options: Props }> = [];
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
const exports: Props = {};
runInNewContext(output, { exports, require: (name: string) => {
  if (name === 'react/jsx-runtime') return { jsx: (type: unknown, props: Props) => ({ type, props }) };
  if (name === '@/components/UploadedImagePicker') return { UploadedImagePicker: SharedPicker };
  if (name === '@/lib/http/file-upload') return { uploadFileToHistory: (file: unknown, options: Props) => { uploads.push({ file, options }); return Promise.resolve('asset-new'); } };
  throw new Error(`unexpected dependency: ${name}`);
} });

// Values built inside the sandbox have its own Object prototype; compare their plain data.
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const selected: Props[] = []; let closed = 0;
const render = (currentImage: Props | null = null) => exports.TemplateBoundImagePicker({ open: true, currentImage,
  onClose: () => { closed++; }, onSelect: (image: Props) => { selected.push(image); } });

async function main() {
  assert.equal(exports.TemplateBoundImagePicker({ open: false, currentImage: null, onClose() {}, onSelect() {} }), null);
  const picker = render();
  assert.equal(picker.type, SharedPicker, 'binding uses the shared picker');
  assert.equal(picker.props.imageOnly, true); assert.equal(picker.props.maxSelection, 1);
  assert.equal(picker.props.confirmLabel, '绑定这张图');

  const onProgress = () => {}; await picker.props.onUploadFile('file', onProgress);
  assert.equal(uploads.length, 1); assert.equal(uploads[0].options.onProgress, onProgress, 'uploads report real progress');

  const upload = { type: 'image', assetId: 'asset-1', referenceImageId: null, fileName: 'a.png', originalUrl: '/a', thumbnailUrl: '/a-t' };
  assert.deepEqual(plain(await picker.props.onConfirmSelection([upload])), { success: true });
  assert.deepEqual(plain(selected.at(-1)), { source: 'upload_history', id: 'asset-1', reference_image_id: null, asset_id: 'asset-1',
    label: 'a.png', url: '/a', thumbnail_url: '/a-t' });
  const album = { type: 'image', assetId: 'asset-2', referenceImageId: 'ref-2', fileName: 'b.png', originalUrl: '/b', thumbnailUrl: null };
  await picker.props.onConfirmSelection([album]);
  assert.equal(selected.at(-1)!.source, 'reference_album'); assert.equal(selected.at(-1)!.id, 'ref-2');
  assert.equal(closed, 2, 'a successful binding closes the picker');

  for (const refused of [[], [upload, album], [{ ...upload, type: 'video' }], [{ ...upload, assetId: null }]]) {
    assert.equal((await picker.props.onConfirmSelection(refused)).success, false);
  }
  assert.equal(selected.length, 2, 'only exactly one image can be bound');
  assert.equal((await picker.props.onConfirm()).success, false, 'id-only confirmation never binds');

  const bound = render({ asset_id: 'asset-1', reference_image_id: 'ref-2' });
  assert.deepEqual(plain(bound.props.currentAssetIds), ['asset-1']); assert.deepEqual(plain(bound.props.currentReferenceImageIds), ['ref-2']);
  console.log('template-bound-image-upload-smoke passed');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
