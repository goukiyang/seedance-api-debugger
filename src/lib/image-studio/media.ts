import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lookup } from 'node:dns/promises';
import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { siteUploadPathFromUrl } from '@/lib/assets/site-url';
import { isPrivateNetworkHost } from '@/lib/media/public-url';
import { MAX_STUDIO_GENERATED_BYTES } from './limits';
import { setTimeout as delay } from 'node:timers/promises';
import { imageStatEtag } from '@/lib/media/image-validators';

const MAX_BYTES = 20 * 1024 * 1024;

declare const trustedStudioImageVersionBrand: unique symbol;
export type TrustedStudioImageVersion = Readonly<{
  source: string;
  hash: string;
  size: number;
  proof: 'verified-upload-v2' | 'candidate';
  [trustedStudioImageVersionBrand]: true;
}>;

export function trustedStudioImageVersion(asset: { original_url: string; hash: string | null; file_size: number; metadata_json?: string | null }): TrustedStudioImageVersion | undefined {
  if (siteUploadPathFromUrl(asset.original_url) || !/^[a-f0-9]{64}$/.test(asset.hash || '')
    || !Number.isSafeInteger(asset.file_size) || asset.file_size < 1) return undefined;
  let source: URL;
  try { source = new URL(asset.original_url); } catch { return undefined; }
  if (source.protocol !== 'https:' || source.username || source.password) return undefined;
  let proof: TrustedStudioImageVersion['proof'] = 'candidate';
  try {
    const metadata = JSON.parse(asset.metadata_json || '{}') as { uploadIntegrity?: { version?: unknown; hash?: unknown } };
    if (metadata.uploadIntegrity?.version === 'verified-upload-v2' && metadata.uploadIntegrity.hash === asset.hash) proof = 'verified-upload-v2';
  } catch {}
  return { source: asset.original_url, hash: asset.hash!, size: asset.file_size, proof } as TrustedStudioImageVersion;
}

export function studioAssetUrl(assetId: string, thumbnail = false) {
  return `/api/image-studio/assets/${encodeURIComponent(assetId)}${thumbnail ? '?thumbnail=1' : ''}`;
}

export function studioTemplateAssetUrl(assetId: string, thumbnail = false) {
  return `/api/image-studio/template-assets/${encodeURIComponent(assetId)}${thumbnail ? '?thumbnail=1' : ''}`;
}

const thumbnailJobs = new Map<string, Promise<Buffer>>();
let thumbnailActive = 0;
const thumbnailWaiters: Array<() => void> = [];

// Call only after the asset route has checked the current viewer's permissions.
export async function readStudioThumbnail(url: string, trustedVersion?: TrustedStudioImageVersion): Promise<Buffer> {
  const bytes = await readStudioDisplayImage(url, 'thumbnail', trustedVersion);
  // Only an authorized web read prepares follow-up displays; no worker or bulk prewarming.
  void readStudioPreview(url, trustedVersion).catch(() => {});
  return bytes;
}

export async function readStudioPreview(url: string, trustedVersion?: TrustedStudioImageVersion): Promise<Buffer> {
  return readStudioDisplayImage(url, 'preview', trustedVersion);
}
export async function readStudioDetail(url: string, trustedVersion?: TrustedStudioImageVersion): Promise<Buffer> {
  return readStudioDisplayImage(url, 'detail', trustedVersion);
}

