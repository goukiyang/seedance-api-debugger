// Adapted from YouDoo Sound 1.11.61 wave-selection.js and index.html.
export type Sound = { id: string; path: string; size: number; match_percent?: number; score?: number; start?: number; end?: number; duration?: number; sample_rate?: number; channels?: number; format?: string };
export type Region = { start: number; end: number };
export const endpoint = '/api/v1/sounds';

export function timestamp(seconds: number, precise = false) {
  const ms = Math.floor(Math.max(0, seconds || 0) * 1000 + 1e-6);
  const minutes = Math.floor(ms / 60000);
  const whole = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return minutes + ':' + whole + (precise ? '.' + String(ms % 1000).padStart(3, '0') : '');
}

export function wavePixels(canvas: HTMLCanvasElement, pixels: Uint8Array) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#73d5bd';
  for (let i = 0; i < width; i++) {
    const amplitude = pixels[Math.floor(i * pixels.length / width)] * height / 255;
    context.fillRect(i, (height - amplitude) / 2, 1, Math.max(1, amplitude));
  }
}

export function peaks(buffer: AudioBuffer) {
  const pixels = new Uint8Array(1600);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const samples = buffer.getChannelData(c);
    for (let i = 0; i < samples.length; i++) {
      const x = Math.floor(i * pixels.length / samples.length);
      pixels[x] = Math.max(pixels[x], Math.min(255, Math.abs(samples[i]) * 255));
    }
  }
  return pixels;
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function original(sound: Sound, signal: AbortSignal, progress: (percent: number) => void) {
  const blocks: ArrayBuffer[] = [];
  for (let offset = 0; offset < sound.size;) {
    const res = await fetch(endpoint + '/download?id=' + sound.id + '&offset=' + offset, { signal });
    if (!res.ok) throw Error();
    const data = await res.arrayBuffer();
    if (data.byteLength !== Math.min(524288, sound.size - offset)) throw Error();
    blocks.push(data);
    offset += data.byteLength;
    progress(Math.floor(100 * offset / sound.size));
  }
  return new Blob(blocks);
}

export function exportClip(buffer: AudioBuffer, region: Region) {
  const rate = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const from = Math.floor(region.start * rate);
  const to = Math.min(buffer.length, Math.ceil(region.end * rate));
  const bytes = (to - from) * channels * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const tag = (offset: number, value: string) => Array.from(value).forEach((c,i) => view.setUint8(offset+i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, 36 + bytes, true);
  tag(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes, true);
  for (let c = 0; c < channels; c++) {
    const samples = buffer.getChannelData(c);
    for (let i = from; i < to; i++) {
      view.setInt16(44 + ((i - from) * channels + c) * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

// Decode locally so only the reference excerpt crosses the network.
export async function referenceAudio(file: File) {
  if (file.size > 32 * 1024 * 1024) throw Error('请选择小于 32 MB 的音频文件');
  const decoder = new OfflineAudioContext(1, 1, 48000);
  const buffer = await decoder.decodeAudioData(await file.arrayBuffer());
  const length = Math.min(buffer.length, 480000);
  const context = new OfflineAudioContext(1, length, 48000);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  const mono = (await context.startRendering()).getChannelData(0);
  const pcm = new DataView(new ArrayBuffer(length * 2));
  for (let i = 0; i < length; i++) {
    pcm.setInt16(i * 2, Math.max(-1, Math.min(1, mono[i])) * 32767, true);
  }
  return new Blob([pcm.buffer], { type: 'application/octet-stream' });
}
