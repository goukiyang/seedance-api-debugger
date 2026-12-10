const GLB = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const blockSize = (length) => Math.ceil(length / 4) * 4;
const finite3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
export const assemblyGroupName = (index) => 'FormLabAssemblyPart' + index;

export function parseAssemblyGlb(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== GLB ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength)
    throw Error('组装需要有效的 GLB 2.0 模型');
  let doc, bytes = new Uint8Array();
  for (let offset = 12; offset < buffer.byteLength;) {
    if (offset + 8 > buffer.byteLength) throw Error('GLB 文件块不完整');
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > buffer.byteLength) throw Error('GLB 文件块不完整');
    const chunk = new Uint8Array(buffer, offset, length);
    if (type === JSON_CHUNK) doc = JSON.parse(new TextDecoder().decode(chunk).trim());
    if (type === BIN_CHUNK) bytes = chunk;
    offset += length;
  }
  const roots = doc?.scenes?.[doc.scene ?? 0]?.nodes;
  if (!roots?.length || !doc?.meshes?.length) throw Error('GLB 没有可组装的网格');
  return { doc, bytes, roots };
}

const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function matrix(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
  const [a, b, c] = node.scale || [1, 1, 1];
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  return [
    a * (1 - 2 * (y*y + z*z)), a * 2 * (x*y + z*w), a * 2 * (x*z - y*w), 0,
    b * 2 * (x*y - z*w), b * (1 - 2 * (x*x + z*z)), b * 2 * (y*z + x*w), 0,
    c * 2 * (x*z + y*w), c * 2 * (y*z - x*w), c * (1 - 2 * (x*x + y*y)), 0,
    tx, ty, tz, 1,
  ];
}
const multiply = (a, b) => b.map((_, i) => {
  const row = i % 4, col = i - row;
  return a[row]*b[col] + a[row+4]*b[col+1] + a[row+8]*b[col+2] + a[row+12]*b[col+3];
});
const normalized = (values, accessor) => {
  const factor = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[accessor.componentType];
  return accessor.normalized && factor ? values.map((v) => Math.max(-1, v / factor)) : values;
};

export function meshBounds({ doc, roots }) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  function visit(id, parent, ancestors) {
    const node = doc.nodes?.[id];
    if (!node || ancestors.has(id)) throw Error('GLB 网格层级无效');
    const world = multiply(parent, matrix(node));
    for (const p of doc.meshes[node.mesh]?.primitives || []) {
      const a = doc.accessors?.[p.attributes?.POSITION];
      if (!a || !finite3(a.min) || !finite3(a.max)) continue;
      const lo = normalized(a.min, a), hi = normalized(a.max, a);
      for (let corner = 0; corner < 8; corner++) {
        const x = (corner & 1 ? hi : lo)[0], y = (corner & 2 ? hi : lo)[1], z = (corner & 4 ? hi : lo)[2];
        for (let i = 0; i < 3; i++) {
          const v = world[i]*x + world[i+4]*y + world[i+8]*z + world[i+12];
          min[i] = Math.min(min[i], v);
          max[i] = Math.max(max[i], v);
        }
      }
    }
    ancestors.add(id);
    for (const child of node.children || []) visit(child, world, ancestors);
    ancestors.delete(id);
  }
  const ancestors = new Set();
  for (const id of roots) visit(id, identity, ancestors);
  if (!finite3(min) || !finite3(max)) throw Error('GLB 缺少用于定位的网格边界');
  return { min, max, center: min.map((v, i) => (v + max[i]) / 2), size: max.map((v, i) => v - min[i]) };
}

