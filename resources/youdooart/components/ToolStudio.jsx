import { prepareRef, pickAssets } from '../lib/media';
import { requestAI } from '../lib/auth';
import { pendingImageRequests, queryImageRequest, forgetImageRequest } from '../lib/image-requests';
import { storageKey } from '../lib/base';
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from '../lib/navigation';
import { Icon } from './Icon';
import { ensureSession, saveAuth } from '../lib/auth';

const TOOLS = {
  发丝去背: {
    key: 'cutout',
    icon: 'scissors',
    desc: '一键抠出主体，发丝、绒毛和半透明边缘都能保留，输出透明背景 PNG。',
    action: '开始去背',
  },
  延长视频: {
    key: 'video',
    icon: 'play',
    desc: '把短片循环延展到指定时长，浏览器本地合成导出，适合做氛围循环素材。',
    action: '开始延长',
  },
  变清晰: {
    key: 'enhance',
    icon: 'spark',
    desc: '放大并修复细节，去除模糊、噪点和压缩痕迹，构图与颜色保持不变。',
    action: '开始变清晰',
  },
  精准编辑: {
    key: 'edit',
    icon: 'brush',
    desc: '上传图片后框选要修改的区域，用一句话说明改法，其余部分保持原样。',
    action: '执行编辑',
  },
  实物效果: {
    key: 'mockup',
    icon: 'boxSpark',
    desc: '把设计稿或 Logo 贴到真实产品上，生成可直接使用的场景效果图。',
    action: '生成效果图',
  },
};

export function imageToolName(key) { return Object.keys(TOOLS).find(name => TOOLS[name].key === key) || '精准编辑'; }

const SIZES = [
  { key: '1024x1024', label: '方形 1:1' },
  { key: '1024x1536', label: '竖版 2:3' },
  { key: '1536x1024', label: '横版 3:2' },
];

const QUALITIES = [
  { key: 'low', label: '快速' },
  { key: 'medium', label: '标准' },
  { key: 'high', label: '高清' },
];

const PRODUCTS = [
  { key: 'tote', label: '帆布袋' },
  { key: 'mug', label: '马克杯' },
  { key: 'box', label: '包装盒' },
  { key: 'poster', label: '海报' },
  { key: 'phone', label: '手机壳' },
  { key: 'tee', label: 'T恤' },
];

const MAX_UPLOAD = 25 * 1024 * 1024;
const RECORD_MAX = 60;


const clamp01 = (n) => Math.min(1, Math.max(0, n));

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法读取这张图片'));
    img.src = src;
  });
}

async function inspectImage(dataUrl) {
  const img = await loadImage(dataUrl);
  return {
    dataUrl,
    width: img.naturalWidth || 1,
    height: img.naturalHeight || 1,
    name: 'canvas.png',
  };
}

