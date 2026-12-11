const magic = 0x46546c67, jsonChunk = 0x4e4f534a, binChunk = 0x004e4942;
export const padGlb = length => Math.ceil(length / 4) * 4;

export function readGlb(buffer, invalid = '请选择有效的 GLB 2.0 模型') {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== magic ||
      view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength)
    throw Error(invalid);
  let doc, bytes = new Uint8Array();
  for (let offset = 12; offset < buffer.byteLength;) {
    if (offset + 8 > buffer.byteLength) throw Error('GLB 文件块不完整');
    const length = view.getUint32(offset, true), type = view.getUint32(offset + 4, true);
    offset += 8;
    if (offset + length > buffer.byteLength) throw Error('GLB 文件块不完整');
    const chunk = new Uint8Array(buffer, offset, length);
    if (type === jsonChunk) doc = JSON.parse(new TextDecoder().decode(chunk).trim());
    if (type === binChunk) bytes = chunk;
    offset += length;
  }
  return { doc, bytes };
}

export function packGlb(doc, chunks) {
  const length = chunks.reduce((total, chunk) => total + padGlb(chunk.byteLength), 0);
  doc.buffers[0].byteLength = length;
  const json = new TextEncoder().encode(JSON.stringify(doc)), jsonLength = padGlb(json.length);
  const result = new Uint8Array(28 + jsonLength + length), view = new DataView(result.buffer);
  for (const [offset, value] of [
    [0, magic], [4, 2], [8, result.length], [12, jsonLength], [16, jsonChunk],
    [20 + jsonLength, length], [24 + jsonLength, binChunk],
  ]) view.setUint32(offset, value, true);
  result.fill(32, 20, 20 + jsonLength);
  result.set(json, 20);
  let offset = 28 + jsonLength;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += padGlb(chunk.byteLength);
  }
  return result.buffer;
}
