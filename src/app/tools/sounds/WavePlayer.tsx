import { useEffect, useRef, useState } from 'react';
import { endpoint, exportClip, original, peaks, Region, saveFile, Sound, timestamp, wavePixels } from './audio';
import styles from './sounds.module.css';

export default function WavePlayer({ sound, similar, remember, volume, setVolume }: {
  volume: number;
  setVolume: (value: number) => void;
  sound: Sound;
  similar: (sound: Sound, region?: Region) => void;
  remember: (id: string, data: Uint8Array) => void;
}) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => { player.current!.volume = volume; }, [volume]);
  const [base, setBase] = useState(sound.start ?? 0);
  const [position, setPosition] = useState(0);
  const [buffer, setBuffer] = useState<AudioBuffer>();
  const [range, setRange] = useState<Region>();
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState<number>();
  const [downloadError, setDownloadError] = useState('');
  const [retry, setRetry] = useState(0);
  const anchor = useRef<number>();
  const player = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const download = useRef<AbortController>();
  const name = sound.path.split('/').pop()!;
  const duration = buffer?.duration ?? 0;

  useEffect(() => () => download.current?.abort(), []);
  useEffect(() => {
    const audio = player.current!;
    const controller = new AbortController();
    const signal = controller.signal;
    let url = '';
    anchor.current = undefined;
    setBuffer(undefined);
    setRange(undefined);
    setPosition(0);
    setMessage('正在加载波形…');
    canvas.current!.getContext('2d')?.clearRect(0, 0, 1600, 160);
    async function load() {
      const response = await fetch(endpoint + '?preview=' + sound.id + '&start=' + base, { signal });
      if (!response.ok) throw Error();
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return;
      url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
      audio.src = url;
      setMessage('');
      audio.play().catch(() => { if (!signal.aborted && audio.paused) setMessage('请点击播放'); });
      const decoded = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
      if (signal.aborted) return;
      const pixels = peaks(decoded);
      wavePixels(canvas.current!, pixels);
      remember(sound.id, pixels);
      setBuffer(decoded);
    }
    load().catch(() => { if (!signal.aborted) setMessage('当前片段无法读取，请换起点或重试'); });
    return () => {
      controller.abort();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (url) URL.revokeObjectURL(url);
    };
  }, [sound.id, base, retry, remember]);

  async function downloadFile() {
    const controller = new AbortController();
    download.current = controller;
    setProgress(0);
    setDownloadError('');
    try {
      const file = await original(sound, controller.signal, setProgress);
      if (!controller.signal.aborted) saveFile(file, name);
    } catch {
      if (!controller.signal.aborted) setDownloadError('原件读取失败，请刷新列表重试');
    } finally {
      setProgress(undefined);
    }
  }

  function seconds(e: React.PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(duration, (e.clientX - box.left) / box.width * duration));
  }
  function seek(time: number) {
    player.current!.currentTime = time;
    setPosition(time);
  }

  return <footer className={styles.player}>
    <div className={styles.bar}>
      <button className={styles.play} disabled={!duration} aria-label={playing ? '暂停' : '播放'}
        onClick={() => playing ? player.current!.pause() : player.current!.play().catch(() => setMessage('播放失败'))}>
        {playing ? 'Ⅱ' : '▶'}
      </button>
      <strong title={sound.path}>{name}</strong>
      <span>{sound.duration ? timestamp(sound.duration) : ''}　{sound.sample_rate ? sound.sample_rate / 1000 + ' kHz' : ''}　{sound.format}</span>
      <button disabled={!base} onClick={() => setBase(Math.max(0, base - 30))}>前 30 秒</button>
      <button disabled={duration < 29.99 || base + 30 >= (sound.duration ?? 86400)} onClick={() => setBase(base + 30)}>后 30 秒</button>
      <button onClick={() => similar(sound)}>整条搜相似</button>
      <button onClick={() => progress === undefined ? downloadFile() : download.current?.abort()}>
        {progress === undefined ? '下载原件' : '取消下载 ' + progress + '%'}
      </button>
      <span role="status">{downloadError}</span>
    </div>
    <div className={styles.wave}>
      <canvas width="1600" height="160" ref={canvas} aria-label="点击定位，拖动框选声音片段"
        onPointerDown={e => {
          if (!duration) return;
          anchor.current = seconds(e);
          e.currentTarget.setPointerCapture(e.pointerId);
          player.current!.pause();
          setRange(undefined);
        }}
        onPointerMove={e => {
          if (anchor.current === undefined) return;
          const a = anchor.current, b = seconds(e);
          setRange(Math.abs(a-b) > 0.02 ? { start: Math.min(a,b), end: Math.max(a,b) } : undefined);
        }}
        onPointerCancel={() => { anchor.current = undefined; setRange(undefined); }}
        onPointerUp={e => {
          if (anchor.current === undefined) return;
          seek(range?.start ?? seconds(e));
          anchor.current = undefined;
          if (!range) void player.current!.play().catch(() => setMessage('请点击播放'));
        }}/>
      {range && <i style={{ left: range.start / duration * 100 + '%', width: (range.end - range.start) / duration * 100 + '%' }} />}
      <b style={{ left: (duration ? position / duration * 100 : 0) + '%' }} />
    </div>
    <div className={styles.ticks}>{[0,1,2,3,4].map(n => <small key={n}>{timestamp(base + n * duration / 4, n === 4)}</small>)}</div>
    <div className={styles.bar}>
      <span>{timestamp(base + position, true)} / {timestamp(base + duration)}</span>
      <audio ref={player} onPause={() => setPlaying(false)} onPlay={() => {
        setPlaying(true);
        setMessage('');
        if (range && (position < range.start || position >= range.end)) seek(range.start);
      }} onTimeUpdate={e => {
        const time = e.currentTarget.currentTime;
        if (range && time >= range.end && !e.currentTarget.paused) {
          e.currentTarget.pause();
          seek(range.start);
        } else setPosition(time);
      }} />
      {message && <button onClick={() => setRetry(n => n + 1)}>{message} · 重试</button>}
      {!range && <span>点击波形定位 · 拖动框选片段</span>}
      {range && buffer && <>
        <span>{timestamp(base + range.start, true)} – {timestamp(base + range.end, true)}</span>
        <button className={styles.gold} onClick={() => similar(sound, { start: base + range.start, end: base + range.end })}>用这段搜相似</button>
        <button title="从试听片段导出 44.1 kHz WAV" onClick={() => saveFile(exportClip(buffer, range), name + '-preview.wav')}>导出试听选区 WAV</button>
        <button onClick={() => setRange(undefined)}>清除选区</button>
      </>}
      <label className={styles.volume}>音量
        <input aria-label="音量" type="range" min="0" max="1" step="0.01" value={volume}
          onChange={e => setVolume(Number(e.target.value))}/>
        {Math.round(volume * 100)}%
      </label>
    </div>
  </footer>;
}