function formatBytes(n) {
  if (!n) return '0 B';
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default function ToolStudio({ open, tool, initialImage = null, originalRequestId = null, onClose }) {
  const router = useRouter();
  const meta = TOOLS[tool] || TOOLS['精准编辑'];
  const isVideo = meta.key === 'video';

  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [product, setProduct] = useState('tote');
  const [size, setSize] = useState('1024x1024');
  const [quality, setQuality] = useState('medium');
  const [region, setRegion] = useState(null);
  const [compare, setCompare] = useState(false);

  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [pendingImageId, setPendingImageId] = useState(null);
  const recoveryScope = useRef(0);

  const [video, setVideo] = useState(null);
  const [target, setTarget] = useState(10);
  const [vidBusy, setVidBusy] = useState(false);
  const [vidProgress, setVidProgress] = useState(0);
  const [vidResult, setVidResult] = useState(null);

  const selectImage = () => pickAssets().then(([asset]) => onPickImage(asset)).catch(e => setError(e.message));
  const videoInputRef = useRef(null);
  const videoRef = useRef(null);
  const stageRef = useRef(null);
  const dragRef = useRef(null);
  const rafRef = useRef(0);
  const videoUrlRef = useRef(null);
  const resultUrlRef = useRef(null);

  const checkToolOriginal = async (requestId, alive = () => true) => {
    const scope = recoveryScope.current;
    setBusy(true);
    try {
      const original = await queryImageRequest(requestId);
      if (!alive() || recoveryScope.current !== scope) return;
      if (original.delivered) {
        setResult(original.body); setError(''); setPendingImageId(null);
        forgetImageRequest(requestId);
      } else {
        setError(original.body.error); setPendingImageId(original.body.pending ? requestId : null);
        if (!original.body.pending) forgetImageRequest(requestId);
      }
    } catch {
      if (alive() && recoveryScope.current === scope) setError('原号查询暂不可用，请保留原号，勿重新生成');
    } finally { if (alive() && recoveryScope.current === scope) setBusy(false); }
  };

  const reset = useCallback(() => {
    recoveryScope.current++;
    setPendingImageId(null);
    setFile(null);
    setDragging(false);
    setPrompt('');
    setProduct('tote');
    setSize('1024x1024');
    setQuality('medium');
    setRegion(null);
    setCompare(false);
    setBusy(false);
    setElapsed(0);
    setResult(null);
    setError('');
    setVideo(null);
    setTarget(10);
    setVidBusy(false);
    setVidProgress(0);
    setVidResult(null);
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    videoUrlRef.current = null;
    resultUrlRef.current = null;
  }, []);

  // Fresh state every time the dialog opens (or switches tool), and an image
  // handed over from the canvas is preloaded.
  useEffect(() => {
    if (!open) return undefined;
    reset();
    let alive = true;
    if (initialImage && !isVideo) {
      inspectImage(initialImage)
        .then((f) => { if (alive) setFile(f); })
        .catch(() => {});
    }
    if (!isVideo) {
      const scope = { kind: 'tool', tool: meta.key };
      if (initialImage) scope.source = initialImage.split('?')[0];
      const original = pendingImageRequests(scope).filter(item => !originalRequestId || item.id === originalRequestId)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (original) {
        setPendingImageId(original.id);
        void checkToolOriginal(original.id, () => alive);
      }
    }
    return () => { alive = false; };
  }, [open, tool, initialImage, originalRequestId, isVideo, reset]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!busy) return undefined;
    const t0 = Date.now();
    setElapsed(0);
    const t = setInterval(() => setElapsed(Date.now() - t0), 250);
    return () => clearInterval(t);
  }, [busy]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const onPickImage = async (f) => {
    if (!f) return;
    recoveryScope.current++; setPendingImageId(null);
    setError('');
    if (!f.src && !/^image\//i.test(f.type || '')) { setError('请选择 PNG、JPG 或 WebP 图片'); return; }
    if (f.size > MAX_UPLOAD) { setError('图片超过 25MB，请压缩后再试'); return; }
    try {
      setResult(null);
      setRegion(null);
      const ref = await prepareRef(f);
      setFile({ ...await inspectImage(ref.dataUrl), name: ref.name });
    } catch (err) {
      setError(err.message);
    }
  };

  const onPickVideo = (f) => {
    if (!f) return;
    setError('');
    if (!/^video\//i.test(f.type || '')) { setError('请选择视频文件'); return; }
    if (f.size > 120 * 1024 * 1024) { setError('视频超过 120MB，请压缩后再试'); return; }
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    const url = URL.createObjectURL(f);
    videoUrlRef.current = url;
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    resultUrlRef.current = null;
    setVidResult(null);
    setVideo({ url, name: f.name, size: f.size, duration: 0 });
  };

  const onVideoMeta = () => {
    const v = videoRef.current;
    if (!v || !video) return;
    let d = Number.isFinite(v.duration) ? v.duration : 0;
    if (!d && v.currentTime) d = v.currentTime;
    setVideo((cur) => (cur ? { ...cur, duration: d } : cur));
    if (d) setTarget(Math.min(RECORD_MAX, Math.max(3, Math.round(d * 2))));
  };

  /* ------------------------------------------------------------- region box */

  const pointer = (e) => {
    const box = stageRef.current?.getBoundingClientRect();
    if (!box || !box.width) return null;
    return { x: clamp01((e.clientX - box.left) / box.width), y: clamp01((e.clientY - box.top) / box.height) };
  };

  const onPointerDown = (e) => {
    if (meta.key !== 'edit' || result || busy) return;
    const p = pointer(e);
    if (!p) return;
    dragRef.current = p;
    setRegion({ x: p.x, y: p.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    const start = dragRef.current;
    if (!start) return;
    const p = pointer(e);
    if (!p) return;
    setRegion({
      x: Math.min(start.x, p.x),
      y: Math.min(start.y, p.y),
      w: Math.abs(p.x - start.x),
      h: Math.abs(p.y - start.y),
    });
  };

  const onPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setRegion((r) => (r && r.w > 0.04 && r.h > 0.04 ? r : null));
  };

  /* ------------------------------------------------------------ run a tool */

  const run = async () => {
    if (busy) return;
    if (pendingImageId) { await checkToolOriginal(pendingImageId); return; }
    if (!file) return;
    if (meta.key === 'edit' && !prompt.trim()) {
      setError('先用一句话描述要怎么改，例如「把背景换成雪山」');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    setCompare(false);
    try {
      const auth = await ensureSession();
      if (!auth?.id) throw new Error('会话尚未就绪，请稍后重试');
      const res = await requestAI('/api/edit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          uid: auth.id,
          tool: meta.key,
          image: file.dataUrl,
          prompt,
          product,
          region,
          size,
          quality,
        }),
      }, { kind: 'tool', tool: meta.key, beforeSubmit: (id, scope) => {
        setPendingImageId(id);
        setFile(current => current?.dataUrl === file.dataUrl ? { ...current, dataUrl: scope.source } : current);
        return true;
      } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPendingImageId(data.pending ? data.requestId : null);
        throw new Error(data.error || `处理失败（${res.status}）`);
      }
      if (data.credits != null) {
        saveAuth({
          ...auth,
          credits: data.credits,
          spentCredits: data.spentCredits,
          spentTokens: data.spentTokens,
        });
      }
      setResult(data); setPendingImageId(null); forgetImageRequest(data.requestId);
    } catch (err) {
      setError(err.message || '处理失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const openInCanvas = () => {
    if (!result) return;
    try {
      sessionStorage.setItem(
        storageKey('lovart_pending_artifact'),
        JSON.stringify({
          image: result.image,
          meta: { model: result.model, tool: meta.key, size: result.size, cost: result.cost },
        })
      );
    } catch (e) {
      setError('浏览器临时空间不足，请先下载图片，再从画布导入。');
      return;
    }
    onClose?.();
    router.push('/canvas');
  };

  /* --------------------------------------------------------- extend a video */

  const extendVideo = async () => {
    const v = videoRef.current;
    if (!v || vidBusy) return;
    if (!window.MediaRecorder) {
      setError('当前浏览器不支持本地视频合成，请改用最新版 Chrome');
      return;
    }
    const seconds = Math.min(RECORD_MAX, Math.max(2, Number(target) || 10));
    setVidBusy(true);
    setVidProgress(0);
    setError('');
    setVidResult(null);
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    try {
      v.pause();
      v.currentTime = 0;
      const width = v.videoWidth || 1280;
      const height = v.videoHeight || 720;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(30);
      const candidates = [
        'video/mp4;codecs=avc1.42E01E',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType = candidates.find((m) => window.MediaRecorder.isTypeSupported?.(m)) || '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 })
        : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const stopped = new Promise((resolve) => { recorder.onstop = resolve; });
      v.muted = true;
      v.loop = true;
      await v.play();
      recorder.start(200);
      const started = performance.now();
      const tick = () => {
        if (v.videoWidth) ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const ratio = Math.min(1, (performance.now() - started) / 1000 / seconds);
        setVidProgress(ratio);
        if (ratio >= 1) {
          recorder.stop();
          v.pause();
          v.loop = false;
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      await stopped;
      const type = (recorder.mimeType || mimeType || 'video/webm').split(';')[0];
      const blob = new Blob(chunks, { type });
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setVidResult({ url, type, ext: type.includes('mp4') ? 'mp4' : 'webm', size: blob.size, seconds });
    } catch (err) {
      setError(err.message || '视频合成失败');
    } finally {
      setVidBusy(false);
      setVidProgress(0);
    }
  };

  if (!open) return null;

  const shown = result && !compare ? result.image : file?.dataUrl;
  const regionStyle = region
    ? {
        left: `${region.x * 100}%`,
        top: `${region.y * 100}%`,
        width: `${region.w * 100}%`,
        height: `${region.h * 100}%`,
      }
    : null;

  return (
    <div className="overlay ts-overlay" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="ts" role="dialog" aria-modal="true" aria-label={meta.title || tool} data-testid="ts-dialog" onMouseDown={(e) => e.stopPropagation()}>
        <header className="ts-head">
          <span className="ts-badge"><Icon name={meta.icon} size={18} /></span>
          <div className="ts-head-text">
            <h2>{tool}</h2>
            <p>{meta.desc}</p>
          </div>
          <button className="modal-close ts-close" aria-label="关闭" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </header>

        {isVideo ? (
          <div className="ts-video">
            {!video ? (
              <div
                className={`ts-drop ts-drop-video${dragging ? ' over' : ''}`}
                data-testid="ts-drop"
                role="button"
                tabIndex={0}
                onClick={() => videoInputRef.current?.click()}
                onKeyDown={(e) => e.key === 'Enter' && videoInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); onPickVideo(e.dataTransfer.files?.[0]); }}
              >
                <Icon name="play" size={26} />
                <strong>上传视频</strong>
                <span>拖拽到这里，或点击选择 · MP4 / WebM / MOV，≤ 120MB</span>
              </div>
            ) : (
              <div className="ts-video-main">
                <video
                  ref={videoRef}
                  className="ts-video-el"
                  src={video.url}
                  controls={!vidBusy}
                  playsInline
                  preload="metadata"
                  onLoadedMetadata={onVideoMeta}
                />
                <div className="ts-video-meta">
                  <span className="ts-file">
                    {video.name} · {formatBytes(video.size)}
                    {video.duration ? ` · ${video.duration.toFixed(1)}s` : ''}
                  </span>
                  <button className="ts-link" onClick={() => videoInputRef.current?.click()} disabled={vidBusy}>换一个</button>
                </div>
              </div>
            )}

            <div className="ts-video-side">
              <div className="ts-field">
                <span className="ts-label">延长到</span>
                <div className="ts-presets">
                  {[5, 10, 20, 30].map((s) => (
                    <button
                      key={s}
                      className={`ts-chip${Number(target) === s ? ' on' : ''}`}
                      disabled={vidBusy}
                      onClick={() => setTarget(s)}
                    >
                      {s}s
                    </button>
                  ))}
                </div>
                <input
                  className="ts-number"
                  type="number"
                  min={2}
                  max={RECORD_MAX}
                  value={target}
                  disabled={vidBusy}
                  onChange={(e) => setTarget(e.target.value)}
                  aria-label="目标时长（秒）"
                />
              </div>
              <p className="ts-note">画面会循环播放到设定时长，实时合成（{RECORD_MAX} 秒上限）。导出为无声视频。</p>
              <button className="ts-run" data-testid="ts-run" disabled={!video || vidBusy} onClick={extendVideo}>
                {vidBusy ? `合成中 ${Math.round(vidProgress * 100)}%` : meta.action}
              </button>
              {vidBusy && (
                <div className="ts-progress"><i style={{ width: `${vidProgress * 100}%` }} /></div>
              )}
              {error && <p className="ts-error">{error}</p>}
              {vidResult && (
                <div className="ts-video-result" data-testid="ts-result">
                  <video src={vidResult.url} controls loop playsInline />
                  <div className="ts-result-actions">
                    <a className="ts-secondary" href={vidResult.url} download={`lovart-extended.${vidResult.ext}`} data-testid="ts-download">
                      <Icon name="download" size={16} /> 下载视频
                    </a>
                    <span className="ts-cost">{vidResult.seconds}s · {formatBytes(vidResult.size)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="ts-grid">
            <div className="ts-left">
              {!file ? (
                <div
                  className={`ts-drop${dragging ? ' over' : ''}`}
                  data-testid="ts-drop"
                  role="button"
                  tabIndex={0}
                  onClick={() => selectImage()}
                  onKeyDown={(e) => e.key === 'Enter' && selectImage()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); onPickImage(e.dataTransfer.files?.[0]); }}
                >
                  <Icon name="image" size={26} />
                  <strong>上传图片</strong>
                  <span>拖拽到这里，或点击选择 · PNG / JPG / WebP，≤ 25MB</span>
                </div>
              ) : (
                <div className="ts-stage-wrap">
                  <div className={`ts-stage${result && result.background === 'transparent' ? ' ts-checker' : ''}`}>
                    <div
                      className={`ts-canvas${meta.key === 'edit' && !result ? ' ts-pick' : ''}`}
                      ref={stageRef}
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerUp}
                    >
                      <img src={shown} alt="" draggable={false} data-testid="ts-preview" />
                      {regionStyle && <div className="ts-region" style={regionStyle}><span>只改这里</span></div>}
                    </div>
                    {busy && (
                      <div className="ts-busy">
                        <span className="ts-spinner" />
                        <b>{Math.floor(elapsed / 1000)}s</b>
                        <span>模型处理中，通常 30–90 秒</span>
                      </div>
                    )}
                  </div>
                  <div className="ts-stage-bar">
                    <span className="ts-file">
                      {file.name} · {file.width}×{file.height}
                      {result?.cost != null ? ` · 消耗 ${result.cost} 积分` : ''}
                    </span>
                    {result ? (
                      <button
                        className="ts-compare"
                        onPointerDown={() => setCompare(true)}
                        onPointerUp={() => setCompare(false)}
                        onPointerLeave={() => setCompare(false)}
                      >
                        按住对比原图
                      </button>
                    ) : (
                      <button className="ts-link" onClick={() => selectImage()} disabled={busy}>换一张</button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="ts-side">
              {meta.key === 'edit' && (
                <label className="ts-field">
                  <span className="ts-label">修改要求</span>
                  <textarea
                    className="ts-textarea"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="例如：把背景换成雪山日落，其他保持不变"
                    rows={3}
                    disabled={busy}
                  />
                  <span className="ts-hint">{region ? '已框选区域，只会改动框内内容' : '可在左侧图片上拖拽框选要修改的区域（可选）'}</span>
                </label>
              )}

              {meta.key === 'mockup' && (
                <>
                  <div className="ts-field">
                    <span className="ts-label">放到什么产品上</span>
                    <div className="ts-products">
                      {PRODUCTS.map((p) => (
                        <button
                          key={p.key}
                          className={`ts-chip${product === p.key ? ' on' : ''}`}
                          disabled={busy}
                          onClick={() => setProduct(p.key)}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="ts-field">
                    <span className="ts-label">补充说明（可选）</span>
                    <textarea
                      className="ts-textarea"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="例如：暖色调、木质桌面、自然光"
                      rows={2}
                      disabled={busy}
                    />
                  </label>
                </>
              )}

              <div className="ts-field">
                <span className="ts-label">输出尺寸</span>
                <div className="ts-presets">
                  {SIZES.map((s) => (
                    <button
                      key={s.key}
                      className={`ts-chip${size === s.key ? ' on' : ''}`}
                      disabled={busy}
                      onClick={() => setSize(s.key)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ts-field">
                <span className="ts-label">清晰度</span>
                <div className="ts-presets">
                  {QUALITIES.map((q) => (
                    <button
                      key={q.key}
                      className={`ts-chip${quality === q.key ? ' on' : ''}`}
                      disabled={busy}
                      onClick={() => setQuality(q.key)}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <button className="ts-run" data-testid="ts-run" disabled={(!file && !pendingImageId) || busy} onClick={run}>
                {busy ? '处理中…' : pendingImageId ? '核对原任务' : meta.action}
              </button>

              {error && <p className="ts-error">{error}</p>}

              {result && (
                <div className="ts-result-actions">
                  <button className="ts-secondary" onClick={openInCanvas} data-testid="ts-open-canvas">
                    <Icon name="expand" size={16} /> 在画布打开
                  </button>
                  <a className="ts-secondary" href={result.image} download={`lovart-${meta.key}.png`} data-testid="ts-download">
                    <Icon name="download" size={16} /> 下载 PNG
                  </a>
                </div>
              )}

              {result && (
                <p className="ts-cost">用时 {Math.round((result.elapsed || 0) / 1000)}s · 剩余 {result.credits} 积分</p>
              )}
              {!result && <p className="ts-hint">编辑原图将保存到本人 SD2 素材，按确认的报价扣分。</p>}
            </div>
          </div>
        )}

        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          hidden
          onChange={(e) => { onPickVideo(e.target.files?.[0]); e.target.value = ''; }}
        />
      </div>
    </div>
  );
}
