'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Download, Play, X } from 'lucide-react';
import { recentVideoSteps, type RecentVideoProgressStage } from './recent-video-progress';
import styles from './recent-video-progress.module.css';

export function RecentVideoProgress({
  stage, thumbnail, playUrl, downloadUrl, action, checking, onPlaybackError,
}: {
  stage: RecentVideoProgressStage;
  thumbnail?: ReactNode;
  playUrl?: string | null;
  downloadUrl?: string | null;
  action?: ReactNode;
  checking?: boolean;
  onPlaybackError?: () => void;
}) {
  const [playingUrl, setPlayingUrl] = useState<string | null>(null);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const playing = Boolean(playUrl && playingUrl === playUrl);

  useEffect(() => {
    setPlayingUrl(null);
    setPlaybackFailed(false);
  }, [playUrl]);

  return (
    <div className={`composer-task-card-preview ${styles.frame}`} data-activity={stage.activity}>
      {playing ? (
        <>
          <video
            className={styles.player}
            src={playingUrl ?? undefined}
            controls
            autoPlay
            playsInline
            onError={() => {
              setPlayingUrl(null);
              setPlaybackFailed(true);
              onPlaybackError?.();
            }}
            aria-label="原任务视频"
          />
          <div className={styles.playerActions}>
            {downloadUrl && <a className={styles.action} href={downloadUrl} aria-label="下载原片">
              <Download size={14} aria-hidden="true" />
            </a>}
            <button className={styles.action} type="button" aria-label="关闭播放" onClick={() => setPlayingUrl(null)}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </>
      ) : (
        <>
          {thumbnail}
          {(!thumbnail || stage.activity !== 'ready' || checking || playbackFailed) && <div className={styles.label} role="status">
            {checking ? '正在查询任务' : playbackFailed ? '暂时无法播放' : stage.label}
          </div>}
          <div className={styles.footer}>
            <ol className={styles.steps} aria-label="视频进度">
              {recentVideoSteps.map((label, index) => (
                <li key={label} data-state={index < stage.step ? 'complete' : index === stage.step ? 'current' : 'upcoming'}
                  aria-current={index === stage.step ? 'step' : undefined}>
                  {label}
                </li>
              ))}
            </ol>
            {(playUrl || downloadUrl || action) && <div className={styles.actions}>
              {playUrl && (
                <button className={styles.action} type="button" onClick={() => { setPlaybackFailed(false); setPlayingUrl(playUrl); }}>
                  <Play size={14} aria-hidden="true" />{stage.activity === 'ready' ? '播放' : '预览'}
                </button>
              )}
              {downloadUrl && <a className={styles.action} href={downloadUrl}>
                <Download size={14} aria-hidden="true" />下载
              </a>}
              {action}
            </div>}
          </div>
        </>
      )}
    </div>
  );
}

export const recentVideoProgressActionClass = styles.action;
