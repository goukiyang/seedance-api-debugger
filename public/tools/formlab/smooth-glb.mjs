import { packGlb, padGlb, readGlb } from './glb-container.mjs';

const cosineLimit = Math.cos(Math.PI / 4);
const componentReaders = {
  5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255],
  5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535],
  5125: [4, 'getUint32'], 5126: [4, 'getFloat32'],
};
const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const nextCorner = corner => corner % 3 === 2 ? corner - 2 : corner + 1;

function accessorFrom(doc, bytes, id) {
  const accessor = doc.accessors?.[id];
  const view = doc.bufferViews?.[accessor?.bufferView];
  const reader = componentReaders[accessor?.componentType];
  const width = components[accessor?.type];
  if (!reader || !width || !view || view.buffer !== 0 || doc.buffers?.[0]?.uri || accessor.sparse ||
      view.extensions?.EXT_meshopt_compression || view.extensions?.KHR_meshopt_compression ||
      !Number.isInteger(accessor.count) || accessor.count < 1) return null;
  const [componentSize, method, scale] = reader;
  const packedWidth = componentSize * width;
  const stride = view.byteStride ?? packedWidth;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const end = start + (accessor.count - 1) * stride + packedWidth;
  if (![stride, start, end].every(Number.isSafeInteger) || stride < packedWidth ||
      start < 0 || end > bytes.byteLength || end > (view.byteOffset ?? 0) + view.byteLength) return null;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    accessor, width, packedWidth, stride, start,
    get(index, component) {
      const value = data[method](start + index * stride + component * componentSize, true);
      return accessor.normalized && scale ? Math.max(-1, value / scale) : value;
    },
  };
}

function readPrimitive(doc, bytes, primitive) {
  if ((primitive.mode ?? 4) !== 4 || primitive.extensions?.KHR_draco_mesh_compression ||
      primitive.targets?.some(target => target.NORMAL !== undefined || target.TANGENT !== undefined)) return null;
  const attributes = Object.fromEntries(Object.entries(primitive.attributes || {})
    .filter(([name]) => name !== 'NORMAL' && name !== 'TANGENT')
    .map(([name, id]) => [name, accessorFrom(doc, bytes, id)]));
  const position = attributes.POSITION;
  if (!position || position.width !== 3) return null;
  const vertexCount = position.accessor.count;
  const targets = (primitive.targets || []).map(target => Object.fromEntries(Object.entries(target)
    .map(([name, id]) => [name, accessorFrom(doc, bytes, id)])));
  if ([...Object.values(attributes), ...targets.flatMap(Object.values)].some(value => value?.accessor.count !== vertexCount))
    return null;

  const index = accessorFrom(doc, bytes, primitive.indices);
  if (primitive.indices !== undefined && (!index || index.width !== 1 ||
      ![5121, 5123, 5125].includes(index.accessor.componentType))) return null;
  const count = index?.accessor.count ?? vertexCount;
  if (count % 3) return null;
  const coordinates = new Float32Array(vertexCount * 3), corners = new Uint32Array(count);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    for (let axis = 0; axis < 3; axis++) coordinates[vertex * 3 + axis] = position.get(vertex, axis);
  }
  for (let corner = 0; corner < count; corner++) {
    corners[corner] = index ? index.get(corner, 0) : corner;
    if (corners[corner] >= vertexCount) throw Error('模型的三角面索引无效');
  }
  return { primitive, attributes, vertexCount, targets, coordinates, corners,
    oldNormal: accessorFrom(doc, bytes, primitive.attributes.NORMAL) };
}

// Weld for adjacency only. Output vertices still keep their own UVs, skin weights and colors.
function positionsByVertex(coordinates, welds) {
  const ids = new Uint32Array(coordinates.length / 3);
  for (let vertex = 0; vertex < ids.length; vertex++) {
    const i = vertex * 3, x = coordinates[i], y = coordinates[i + 1], z = coordinates[i + 2];
    if (![x, y, z].every(Number.isFinite)) throw Error('模型包含无效的顶点坐标');
    const key = x + '/' + y + '/' + z;
    if (!welds.has(key)) welds.set(key, welds.size);
    ids[vertex] = welds.get(key);
  }
  return ids;
}

