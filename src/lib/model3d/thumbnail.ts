import { randomUUID } from 'node:crypto';
import { open, readFile, rename, unlink, writeFile, type FileHandle } from 'node:fs/promises';
import type { Model3DVersion } from '@prisma/client';
import sharp from 'sharp';
import { model3DFilePath } from './storage';

type Point = [number, number, number];
type Accessor = { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string; sparse?: unknown };
type BufferView = { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number };
type Primitive = { attributes: { POSITION?: number }; indices?: number; mode?: number };
type Geometry = { accessors: Accessor[]; bufferViews: BufferView[]; meshes: Array<{ primitives: Primitive[] }> };
type Surface = { points: Point[]; faces: number[] };
const size = 160;
const pending = new Map<string, Promise<Buffer>>();

async function read(handle: FileHandle, offset: number, length: number) {
  const bytes = Buffer.alloc(length);
  if ((await handle.read(bytes, 0, length, offset)).bytesRead !== length) throw new Error('Incomplete GLB thumbnail input');
  return bytes;
}

function accessorSpan(geometry: Geometry, index: number, componentBytes: number, binSize: number) {
  const accessor = geometry.accessors[index], view = geometry.bufferViews[accessor.bufferView];
  const stride = view.byteStride ?? componentBytes;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const length = (accessor.count - 1) * stride + componentBytes;
  const end = start + length;
  if (view.buffer !== 0 || accessor.sparse || !Number.isSafeInteger(start) || start < 0 ||
      !Number.isSafeInteger(accessor.count) || accessor.count < 1 || stride < componentBytes || stride > 252 ||
      !Number.isSafeInteger(end) || end > binSize || end > (view.byteOffset ?? 0) + view.byteLength) {
    throw new Error('Unsupported GLB thumbnail accessor');
  }
  return { start, length, stride, count: accessor.count };
}

async function readSurface(handle: FileHandle, geometry: Geometry, primitive: Primitive, binStart: number, binSize: number, pointBudget: number): Promise<Surface> {
  const index = primitive.attributes.POSITION;
  const points: Point[] = [];
  const faces: number[] = [];
  if (index === undefined || (primitive.mode ?? 4) !== 4) return { points, faces };
  const positions = geometry.accessors[index];
  if (positions.type !== 'VEC3' || positions.componentType !== 5126) return { points, faces };
  const { start, stride, count } = accessorSpan(geometry, index, 12, binSize);
  const step = Math.ceil(count / pointBudget);
  const chunk = Math.floor(1024 * 1024 / stride);
  for (let first = 0; first < count; first += chunk) {
    const elements = Math.min(chunk, count - first);
    const bytes = await read(handle, binStart + start + first * stride, (elements - 1) * stride + 12);
    for (let i = Math.ceil(first / step) * step; i < first + elements; i += step) {
      const at = (i - first) * stride;
      const point: Point = [bytes.readFloatLE(at), bytes.readFloatLE(at + 4), bytes.readFloatLE(at + 8)];
      if (!point.every(Number.isFinite)) throw new Error('Invalid GLB thumbnail position');
      points.push(point);
    }
  }
  if (step > 1) return { points, faces };
  if (primitive.indices === undefined) {
    if (count <= 30_000) for (let index = 0; index < count; index++) faces.push(index);
    return { points, faces };
  }
  const indices = geometry.accessors[primitive.indices];
  const width = indices.componentType === 5121 ? 1 : indices.componentType === 5123 ? 2 : indices.componentType === 5125 ? 4 : 0;
  if (!width || indices.type !== 'SCALAR' || indices.count > 30_000) return { points, faces };
  const span = accessorSpan(geometry, primitive.indices, width, binSize);
  const bytes = await read(handle, binStart + span.start, span.length);
  for (let i = 0; i < span.count; i++) {
    const index = bytes.readUIntLE(i * span.stride, width);
    if (index >= points.length) throw new Error('Invalid GLB thumbnail index');
    faces.push(index);
  }
  return { points, faces };
}

