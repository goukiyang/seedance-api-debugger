const table = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
  return v >>> 0;
});
function crc32(data) {
  let value = 0xffffffff;
  for (const byte of data) value = table[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
export async function zipFiles(files) {
  const bodies = [],
    directory = [];
  let offset = 0,
    centralSize = 0;
  for (const { name, blob } of files) {
    const bytes = new Uint8Array(await blob.arrayBuffer()),
      filename = new TextEncoder().encode(name),
      crc = crc32(bytes);
    function entry(central) {
      const base = central ? 46 : 30,
        b = new Uint8Array(base + filename.length),
        v = new DataView(b.buffer);
      const put = (i, n) => v.setUint16(i, n, true),
        long = (i, n) => v.setUint32(i, n, true);
      long(0, central ? 0x02014b50 : 0x04034b50);
      if (central) put(4, 20);
      const s = central ? 2 : 0;
      put(4 + s, 20);
      put(6 + s, 0x800);
      long(14 + s, crc);
      long(18 + s, bytes.length);
      long(22 + s, bytes.length);
      put(26 + s, filename.length);
      if (central) long(42, offset);
      b.set(filename, base);
      return b;
    }
    const local = entry(false),
      central = entry(true);
    bodies.push(local, bytes);
    directory.push(central);
    centralSize += central.length;
    offset += local.length + bytes.length;
    if (offset + centralSize >= 0xffffffff) throw new Error('素材包超过 4 GB，请分开导出');
  }
  const end = new Uint8Array(22),
    v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, centralSize, true);
  v.setUint32(16, offset, true);
  return new Blob([...bodies, ...directory, end], { type: 'application/zip' });
}