type StudioDisplayVariant = 'thumbnail' | 'preview' | 'detail';
async function studioDisplayLocation(url: string, variant: StudioDisplayVariant, trustedVersion?: TrustedStudioImageVersion) {
  const size = variant === 'thumbnail' ? 640 : variant === 'preview' ? 1600 : 2048;
  const quality = variant === 'thumbnail' ? 78 : variant === 'preview' ? 70 : 75;
  let version = `remote-${Math.floor(Date.now() / 60000)}`;
  let recipe = 'v2';
  const local = siteUploadPathFromUrl(url);
  if (local) {
    const root = await fs.realpath(path.join(process.cwd(), 'public/uploads'));
    const file = await fs.realpath(path.resolve(process.cwd(), 'public', local.replace(/^\/+/, '')));
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error('素材路径无效');
    const stat = await fs.stat(file);
    if (!stat.isFile() || !stat.size) throw new Error('图片文件不可用');
    version = `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  } else if (trustedVersion) {
    if (trustedVersion.source !== url) throw new Error('可信图片版本与读取源不一致');
    version = `${trustedVersion.source}:${trustedVersion.hash}:${trustedVersion.size}`;
    recipe = 'stablev3';
  }
  const key = createHash('sha256').update(`webp-${size}-q${quality}-${recipe}:${version}:${url}`).digest('hex');
  const directory = path.join(process.cwd(), 'storage', 'studio-thumbnails');
  const file = path.join(directory, `${key}.webp`);
  return { size, quality, directory, file, key };
}

// Metadata only: neither missing derivatives nor remote versions start preparation.
export async function statStudioDisplayImage(url: string, variant: StudioDisplayVariant, trustedVersion?: TrustedStudioImageVersion) {
  if (!siteUploadPathFromUrl(url) && !trustedVersion) return null;
  const location = await studioDisplayLocation(url, variant, trustedVersion);
  try {
    const root = await fs.realpath(location.directory);
    const file = await fs.realpath(location.file);
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error('display_boundary');
    const info = await fs.stat(file);
    if (!info.isFile() || !info.size) return null;
    return { file, size: info.size, etag: imageStatEtag(info, `studio-${variant}-${location.key}`) };
  } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
}

async function readStudioDisplayImage(url: string, variant: StudioDisplayVariant, trustedVersion?: TrustedStudioImageVersion): Promise<Buffer> {
  const location = await studioDisplayLocation(url, variant, trustedVersion);
  const boundedLocation = trustedVersion?.proof === 'candidate' ? await studioDisplayLocation(url, variant) : undefined;
  try { return await fs.readFile(location.file); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (boundedLocation) try { return await fs.readFile(boundedLocation.file); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const { size, quality, key } = location;
  const pending = thumbnailJobs.get(key);
  if (pending) return pending;
  if (thumbnailJobs.size >= 32) throw displayReadError('display_queue_full', 'queue', Date.now(), true);
  const job = (async () => {
    if (thumbnailActive >= 2) await new Promise<void>(resolve => thumbnailWaiters.push(resolve));
    else thumbnailActive += 1;
    const started = Date.now();
    try {
      let original = await readStudioImage(url);
      let publishLocation = location;
      if (trustedVersion && (original.length !== trustedVersion.size
        || createHash('sha256').update(original).digest('hex') !== trustedVersion.hash)) {
        if (trustedVersion.proof === 'verified-upload-v2') throw new StudioImageDownloadError('download_source_changed');
        publishLocation = boundedLocation!;
      }
      let bytes: Buffer;
      try {
        // Sharp cannot decode BMP. Keep its original intact and decode a bounded,
        // private single-frame display inside the same two-slot derivative queue.
        if (original.toString('latin1', 0, 2) === 'BM') {
          if (original.length < 26 || original.readUInt32LE(2) !== original.length) throw new Error('BMP 图片无效');
          const dib = original.readUInt32LE(14);
          if (![12, 40, 52, 56, 64, 108, 124].includes(dib) || original.length < 14 + dib) throw new Error('BMP 图片无效');
          const width = dib === 12 ? original.readUInt16LE(18) : original.readInt32LE(18);
          const height = dib === 12 ? original.readUInt16LE(20) : Math.abs(original.readInt32LE(22));
          const offset = original.readUInt32LE(10);
          if (width <= 0 || height <= 0 || width * height > 40_000_000
            || original.readUInt16LE(dib === 12 ? 22 : 26) !== 1
            || ![1, 4, 8, 16, 24, 32].includes(original.readUInt16LE(dib === 12 ? 24 : 28))
            || offset < 14 + dib || offset >= original.length) throw new Error('BMP 图片尺寸或格式无效');
          await fs.mkdir(publishLocation.directory, { recursive: true });
          const temporary = await fs.mkdtemp(path.join(publishLocation.directory, 'bmp-display-'));
          try {
            const input = path.join(temporary, 'source.bmp'), output = path.join(temporary, 'display.png');
            await fs.writeFile(input, original, { mode: 0o600 });
            const maximum = size * size * 4 + 1024 * 1024;
            await promisify(execFile)(process.env.FFMPEG_PATH || 'ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-err_detect', 'explode',
              '-threads', '2', '-f', 'bmp_pipe', '-i', input, '-map', '0:v:0', '-frames:v', '1',
              '-vf', `scale=w='min(${size},iw)':h='min(${size},ih)':force_original_aspect_ratio=decrease`,
              '-threads', '2', '-c:v', 'png', '-fs', String(maximum), '-f', 'image2', output], { timeout: 45000, maxBuffer: 65536 });
            const info = await fs.stat(output);
            if (!info.isFile() || !info.size || info.size > maximum) throw new Error('BMP 缩略图无法准备');
            original = await fs.readFile(output);
          } finally { await fs.rm(temporary, { recursive: true, force: true }); }
        }
        bytes = await sharp(original, { limitInputPixels: 40_000_000, animated: false }).timeout({ seconds: 45 })
          .rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();
      } catch (error) {
        if (error instanceof StudioImageDownloadError) throw error;
        throw displayReadError('display_encoding_failed', 'encoding', started);
      }
      const temporary = `${publishLocation.file}.${randomUUID()}.tmp`;
      try { await fs.mkdir(publishLocation.directory, { recursive: true }); await fs.writeFile(temporary, bytes); await fs.rename(temporary, publishLocation.file); }
      catch { throw displayReadError('display_publishing_failed', 'publishing', started); }
      finally { await fs.unlink(temporary).catch(() => {}); }
      return bytes;
    } finally {
      const next = thumbnailWaiters.shift();
      if (next) next(); else thumbnailActive -= 1;
    }
  })();
  thumbnailJobs.set(key, job);
  try { return await job; } finally { thumbnailJobs.delete(key); }
}

export async function readStudioReferenceImage(asset: {
  original_url: string; owner_id: string; hash: string | null; file_size: number;
}, signal?: AbortSignal): Promise<Buffer> {
  if (!asset.original_url.startsWith('api-private://')) return readStudioImage(asset.original_url, signal);
  signal?.throwIfAborted();
  if (!asset.original_url.startsWith('api-private://uploads/') || !asset.hash) throw new Error('参考图原件不可用');
  const { privateMediaPath } = await import('@/lib/customer-api/private-media');
  const file = await privateMediaPath(asset.original_url, createHash('sha256').update(asset.owner_id).digest('hex'));
  if (!file) throw new Error('参考图原件不可用');
  const { size } = await fs.stat(file);
  if (size !== asset.file_size || size > MAX_STUDIO_GENERATED_BYTES) throw new Error('参考图原件不可用');
  const bytes = await fs.readFile(file, { signal });
  if (createHash('sha256').update(bytes).digest('hex') !== asset.hash) throw new Error('参考图原件已变化');
  return bytes;
}

export async function readStudioImage(url: string, signal?: AbortSignal): Promise<Buffer> {
  signal?.throwIfAborted();
  const local = siteUploadPathFromUrl(url);
  if (local) {
    const root = await fs.realpath(path.join(process.cwd(), 'public/uploads'));
    const file = await fs.realpath(path.resolve(process.cwd(), 'public', local.replace(/^\/+/, '')));
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error('素材路径无效');
    const stat = await fs.stat(file);
    if (stat.size > MAX_STUDIO_GENERATED_BYTES || !stat.isFile()) throw new Error('图片文件过大');
    return fs.readFile(file);
  }
  const started = Date.now();
  const deadline = AbortSignal.timeout(180000);
  const downloadSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const metrics: StudioDownloadDiagnostics = { phase: 'dns', attempt: 1, redirects: 0, receivedBytes: 0, elapsedMs: 0 };
  for (let attempt = 0; ; attempt++) {
    metrics.attempt = attempt + 1;
    try { return await downloadStudioImage(url, downloadSignal, 0, metrics); }
    catch (error) {
      const failure = deadline.aborted ? new StudioImageDownloadError('download_total_timeout')
        : signal?.aborted ? new StudioImageDownloadError('download_aborted') : classifyStudioDownloadError(error);
      failure.diagnostics = { ...metrics, elapsedMs: Date.now() - started };
      if (attempt >= 1 || !failure.retryable || downloadSignal.aborted) throw failure;
      try { await delay(1000, undefined, { signal: downloadSignal }); }
      catch { throw new StudioImageDownloadError(deadline.aborted ? 'download_total_timeout' : 'download_aborted', undefined, false, failure.diagnostics); }
    }
  }
}

export type StudioDownloadDiagnostics = {
  phase: 'dns' | 'connect' | 'headers' | 'body' | 'queue' | 'encoding' | 'publishing';
  attempt: number; redirects: number; receivedBytes: number; expectedBytes?: number; elapsedMs: number; httpStatus?: number;
  host?: string;
};
export class StudioImageDownloadError extends Error {
  constructor(public code: string, public status?: number, public retryable = false, public diagnostics?: StudioDownloadDiagnostics) {
    super(code);
    this.name = 'StudioImageDownloadError';
  }
}

function displayReadError(code: string, phase: 'queue' | 'encoding' | 'publishing', started: number, retryable = false) {
  return new StudioImageDownloadError(code, undefined, retryable, {
    phase, attempt: 1, redirects: 0, receivedBytes: 0, elapsedMs: Math.max(0, Date.now() - started),
  });
}

export function classifyStudioDownloadError(error: unknown): StudioImageDownloadError {
  if (error instanceof StudioImageDownloadError) return error;
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'ABORT_ERR') return new StudioImageDownloadError('download_aborted');
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new StudioImageDownloadError('download_dns_failed', undefined, true);
  if (code === 'ETIMEDOUT') return new StudioImageDownloadError('download_timeout', undefined, true);
  if (code && /CERT|TLS|SSL/.test(code)) return new StudioImageDownloadError('download_tls_failed');
  return new StudioImageDownloadError('download_network_failed', undefined, true);
}

function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { pending.catch(() => {}); reject(signal.reason); return; }
    signal.addEventListener('abort', abort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

async function downloadStudioImage(url: string, signal: AbortSignal, redirects: number, metrics: StudioDownloadDiagnostics): Promise<Buffer> {
  const response = await openStudioImageStream(url, signal, metrics, {}, redirects);
  if (response.statusCode !== 200) { response.destroy(); throw new StudioImageDownloadError('download_http_error', response.statusCode); }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of response) {
    bytes += chunk.length;
    metrics.receivedBytes = bytes;
    if (bytes > MAX_STUDIO_GENERATED_BYTES) { response.destroy(); throw new StudioImageDownloadError('download_size_limit', response.statusCode); }
    chunks.push(Buffer.from(chunk));
  }
  if (!response.complete || !bytes || (metrics.expectedBytes !== undefined && bytes !== metrics.expectedBytes)) throw new StudioImageDownloadError('download_incomplete', response.statusCode, true);
  return Buffer.concat(chunks);
}

// Shared SSRF boundary for memory reads and recoverable file downloads.
export async function openStudioImageStream(url: string, signal: AbortSignal, metrics: StudioDownloadDiagnostics,
  headers: Record<string, string> = {}, redirects = 0): Promise<import('node:http').IncomingMessage> {
  signal.throwIfAborted();
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new StudioImageDownloadError('download_invalid_url'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || isPrivateNetworkHost(parsed.hostname)) throw new StudioImageDownloadError('download_unsafe_url');
  metrics.host = parsed.hostname;
  metrics.phase = 'dns'; metrics.redirects = redirects; metrics.receivedBytes = 0;
  metrics.expectedBytes = undefined; metrics.httpStatus = undefined;
  const dnsDeadline = AbortSignal.timeout(10000);
  let addresses;
  try { addresses = await abortable(lookup(parsed.hostname, { all: true, family: 4 }), AbortSignal.any([signal, dnsDeadline])); }
  catch (error) {
    if (dnsDeadline.aborted && !signal.aborted) throw new StudioImageDownloadError('download_dns_timeout', undefined, true);
    throw error;
  }
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(entry => isPrivateNetworkHost(entry.address)
    || /^(0\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|1(9[28])\.0\.0\.|198\.(18|19)\.|2(2[4-9]|[3-5]\d)\.)/.test(entry.address))) throw new StudioImageDownloadError('download_unsafe_address');
  // Pin the vetted address so DNS cannot change between validation and download.
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = () => { if (timer) clearTimeout(timer); };
    const fail = (error: unknown) => { if (!settled) { settled = true; clearTimer(); reject(error); } };
    const address = addresses[(metrics.attempt - 1) % addresses.length];
    metrics.phase = 'connect';
    const request = https.get(parsed, {
      // The vetted lookup returns one IPv4 address, not an auto-family address list.
      family: 4, signal, headers,
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
    }, response => {
      if (settled) { response.destroy(); return; }
      const status = response.statusCode || 0;
      clearTimer(); metrics.httpStatus = status;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers.location;
        response.destroy();
        if (!location || redirects >= 3) { fail(new StudioImageDownloadError('download_redirect_limit', status)); return; }
        let next: string;
        try { next = new URL(location, parsed).href; }
        catch { fail(new StudioImageDownloadError('download_invalid_url')); return; }
        // Every hop is revalidated and DNS-pinned; never forward API credentials.
        settled = true;
        resolve(openStudioImageStream(next, signal, metrics, headers, redirects + 1));
        return;
      }
      if (status !== 200 && status !== 206 && !(status === 416 && headers.Range)) { fail(new StudioImageDownloadError('download_http_error', status, [408, 429, 500, 502, 503, 504].includes(status))); response.destroy(); return; }
      metrics.phase = 'body';
      const length = Number(response.headers['content-length']);
      if (Number.isSafeInteger(length) && length >= 0) metrics.expectedBytes = length;
      if (length > MAX_STUDIO_GENERATED_BYTES) { fail(new StudioImageDownloadError('download_size_limit', status)); response.destroy(); return; }
      response.setTimeout(60000, () => response.destroy(new StudioImageDownloadError('download_body_timeout', status, true)));
      settled = true;
      resolve(response);
    });
    function armTimer(ms: number, code: string) {
      clearTimer();
      if (settled) return;
      timer = setTimeout(() => { fail(new StudioImageDownloadError(code, metrics.httpStatus, true)); request.destroy(); }, ms);
    }
    armTimer(20000, 'download_connect_timeout');
    request.once('socket', socket => {
      const connected = () => { if (!settled && metrics.phase === 'connect') { metrics.phase = 'headers'; armTimer(60000, 'download_headers_timeout'); } };
      if (request.reusedSocket) connected(); else socket.once('secureConnect', connected);
    });
    request.on('close', clearTimer);
    request.on('error', fail);
  });
}

export async function normalizeStudioImage(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('图片文件大小无效');
  const png = await sharp(bytes, { limitInputPixels: 40_000_000, animated: false }).png().toBuffer();
  if (png.length > MAX_BYTES) throw new Error('图片转换后超过 20MB，请压缩后重试');
  return png;
}

export class StudioImageDeliveryError extends Error {
  constructor(public code: string, public bytes: number) {
    super(code);
    this.name = 'StudioImageDeliveryError';
  }
}

// Generated 4K images must not inherit the reference-upload 20MB ceiling.
// Keep full resolution and lossless PNG; never silently downscale paid output.
export type StudioOutputRequirements = { format?: string; size?: string; transparent?: boolean; requireExactDimensions?: boolean };
export async function validateGeneratedStudioImage(bytes: Buffer, requirements: StudioOutputRequirements = {},
  recordValidation?: (validation: { originalFormat: string; storedFormat: string; width: number; height: number; requestedSize?: string; transparentPixels?: number }) => Promise<void>) {
  if (!bytes.length || bytes.length > MAX_STUDIO_GENERATED_BYTES) {
    throw new StudioImageDeliveryError('generated_input_size_limit', bytes.length);
  }
  let png: Buffer;
  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(bytes, { limitInputPixels: 40_000_000, animated: false, failOn: 'warning' }).metadata();
    if (!['png', 'jpeg', 'webp', 'avif', 'tiff'].includes(metadata.format || '') || (metadata.pages || 1) !== 1) throw new Error('Unsupported output');
    png = await sharp(bytes, { limitInputPixels: 40_000_000, animated: false, failOn: 'warning' })
      .timeout({ seconds: 45 })
      .png({ compressionLevel: 6 }).toBuffer();
  } catch {
    throw new StudioImageDeliveryError('generated_image_decode_failed', bytes.length);
  }
  if (png.length > MAX_STUDIO_GENERATED_BYTES) {
    throw new StudioImageDeliveryError('generated_png_size_limit', png.length);
  }
  const validation = { originalFormat: metadata.format!, storedFormat: 'png', width: metadata.width!, height: metadata.height!, requestedSize: requirements.size, transparentPixels: undefined as number | undefined };
  await recordValidation?.(validation);
  if (requirements.format && metadata.format !== requirements.format) throw new StudioImageDeliveryError('generated_format_mismatch', bytes.length);
  if (requirements.requireExactDimensions !== false && requirements.size && /^\d+x\d+$/.test(requirements.size)) {
    const [width, height] = requirements.size.split('x').map(Number);
    if (metadata.width !== width || metadata.height !== height) throw new StudioImageDeliveryError('generated_dimensions_mismatch', bytes.length);
  }
  if (requirements.transparent) {
    if (!metadata.hasAlpha) throw new StudioImageDeliveryError('generated_alpha_missing', bytes.length);
    const { data, info } = await sharp(png, { failOn: 'warning', limitInputPixels: 40_000_000 })
      .timeout({ seconds: 45 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let transparentPixels = 0;
    for (let i = info.channels - 1; i < data.length; i += info.channels) if (data[i] < 255) transparentPixels++;
    validation.transparentPixels = transparentPixels;
    await recordValidation?.(validation);
    if (!transparentPixels) throw new StudioImageDeliveryError('generated_transparency_missing', bytes.length);
  }
  return { png, validation };
}
export async function normalizeGeneratedStudioImage(bytes: Buffer) { return (await validateGeneratedStudioImage(bytes)).png; }
