export type Reference = { pcm: string } | { wav: string; start?: number; end?: number };

export function referenceLimit(type: string) {
  if (type === 'audio/wav') return 32 * 1024 * 1024;
  if (type === 'application/octet-stream') return 960000;
  return 0;
}

// Accept a canonical PCM WAV only. No filename, filesystem paths or decoder commands.
export function parseReference(bytes: Buffer, type: string, params: URLSearchParams): Reference | null {
  const selected = params.has('start') || params.has('end');
  if (!bytes.length || bytes.length > referenceLimit(type)) return null;
  if (type === 'application/octet-stream') {
    return !selected && bytes.length % 2 === 0 ? { pcm: bytes.toString('base64') } : null;
  }
  if (bytes.length <= 44 || bytes.toString('latin1', 0, 4) !== 'RIFF'
      || bytes.readUInt32LE(4) !== bytes.length - 8 || bytes.toString('latin1', 8, 16) !== 'WAVEfmt '
      || bytes.readUInt32LE(16) !== 16 || bytes.readUInt16LE(20) !== 1
      || bytes.readUInt16LE(34) !== 16 || bytes.toString('latin1', 36, 40) !== 'data'
      || bytes.readUInt32LE(40) !== bytes.length - 44) return null;
  const channels = bytes.readUInt16LE(22);
  const rate = bytes.readUInt32LE(24);
  const stride = 2 * channels;
  if (![1, 2].includes(channels) || rate < 8000 || rate > 192000
      || bytes.readUInt32LE(28) !== rate * stride || bytes.readUInt16LE(32) !== stride
      || (bytes.length - 44) % stride) return null;
  const duration = (bytes.length - 44) / stride / rate;
  if (duration > 120) return null;
  const start = Number(params.get('start')?.trim() || NaN);
  const end = Number(params.get('end')?.trim() || NaN);
  if (selected && !(start >= 0 && start < end && end <= duration)) return null;
  return { wav: bytes.toString('base64'), ...(selected ? { start, end } : {}) };
}
