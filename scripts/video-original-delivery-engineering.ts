import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { S3Client } from '@aws-sdk/client-s3';
import { createR2VideoOriginalClient, publishR2VideoOriginal } from '../src/lib/video/r2-video-original';
import { videoDeliveryDiagnostic } from '../src/lib/video/delivery-diagnostic';

async function main() {
  const folder = await mkdtemp(path.join(tmpdir(), 'sd2-original-delivery-'));
  const filePath = process.env.SD2_ORIGINAL_FIXTURE || path.join(folder, 'fixture.mp4');
  let client: S3Client | undefined;
  let server: ReturnType<typeof createServer> | undefined;
  try {
    if (!process.env.SD2_ORIGINAL_FIXTURE) await writeFile(filePath, 'original delivery fixture');
    const original = await readFile(filePath);
    const checksum = createHash('sha256').update(original).digest('hex');
    const md5 = createHash('md5').update(original).digest('base64');
    let mode: 'fail' | 'lost' | 'success' = 'fail';
    let stored: { bytes: Buffer; checksum: string } | undefined;
    let puts = 0;
    let heads = 0;
    let published = 0;
    const stem = 'seedance-video-saved-original';
    const key = `seedance-videos/${stem}-${checksum}.mp4`;

    server = createServer((request, response) => {
      void (async () => {
        assert.equal(new URL(request.url || '/', 'http://test').pathname, `/isolated/${key}`);
        if (request.method === 'HEAD') {
          heads += 1;
          response.writeHead(stored ? 200 : 404, stored ? {
            'content-length': stored.bytes.length, 'x-amz-meta-sha256': stored.checksum,
          } : {}).end();
          return;
        }
        assert.equal(request.method, 'PUT');
        assert.equal(request.headers['if-none-match'], '*');
        puts += 1;
        const chunks: Buffer[] = [];
        for await (const bytes of request) chunks.push(bytes);
        const uploaded = Buffer.concat(chunks);
        assert.equal(request.headers['content-md5'], md5);
        assert.equal(request.headers['x-amz-meta-sha256'], checksum);
        assert.equal(uploaded.length, original.length);
        assert.equal(createHash('sha256').update(uploaded).digest('hex'), checksum);
        if (mode === 'fail') {
          response.writeHead(503, { 'content-type': 'application/xml', 'x-amz-request-id': 'fixture-request' })
            .end('<Error><Code>SlowDown</Code><Message>try later</Message></Error>');
          return;
        }
        if (stored) {
          response.writeHead(412, { 'content-type': 'application/xml' })
            .end('<Error><Code>PreconditionFailed</Code></Error>');
          return;
        }
        stored = { bytes: uploaded, checksum };
        published += 1;
        if (mode === 'lost') {
          request.socket.destroy();
          return;
        }
        response.writeHead(200).end();
      })().catch(error => {
        response.destroy(error);
        throw error;
      });
    });
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    client = createR2VideoOriginalClient({ region: 'auto', endpoint: `http://127.0.0.1:${address.port}`,
      forcePathStyle: true, credentials: { accessKeyId: 'fixture', secretAccessKey: 'fixture' } });
    const publish = (checkExisting: boolean) => publishR2VideoOriginal(client!, {
      bucket: 'isolated', filePath, keyStem: stem, size: original.length, checkExisting, signal: AbortSignal.timeout(5000),
    });

    await assert.rejects(publish(false), (error: unknown) => {
      const diagnostic = videoDeliveryDiagnostic('object-upload', error, Date.now());
      return diagnostic.code === 'SlowDown' && diagnostic.httpStatus === 503 && diagnostic.requestId === 'fixture-request';
    });
    assert.equal(published, 0);

    mode = 'lost';
    await assert.rejects(publish(true));
    assert.equal(published, 1);
    assert.equal(puts, 2);
    assert.equal(heads, 1);

    mode = 'success';
    assert.equal(await publish(true), key);
    assert.equal(puts, 2);
    assert.equal(heads, 2);
    assert.equal(await publish(false), key);
    assert.equal(puts, 3);
    assert.equal(published, 1);

    stored = { bytes: original, checksum: 'different' };
    await assert.rejects(publish(true), /VIDEO_R2_EXISTING_ORIGINAL_MISMATCH/);
    assert.equal(puts, 3);
    assert.equal(published, 1);
    console.log(JSON.stringify({ originalBytes: original.length, denied: 503, lostReplyRecovered: true,
      recordFailureCanResumeWithoutPut: true, wrongObjectRejected: true, createdObjects: published }));
  } finally {
    client?.destroy();
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await rm(folder, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