function writeFaceNormals(part, faceNormals, weights) {
  const { coordinates, corners, start } = part;
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i] * 3, b = corners[i + 1] * 3, c = corners[i + 2] * 3;
    const ax = coordinates[b] - coordinates[a], ay = coordinates[b + 1] - coordinates[a + 1], az = coordinates[b + 2] - coordinates[a + 2];
    const bx = coordinates[c] - coordinates[a], by = coordinates[c + 1] - coordinates[a + 1], bz = coordinates[c + 2] - coordinates[a + 2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const magnitude = Math.hypot(x, y, z);
    if (!magnitude) continue;
    const at = start + i;
    faceNormals[at] = x / magnitude;
    faceNormals[at + 1] = y / magnitude;
    faceNormals[at + 2] = z / magnitude;
    const dot = ax * bx + ay * by + az * bz;
    weights[at] = Math.atan2(magnitude, dot);
    weights[at + 1] = Math.atan2(magnitude, ax * ax + ay * ay + az * az - dot);
    weights[at + 2] = Math.atan2(magnitude, bx * bx + by * by + bz * bz - dot);
  }
}

function smoothGroups(count, vertexIds, faceNormals, weights, weldCount) {
  const parents = Int32Array.from({ length: count }, (_, i) => i);
  const root = corner => {
    while (parents[corner] !== corner) {
      parents[corner] = parents[parents[corner]];
      corner = parents[corner];
    }
    return corner;
  };
  function join(a, b) {
    parents[root(a)] = root(b);
  }
  const edges = new Map(), pairs = new Int32Array(count + 1);
  let pairCount = 0;
  for (let corner = 0; corner < count; corner++) {
    if (!weights[corner]) continue;
    const a = vertexIds[corner], b = vertexIds[nextCorner(corner)];
    if (a === b) continue;
    const key = Math.min(a, b) * weldCount + Math.max(a, b);
    const previous = edges.get(key);
    if (previous === undefined) edges.set(key, corner);
    else if (previous >= 0) {
      pairs[pairCount] = previous;
      pairs[pairCount + 1] = corner;
      edges.set(key, ~pairCount);
      pairCount += 2;
    } else {
      // Non-manifold edges and overlapping shells should not be averaged together.
      pairs[~previous] = -1;
    }
  }
  for (let i = 0; i < pairCount; i += 2) {
    const a = pairs[i], b = pairs[i + 1];
    if (a < 0 || vertexIds[a] !== vertexIds[nextCorner(b)]) continue;
    const p = a - a % 3, q = b - b % 3;
    const dot = faceNormals[p] * faceNormals[q] + faceNormals[p + 1] * faceNormals[q + 1] + faceNormals[p + 2] * faceNormals[q + 2];
    if (dot + 1e-7 < cosineLimit) continue;
    join(a, nextCorner(b));
    join(nextCorner(a), b);
  }
  for (let corner = 0; corner < count; corner++) parents[corner] = root(corner);
  return parents;
}

function averagedNormals(parents, directions, weights) {
  const normals = new Float32Array(parents.length * 3);
  for (let corner = 0; corner < parents.length; corner++) {
    const face = corner - corner % 3, group = parents[corner] * 3;
    for (let axis = 0; axis < 3; axis++) normals[group + axis] += directions[face + axis] * weights[corner];
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (length > 0) for (let axis = 0; axis < 3; axis++) normals[i + axis] /= length;
  }
  return normals;
}

