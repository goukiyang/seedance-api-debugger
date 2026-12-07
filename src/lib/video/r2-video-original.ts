import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { HeadObjectCommand, PutObjectCommand, S3Client, type S3ClientConfig } from '@aws-sdk/client-s3';

export function createR2VideoOriginalClient(config: S3ClientConfig) {
  // The original has a fixed length and an explicit Content-MD5. Keep the SDK from adding aws-chunked trailers.
  return new S3Client({ ...config, maxAttempts: 1, requestChecksumCalculation: 'WHEN_REQUIRED' });
}

function httpStatus(error: unknown) {
  return (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
}

/** A lost PUT reply and a failed DB write can both be reconciled against the same original. */
export async function publishR2VideoOriginal(client: S3Client, object: {
  bucket: string; filePath: string; keyStem: string; size: number; checkExisting: boolean; signal: AbortSignal;
}) {
  const sha256 = createHash('sha256');
  const md5 = createHash('md5');
  let bytes = 0;
  for await (const chunk of createReadStream(object.filePath, { signal: object.signal })) {
    sha256.update(chunk);
    md5.update(chunk);
    bytes += chunk.length;
  }
  if (bytes !== object.size || bytes === 0) throw new Error('VIDEO_R2_ORIGINAL_SIZE_CHANGED');
  const checksum = sha256.digest('hex');
  const location = { Bucket: object.bucket, Key: `seedance-videos/${object.keyStem}-${checksum}.mp4` };
  const options = { abortSignal: object.signal };

  const verifyExisting = async () => {
    const existing = await client.send(new HeadObjectCommand(location), options);
    if (existing.ContentLength !== bytes || existing.Metadata?.sha256 !== checksum) {
      throw new Error('VIDEO_R2_EXISTING_ORIGINAL_MISMATCH');
    }
  };

  if (object.checkExisting) {
    try {
      await verifyExisting();
      return location.Key;
    } catch (error) {
      if (httpStatus(error) !== 404) throw error;
    }
  }

  const body = createReadStream(object.filePath, { signal: object.signal });
  try {
    await client.send(new PutObjectCommand({
      ...location, Body: body, ContentLength: bytes, ContentMD5: md5.digest('base64'),
      ContentType: 'video/mp4', Metadata: { sha256: checksum }, IfNoneMatch: '*',
    }), options);
  } catch (error) {
    if (httpStatus(error) !== 412) throw error;
    await verifyExisting();
  } finally {
    body.destroy();
  }
  return location.Key;
}
