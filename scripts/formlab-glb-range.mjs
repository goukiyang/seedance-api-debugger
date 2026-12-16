import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { downloadGlb } from '../public/tools/formlab/glb-download.mjs';

const size = 4 * 1024 * 1024;
const file = Buffer.alloc(size + 31, 7);
file.write('glTF');
const tag = '"' + createHash('sha256').update(file).digest('hex') + '"';
function chunk(start, etag = tag) {
  const data = file.subarray(start, start + size);
  return new Response(data, { status: 206, headers: {
    ETag: etag, 'Content-Length': String(data.length),
    'Content-Range': 'bytes ' + start + '-' + (start + data.length - 1) + '/' + file.length,
  } });
}

const requests = [];
const blob = await downloadGlb(async range => {
  requests.push(range);
  if (requests.length === 1) return chunk(0);
  if (requests.length === 2) throw new TypeError('Failed to fetch');
  return chunk(size);
});
assert.deepEqual(requests, ['bytes=0-4194303', 'bytes=4194304-8388607', 'bytes=4194304-8388607']);
assert.equal(blob.type, 'model/gltf-binary');
assert.ok(file.equals(Buffer.from(await blob.arrayBuffer())));

let calls = 0;
await assert.rejects(downloadGlb(async () => {
  calls++;
  return Response.json({ error: { message: '无权读取' } }, { status: 403 });
}), /无权读取/);
assert.equal(calls, 1);
const changed = '"' + '0'.repeat(64) + '"';
await assert.rejects(downloadGlb(async () => chunk(size)), /分段/);
await assert.rejects(downloadGlb(async range => range.startsWith('bytes=0-') ? chunk(0) : chunk(size, changed)), /版本/);
await assert.rejects(downloadGlb(async range => chunk(range.startsWith('bytes=0-') ? 0 : size, changed)), /校验/);
console.log('FormLab GLB: merge, short tail, interrupted chunk retry, permission, offset, version and hash checks passed');