function splitVertices(part, parents, averaged) {
  const { start, corners, vertexCount, oldNormal } = part;
  const first = new Int32Array(vertexCount).fill(-1);
  const duplicates = [], otherGroups = new Map();
  const remapped = new Uint32Array(corners.length);
  for (let i = 0; i < corners.length; i++) {
    const old = corners[i], group = parents[start + i];
    let vertex = old;
    if (first[old] < 0) first[old] = group;
    if (first[old] !== group) {
      const key = group * vertexCount + old;
      if (!otherGroups.has(key)) {
        otherGroups.set(key, vertexCount + duplicates.length);
        duplicates.push([old, group]);
      }
      vertex = otherGroups.get(key);
    }
    remapped[i] = vertex;
  }
  const normals = new Float32Array((vertexCount + duplicates.length) * 3);
  function assign(vertex, original, group) {
    const offset = group * 3;
    if (group >= 0 && (averaged[offset] || averaged[offset + 1] || averaged[offset + 2])) {
      normals.set(averaged.subarray(offset, offset + 3), vertex * 3);
      return;
    }
    const previous = oldNormal?.width === 3 && original < oldNormal.accessor.count
      ? [0, 1, 2].map(axis => oldNormal.get(original, axis)) : [0, 1, 0];
    const length = Math.hypot(...previous);
    normals.set(length > 0 && Number.isFinite(length) ? previous.map(value => value / length) : [0, 1, 0], vertex * 3);
  }
  for (let i = 0; i < vertexCount; i++) assign(i, i, first[i]);
  duplicates.forEach(([original, group], index) => assign(vertexCount + index, original, group));
  return { normals, duplicates, remapped };
}

export function smoothGlb(buffer) {
  const { doc, bytes } = readGlb(buffer);
  if (!doc?.meshes?.length || !doc.buffers?.[0] || !bytes.length) throw Error('模型没有可处理的内嵌网格');
  const chunks = [bytes];
  let length = padGlb(bytes.length), processed = 0, skipped = 0;
  function append(data, accessor, target, stride) {
    const source = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: source.length,
      target, ...(stride && { byteStride: stride }) }) - 1;
    chunks.push(source);
    length += padGlb(source.length);
    return doc.accessors.push({ ...accessor, bufferView, byteOffset: 0 }) - 1;
  }
  for (const mesh of doc.meshes) {
    const parts = [];
    let count = 0;
    for (const primitive of mesh.primitives || []) {
      const part = readPrimitive(doc, bytes, primitive);
      if (!part) { skipped++; continue; }
      part.start = count;
      count += part.corners.length;
      parts.push(part);
    }
    if (!count) continue;
    const welds = new Map();
    const vertexIds = new Uint32Array(count);
    const directions = new Float32Array(count), weights = new Float32Array(count);
    for (const part of parts) {
      const ids = positionsByVertex(part.coordinates, welds);
      part.corners.forEach((vertex, corner) => { vertexIds[part.start + corner] = ids[vertex]; });
      writeFaceNormals(part, directions, weights);
    }
    const groups = smoothGroups(count, vertexIds, directions, weights, welds.size);
    const averaged = averagedNormals(groups, directions, weights);
    for (const part of parts) {
      const { primitive, vertexCount, attributes, targets } = part;
      const { normals, duplicates, remapped } = splitVertices(part, groups, averaged);
      const newCount = vertexCount + duplicates.length;
      if (duplicates.length) {
        const copy = ({ packedWidth, start, stride, accessor }) => {
          const rowSize = padGlb(packedWidth), data = new Uint8Array(rowSize * newCount);
          const set = (index, original) => {
            const offset = start + original * stride;
            data.set(bytes.subarray(offset, offset + packedWidth), index * rowSize);
          };
          for (let i = 0; i < vertexCount; i++) set(i, i);
          duplicates.forEach(([original], index) => set(vertexCount + index, original));
          return append(data, { ...accessor, count: newCount }, 34962, rowSize === packedWidth ? 0 : rowSize);
        };
        for (const [name, accessor] of Object.entries(attributes)) primitive.attributes[name] = copy(accessor);
        targets.forEach((target, index) => {
          for (const [name, accessor] of Object.entries(target)) primitive.targets[index][name] = copy(accessor);
        });
        const index = newCount <= 65535 ? new Uint16Array(remapped) : remapped;
        primitive.indices = append(index, { componentType: newCount <= 65535 ? 5123 : 5125,
          count: index.length, type: 'SCALAR' }, 34963);
      }
      primitive.attributes.NORMAL = append(normals, { componentType: 5126, count: newCount, type: 'VEC3' }, 34962);
      // The old tangent basis referenced the previous normals.
      delete primitive.attributes.TANGENT;
      processed++;
    }
  }
  if (!processed) throw Error('未找到可平滑的三角网格。请使用未压缩的 GLB，或导入 FBX 后重试。');
  return { buffer: packGlb(doc, chunks), skipped };
}