// Clay covers use only mesh coordinates. Material files and animation are left to the detail viewer.
export async function renderModel3DThumbnail(file: string) {
  const handle = await open(file, 'r');
  const surfaces: Surface[] = [];
  try {
    const header = await read(handle, 0, 20);
    const jsonSize = header.readUInt32LE(12);
    if (header.toString('ascii', 0, 4) !== 'glTF' || header.readUInt32LE(16) !== 0x4e4f534a || jsonSize > 2 * 1024 * 1024) {
      throw new Error('Unsupported GLB thumbnail');
    }
    const geometry = JSON.parse((await read(handle, 20, jsonSize)).toString('utf8')) as Geometry;
    const binStart = 28 + jsonSize;
    const bin = await read(handle, binStart - 8, 8);
    const binSize = bin.readUInt32LE(0);
    if (bin.readUInt32LE(4) !== 0x004e4942 || binStart + binSize > header.readUInt32LE(8)) throw new Error('Missing GLB geometry buffer');
    const primitives = geometry.meshes.flatMap(mesh => mesh.primitives);
    if (!primitives.length || primitives.length > 64) throw new Error('Unsupported GLB thumbnail mesh count');
    const pointBudget = Math.max(1, Math.ceil(40_000 / primitives.length));
    for (const primitive of primitives) surfaces.push(await readSurface(handle, geometry, primitive, binStart, binSize, pointBudget));
  } finally {
    await handle.close();
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const surface of surfaces) {
    surface.points = surface.points.map(([x, y, z]) => {
      const horizontal = x * 0.866 - z * 0.5;
      const depth = x * 0.5 + z * 0.866;
      const vertical = y * 0.94 - depth * 0.342, distance = y * 0.342 + depth * 0.94;
      minX = Math.min(minX, horizontal); maxX = Math.max(maxX, horizontal);
      minY = Math.min(minY, vertical); maxY = Math.max(maxY, vertical);
      minZ = Math.min(minZ, distance); maxZ = Math.max(maxZ, distance);
      return [horizontal, vertical, distance];
    });
  }
  const extent = Math.max(maxX - minX, maxY - minY);
  if (!(extent > 0) || !Number.isFinite(extent)) throw new Error('GLB thumbnail has no visible geometry');
  const scale = (size - 24) / extent;
  const levels = new Float32Array(size * size).fill(-Infinity);
  const pixels = Buffer.alloc(size * size * 3);
  for (let i = 0; i < pixels.length; i += 3) pixels.set([232, 235, 238], i);
  function paint(x: number, y: number, depth: number, light: number) {
    const at = y * size + x;
    if (depth <= levels[at]) return;
    levels[at] = depth;
    const tone = 90 + 86 * light;
    pixels[at * 3] = tone; pixels[at * 3 + 1] = tone + 13; pixels[at * 3 + 2] = tone + 25;
  }
  for (const surface of surfaces) {
    const points = surface.points.map(([x, y, z]): Point => [
      size / 2 + (x - (minX + maxX) / 2) * scale,
      size / 2 - (y - (minY + maxY) / 2) * scale, z,
    ]);
    if (!surface.faces.length) {
      for (const [x, y, z] of points) {
        const light = 0.32 + 0.68 * (z - minZ) / (maxZ - minZ || 1);
        for (let row = Math.round(y) - 1; row <= Math.round(y) + 1; row++) {
          for (let column = Math.round(x) - 1; column <= Math.round(x) + 1; column++) paint(column, row, z, light);
        }
      }
    }
    for (let i = 0; i + 2 < surface.faces.length; i += 3) {
      const [a, b, c] = surface.faces.slice(i, i + 3).map(index => points[index]);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = (b[2] - a[2]) * scale;
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = (c[2] - a[2]) * scale;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (!nz) continue;
      const light = 0.22 + 0.78 * Math.abs((-0.32 * nx - 0.41 * ny + 0.85 * nz) / Math.hypot(nx, ny, nz));
      for (let y = Math.ceil(Math.min(a[1], b[1], c[1])); y <= Math.floor(Math.max(a[1], b[1], c[1])); y++) {
        for (let x = Math.ceil(Math.min(a[0], b[0], c[0])); x <= Math.floor(Math.max(a[0], b[0], c[0])); x++) {
          const u = ((x - a[0]) * vy - (y - a[1]) * vx) / nz;
          const v = (ux * (y - a[1]) - uy * (x - a[0])) / nz;
          if (u >= 0 && v >= 0 && u + v <= 1) paint(x, y, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]), light);
        }
      }
    }
  }
  return sharp(pixels, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 82 }).toBuffer();
}

async function loadCover(file: string) {
  const cache = file + '.cover-v1.webp';
  try { return await readFile(cache); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  const cover = await renderModel3DThumbnail(file);
  const temporary = cache + '.' + randomUUID();
  try {
    await writeFile(temporary, cover, { flag: 'wx', mode: 0o600 });
    await rename(temporary, cache);
  } catch {
    await unlink(temporary).catch(() => {});
  }
  return cover;
}

export async function model3DThumbnailResponse(version: Model3DVersion) {
  try {
    const file = await model3DFilePath(version);
    let cover = pending.get(file);
    if (!cover) {
      cover = loadCover(file).finally(() => pending.delete(file));
      pending.set(file, cover);
    }
    const bytes = await cover;
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp',
      'Content-Length': String(bytes.length), 'Cache-Control': 'private, no-store', 'Vary': 'Cookie, Authorization',
      'X-Content-Type-Options': 'nosniff' } });
  } catch {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