const arrays = ['nodes', 'meshes', 'accessors', 'bufferViews', 'materials', 'textures', 'images', 'samplers', 'skins'];
function bump(obj, key, by) {
  if (obj && Number.isInteger(obj[key])) obj[key] += by;
}
function bumpEntries(obj, by) {
  for (const key of Object.keys(obj || {})) bump(obj, key, by);
}
function textureIndices(obj, offset) {
  for (const [key, value] of Object.entries(obj || {})) {
    if (!value || typeof value !== 'object') continue;
    if (key.endsWith('Texture')) bump(value, 'index', offset);
    else textureIndices(value, offset);
  }
}
function copyPiece(out, piece, start, index) {
  const { doc, roots, bytes } = piece.glb;
  const tables = Object.fromEntries(arrays.map((key) => [key, structuredClone(doc[key] || [])]));
  const offset = Object.fromEntries(arrays.map((key) => [key, out[key].length]));
  const bufferMap = (doc.buffers || []).map((buffer, id) => {
    if (buffer.uri) throw Error('请使用贴图和网格内嵌的 GLB');
    if (!id && bytes.length) return 0;
    if (!buffer.extensions?.EXT_meshopt_compression?.fallback && buffer.byteLength > 0)
      throw Error('GLB 的网格数据未内嵌');
    return out.buffers.push(structuredClone(buffer)) - 1;
  });
  function shiftBuffer(view) {
    const id = view.buffer;
    if (bufferMap[id] === undefined) throw Error('GLB 缓冲区编号无效');
    view.buffer = bufferMap[id];
    if (!view.buffer) view.byteOffset = (view.byteOffset || 0) + start;
  }
  for (const view of tables.bufferViews) {
    shiftBuffer(view);
    for (const name of ['EXT_meshopt_compression', 'KHR_meshopt_compression'])
      if (view.extensions?.[name]) shiftBuffer(view.extensions[name]);
  }
  for (const accessor of tables.accessors) {
    bump(accessor, 'bufferView', offset.bufferViews);
    bump(accessor.sparse?.indices, 'bufferView', offset.bufferViews);
    bump(accessor.sparse?.values, 'bufferView', offset.bufferViews);
  }
  for (const image of tables.images) {
    if (image.uri && !image.uri.startsWith('data:')) throw Error('请使用已内嵌贴图的 GLB');
    bump(image, 'bufferView', offset.bufferViews);
  }
  for (const texture of tables.textures) {
    bump(texture, 'sampler', offset.samplers);
    bump(texture, 'source', offset.images);
    for (const extension of Object.values(texture.extensions || {})) bump(extension, 'source', offset.images);
  }
  for (const material of tables.materials) textureIndices(material, offset.textures);
  for (const mesh of tables.meshes) {
    for (const primitive of mesh.primitives) {
      bump(primitive, 'indices', offset.accessors);
      bump(primitive, 'material', offset.materials);
      bumpEntries(primitive.attributes, offset.accessors);
      for (const target of primitive.targets || []) bumpEntries(target, offset.accessors);
      bump(primitive.extensions?.KHR_draco_mesh_compression, 'bufferView', offset.bufferViews);
      // Variant names are document-wide. Preserve the default material.
      if (primitive.extensions) delete primitive.extensions.KHR_materials_variants;
    }
  }
  for (const skin of tables.skins) {
    bump(skin, 'skeleton', offset.nodes);
    bump(skin, 'inverseBindMatrices', offset.accessors);
    skin.joints = skin.joints.map((id) => id + offset.nodes);
  }
  for (const node of tables.nodes) {
    bump(node, 'mesh', offset.meshes);
    bump(node, 'skin', offset.skins);
    if (node.children) node.children = node.children.map((id) => id + offset.nodes);
    if (node.extensions) delete node.extensions.KHR_lights_punctual;
    delete node.camera;
    bumpEntries(node.extensions?.EXT_mesh_gpu_instancing?.attributes, offset.accessors);
  }
  for (const key of arrays) for (const item of tables[key]) out[key].push(item);
  const root = out.nodes.push({
    name: assemblyGroupName(index),
    children: roots.map((id) => id + offset.nodes),
    translation: piece.translation,
    scale: piece.scale,
    ...(piece.rotation && { rotation: piece.rotation }),
  }) - 1;
  out.scenes[0].nodes.push(root);
}

const omitted = ['KHR_lights_punctual', 'KHR_materials_variants', 'KHR_animation_pointer'];
const supported = new Set([
  'KHR_mesh_quantization', 'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression',
  'KHR_texture_transform', 'KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif', 'EXT_mesh_gpu_instancing',
  'KHR_materials_unlit', 'KHR_materials_clearcoat', 'KHR_materials_transmission', 'KHR_materials_volume',
  'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_sheen', 'KHR_materials_iridescence',
  'KHR_materials_anisotropy', 'KHR_materials_emissive_strength', 'KHR_materials_dispersion',
  'KHR_materials_pbrSpecularGlossiness',
]);

export function composeAssemblyGlb(pieces) {
  const doc = {
    asset: { version: '2.0', generator: 'FormLab' },
    scene: 0, scenes: [{ nodes: [] }], buffers: [{ byteLength: 0 }],
    ...Object.fromEntries(arrays.map((key) => [key, []])),
  };
  const used = new Set(), required = new Set();
  let length = 0;
  for (const [index, piece] of pieces.entries()) {
    for (const ext of piece.glb.doc.extensionsRequired || []) {
      if (omitted.includes(ext)) continue;
      if (!supported.has(ext)) throw Error('部件使用了暂不支持组装的 GLB 扩展 · ' + ext);
      required.add(ext);
    }
    for (const ext of piece.glb.doc.extensionsUsed || []) if (!omitted.includes(ext)) used.add(ext);
    copyPiece(doc, piece, length, index);
    length += blockSize(piece.glb.bytes.length);
  }
  if (used.size || required.size) doc.extensionsUsed = [...new Set([...used, ...required])];
  if (required.size) doc.extensionsRequired = [...required];
  doc.buffers[0].byteLength = length;
  for (const key of arrays) if (!doc[key].length) delete doc[key];
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const jsonLength = blockSize(json.length);
  const result = new Uint8Array(28 + jsonLength + length), view = new DataView(result.buffer);
  for (const [offset, value] of [
    [0, GLB], [4, 2], [8, result.length], [12, jsonLength], [16, JSON_CHUNK],
    [20 + jsonLength, length], [24 + jsonLength, BIN_CHUNK],
  ]) view.setUint32(offset, value, true);
  result.fill(32, 20, 20 + jsonLength);
  result.set(json, 20);
  let offset = 28 + jsonLength;
  for (const { glb } of pieces) {
    result.set(glb.bytes, offset);
    offset += blockSize(glb.bytes.length);
  }
  return new Blob([result], { type: 'model/gltf-binary' });
}
