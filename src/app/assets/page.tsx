/* eslint-disable @next/next/no-img-element */
'use client';
import { pendingVideoNewTaskHref, videoPendingStatusLabel } from '@/components/generate/video-submission-state';
import { ProjectSelector } from '@/components/ProjectSelector';
import { useProjectCatalogRevision } from '@/lib/projects/selector-client';
import { ExperienceEmpty, FilterSummary, OperationReceipt, SelectionBar, ExperienceActions } from '@/components/experience/ExperienceParts';
import { GuidedDemo } from '@/components/experience/demo/GuidedDemo';
import { useReturnAnchor } from '@/components/experience/useReturnAnchor';
import { SessionPreviewImage } from '@/components/SessionPreviewImage';
import { handBulkVideoZipToBrowser } from '@/lib/video/native-bulk-download';
import { LoadingSkeleton, LoadingStatus } from '@/components/LoadingState';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Profiler, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as Popper from '@radix-ui/react-popper';
import PaginationControls from '@/components/PaginationControls';
import { gridPageCapacity } from '@/components/useResultPages';
import { CheckSquare, Download, Eye, FolderInput, FolderPlus, ImagePlus, Maximize2, RefreshCcw, Search, Sparkles, Upload, X, Filter, SlidersHorizontal, MoreHorizontal } from 'lucide-react';
import {
  BULK_VIDEO_DOWNLOAD_CLIENT_LIMIT,
} from '@/lib/video/download-client';
import UserIdentityBadge from '@/components/UserIdentityBadge';
import ContentReactions from '@/components/content-reactions/ContentReactions';
import ContentCollections, { ContentLookup, reactionEntryStorageKey } from '@/components/content-reactions/ContentCollections';
import type { ContentSummary } from '@/lib/content-reactions/types';
import { IMAGE_STUDIO_MODEL_SHORT_LABELS, type ImageStudioModel } from '@/lib/image-studio/model-catalog';
import { UploadProgressIndicator } from '@/components/UploadProgressIndicator';
import { RelativeTime } from '@/components/RelativeTime';
import EnhanceVideoAction from '@/components/EnhanceVideoAction';
import { listReturnHref, readListReturn, taskDetailHref } from '@/lib/navigation/return-to';
import { authorizeTaskReuseHref, taskReuseHref, taskReuseReturnTo } from '@/lib/navigation/task-reuse';
import { isExternalUser } from '@/lib/access/external-role';
import { uploadFileAsAsset, type UploadedAssetPayload, type UploadProgressSnapshot } from '@/lib/http/file-upload';
import { uploadSession } from '@/lib/http/upload-session';
import { postWorkspaceAssociation } from '@/lib/hooks/useWorkspace';
import { UploadSimilarityReview } from '@/components/UploadSimilarityReview';
import MediaPreview from '@/components/MediaPreview';
import { TaskPromptGroupOrigin } from '@/components/generate/TaskPromptGroupOrigin';
import { InlineVideoCover } from '@/components/InlineVideoCover';
import { AssetPreviewMedia } from '@/components/AssetPreviewMedia';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import AssetPlazaShare from './AssetPlazaShare';
import AssetPlazaBatchShare from './AssetPlazaBatchShare';
import assetStyles from './assets.module.css';
import {
  createAssetLibraryCacheKey,
  deleteAssetLibraryCacheForUser,
  readAssetLibraryCache,
  writeAssetLibraryCache,
} from '@/lib/assets/library-cache';
import { cacheSafeAssetUrl } from '@/lib/assets/library-cache-policy';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { StudioBatchHistory } from '@/app/image-studio/batch-results';
import { costAmountToCnyEstimate, formatCurrencyAmount, usdToCnyRateText } from '@/lib/costs/currency';
import type { NormalVideoChargeEstimate } from '@/lib/costs/normal-video-charge';
import type { AccountingCost } from '@/lib/usage/accounting';
import { usageCnyDisplay } from '@/lib/admin/usage-money';
import type { ImageBillingView } from '@/lib/image-studio/billing-contract';
import { useImageBillingRefresh } from '@/lib/hooks/use-image-billing-refresh';
import { assetGridProfilerOnRender } from '@/lib/performance/interaction-metrics';
import { AssetPlaybackCoordinator, getAssetCardClickAction, type AssetPlaybackBoundary, type AssetPlaybackLease } from '@/lib/media/asset-playback';
import { fetchReadWithRetry } from '@/lib/http/read-retry';

type AssetScope = 'history' | 'project' | 'user';
type AssetView = AssetScope | 'enhance' | 'favorites' | 'likes';
type AssetType = 'all' | 'video' | 'image' | 'audio' | 'reference';
type AssetStatus = 'all' | 'succeeded' | 'running' | 'submitted' | 'failed' | 'cancelled' | 'hidden';
type AssetSort = 'created_desc' | 'created_asc' | 'completed_desc' | 'project' | 'user' | 'duration';
type AssetGroup = 'date' | 'project' | 'user' | 'api-folder';
type ApiAssetFolder = { id: string; name: string };
type AssetCardSize = 'standard' | 'compact';
type AssetBulkTarget = 'video_project' | 'album';
type AssetSourceFilter = 'all' | 'multiview-output';
type AssetLibraryItemId = `video_task:${string}` | `asset:${string}` | `reference_image:${string}` | `multiview_work:${string}`;
function assetContentKey(id: AssetLibraryItemId) {
  return id.startsWith('multiview_work:') ? null : id as Exclude<AssetLibraryItemId, `multiview_work:${string}`>;
}
type VideoDeliveryStageKey = 'generating' | 'preparing' | 'ready' | 'failed' | 'unavailable';

type VideoDeliveryStage = {
  key: VideoDeliveryStageKey;
  label: string;
  stableDownloadReady: boolean;
  previewAvailable: boolean;
};

type SessionUser = {
  id: string;
  role: 'admin' | 'user';
  name?: string | null;
  username?: string | null;
  email?: string | null;
};

type ProjectItem = {
  id: string;
  name: string;
  type: string;
  status: string;
  can_manage_project?: boolean;
  can_manage_assets?: boolean;
};

type UserItem = {
  id: string;
  name: string;
  username: string;
  email: string;
  status: string;
};

type VideoCardItem = {
  id: string;
  title: string;
  status: string;
  project_id: string;
};

type ReferenceAlbumItem = {
  id: string;
  name: string;
  album_type: string;
  project_id: string | null;
  image_count: number;
  status?: string;
  permissions?: { edit?: boolean };
  project?: { id: string; name: string } | null;
};

type AssetLibraryItem = {
  viaApi?: boolean;
  apiFolder?: ApiAssetFolder;
  multiviewGroup?: { workId: string; revision: number; children: AssetLibraryItem[]; roles: string[]; frameCount: number; missing: number; syncing: boolean };
  generationOrigin?: { kind?: 'template-image' | 'random-person' | 'other-generated' | 'video-generated' | 'multiview-output' | 'unknown'; label: string; templateName?: string; viaApi?: true; apiFolder?: ApiAssetFolder; model?: ImageStudioModel };
  id: AssetLibraryItemId;
  kind: 'video' | 'image' | 'audio';
  source: 'video_task' | 'asset' | 'reference_image' | 'multiview_work';
  taskId: string | null;
  assetId: string | null;
  referenceImageId: string | null;
  title: string;
  prompt: string | null;
  thumbnailUrl: string | null;
  previewUrl: string | null;
  width?: number | null;
  height?: number | null;
  downloadUrl: string | null;
  fileSize: number | null;
  duration: number | null;
  ratio: string | null;
  resolution: string | null;
  model: string | null;
  provider: string | null;
  generationMode: string | null;
  providerCostCurrency: string | null;
  providerOfficialAmountMinor: number | null;
  providerFinalAmountMinor: number | null;
  providerOfficialAmountMicros: number | null;
  providerFinalAmountMicros: number | null;
  chargedCredits: number | null;
  imageBilling?: ImageBillingView | null;
  normalChargeEstimate: NormalVideoChargeEstimate | null;
  referenceQuote?: AccountingCost | null;
  videoCardId: string | null;
  isEnhanceTask: boolean;
  canEnhanceVideo: boolean;
  enhanceSourceTaskId: string | null;
  status: string;
  errorMessage?: string | null;
  retentionStatus: string | null;
  createdAt: string;
  completedAt: string | null;
  deliveryCompletedAt: string | null;
  project: { id: string; name: string; type?: string | null; status?: string | null } | null;
  owner: {
    id: string;
    name?: string | null;
    username?: string | null;
    email?: string | null;
    avatar_url?: string | null;
    account_type?: string | null;
    displayName: string;
    subtitle: string;
  } | null;
  downloadable: boolean;
  localDownloadReady?: boolean;
  movable: boolean;
  deliveryStage?: VideoDeliveryStage | null;
  stableDownloadReady?: boolean;
  previewAvailable?: boolean;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  has_more: boolean;
};

type AssetPreviewPage = {
  items: AssetLibraryItem[];
  nextPage: number | null;
};

type AssetLibraryUploadProgress = {
  label: string;
  detail: string;
  percent?: number;
};

type MarqueeState = {
  active: boolean;
  append: boolean;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  previewIds: AssetLibraryItemId[];
};

type AssetCardRectSnapshot = {
  id: AssetLibraryItemId;
  rect: DOMRect;
};

const assetViewTabs: Array<{ id: AssetView; label: string; adminOnly?: boolean; tone?: 'enhance' }> = [
  { id: 'history', label: '生产历史' },
  { id: 'project', label: '按项目' },
  { id: 'favorites', label: '我的喜欢' },
  { id: 'user', label: '按用户查看', adminOnly: true },
  { id: 'enhance', label: '视频超分', tone: 'enhance' },
];

const typeTabs: Array<{ id: AssetType; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'video', label: '视频' },
  { id: 'image', label: '图片' },
  { id: 'audio', label: '音频' },
  { id: 'reference', label: '参考素材' },
];

const statusOptions: Array<{ id: AssetStatus; label: string; adminOnly?: boolean }> = [
  { id: 'all', label: '全部状态（含失败）' },
  { id: 'succeeded', label: '已完成' },
  { id: 'running', label: '生成中' },
  { id: 'submitted', label: '排队中' },
  { id: 'failed', label: '失败' },
  { id: 'cancelled', label: '已取消' },
  { id: 'hidden', label: '已隐藏/已删除', adminOnly: true },
];

const sortOptions: Array<{ id: AssetSort; label: string; adminOnly?: boolean }> = [
  { id: 'created_desc', label: '最近生成' },
  { id: 'created_asc', label: '最早生成' },
  { id: 'completed_desc', label: '最近完成' },
  { id: 'project', label: '项目名称' },
  { id: 'user', label: '用户名称', adminOnly: true },
  { id: 'duration', label: '时长' },
];

const groupOptions: Array<{ id: AssetGroup; label: string; adminOnly?: boolean }> = [
  { id: 'date', label: '按时间' },
  { id: 'project', label: '按项目' },
  { id: 'api-folder', label: '按 API 文件夹' },
  { id: 'user', label: '按用户', adminOnly: true },
];

const cardSizeOptions: Array<{ id: AssetCardSize; label: string; title: string }> = [
  { id: 'standard', label: '大', title: '大尺寸资产卡片' },
  { id: 'compact', label: '小', title: '小尺寸资产卡片' },
];

const ASSET_CARD_SIZE_STORAGE_KEY = 'asset_library_card_size';
const ASSET_SHOW_UPLOADS_STORAGE_KEY = 'asset_library_show_uploaded_assets';
const ASSET_BULK_TARGET_STORAGE_KEY = 'asset_library_bulk_target';
const ASSET_BULK_ALBUM_STORAGE_KEY = 'asset_library_bulk_album_id';
const WORKSPACE_TAB_ID_KEY = 'workspace_tab_id';

function AssetToolbarPanel({ label, triggerContent, scopeKey, children, primary = false, triggerClassName, contentClassName, open: controlledOpen, onOpenChange }: {
  label: string; triggerContent: ReactNode; scopeKey: string; children: ReactNode; primary?: boolean;
  triggerClassName?: string; contentClassName?: string; open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false), id = useId();
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const trigger = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  useEffect(() => setInternalOpen(false), [scopeKey]);
  useDialogDismiss({ open, dialogRef: panel, branchRefs: [trigger], modal: false, onDismiss: () => setOpen(false) });
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return <Popper.Root><Popper.Anchor asChild><button ref={trigger} type="button" className={`${triggerClassName || assetStyles.toolbarButton} ${primary ? assetStyles.primaryUpload : ''}`}
    aria-label={label} title={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={event => { event.currentTarget.focus({ preventScroll: true }); setOpen(!open); }}>
    {triggerContent}
  </button></Popper.Anchor>
    {open && createPortal(<Popper.Content ref={panel} id={id} role="dialog" aria-label={label} tabIndex={-1}
      className={`${assetStyles.toolbarPanel} ${contentClassName || ''}`} side="bottom" align="end" sideOffset={8} collisionPadding={12} sticky="always" hideWhenDetached>
      <header className={assetStyles.panelHeading}><strong>{label}</strong><button type="button" aria-label={`关闭${label}`} onClick={() => setOpen(false)}><X size={16} /></button></header>
      {children}
    </Popper.Content>, trigger.current?.closest('dialog[open]') || document.body)}
  </Popper.Root>;
}

function MultiviewAssetGroupCard({ item, cardSize, onOpenAsset }: { item: AssetLibraryItem; cardSize: AssetCardSize; onOpenAsset: (item: AssetLibraryItem) => void }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useDialogDismiss({ open, dialogRef: dialog, nativeDialog: true, onDismiss: () => setOpen(false) });
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  const group = item.multiviewGroup!;
  return <article className={`asset-card asset-card-${cardSize}`}>
    <button type="button" className={`asset-card-media ${assetStyles.cardMedia} ${assetStyles.cardMediaImage}`} onClick={() => setOpen(true)} aria-label={`打开整套方案：${item.title}`}>
      {item.thumbnailUrl && <img src={item.thumbnailUrl} alt={item.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />}
    </button>
    <div className="asset-card-meta"><strong>{item.title}</strong><div className="asset-card-config-row"><span>{group.frameCount} 张 · 3D多视图{group.missing > 0 ? ` · 缺 ${group.missing} 项` : group.syncing ? ' · 新成品同步中' : ''}</span><button type="button" onClick={() => setOpen(true)}>查看整套</button></div></div>
    <dialog ref={dialog} className={assetStyles.multiviewGroupDialog} aria-labelledby={titleId}>
      <header><h2 id={titleId}>{item.title}</h2><button type="button" aria-label="关闭整套方案" onClick={() => setOpen(false)}><X size={18} /></button></header>
      <div className={assetStyles.multiviewGroupGrid}>{group.children.map((child, index) => <button key={`${index}:${child.id}`} type="button" onClick={() => { setOpen(false); onOpenAsset(child); }}>
        <AssetLibraryThumbnail item={child} /><span>{group.roles[index] === 'collage' ? '完整拼图' : `单图 ${group.roles.slice(0, index + 1).filter(role => role !== 'collage').length}`}</span>
      </button>)}</div>
      <footer><Link href={`/multiview?workId=${encodeURIComponent(group.workId)}`}>继续制作</Link><Link href={`/multiview?view=works&workId=${encodeURIComponent(group.workId)}`}>管理方案</Link></footer>
    </dialog>
  </article>;
}

function isAssetType(value: string | null): value is AssetType {
  return value === 'all' || value === 'video' || value === 'image' || value === 'audio' || value === 'reference';
}

function isAssetCardSize(value: string | null): value is AssetCardSize {
  return value === 'standard' || value === 'compact';
}

function isAssetBulkTarget(value: string | null): value is AssetBulkTarget {
  return value === 'video_project' || value === 'album';
}

function readSavedAssetCardSize(): AssetCardSize {
  if (typeof window === 'undefined') return 'standard';
  try {
    const value = window.localStorage.getItem(ASSET_CARD_SIZE_STORAGE_KEY);
    return isAssetCardSize(value) ? value : 'standard';
  } catch {
    return 'standard';
  }
}

function readSavedShowUploadedAssets() {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ASSET_SHOW_UPLOADS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readSavedAssetBulkTarget(): AssetBulkTarget {
  if (typeof window === 'undefined') return 'video_project';
  try {
    const value = window.localStorage.getItem(ASSET_BULK_TARGET_STORAGE_KEY);
    return isAssetBulkTarget(value) ? value : 'video_project';
  } catch {
    return 'video_project';
  }
}

function readSavedTargetAlbumId() {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(ASSET_BULK_ALBUM_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function formatAssetUploadBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function assetUploadTypeLabel(file: File | null) {
  if (!file) return '素材';
  if (file.type.startsWith('video/')) return '视频';
  if (file.type.startsWith('audio/')) return '音频';
  if (file.type.startsWith('image/')) return '图片';
  return '素材';
}

function assetLibraryTypeFromFile(file: File): AssetType {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  return 'all';
}

function buildAssetLibraryUploadProgress(file: File, progress: UploadProgressSnapshot): AssetLibraryUploadProgress {
  const sizeText = formatAssetUploadBytes(file.size);
  const loadedText = progress.loadedBytes != null ? formatAssetUploadBytes(progress.loadedBytes) : '';
  const detailParts = [
    assetUploadTypeLabel(file),
    loadedText && sizeText ? `${loadedText} / ${sizeText}` : sizeText,
  ].filter(Boolean);
  return {
    label: progress.label,
    detail: detailParts.join(' · '),
    ...(progress.percent != null ? { percent: progress.percent } : {}),
  };
}

function getOrCreateWorkspaceTabId() {
  if (typeof window === 'undefined') return 'default';
  let tabId = window.sessionStorage.getItem(WORKSPACE_TAB_ID_KEY);
  if (!tabId) {
    tabId = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(WORKSPACE_TAB_ID_KEY, tabId);
  }
  return tabId;
}

function statusLabel(status: string) {
  if (status === 'succeeded') return '已完成';
  const pendingLabel = videoPendingStatusLabel(status);
  if (pendingLabel) return pendingLabel;
  if (status === 'running') return '生成中';
  if (status === 'submitted') return '排队中';
  if (status === 'failed') return '失败';
  if (status === 'cancelled') return '已取消';
  if (status === 'active') return '可用';
  if (status === 'hidden') return '已隐藏';
  if (status === 'deleted') return '已删除';
  return status || '未知';
}

function mediaFallbackLabel(item: Pick<AssetLibraryItem, 'kind' | 'source' | 'status'>) {
  if (item.kind === 'video' && item.source === 'asset') return '视频素材';
  if (item.kind === 'video') return '暂无封面';
  if (item.kind === 'audio') return '音频素材';
  if (item.kind === 'image' && item.source === 'asset') return '图片素材';
  return statusLabel(item.status);
}

function assetMediaAspectRatio(item: Pick<AssetLibraryItem, 'ratio' | 'width' | 'height' | 'resolution'>) {
  const { width, height } = item;
  if (Number.isFinite(width) && Number.isFinite(height) && width && height && width > 0 && height > 0) {
    return `${width} / ${height}`;
  }
  const ratio = item.ratio?.trim();
  const pair = ratio?.match(/^(\d+(?:\.\d+)?)\s*(?::|\/|x|×)\s*(\d+(?:\.\d+)?)$/i);
  if (pair) {
    const ratioWidth = Number(pair[1]);
    const ratioHeight = Number(pair[2]);
    if (Number.isFinite(ratioWidth) && Number.isFinite(ratioHeight) && ratioWidth > 0 && ratioHeight > 0) {
      return `${ratioWidth} / ${ratioHeight}`;
    }
  }
  const numericRatio = Number(ratio);
  if (Number.isFinite(numericRatio) && numericRatio > 0) return `${numericRatio} / 1`;
  const resolution = item.resolution?.match(/(\d{2,5})\s*(?:x|×)\s*(\d{2,5})/i);
  return resolution ? `${Number(resolution[1])} / ${Number(resolution[2])}` : null;
}

function AssetLibraryThumbnail({ item }: { item: AssetLibraryItem }) {
  const protectedThumbnail = item.kind === 'image' ? item.source === 'reference_image' && item.referenceImageId
    ? `/api/reference-images/${encodeURIComponent(item.referenceImageId)}/content?variant=thumbnail`
    : item.source === 'asset' && item.assetId ? `/api/content-reactions/media?key=${encodeURIComponent(`asset:${item.assetId}`)}&variant=thumbnail` : null : null;
  const hasCover = Boolean(protectedThumbnail || item.thumbnailUrl && (item.kind === 'image' || item.thumbnailUrl !== item.previewUrl));
  const [failed, setFailed] = useState(!hasCover);
  const [useCheckedPreview, setUseCheckedPreview] = useState(false);

  if (failed || !hasCover) {
    return <span className="asset-card-empty">{mediaFallbackLabel(item)}</span>;
  }

  const previewUrl = useCheckedPreview && item.kind === 'image' && item.source === 'asset'
    ? `/api/content-reactions/media?key=${encodeURIComponent(item.id)}&variant=preview`
    : protectedThumbnail || item.thumbnailUrl as string;

  return <img
    src={previewUrl}
    alt={assetDisplayTitle(item)}
    loading="lazy"
    onLoad={(event) => {
      if (useCheckedPreview || item.kind !== 'image' || item.source !== 'asset' || !item.previewUrl || item.thumbnailUrl === item.previewUrl) return;
      const width = item.width;
      const height = item.height;
      const naturalWidth = event.currentTarget.naturalWidth;
      const naturalHeight = event.currentTarget.naturalHeight;
      if (!width || !height || !naturalWidth || !naturalHeight) return;
      const sourceRatio = width / height;
      const thumbnailRatio = naturalWidth / naturalHeight;
      if (Math.abs(thumbnailRatio / sourceRatio - 1) > 0.03) setUseCheckedPreview(true);
    }}
    onError={() => {
      if (!useCheckedPreview && item.kind === 'image' && item.source === 'asset' && item.previewUrl && item.thumbnailUrl !== item.previewUrl) {
        setUseCheckedPreview(true);
        return;
      }
      setFailed(true);
    }}
  />;
}

function isAssetPreviewItem(item: AssetLibraryItem) {
  if (item.multiviewGroup) return false;
  if (item.kind === 'video' && item.source === 'video_task') {
    return Boolean(item.taskId && item.previewAvailable);
  }
  return Boolean(item.previewUrl && ['image', 'video', 'audio'].includes(item.kind));
}

function assetPlaybackSource(item: AssetLibraryItem) {
  if (item.source === 'video_task') return item.taskId && item.previewAvailable ? `/api/video/play/${encodeURIComponent(item.taskId)}` : null;
  if (item.source === 'asset' && item.assetId && item.previewUrl) return `/api/content-reactions/media?key=${encodeURIComponent(`asset:${item.assetId}`)}&variant=preview`;
  return item.previewUrl;
}

function assetPreviewStorageKey(userId: string) {
  return `sd2-asset-preview:${encodeURIComponent(userId)}`;
}

function formatDuration(seconds: number | null) {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatResolution(value: string | null) {
  const normalized = value?.trim();
  if (!normalized) return '';
  return normalized.toUpperCase();
}

function formatModelShortLabel(value: string | null) {
  const normalized = value?.trim();
  if (!normalized) return '';
  const imageLabel = IMAGE_STUDIO_MODEL_SHORT_LABELS[normalized as ImageStudioModel];
  if (imageLabel) return imageLabel;

  const seedanceVersion = normalized.match(/seedance[\s-]*(\d+)(?:[.\s-]*(\d+))?/i);
  if (seedanceVersion) {
    const major = seedanceVersion[1];
    const minor = seedanceVersion[2];
    return minor && minor !== '0' ? `SD${major}.${minor}` : `SD${major}`;
  }

  if (/enhance[-_\s]*video/i.test(normalized)) return '超分';
  return normalized.length > 18 ? `${normalized.slice(0, 18)}...` : normalized;
}

function formatAssetSpec(item: Pick<AssetLibraryItem, 'kind' | 'resolution' | 'duration' | 'ratio' | 'fileSize' | 'model' | 'width' | 'height' | 'generationOrigin'>) {
  if (item.kind === 'image') {
    const resolution = item.width && item.height ? `${item.width} × ${item.height}` : formatResolution(item.resolution) || item.ratio;
    const model = formatModelShortLabel(item.generationOrigin?.model ?? item.model);
    return [model, resolution].filter(Boolean).join(' · ');
  }
  const parts = [
    formatResolution(item.resolution),
    item.duration ? `${item.duration}s` : null,
    item.ratio,
    formatModelShortLabel(item.model),
  ].filter(Boolean);
  if (item.kind === 'audio') {
    parts.push(formatAssetUploadBytes(item.fileSize || 0) || '音频素材');
  }
  return parts.join(' · ');
}

function formatChargedCredits(item: Pick<AssetLibraryItem, 'kind' | 'source' | 'chargedCredits'>) {
  if (item.kind !== 'video' || item.source !== 'video_task') return '';
  const amount = item.chargedCredits;
  if (amount === null || amount === undefined || !Number.isFinite(amount) || amount < 0) return '';
  if (amount > 0 && amount < 0.01) return '< 0.01 点';
  return `${amount.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 点`;
}

function formatCnyCostBadge(item: Pick<AssetLibraryItem, 'kind' | 'source' | 'providerCostCurrency' | 'providerOfficialAmountMinor' | 'providerFinalAmountMinor' | 'providerOfficialAmountMicros' | 'providerFinalAmountMicros'>) {
  if (item.kind !== 'video' || item.source !== 'video_task') return '';
  const amountMicros = item.providerFinalAmountMicros ?? item.providerOfficialAmountMicros;
  const amountMinor = item.providerFinalAmountMinor ?? item.providerOfficialAmountMinor;
  const hasMicros = amountMicros !== null && amountMicros !== undefined;
  const hasMinor = amountMinor !== null && amountMinor !== undefined;
  if (!hasMicros && !hasMinor) return '';
  const usdValue = hasMicros ? amountMicros / 1_000_000 : (amountMinor as number) / 100;
  if (!Number.isFinite(usdValue) || usdValue < 0) return '';
  return costAmountToCnyEstimate({
    amount_micros: hasMicros ? amountMicros : null,
    amount_minor: hasMicros ? null : amountMinor,
    currency: item.providerCostCurrency,
  });
}

function formatAssetCostBreakdown(item: Pick<AssetLibraryItem, 'kind' | 'source' | 'providerCostCurrency' | 'providerOfficialAmountMinor' | 'providerFinalAmountMinor' | 'providerOfficialAmountMicros' | 'providerFinalAmountMicros'>) {
  if (item.kind !== 'video' || item.source !== 'video_task') return null;
  const amountMicros = item.providerFinalAmountMicros ?? item.providerOfficialAmountMicros;
  const amountMinor = item.providerFinalAmountMinor ?? item.providerOfficialAmountMinor;
  const hasMicros = amountMicros !== null && amountMicros !== undefined;
  const hasMinor = amountMinor !== null && amountMinor !== undefined;
  if (!hasMicros && !hasMinor) return null;

  const usdValue = hasMicros ? amountMicros / 1_000_000 : (amountMinor as number) / 100;
  if (!Number.isFinite(usdValue) || usdValue < 0) return null;
  const cny = costAmountToCnyEstimate({
    amount_micros: hasMicros ? amountMicros : null,
    amount_minor: hasMicros ? null : amountMinor,
    currency: item.providerCostCurrency,
  });
  if (!cny) return null;

  return {
    cny,
    rate: item.providerCostCurrency?.trim().toUpperCase() === 'USD' ? `人民币折算，按站内展示汇率 ${usdToCnyRateText()}，不是银行实际支付金额` : '人民币金额',
  };
}

function isFastPathAssetVideo(item: AssetLibraryItem) {
  return item.kind === 'video'
    && item.source === 'video_task'
    && (item.provider || 'seedance') === 'seedance'
    && item.generationMode !== 'enhance_video';
}

function shouldShowDeliveryStage(item: AssetLibraryItem) {
  return isFastPathAssetVideo(item)
    && Boolean(item.deliveryStage)
    && item.deliveryStage?.key !== 'unavailable';
}

function deliveryStageClassName(stage: VideoDeliveryStage | null | undefined) {
  if (!stage) return 'asset-card-delivery-stage';
  if (stage.key === 'ready') return 'asset-card-delivery-stage is-ready';
  if (stage.key === 'failed') return 'asset-card-delivery-stage is-failed';
  if (stage.key === 'preparing') return 'asset-card-delivery-stage is-preparing';
  return 'asset-card-delivery-stage';
}

function timestampMs(value: string | null) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function formatElapsedTime(milliseconds: number) {
  const totalSeconds = Math.max(1, Math.round(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}小时${minutes}分${seconds}秒`;
  if (minutes > 0) return `${minutes}分${seconds}秒`;
  return `${seconds}秒`;
}

function elapsedBetween(start: string | null, end: string | null) {
  const startMs = timestampMs(start);
  const endMs = timestampMs(end);
  if (startMs === null || endMs === null || endMs < startMs) return null;
  return formatElapsedTime(endMs - startMs);
}

function deliveryStatsTooltip(item: AssetLibraryItem) {
  const readyAt = item.deliveryCompletedAt || (item.stableDownloadReady ? item.completedAt : null);
  const submitToComplete = elapsedBetween(item.createdAt, item.completedAt);
  const submitToReady = elapsedBetween(item.createdAt, readyAt);
  const completedToReady = elapsedBetween(item.completedAt, readyAt);
  const lines = [];
  if (submitToComplete) lines.push(`提交到生成完成：${submitToComplete}`);
  if (completedToReady) lines.push(`生成完成到可下载：${completedToReady}`);
  if (submitToReady) lines.push(`提交到可下载：${submitToReady}`);
  if (lines.length === 0) lines.push('暂无完整生成时长统计');
  return lines.join('\n');
}

function dateGroupLabel(value: string) {
  const date = new Date(value);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (dayDiff === 0) return '今天';
  if (dayDiff === 1) return '昨天';
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function itemGroupLabel(item: AssetLibraryItem, groupBy: AssetGroup) {
  if (groupBy === 'api-folder') return (item.apiFolder || item.generationOrigin?.apiFolder)?.name
    || (item.viaApi || item.generationOrigin?.viaApi ? 'API · 未分配文件夹' : '其他资产');
  if (groupBy === 'project') return item.project?.name || '未归属项目';
  if (groupBy === 'user') return item.owner?.displayName || '未知用户';
  return dateGroupLabel(item.createdAt);
}

function itemGroupKey(item: AssetLibraryItem, groupBy: AssetGroup) {
  if (groupBy === 'api-folder') return (item.apiFolder || item.generationOrigin?.apiFolder)?.id
    || (item.viaApi || item.generationOrigin?.viaApi ? 'api-unassigned' : 'other-assets');
  if (groupBy === 'project') return item.project?.id || 'unassigned';
  if (groupBy === 'user') return item.owner?.id || 'unknown';
  const date = new Date(item.createdAt);
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function assetMediaLabel(kind: string) {
  return kind === 'video' ? '视频' : kind === 'audio' ? '音频' : '图片';
}

function assetDisplayTitle(item: AssetLibraryItem) {
  if (item.source === 'asset') return assetMediaLabel(item.kind);
  if (item.source === 'reference_image' && item.prompt === 'upload') return '参考素材';
  return item.title;
}

function shortText(value: string | null | undefined, fallback = '未命名资产', length = 80) {
  const text = value?.trim() || fallback;
  return text.length > length ? `${text.slice(0, length)}...` : text;
}

function intersects(a: DOMRect, b: DOMRect) {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

function sameAssetIdList(a: AssetLibraryItemId[], b: AssetLibraryItemId[]) {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function rectFromPoints(a: { x: number; y: number }, b: { x: number; y: number }) {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  return {
    left,
    top,
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

function isReusableImageItem(item: AssetLibraryItem) {
  return (item.source === 'asset' && item.kind === 'image' && Boolean(item.assetId))
    || (item.source === 'reference_image' && Boolean(item.referenceImageId));
}

function isWorkspaceReusableItem(item: AssetLibraryItem) {
  return isReusableImageItem(item)
    || (item.source === 'asset' && item.kind === 'video' && !item.isEnhanceTask && item.status === 'active'
      && Boolean(item.assetId && item.previewUrl));
}

function toCacheSafeOwner(owner: AssetLibraryItem['owner']): AssetLibraryItem['owner'] {
  if (!owner) return null;
  return {
    id: owner.id,
    name: owner.displayName,
    username: null,
    email: null,
    avatar_url: cacheSafeAssetUrl(owner.avatar_url || null),
    account_type: null,
    displayName: owner.displayName,
    subtitle: '',
  };
}

function toCacheSafeAssetItem(item: AssetLibraryItem): AssetLibraryItem {
  return {
    ...item,
    prompt: null,
    owner: toCacheSafeOwner(item.owner),
    thumbnailUrl: cacheSafeAssetUrl(item.thumbnailUrl),
    previewUrl: cacheSafeAssetUrl(item.previewUrl),
    downloadUrl: cacheSafeAssetUrl(item.downloadUrl),
  };
}

function AssetsPageContent() {
  const {
    user,
    loadingUser,
    hasLoadedUser,
    userLoadError,
    refreshUser,
  } = useAppSession();
  const params = useSearchParams();
  const explicitView = params.get('view');
  const hasExplicitView = params.has('view');
  const hasExplicitContent = params.has('content');
  const explicitSource = params.get('source');
  const hasExplicitSource = params.has('source');
  const [viewSelection, setViewSelection] = useState<{ userId: string | null; view: AssetView }>({ userId: null, view: 'history' });
  const assetView = viewSelection.userId === (user?.id ?? null) && (viewSelection.view !== 'user' || user?.role === 'admin') ? viewSelection.view : 'history';
  const projectCatalogRevision = useProjectCatalogRevision();
  const setAssetView = useCallback((view: AssetView) => setViewSelection({ userId: user?.id ?? null, view }), [user?.id]);
  const rememberReactionView = useCallback((view: AssetView) => {
    if (!user?.id) return;
    try {
      const key = reactionEntryStorageKey(user.id);
      if (view === 'favorites' || view === 'likes') localStorage.setItem(key, JSON.stringify({ version: 1, view }));
      else localStorage.removeItem(key);
    } catch {}
  }, [user?.id]);
  useEffect(() => {
    setError(''); setMessage(''); setDelivery(null);
    if (!user?.id) { setAssetView('history'); return; }
    if (hasExplicitView) {
      const tab = assetViewTabs.find(item => item.id === (explicitView === 'likes' ? 'favorites' : explicitView) && (!item.adminOnly || user.role === 'admin'));
      const nextView = tab?.id || 'history';
      setAssetView(nextView); rememberReactionView(nextView);
      return;
    }
    if (hasExplicitSource) { setAssetView('history'); return; }
    let nextView: AssetView = 'history';
    if (!hasExplicitContent) {
      try {
        const saved = JSON.parse(localStorage.getItem(reactionEntryStorageKey(user.id)) || 'null');
        if (saved?.version === 1 && (saved.view === 'favorites' || saved.view === 'likes')) nextView = 'favorites';
      } catch {}
    }
    setAssetView(nextView);
  }, [user?.id, user?.role, explicitView, hasExplicitView, hasExplicitContent, hasExplicitSource, setAssetView, rememberReactionView]);
  const [type, setType] = useState<AssetType>('video');
  const [status, setStatus] = useState<AssetStatus>('succeeded');
  const [sort, setSort] = useState<AssetSort>('created_desc');
  const [groupBy, setGroupBy] = useState<AssetGroup>('date');
  const [cardSize, setCardSize] = useState<AssetCardSize>(() => readSavedAssetCardSize());
  const [showUploadedAssets, setShowUploadedAssets] = useState(() => readSavedShowUploadedAssets());
  const [sourceFilter, setSourceFilter] = useState<AssetSourceFilter>(() => explicitSource === 'multiview-output' ? 'multiview-output' : 'all');
  const [projectId, setProjectId] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [keyword, setKeyword] = useState('');
  const [keywordDraft, setKeywordDraft] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [page, setPage] = useState(1);
  const [pageCapacity, setPageCapacity] = useState(3);
  const gridProbe = useRef<HTMLDivElement>(null);
  const latestPage = useRef({ page, capacity: pageCapacity });
  latestPage.current = { page, capacity: pageCapacity };
  const pageScope = JSON.stringify([user?.id, user?.role, assetView, type, status, sort, groupBy, showUploadedAssets, sourceFilter, projectId, ownerUserId, keyword.trim()]);
  const [restoredPageScope, setRestoredPageScope] = useState('');
  const [restoredFiltersOwner, setRestoredFiltersOwner] = useState('');
  const directorySnapshot = useRef({ scope: '', reload: -1, version: '' });
  const verifiedItemsScope = useRef('');
  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = JSON.parse(localStorage.getItem(`sd2:asset-filters:v1:${user.id}`) || 'null');
      if (saved?.version === 1 && !hasExplicitContent) {
        if (!hasExplicitView && !hasExplicitSource && assetViewTabs.some(tab => tab.id === saved.assetView && (!tab.adminOnly || user.role === 'admin'))) setAssetView(saved.assetView);
        if (!new URLSearchParams(window.location.search).has('type') && isAssetType(saved.type)) setType(saved.type);
        if (['all', 'succeeded', 'running', 'submitted', 'failed', 'cancelled', 'hidden'].includes(saved.status)) setStatus(saved.status);
        if (['created_desc', 'created_asc', 'completed_desc', 'project', 'user', 'duration'].includes(saved.sort)) setSort(saved.sort);
        if (['date', 'project', 'user', 'api-folder'].includes(saved.groupBy)) setGroupBy(saved.groupBy);
        if (typeof saved.showUploadedAssets === 'boolean') setShowUploadedAssets(saved.showUploadedAssets);
        if (!hasExplicitSource && ['all', 'multiview-output'].includes(saved.sourceFilter)) setSourceFilter(saved.sourceFilter);
        if (typeof saved.projectId === 'string' && /^[a-zA-Z0-9_-]{0,100}$/.test(saved.projectId)) setProjectId(saved.projectId);
        if (user.role === 'admin' && typeof saved.ownerUserId === 'string' && /^[a-zA-Z0-9_-]{0,100}$/.test(saved.ownerUserId)) setOwnerUserId(saved.ownerUserId);
        if (typeof saved.keyword === 'string' && saved.keyword.length <= 160) { setKeyword(saved.keyword); setKeywordDraft(saved.keyword); }
      }
    } catch {}
    if (hasExplicitSource) setSourceFilter(explicitSource === 'multiview-output' ? 'multiview-output' : 'all');
    setRestoredFiltersOwner(user.id);
  }, [user?.id, user?.role, hasExplicitContent, hasExplicitView, hasExplicitSource, explicitSource, setAssetView]);
  useEffect(() => {
    if (!user?.id || restoredFiltersOwner !== user.id) return;
    try { localStorage.setItem(`sd2:asset-filters:v1:${user.id}`, JSON.stringify({ version: 1, assetView, type, status, sort, groupBy, showUploadedAssets, sourceFilter, projectId, ownerUserId, keyword })); } catch {}
  }, [user?.id, restoredFiltersOwner, assetView, type, status, sort, groupBy, showUploadedAssets, sourceFilter, projectId, ownerUserId, keyword]);
  useLayoutEffect(() => {
    const grid = gridProbe.current;
    if (!grid) return;
    const measure = () => {
      if (grid.getBoundingClientRect().width <= 0) return;
      const capacity = Math.min(99, gridPageCapacity(grid));
      if (capacity === latestPage.current.capacity) return;
      const returning = readListReturn(new URLSearchParams(window.location.search));
      const anchor = returning.item && returning.anchor !== null ? returning.anchor : (latestPage.current.page - 1) * latestPage.current.capacity;
      latestPage.current = { page: Math.floor(anchor / capacity) + 1, capacity };
      setPage(latestPage.current.page); setPageCapacity(capacity);
    };
    measure();
    const observer = new ResizeObserver(measure); observer.observe(grid);
    return () => observer.disconnect();
  }, [assetView, cardSize]);
  useEffect(() => {
    if (!user?.id) return;
    let anchor = 0;
    try { const saved = JSON.parse(localStorage.getItem(`sd2:asset-page:v1:${pageScope}`) || 'null'); if (saved?.version === 1 && Number.isSafeInteger(saved.anchor) && saved.anchor >= 0 && saved.anchor < 1_000_000) anchor = saved.anchor; } catch {}
    const target = readListReturn(new URLSearchParams(window.location.search));
    setPage(target.item && target.anchor !== null ? Math.floor(target.anchor / latestPage.current.capacity) + 1 : (target.item && target.page) || Math.floor(anchor / latestPage.current.capacity) + 1);
    setRestoredPageScope(pageScope);
  }, [user?.id, pageScope]);
  const [items, setItems] = useState<AssetLibraryItem[]>([]);
  useEffect(() => {
    if (!user?.id) return;
    const refresh = () => { void invalidateAssetCache().then(() => setReloadToken(value => value + 1)); };
    const storage = (event: StorageEvent) => { if (event.key === 'sd2-pricing-revision') refresh(); };
    window.addEventListener('pricing-reference-updated', refresh); window.addEventListener('storage', storage);
    return () => { window.removeEventListener('pricing-reference-updated', refresh); window.removeEventListener('storage', storage); };
  }, [user?.id]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const returnUnavailable = useReturnAnchor(user?.id, !loading && pagination?.page === page && verifiedItemsScope.current === pageScope);
  const [syncingAssets, setSyncingAssets] = useState(false);
  useImageBillingRefresh(items.map(item => ({ id: item.id, billing: item.imageBilling })),
    () => { if (!syncingAssets) setReloadToken(value => value + 1); }, !!user);
  const [showingCachedAssets, setShowingCachedAssets] = useState(false);
  const [message, setMessage] = useState('');
  const [delivery, setDelivery] = useState<{ owner: string; message: string; href: string; label: string } | null>(null);
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<AssetLibraryItemId[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [anchorId, setAnchorId] = useState<AssetLibraryItemId | null>(null);
  const [activeItem, setActiveItem] = useState<AssetLibraryItem | null>(null);
  const [reuseEntryError, setReuseEntryError] = useState('');
  const [mediaPreviewOpen, setMediaPreviewOpen] = useState(false);
  const [restoredPreview, setRestoredPreview] = useState<ContentSummary | null>(null);
  const [previewNextPage, setPreviewNextPage] = useState<number | null>(null);
  const previousPreviewOwnerId = useRef<string | null>(user?.id || null);
  const previewAccountChanged = previousPreviewOwnerId.current !== (user?.id || null);
  const playbackRef = useRef<AssetPlaybackCoordinator | null>(null);
  if (!playbackRef.current) playbackRef.current = new AssetPlaybackCoordinator();
  const playback = playbackRef.current;
  useEffect(() => {
    playback.stopHover('filter');
  }, [playback, assetView, type, status, sort, groupBy, projectId, ownerUserId, keyword, selectionMode]);
  useEffect(() => {
    playback.stopHover('page');
  }, [playback, page]);
  useEffect(() => () => playback.stopAll('unmount'), [playback]);
  const [previewNavigationMessage, setPreviewNavigationMessage] = useState('');
  const [previewNavigationRetryable, setPreviewNavigationRetryable] = useState(false);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [movePanelOpen, setMovePanelOpen] = useState(false);
  const [bulkTarget, setBulkTarget] = useState<AssetBulkTarget>(() => readSavedAssetBulkTarget());
  const [moveProjectId, setMoveProjectId] = useState('');
  const [moveVideoCardId, setMoveVideoCardId] = useState('');
  const [videoCards, setVideoCards] = useState<VideoCardItem[]>([]);
  const [referenceAlbums, setReferenceAlbums] = useState<ReferenceAlbumItem[]>([]);
  const [targetAlbumId, setTargetAlbumId] = useState(() => readSavedTargetAlbumId());
  const [moving, setMoving] = useState(false);
  const [bulkDownloading, setBulkDownloading] = useState(false);
  const [bulkDownloadStage, setBulkDownloadStage] = useState('');
  const downloadOwner = useRef(user?.id); downloadOwner.current = user?.id;
  const nativeVideoDownloads = useRef(new Set<() => void>());
  useEffect(() => {
    downloadOwner.current = user?.id;
    const downloads = nativeVideoDownloads.current;
    return () => { for (const cancel of Array.from(downloads)) cancel(); downloads.clear(); downloadOwner.current = undefined; };
  }, [user?.id]);
  const [enhanceMenuItemId, setEnhanceMenuItemId] = useState<AssetLibraryItemId | null>(null);
  const [preparingDownloadTaskId, setPreparingDownloadTaskId] = useState<string | null>(null);
  const [assetUploadFile, setAssetUploadFile] = useState<File | null>(null);
  const [assetUploading, setAssetUploading] = useState(false);
  const [assetUploadProgress, setAssetUploadProgress] = useState<AssetLibraryUploadProgress | null>(null);
  const [assetUploadReceipt, setAssetUploadReceipt] = useState<{ ownerId: string; assets: UploadedAssetPayload[] } | null>(null);
  const assetPageOwner = useRef(user?.id); assetPageOwner.current = user?.id;
  useEffect(() => {
    setAssetUploadReceipt(null); setAssetUploadFile(null); setAssetUploadProgress(null); setAssetUploading(false);
  }, [user?.id]);

  const cardRefs = useRef(new Map<AssetLibraryItemId, HTMLDivElement>());
  const previewReturnCard = useRef<AssetLibraryItemId | null>(null);
  const detailDrawerRef = useRef<HTMLElement>(null);
  const movePanelRef = useRef<HTMLElement>(null);
  const moveAlbumTriggerRef = useRef<HTMLButtonElement>(null);
  const moveProjectTriggerRef = useRef<HTMLButtonElement>(null);
  const cardRectSnapshot = useRef<AssetCardRectSnapshot[]>([]);
  const marqueeStateRef = useRef<MarqueeState | null>(null);
  const marqueePointRef = useRef<{ x: number; y: number } | null>(null);
  const marqueeFrameRef = useRef<number | null>(null);
  const touchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const assetUploadInputRef = useRef<HTMLInputElement | null>(null);
  const previewRestoreGeneration = useRef(0);
  const selectionRestoreOwner = useRef<string | null>(null);
  const previewNavigationGeneration = useRef(0);
  const previewPages = useRef(new Map<number, AssetPreviewPage>());
  const previewSequence = useRef<AssetLibraryItem[]>([]);
  const previewNextPageRef = useRef<number | null>(null);

  const isAdmin = user?.role === 'admin';
  const isEnhanceView = assetView === 'enhance';
  const isReactionView = assetView === 'favorites' || assetView === 'likes';
  const scope: AssetScope = isEnhanceView || isReactionView ? 'history' : assetView as AssetScope;
  const requestType: AssetType = isEnhanceView ? 'video' : type;
  const enhanceFilter = isEnhanceView ? 'all' : 'none';
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const previewSet = useMemo(() => new Set(marquee?.previewIds || []), [marquee?.previewIds]);
  const selectedItems = useMemo(
    () => items.filter((item) => selectedSet.has(item.id)),
    [items, selectedSet],
  );
  const shareableSelection = selectedItems.filter(item => user && item.owner?.id === user.id && item.kind !== 'audio'
    && item.source !== 'reference_image' && (item.source === 'video_task' ? item.status === 'succeeded' : item.status === 'active'));
  const shareItem = selectedIds.length === 1 ? shareableSelection[0] : null;
  const downloadableTaskIds = selectedItems
    .filter((item) => item.source === 'video_task' && item.taskId && item.downloadable)
    .map((item) => item.taskId as string);
  const movableItemIds = selectedItems.filter((item) => item.movable).map((item) => item.id);
  const reusableImageItems = selectedItems.filter(isReusableImageItem);
  const reusableAssetIds = reusableImageItems
    .filter((item) => item.source === 'asset' && item.assetId)
    .map((item) => item.assetId as string);
  const reusableReferenceImageIds = reusableImageItems
    .filter((item) => item.source === 'reference_image' && item.referenceImageId)
    .map((item) => item.referenceImageId as string);
  const manageableProjects = projects.filter((project) => project.can_manage_project);
  const activePreviewSrc = activeItem?.source === 'video_task' && activeItem.taskId && activeItem.previewAvailable
    ? `/api/video/play/${encodeURIComponent(activeItem.taskId)}`
    : activeItem?.source === 'reference_image' && activeItem.referenceImageId
      ? `/api/reference-images/${encodeURIComponent(activeItem.referenceImageId)}/content?variant=preview`
      : activeItem?.source === 'asset' && activeItem.assetId && activeItem.previewUrl
        ? `/api/content-reactions/media?key=${encodeURIComponent(`asset:${activeItem.assetId}`)}&variant=preview`
        : activeItem?.previewUrl;
  const activeContentKey = activeItem ? assetContentKey(activeItem.id) : null;
  const activeDetailMediaSrc = activePreviewSrc || activeItem?.thumbnailUrl || null;
  const activePreviewAspectRatio = activeItem?.kind === 'audio'
    ? '16 / 6'
    : activeItem ? assetMediaAspectRatio(activeItem) || '16 / 10' : '16 / 10';
  const activeItemCostBreakdown = activeItem ? formatAssetCostBreakdown(activeItem) : null;

  const groupedItems = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; owner: AssetLibraryItem['owner']; items: AssetLibraryItem[] }>();
    items.forEach((item) => {
      const key = itemGroupKey(item, groupBy);
      const label = itemGroupLabel(item, groupBy);
      const current = groups.get(key);
      if (current) current.items.push(item);
      else groups.set(key, { key, label, owner: groupBy === 'user' ? item.owner : null, items: [item] });
    });
    return Array.from(groups.values());
  }, [items, groupBy]);
  const displayItems = useMemo(() => groupedItems.flatMap((group) => group.items), [groupedItems]);
  const workspaceReusableItems = displayItems.filter(item => selectedSet.has(item.id)).filter(isWorkspaceReusableItem);

  const activateAssetPreviewItem = useCallback((item: AssetLibraryItem) => {
    previewRestoreGeneration.current += 1;
    previewNavigationGeneration.current += 1;
    selectionRestoreOwner.current = user?.id || null;
    setPreviewNavigationMessage('');
    setPreviewNavigationRetryable(false);
    setRestoredPreview(null);
    setReuseEntryError('');
    setActiveItem(item);
    if (user?.id) {
      try { localStorage.setItem(assetPreviewStorageKey(user.id), item.id); } catch {}
    }
  }, [user?.id]);

  const beginHoverPlayback = useCallback((key: string, src: string, media: HTMLVideoElement, release: (reason: AssetPlaybackBoundary) => void) => (
    playback.claimHover(key, src, media, release)
  ), [playback]);
  const isHoverPlaybackCurrent = useCallback((lease: AssetPlaybackLease, key: string, src: string, media: HTMLVideoElement) => (
    playback.isHoverCurrent(lease, key, src, media)
  ), [playback]);
  const endHoverPlayback = useCallback((lease: AssetPlaybackLease, key: string, src: string, media: HTMLVideoElement, reason: AssetPlaybackBoundary) => {
    playback.releaseHover(lease, key, src, media, reason);
  }, [playback]);
  const claimDetailPlayback = useCallback((key: string, src: string, media: HTMLMediaElement) => (
    playback.claimDetail(key, src, media)
  ), [playback]);
  const releaseDetailPlayback = useCallback((lease: AssetPlaybackLease, key: string, src: string, media: HTMLMediaElement) => {
    playback.releaseDetail(lease, key, src, media);
  }, [playback]);
  const openMediaPreview = useCallback(() => {
    playback.setModalBlocked(true);
    setMediaPreviewOpen(true);
  }, [playback]);
  useEffect(() => {
    playback.setModalBlocked(mediaPreviewOpen || Boolean(restoredPreview));
  }, [playback, mediaPreviewOpen, restoredPreview]);
  useEffect(() => () => {
    previewRestoreGeneration.current += 1;
    previewNavigationGeneration.current += 1;
  }, []);

  const clearPreviewSequence = useCallback(() => {
    previewNavigationGeneration.current += 1;
    previewPages.current.clear();
    previewSequence.current = [];
    previewNextPageRef.current = null;
    setPreviewNextPage(null);
    setPreviewNavigationMessage('');
    setPreviewNavigationRetryable(false);
  }, []);

  const selectAssetItem = useCallback((item: AssetLibraryItem) => {
    previewReturnCard.current = item.id;
    playback.stopAll('selection');
    playback.setModalBlocked(false);
    clearPreviewSequence();
    previewPages.current.set(page, {
      items: displayItems,
      nextPage: pagination?.has_more ? page + 1 : null,
    });
    previewSequence.current = displayItems.filter(isAssetPreviewItem);
    previewNextPageRef.current = pagination?.has_more ? page + 1 : null;
    setPreviewNextPage(previewNextPageRef.current);
    setMediaPreviewOpen(false);
    activateAssetPreviewItem(item);
  }, [activateAssetPreviewItem, clearPreviewSequence, displayItems, page, pagination, playback]);

  const closeAssetPreview = useCallback(() => {
    playback.stopAll('drawer-close');
    playback.setModalBlocked(false);
    const generation = ++previewRestoreGeneration.current;
    const returnId = previewReturnCard.current;
    previewReturnCard.current = null;
    if (returnId) requestAnimationFrame(() => {
      if (generation !== previewRestoreGeneration.current || document.activeElement !== document.body) return;
      cardRefs.current.get(returnId)?.focus({ preventScroll: true });
    });
    selectionRestoreOwner.current = user?.id || null;
    clearPreviewSequence();
    setActiveItem(null);
    setMediaPreviewOpen(false);
    setRestoredPreview(null);
    if (user?.id) {
      try { localStorage.removeItem(assetPreviewStorageKey(user.id)); } catch {}
    }
  }, [clearPreviewSequence, playback, user?.id]);

  useDialogDismiss({
    open: Boolean(activeItem && !mediaPreviewOpen),
    dialogRef: detailDrawerRef,
    onDismiss: closeAssetPreview,
    modal: false,
  });
  useDialogDismiss({
    open: movePanelOpen && selectedIds.length > 0,
    dialogRef: movePanelRef,
    branchRefs: [moveAlbumTriggerRef, moveProjectTriggerRef],
    onDismiss: () => setMovePanelOpen(false),
    modal: false,
  });

  const clearSelection = () => {
    setSelectedIds([]);
    setAnchorId(null);
    setMovePanelOpen(false);
  };

  const toggleSelectionMode = () => {
    if (selectionMode) {
      clearSelection();
      setMarquee(null);
      setSelectionMode(false);
      return;
    }
    setSelectionMode(true);
  };

  const resetForFilterChange = () => {
    playback.stopAll('filter');
    setPage(1);
    closeAssetPreview();
    clearSelection();
  };

  const invalidateAssetCache = useCallback(async () => {
    if (!user) return;
    try {
      await deleteAssetLibraryCacheForUser(user.id);
    } catch {
      // IndexedDB 失效失败不阻断真实网络刷新。
    }
  }, [user]);

  useEffect(() => {
    const requestedType = new URLSearchParams(window.location.search).get('type');
    if (isAssetType(requestedType)) setType(requestedType);
    else if (new URLSearchParams(window.location.search).get('source') === 'multiview-output') setType('image');
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (previousPreviewOwnerId.current === (user?.id || null)) return;
    previousPreviewOwnerId.current = user?.id || null;
    playback.stopAll('account');
    playback.setModalBlocked(false);
    previewRestoreGeneration.current += 1;
    selectionRestoreOwner.current = null;
    clearPreviewSequence();
    setActiveItem(null);
    setMediaPreviewOpen(false);
    setRestoredPreview(null);
  }, [clearPreviewSequence, playback, user?.id]);

  useEffect(() => {
    if (!hasLoadedUser || loadingUser || user || userLoadError) return;
    window.location.href = '/login';
  }, [hasLoadedUser, loadingUser, user, userLoadError]);

  useEffect(() => {
    if (!userLoadError || user) return;
    setLoading(false);
    setSyncingAssets(false);
    setError(userLoadError);
  }, [user, userLoadError]);



  useEffect(() => {
    if (!user) return;
    if (scope !== 'project' && !(movePanelOpen && bulkTarget === 'video_project')) return;
    let cancelled = false;
    const projectUrl = user.role === 'admin'
      ? '/api/projects?include_archived=true&include_all=true&lite=true'
      : '/api/projects?include_archived=true&lite=true';
    fetch(projectUrl, { cache: 'no-store' })
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled) setProjects(data.projects || []);
      })
      .catch(() => {
        if (!cancelled) setProjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, scope, movePanelOpen, bulkTarget, projectCatalogRevision]);

  useEffect(() => {
    if (!user || user.role !== 'admin' || scope !== 'user') return;
    let cancelled = false;
    fetch('/api/admin/users?lite=true', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!cancelled && data) setUsers(data.users || []);
      })
      .catch(() => {
        if (!cancelled) setUsers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, scope]);

  useEffect(() => {
    if (!user || !movePanelOpen || bulkTarget !== 'album') return;
    let cancelled = false;
    fetch('/api/reference-albums?scope=all', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (cancelled) return;
        const editableAlbums = ((data?.albums || []) as ReferenceAlbumItem[])
          .filter((album) => album.permissions?.edit && album.status !== 'deleted');
        setReferenceAlbums(editableAlbums);
        setTargetAlbumId((current) => (
          current && editableAlbums.some((album) => album.id === current)
            ? current
            : editableAlbums[0]?.id || ''
        ));
      })
      .catch(() => {
        if (!cancelled) setReferenceAlbums([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user, movePanelOpen, bulkTarget]);

  useEffect(() => {
    if (!user || isReactionView || restoredPageScope !== pageScope || restoredFiltersOwner !== user.id) return;
    let cancelled = false;
    const abort = new AbortController();
    const normalizedKeyword = keyword.trim();
    const cacheKey = createAssetLibraryCacheKey({
      view: assetView,
      userId: user.id,
      role: user.role,
      scope,
      type: requestType,
      enhance: enhanceFilter,
      includeUploads: showUploadedAssets,
      includeGenerated: true,
      status,
      sort,
      groupBy,
      projectId,
      ownerUserId,
      keyword: normalizedKeyword,
      page,
      limit: pageCapacity,
    });
    setError('');
    setShowingCachedAssets(false);
    setSyncingAssets(true);
    setLoading(true);
    const params = new URLSearchParams({
      protocol: 'catalog-paged-v2',
      scope,
      type: requestType,
      status,
      sort,
      group_by: groupBy,
      page: String(page),
      limit: String(pageCapacity),
    });
    params.set('include_uploads', showUploadedAssets ? 'true' : 'false');
    params.set('include_generated', 'true');
    params.set('collapse_multiview', '1');
    if (!isEnhanceView && sourceFilter === 'multiview-output') params.set('source', sourceFilter);
    if (directorySnapshot.current.scope !== pageScope || directorySnapshot.current.reload !== reloadToken) {
      directorySnapshot.current = { scope: pageScope, reload: reloadToken, version: '' };
    }
    if (directorySnapshot.current.version) params.set('directory_version', directorySnapshot.current.version);
    if (enhanceFilter !== 'none') params.set('enhance', enhanceFilter);
    if (scope === 'project' && projectId) params.set('project_id', projectId);
    if (scope === 'user' && ownerUserId) params.set('owner_user_id', ownerUserId);
    if (normalizedKeyword) params.set('keyword', normalizedKeyword);

    void (async () => {
      let showedCache = false;
      let cached: { items: AssetLibraryItem[]; pagination: Pagination | null } | null = null;
      try {
        cached = isEnhanceView || sourceFilter === 'all' ? await readAssetLibraryCache<AssetLibraryItem, Pagination>(cacheKey) : null;
      } catch {
        cached = null;
      }
      if (cancelled) return;
      if (cached) {
        showedCache = true;
        const cachedItems = cached.items || [];
        setItems(cachedItems);
        setPagination(cached.pagination || null);
        setSelectedIds((current) => current.filter((id) => cachedItems.some((item) => item.id === id)));
        setShowingCachedAssets(true);
        setLoading(false);
      }

      try {
        const response = await fetchReadWithRetry(`/api/assets/library?${params.toString()}`, { signal: abort.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || data.message || '资产加载失败');
        if (!cancelled) {
          verifiedItemsScope.current = pageScope;
          if (typeof data.directoryVersion === 'string' && /^[a-f0-9]{64}$/.test(data.directoryVersion)) directorySnapshot.current.version = data.directoryVersion;
          const nextItems = (data.items || []) as AssetLibraryItem[];
          const nextPagination = (data.pagination || null) as Pagination | null;
          setItems(nextItems);
          setPagination(nextPagination);
          if (nextPagination) {
            setPage(nextPagination.page);
            try { localStorage.setItem(`sd2:asset-page:v1:${pageScope}`, JSON.stringify({ version: 1, anchor: (nextPagination.page - 1) * pageCapacity })); } catch {}
          }
          if (data.directoryChanged) setError('部分素材刚刚变化，请刷新后查看最新完整页');
          setSelectedIds((current) => current.filter((id) => nextItems.some((item) => item.id === id)));
          setShowingCachedAssets(false);
          if (isEnhanceView || sourceFilter === 'all') void writeAssetLibraryCache<AssetLibraryItem, Pagination>({
            key: cacheKey,
            userId: user.id,
            payload: {
              items: nextItems.map(toCacheSafeAssetItem),
              pagination: nextPagination,
            },
          });
        }
      } catch (err) {
        if (!cancelled) {
          if (showedCache) {
            setError(`${err instanceof Error ? err.message : '最新资产同步失败'}；当前显示上次加载内容，可刷新后重试。`);
          } else if (verifiedItemsScope.current === pageScope) {
            setShowingCachedAssets(true);
            setError(`${err instanceof Error ? err.message : '资产加载失败'}；已保留当前内容，可刷新后重试。`);
          } else {
            setItems([]);
            setPagination(null);
            setError(err instanceof Error ? err.message : '资产加载失败');
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setSyncingAssets(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      abort.abort();
    };
  }, [user, assetView, isReactionView, isEnhanceView, scope, requestType, enhanceFilter, showUploadedAssets, sourceFilter, status, sort, groupBy, projectId, ownerUserId, keyword, page, pageCapacity, pageScope, restoredPageScope, restoredFiltersOwner, reloadToken]);

  const hasPendingVideoDelivery = items.some(item => shouldShowDeliveryStage(item) && item.deliveryStage?.key === 'preparing');
  useEffect(() => {
    if (!user?.id || isReactionView || !hasPendingVideoDelivery || syncingAssets || selectionMode) return;
    const refresh = () => { if (!document.hidden) setReloadToken(value => value + 1); };
    const timer = setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [user?.id, isReactionView, hasPendingVideoDelivery, syncingAssets, selectionMode, pageScope]);

  useEffect(() => {
    setActiveItem(current => {
      if (!current || current.source !== 'video_task') return current;
      const latest = items.find(item => item.id === current.id);
      if (!latest) return current;
      return { ...current, downloadUrl: latest.downloadUrl, downloadable: latest.downloadable,
        stableDownloadReady: latest.stableDownloadReady, localDownloadReady: latest.localDownloadReady, deliveryStage: latest.deliveryStage,
        deliveryCompletedAt: latest.deliveryCompletedAt };
    });
  }, [items]);

  useEffect(() => {
    if (!user?.id || hasExplicitContent || isReactionView || loading || showingCachedAssets || activeItem
      || selectionRestoreOwner.current === user.id) return;
    const key = assetPreviewStorageKey(user.id);
    let savedId: string | null = null;
    try { savedId = localStorage.getItem(key); } catch {}
    selectionRestoreOwner.current = user.id;
    if (!savedId || savedId.length > 512) return;
    // Old preview IDs are selection hints only. Never fetch/open a temporary media layer on return.
    const selected = items.find(item => item.id === savedId);
    if (selected) { setActiveItem(selected); setMediaPreviewOpen(false); }
  }, [activeItem, hasExplicitContent, isReactionView, user?.id, items, loading, showingCachedAssets]);

  useEffect(() => {
    marqueeStateRef.current = marquee;
  }, [marquee]);

  useEffect(() => () => {
    if (marqueeFrameRef.current !== null) {
      window.cancelAnimationFrame(marqueeFrameRef.current);
    }
  }, []);

  useEffect(() => {
    if (!moveProjectId) {
      setVideoCards([]);
      setMoveVideoCardId('');
      return;
    }
    let cancelled = false;
    fetch(`/api/projects/${moveProjectId}/video-cards`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!cancelled) {
          const cards = (data?.video_cards || []).filter((card: VideoCardItem) => card.status !== 'sealed' && card.status !== 'archived');
          setVideoCards(cards);
          setMoveVideoCardId(cards[0]?.id || '');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVideoCards([]);
          setMoveVideoCardId('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [moveProjectId]);

  const setCardRef = (id: AssetLibraryItemId) => (node: HTMLDivElement | null) => {
    if (node) cardRefs.current.set(id, node);
    else cardRefs.current.delete(id);
  };

  const setSelection = (ids: AssetLibraryItemId[], nextAnchor?: AssetLibraryItemId | null) => {
    setSelectedIds(Array.from(new Set(ids)));
    if (nextAnchor !== undefined) setAnchorId(nextAnchor);
  };

  const toggleItem = (id: AssetLibraryItemId) => {
    setSelectedIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
    setAnchorId(id);
  };

  const selectRange = (id: AssetLibraryItemId) => {
    const flatIds = items.filter(item => !item.multiviewGroup).map((item) => item.id);
    const currentIndex = flatIds.indexOf(id);
    const anchorIndex = anchorId ? flatIds.indexOf(anchorId) : -1;
    if (currentIndex < 0 || anchorIndex < 0) {
      setSelection([id], id);
      return;
    }
    const start = Math.min(anchorIndex, currentIndex);
    const end = Math.max(anchorIndex, currentIndex);
    setSelection(Array.from(new Set([...selectedIds, ...flatIds.slice(start, end + 1)])), anchorId);
  };

  const handleCardClick = (event: React.MouseEvent, item: AssetLibraryItem) => {
    if (getAssetCardClickAction({
      selectionMode,
      shiftKey: event.shiftKey,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
    }) === 'select') {
      if (!selectionMode) setSelectionMode(true);
      if (event.shiftKey) {
        selectRange(item.id);
      } else {
        toggleItem(item.id);
      }
      return;
    }
    selectAssetItem(item);
  };

  const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, item: AssetLibraryItem) => {
    if (event.target !== event.currentTarget) return;
    if (selectionMode && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      toggleItem(item.id);
      return;
    }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectAssetItem(item);
  };

  const handleSelectView = (nextView: AssetView) => {
    if (!assetViewTabs.some(tab => tab.id === nextView && (!tab.adminOnly || isAdmin))) return;
    if (nextView !== assetView) { setError(''); setMessage(''); setDelivery(null); }
    setAssetView(nextView);
    rememberReactionView(nextView);
    const location = new URL(window.location.href);
    location.searchParams.set('view', nextView);
    window.history.replaceState(window.history.state, '', location);
    if (nextView !== 'project') setProjectId('');
    if (nextView !== 'user') setOwnerUserId('');
    if (nextView === 'enhance') {
      setType('video');
      setStatus('succeeded');
      setGroupBy('date');
    }
    setEnhanceMenuItemId(null);
    resetForFilterChange();
  };

  const hasBrowseFilters = Boolean(keyword || projectId || ownerUserId || status !== 'all' || (!isEnhanceView && (type !== 'all' || sourceFilter !== 'all')));
  const clearBrowseFilters = () => {
    setKeyword(''); setKeywordDraft(''); setStatus('all');
    setProjectId(''); setOwnerUserId(''); setSourceFilter('all');
    if (!isEnhanceView) setType('all');
    resetForFilterChange();
  };

  const currentAssetReturnTo = (item = activeItem) => {
    if (typeof window === 'undefined') return '/assets?type=video';
    const source = taskReuseReturnTo(`${window.location.pathname}${window.location.search || ''}`) || '/assets';
    const position = items.findIndex(candidate => candidate.id === item?.id);
    const sourcePage = pagination?.page || page;
    return listReturnHref(source, item?.id, sourcePage, position >= 0 ? (sourcePage - 1) * pageCapacity + position : undefined);
  };

  const activeReuseHref = activeItem?.taskId && !isExternalUser(user) ? taskReuseHref({
    id: activeItem.taskId, provider: activeItem.provider, generationMode: activeItem.generationMode,
    projectId: activeItem.project?.id, videoCardId: activeItem.videoCardId,
  }, currentAssetReturnTo()) : null;

  const independentTaskHref = (item: AssetLibraryItem) => item.kind === 'video' && item.source === 'video_task' && item.taskId
    && !isExternalUser(user)
    ? pendingVideoNewTaskHref({ status: item.status, provider: item.provider, ownerId: item.owner?.id, retention_status: item.retentionStatus,
      projectId: item.project?.status === 'archived' ? null : item.project?.id }, user?.id)
    : null;
  const activeIndependentTaskHref = activeItem ? independentTaskHref(activeItem) : null;

  const beginTouchSelect = (item: AssetLibraryItem) => {
    if (!selectionMode) return;
    if (selectedIds.length > 0) return;
    if (touchTimer.current) clearTimeout(touchTimer.current);
    touchTimer.current = setTimeout(() => {
      setSelection([item.id], item.id);
    }, 420);
  };

  const clearTouchTimer = () => {
    if (touchTimer.current) {
      clearTimeout(touchTimer.current);
      touchTimer.current = null;
    }
  };

  const snapshotCardRects = () => {
    cardRectSnapshot.current = items
      .map((item) => {
        const node = cardRefs.current.get(item.id);
        return node ? { id: item.id, rect: node.getBoundingClientRect() } : null;
      })
      .filter((item): item is AssetCardRectSnapshot => Boolean(item));
  };

  const detectMarqueeIds = (startX: number, startY: number, currentX: number, currentY: number) => {
    const selectionRect = new DOMRect(
      Math.min(startX, currentX),
      Math.min(startY, currentY),
      Math.abs(currentX - startX),
      Math.abs(currentY - startY),
    );
    if (selectionRect.width < 4 && selectionRect.height < 4) return [];
    return cardRectSnapshot.current
      .filter((item) => intersects(selectionRect, item.rect))
      .map((item) => item.id);
  };

  const handleGridPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!selectionMode) return;
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-asset-card],button,a,input,select,textarea')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    snapshotCardRects();
    setMarquee({
      active: true,
      append: event.metaKey || event.ctrlKey,
      startX: event.clientX,
      startY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
      previewIds: [],
    });
  };

  const handleGridPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!marquee?.active) return;
    marqueePointRef.current = { x: event.clientX, y: event.clientY };
    if (marqueeFrameRef.current !== null) return;
    marqueeFrameRef.current = window.requestAnimationFrame(() => {
      marqueeFrameRef.current = null;
      const currentMarquee = marqueeStateRef.current;
      const point = marqueePointRef.current;
      if (!currentMarquee?.active || !point) return;
      const previewIds = detectMarqueeIds(
        currentMarquee.startX,
        currentMarquee.startY,
        point.x,
        point.y,
      );
      setMarquee((current) => {
        if (!current?.active) return current;
        if (
          current.currentX === point.x
          && current.currentY === point.y
          && sameAssetIdList(current.previewIds, previewIds)
        ) {
          return current;
        }
        return {
          ...current,
          currentX: point.x,
          currentY: point.y,
          previewIds,
        };
      });
    });
  };

  const handleGridPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!marquee?.active) return;
    if (marqueeFrameRef.current !== null) {
      window.cancelAnimationFrame(marqueeFrameRef.current);
      marqueeFrameRef.current = null;
    }
    const previewIds = detectMarqueeIds(marquee.startX, marquee.startY, event.clientX, event.clientY);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (previewIds.length > 0) {
      setSelection(marquee.append ? [...selectedIds, ...previewIds] : previewIds, previewIds[previewIds.length - 1]);
    } else if (!marquee.append && Math.abs(marquee.currentX - marquee.startX) + Math.abs(marquee.currentY - marquee.startY) > 8) {
      clearSelection();
    }
    setMarquee(null);
    cardRectSnapshot.current = [];
    marqueePointRef.current = null;
  };

  const downloadTaskIds = async (taskIds: string[]) => {
    if (taskIds.length === 0) {
      setError('当前选择里没有可下载的视频');
      return;
    }
    if (taskIds.length > BULK_VIDEO_DOWNLOAD_CLIENT_LIMIT) {
      setError(`第一版最多一次打包 ${BULK_VIDEO_DOWNLOAD_CLIENT_LIMIT} 个视频`);
      return;
    }
    setBulkDownloading(true);
    setError('');
    setMessage('');
    try {
      const expected = user?.id;
      let cancel: (() => void) | undefined;
      cancel = handBulkVideoZipToBrowser({ taskIds }, message => { if (downloadOwner.current === expected) setError(message); }, () => { if (cancel) nativeVideoDownloads.current.delete(cancel); });
      nativeVideoDownloads.current.add(cancel);
      setMessage('已交给浏览器下载视频包；是否完成请查看浏览器下载列表，部分失败详情仍在包内清单中。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量下载失败');
    } finally {
      setBulkDownloading(false);
      setBulkDownloadStage('');
    }
  };

  const prepareStableDownload = async (taskId: string) => {
    setPreparingDownloadTaskId(taskId);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/video/download/${encodeURIComponent(taskId)}?delivery=stable`, {
        method: 'POST',
        cache: 'no-store',
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 202) {
        setMessage(data.message || '视频已生成，正在准备稳定下载文件。');
        void reloadItems();
        return;
      }
      if (!response.ok || data.success === false) {
        throw new Error(data.message || data.error || '稳定下载准备失败');
      }
      if (data.public_video_url || data.stable_download_ready) {
        setMessage('稳定下载已就绪，可以下载视频。');
        void reloadItems();
        return;
      }
      setMessage(data.message || '下载准备请求已提交。');
      void reloadItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : '稳定下载准备失败');
    } finally {
      setPreparingDownloadTaskId(null);
    }
  };

  const handleDownload = async () => {
    await downloadTaskIds(downloadableTaskIds);
  };

  const downloadSingleVideo = (item: AssetLibraryItem, fromSite = false) => {
    if (!item.taskId) {
      setError('当前资产缺少可下载的视频任务');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = `/api/video/download/${encodeURIComponent(item.taskId)}${fromSite ? "?source=local" : ""}`;
    anchor.download = `seedance-${item.taskId}.mp4`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setMessage('已开始下载视频。');
  };

  const rememberBulkTarget = (target: AssetBulkTarget) => {
    setBulkTarget(target);
    try {
      window.localStorage.setItem(ASSET_BULK_TARGET_STORAGE_KEY, target);
    } catch {
      // 偏好保存失败不影响当次操作。
    }
  };

  const updateTargetAlbum = (albumId: string) => {
    setTargetAlbumId(albumId);
    try {
      window.localStorage.setItem(ASSET_BULK_ALBUM_STORAGE_KEY, albumId);
    } catch {
      // 偏好保存失败不影响当次操作。
    }
  };

  const handleAddImagesToWorkspace = async () => {
    if (workspaceReusableItems.length === 0) {
      setError('当前选择里没有可加入工作区的参考素材');
      return;
    }
    const session = uploadSession();
    if (!user?.id || session.ownerId !== user.id) { setError('当前账号尚未确认，请重新登录后再加入素材'); return; }
    const current = () => { const now = uploadSession(); return now.ownerId === session.ownerId && now.epoch === session.epoch; };
    setMoving(true);
    setError('');
    setMessage('');
    try {
      let count: number | null = null;
      await postWorkspaceAssociation(getOrCreateWorkspaceTabId(), {
        selection: workspaceReusableItems.map(item => item.source === 'reference_image'
          ? { referenceImageId: item.referenceImageId! } : { assetId: item.assetId! }),
      }, data => { count = Array.isArray(data.workspaceAssetIds) ? data.workspaceAssetIds.length : null; });
      if (!current()) return;
      const receipt = count === null ? '工作区已接收本次操作，可打开核对参考素材。'
        : count > 0 ? `已确认 ${count} 项参考素材在工作区` : '本次没有确认新的参考素材';
      setMessage(receipt);
      setDelivery({ owner: user.id, message: receipt, href: '/generate', label: '打开生成工作区' });
      clearSelection();
    } catch (err) {
      if (current()) setError(`${err instanceof Error ? err.message : '加入工作区结果未确认'}；选择已保留，可重试原操作，无需重新上传。`);
    } finally {
      setMoving(false);
    }
  };

  const handleAddImagesToAlbum = async () => {
    if (reusableImageItems.length === 0) {
      setError('当前选择里没有可加入图集的图片或参考素材');
      return;
    }
    if (!targetAlbumId) {
      setError('请选择目标图集');
      return;
    }
    setMoving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(`/api/reference-albums/${targetAlbumId}/images`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetIds: reusableAssetIds,
          referenceImageIds: reusableReferenceImageIds,
          source_type: 'copied',
          metadata_json: { source: 'asset_library_bulk_add' },
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.message || '加入图集失败');
      const count = Array.isArray(data.images) ? data.images.length : null;
      const receipt = count === null ? '图集已接收本次操作，可打开核对图片。'
        : count > 0 ? `已加入图集 ${count} 张图片` : '本次没有新增图集图片';
      setMessage(receipt);
      if (user?.id) setDelivery({ owner: user.id, message: receipt, href: `/collections/${encodeURIComponent(targetAlbumId)}`, label: '打开图集' });
      clearSelection();
      await invalidateAssetCache();
      setReloadToken((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加入图集失败');
    } finally {
      setMoving(false);
    }
  };

  const handleBulkMove = async () => {
    if (movableItemIds.length === 0) {
      setError('当前选择里没有可移动的视频任务');
      return;
    }
    if (!moveProjectId || !moveVideoCardId) {
      setError('请选择目标项目和视频卡');
      return;
    }
    setMoving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/assets/library/bulk-move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_ids: movableItemIds,
          target_project_id: moveProjectId,
          target_video_card_id: moveVideoCardId,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || data.message || '批量移动失败');
      setMessage(`批量移动完成：移动 ${data.moved || 0} 个，跳过 ${data.unchanged || 0} 个，失败 ${data.failed || 0} 个`);
      clearSelection();
      setPage(1);
      await invalidateAssetCache();
      setReloadToken((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量移动失败');
    } finally {
      setMoving(false);
    }
  };

  const reloadItems = async () => {
    await invalidateAssetCache();
    setReloadToken((value) => value + 1);
  };

  const updateCardSize = (value: AssetCardSize) => {
    setCardSize(value);
    try {
      window.localStorage.setItem(ASSET_CARD_SIZE_STORAGE_KEY, value);
    } catch {
      // localStorage 可能被浏览器隐私设置禁用，不影响本次页面内切换。
    }
  };

  const updateShowUploadedAssets = (value: boolean) => {
    setShowUploadedAssets(value);
    try {
      window.localStorage.setItem(ASSET_SHOW_UPLOADS_STORAGE_KEY, value ? 'true' : 'false');
    } catch {
      // 偏好保存失败不影响当次开关状态。
    }
    resetForFilterChange();
  };

  const handleAssetUploadFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    setAssetUploadFile(file);
    setAssetUploadProgress(null);
    setError('');
    setMessage('');
  };

  const handleAssetUpload = async () => {
    if (assetUploading || !user?.id) return;
    if (!assetUploadFile) {
      assetUploadInputRef.current?.click();
      return;
    }
    setAssetUploading(true);
    setError('');
    setMessage('');
    setAssetUploadProgress({
      label: '准备上传',
      detail: `${assetUploadTypeLabel(assetUploadFile)} · ${formatAssetUploadBytes(assetUploadFile.size)}`,
    });
    const ownerId = user.id;
    const uploadEpoch = uploadSession().epoch;
    const currentUpload = () => assetPageOwner.current === ownerId && uploadSession().ownerId === ownerId && uploadSession().epoch === uploadEpoch;
    try {
      const selectedFile = assetUploadFile;
      const uploadedAsset = await uploadFileAsAsset(selectedFile, {
        ownerId,
        invalidJsonMessage: '素材上传服务返回了页面内容，请刷新后重试；如果仍出现，请重新登录。',
        onProgress: (progress) => {
          if (currentUpload()) setAssetUploadProgress(buildAssetLibraryUploadProgress(selectedFile, progress));
        },
      });
      if (!currentUpload()) return;
      const nextType = assetLibraryTypeFromFile(selectedFile);
      setAssetView('history');
      rememberReactionView('history');
      setType(nextType);
      setStatus('succeeded');
      updateShowUploadedAssets(true);
      setPage(1);
      setKeyword('');
      setKeywordDraft('');
      clearSelection();
      const disposition = uploadedAsset.upload?.verified ? uploadedAsset.upload.assetDisposition : uploadedAsset.reused === true ? 'reused' : null;
      setMessage(disposition ? `${assetUploadTypeLabel(selectedFile)}已加入资产库：新增 ${disposition === 'new' ? 1 : 0}，复用 ${disposition === 'reused' ? 1 : 0}。正在刷新列表。`
        : `${assetUploadTypeLabel(selectedFile)}已加入资产库，新增或复用状态未确认。正在刷新列表。`);
      setAssetUploadReceipt({ ownerId, assets: selectedFile.type.startsWith('image/') ? [{ ...uploadedAsset,
        fileName: uploadedAsset.fileName || selectedFile.name,
        mimeType: uploadedAsset.mimeType || selectedFile.type }] : [] });
      setAssetUploadFile(null);
      setAssetUploadProgress({
        label: uploadedAsset.reused ? '已复用相同素材' : '上传完成',
        detail: `${assetUploadTypeLabel(selectedFile)} · ${formatAssetUploadBytes(selectedFile.size)}`,
        percent: 100,
      });
      if (assetUploadInputRef.current) assetUploadInputRef.current.value = '';
      await invalidateAssetCache();
      setReloadToken((value) => value + 1);
    } catch (err) {
      if (currentUpload()) {
        setAssetUploadProgress(null);
        setError(err instanceof Error ? err.message : '素材上传失败，请重新选择后重试');
      }
    } finally {
      if (currentUpload()) setAssetUploading(false);
    }
  };

  const marqueeRect = marquee
    ? rectFromPoints({ x: marquee.startX, y: marquee.startY }, { x: marquee.currentX, y: marquee.currentY })
    : null;

  const activeItemPrompt = activeItem?.prompt ? <div className="asset-detail-prompt"><span>Prompt</span><p>{activeItem.prompt}</p></div> : null;
  const activeItemDetails = (withReaction = true) => activeItem ? <>
    {activeItem.status !== 'submission_unknown' && activeItem.referenceQuote && <div className="asset-detail-cost-panel" aria-label="当前参考标价">
      <div><span>当前参考费用</span><strong>¥{usageCnyDisplay(activeItem.referenceQuote.amountCnyMicros)}</strong></div>
      <small>{activeItem.referenceQuote.points ?? '—'} 点 · {activeItem.referenceQuote.detail}</small>
    </div>}
    {!activeItemCostBreakdown && activeItem.normalChargeEstimate && <div className="asset-detail-cost-panel" aria-label="按普通费率估算扣费">
      <div><span>按普通费率估算</span><strong title={`按站内展示汇率折算：${usdToCnyRateText()}`}>{costAmountToCnyEstimate({ amount_micros: activeItem.normalChargeEstimate.amountMicros, currency: 'USD' })}</strong></div>
      <small>同模型、同参考类型；{activeItem.normalChargeEstimate.completionTokens.toLocaleString('zh-CN')} Token × {formatCurrencyAmount(activeItem.normalChargeEstimate.usdPerMillionTokens, 'USD')}/百万 Token，按站内展示汇率折算。</small>
    </div>}
    {activeItemCostBreakdown && <div className="asset-detail-cost-panel" aria-label="扣费金额">
      <div><span>历史实扣折算</span><strong title={activeItemCostBreakdown.rate}>{activeItemCostBreakdown.cny}</strong></div>
    </div>}
    <dl className="asset-detail-list">
      <div><dt>状态</dt><dd>{statusLabel(activeItem.status)}</dd></div>
      {activeItem.status === 'submission_unknown' && <div><dt>费用状态</dt><dd>待核对，可查看原任务</dd></div>}
      {activeItem.errorMessage && <div><dt>原请求说明</dt><dd>{activeItem.errorMessage}</dd></div>}
      {formatChargedCredits(activeItem) && <div><dt>实际扣点</dt><dd>{formatChargedCredits(activeItem)}</dd></div>}
      {shouldShowDeliveryStage(activeItem) && <div><dt>稳定下载</dt><dd>{activeItem.deliveryStage?.label || '-'}</dd></div>}
      <div><dt>项目</dt><dd>{activeItem.project?.name || '未归属项目'}</dd></div>
      {isAdmin && <div><dt>用户</dt><dd><UserIdentityBadge user={activeItem.owner} size="sm" subtitle={activeItem.owner?.subtitle || null} className="asset-detail-user" /></dd></div>}
      <div><dt>规格</dt><dd>{formatAssetSpec(activeItem) || '-'}</dd></div>
      <div><dt>创建时间</dt><dd>{activeItem.createdAt ? <RelativeTime value={activeItem.createdAt} /> : '-'}</dd></div>
      <div><dt>完成时间</dt><dd>{activeItem.completedAt ? <RelativeTime value={activeItem.completedAt} /> : '-'}</dd></div>
    </dl>
    <div className="asset-detail-actions">
      {withReaction && activeContentKey && (activeItem.status === 'succeeded' || activeItem.source !== 'video_task') && <ContentReactions contentKey={activeContentKey} />}
      {activeItem.taskId && <ExperienceActions label="继续使用资产">
        <Link href={taskDetailHref(activeItem.taskId, currentAssetReturnTo())}>
          {activeItem.status === 'submission_unknown' ? '核对原任务' : '打开任务详情'}
        </Link>
        {activeIndependentTaskHref && <Link href={activeIndependentTaskHref}
          prefetch={false} target="_blank" rel="noopener noreferrer">另开视频任务</Link>}
      </ExperienceActions>}
      {activeItem.taskId && activeItem.kind === 'video' && isFastPathAssetVideo(activeItem) && !activeItem.stableDownloadReady &&
        (activeItem.previewAvailable || (activeItem.viaApi && activeItem.deliveryStage?.key === 'failed')) && (
        <button type="button" onClick={() => void prepareStableDownload(activeItem.taskId as string)} disabled={preparingDownloadTaskId === activeItem.taskId}>
          {preparingDownloadTaskId === activeItem.taskId ? '提交中...' : activeItem.deliveryStage?.key === 'failed' ? '重试稳定下载' : '准备稳定下载'}
        </button>
      )}
      {activeItem.downloadable && activeItem.taskId && (
        <button type="button" onClick={() => {
          if (activeItem.localDownloadReady || activeItem.stableDownloadReady) downloadSingleVideo(activeItem);
          else if (activeItem.taskId) void downloadTaskIds([activeItem.taskId]);
        }}>{activeItem.localDownloadReady && !activeItem.stableDownloadReady ? '下载原片' : '下载视频'}</button>
      )}
      {activeItem.localDownloadReady && activeItem.stableDownloadReady && (
        <button type="button" onClick={() => downloadSingleVideo(activeItem, true)}>从本站下载原片</button>
      )}
    </div>
  </> : null;
  const loadedPreviewItems = previewSequence.current;
  const activeIndex = activeItem ? loadedPreviewItems.findIndex((item) => item.id === activeItem.id) : -1;
  const imageNeighbors = [loadedPreviewItems[activeIndex - 1], loadedPreviewItems[activeIndex + 1]]
    .filter(item => item?.kind === 'image' && item.previewUrl).map(item => ({
      source: item.source === 'reference_image' && item.referenceImageId
        ? `/api/reference-images/${encodeURIComponent(item.referenceImageId)}/content?variant=preview`
        : assetPlaybackSource(item)!, thumbnail: item.thumbnailUrl || undefined,
    }));
  const canMovePreviewPrevious = activeIndex > 0;
  const canMovePreviewNext = activeIndex >= 0 && (activeIndex < loadedPreviewItems.length - 1 || previewNextPage !== null);
  const moveActiveItem = async (direction: -1 | 1) => {
    if (!activeItem) return;
    const sourceId = activeItem.id;
    const request = ++previewNavigationGeneration.current;
    const isCurrent = () => request === previewNavigationGeneration.current;
    setPreviewNavigationMessage('');
    setPreviewNavigationRetryable(false);

    let sequence = previewSequence.current;
    let index = sequence.findIndex((item) => item.id === sourceId);
    if (index < 0) return;
    if (direction < 0) {
      if (index > 0) activateAssetPreviewItem(sequence[index - 1]);
      return;
    }
    if (index < sequence.length - 1) {
      activateAssetPreviewItem(sequence[index + 1]);
      return;
    }

    let pageToRead = previewNextPageRef.current;
    let pagesScanned = 0;
    while (pageToRead !== null && pagesScanned < 3 && isCurrent()) {
      let cachedPage = previewPages.current.get(pageToRead);
      if (!cachedPage) {
        setPreviewNavigationMessage('正在读取后续内容…');
        const normalizedKeyword = keyword.trim();
        const pageParams = new URLSearchParams({
          protocol: 'catalog-paged-v2',
          scope,
          type: requestType,
          status,
          sort,
          group_by: groupBy,
          page: String(pageToRead),
          limit: String(pageCapacity),
        });
        pageParams.set('include_uploads', showUploadedAssets ? 'true' : 'false');
        pageParams.set('include_generated', 'true');
        pageParams.set('collapse_multiview', '1');
        if (!isEnhanceView && sourceFilter === 'multiview-output') pageParams.set('source', sourceFilter);
        if (directorySnapshot.current.scope === pageScope && directorySnapshot.current.version) pageParams.set('directory_version', directorySnapshot.current.version);
        if (enhanceFilter !== 'none') pageParams.set('enhance', enhanceFilter);
        if (scope === 'project' && projectId) pageParams.set('project_id', projectId);
        if (scope === 'user' && ownerUserId) pageParams.set('owner_user_id', ownerUserId);
        if (normalizedKeyword) pageParams.set('keyword', normalizedKeyword);
        try {
          const response = await fetch(`/api/assets/library?${pageParams.toString()}`, { cache: 'no-store' });
          const data = await response.json();
          if (!isCurrent()) return;
          if (!response.ok) throw new Error(data.error || data.message || '资产加载失败');
          const pagePagination = (data.pagination || null) as Pagination | null;
          cachedPage = {
            items: (Array.isArray(data.items) ? data.items : []) as AssetLibraryItem[],
            nextPage: pagePagination?.has_more ? (pagePagination.page || pageToRead) + 1 : null,
          };
          previewPages.current.set(pageToRead, cachedPage);
        } catch {
          if (!isCurrent()) return;
          setPreviewNavigationMessage('下一页暂时读取失败，当前预览保持打开；可以重试。');
          setPreviewNavigationRetryable(true);
          return;
        }
      }
      if (!isCurrent()) return;
      const knownIds = new Set(previewSequence.current.map((item) => item.id));
      const nextMedia = cachedPage.items.filter((item) => isAssetPreviewItem(item) && !knownIds.has(item.id));
      sequence = [...previewSequence.current, ...nextMedia];
      previewSequence.current = sequence;
      previewNextPageRef.current = cachedPage.nextPage;
      setPreviewNextPage(cachedPage.nextPage);
      pagesScanned += 1;

      index = sequence.findIndex((item) => item.id === sourceId);
      const next = sequence.slice(index + 1).find(isAssetPreviewItem);
      if (next) {
        activateAssetPreviewItem(next);
        return;
      }
      pageToRead = cachedPage.nextPage;
    }

    if (isCurrent()) {
      const canContinue = previewNextPageRef.current !== null;
      setPreviewNavigationMessage(canContinue
        ? `已检查 ${pagesScanned} 页，暂未找到可预览媒体；可继续查找。`
        : '后续没有可预览的图片、视频或音频。');
      setPreviewNavigationRetryable(canContinue);
    }
  };

  const toolbarScope = `${user?.id || 'anonymous'}:${assetView}`;
  const activeBrowseFilters = [
    ...(keyword ? [{ id: 'keyword', label: `搜索：${keyword}`, remove: () => { setKeyword(''); setKeywordDraft(''); resetForFilterChange(); } }] : []),
    ...(status !== 'all' ? [{ id: 'status', label: `状态：${statusOptions.find(option => option.id === status)?.label || status}`, remove: () => { setStatus('all'); resetForFilterChange(); } }] : []),
    ...(scope === 'project' && projectId ? [{ id: 'project', label: `项目：${projects.find(project => project.id === projectId)?.name || '所选项目'}`, remove: () => { setProjectId(''); resetForFilterChange(); } }] : []),
    ...(scope === 'user' && ownerUserId ? [{ id: 'owner', label: `归属人：${users.find(owner => owner.id === ownerUserId)?.name || '所选成员'}`, remove: () => { setOwnerUserId(''); resetForFilterChange(); } }] : []),
    ...(!isEnhanceView && sourceFilter === 'multiview-output' ? [{ id: 'source', label: '仅3D多视图成品', remove: () => { setSourceFilter('all'); resetForFilterChange(); } }] : []),
    ...(!isEnhanceView && showUploadedAssets ? [{ id: 'uploads', label: '包含上传素材', remove: () => updateShowUploadedAssets(false) }] : []),
  ];
  const clearExtraFilters = () => {
    setKeyword(''); setKeywordDraft(''); setStatus('all');
    if (scope === 'project') setProjectId('');
    if (scope === 'user') setOwnerUserId('');
    if (!isEnhanceView) { setSourceFilter('all'); updateShowUploadedAssets(false); }
    else resetForFilterChange();
  };

  return (
    <div className="asset-library-page exp-browse">
      <section className={assetStyles.topSection} aria-label="资产导航与操作">
        <header className={assetStyles.topbar}>
          <h1>资产管理</h1>
          <div className={assetStyles.topActions}>
            <AssetToolbarPanel label="上传素材" scopeKey={toolbarScope} primary triggerContent={<><Upload size={15} /><span>{assetUploading ? '上传中…' : '上传素材'}</span></>}>
              <section className={assetStyles.uploadContent} aria-label="上传素材到资产库" tabIndex={0} onPaste={event => {
                if (assetUploading) return;
                const image = Array.from(event.clipboardData.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
                if (!image) return;
                event.preventDefault(); setAssetUploadFile(image); setAssetUploadProgress(null); setError(''); setMessage('');
              }}>
                <input ref={assetUploadInputRef} type="file" accept="image/*,video/*,audio/*" className="asset-library-upload-input" onChange={handleAssetUploadFileChange} />
                <p className={assetStyles.uploadFile}>{assetUploadFile ? `${assetUploadTypeLabel(assetUploadFile)} · ${formatAssetUploadBytes(assetUploadFile.size)}` : '选择图片、视频、音频，或在这里粘贴图片。音频最大 15MB。'}</p>
                {assetUploadProgress && <UploadProgressIndicator busy={assetUploading} label={assetUploadProgress.label} detail={assetUploadProgress.detail} percent={assetUploadProgress.percent} variant="dark" />}
                <div className={assetStyles.panelActions}>
                  <button type="button" onClick={() => assetUploadInputRef.current?.click()} disabled={assetUploading}>选择文件</button>
                  <button type="button" className={assetStyles.primaryUpload} onClick={handleAssetUpload} disabled={assetUploading || !assetUploadFile}><Upload size={15} />{assetUploading ? '上传中…' : '开始上传'}</button>
                </div>
              </section>
            </AssetToolbarPanel>
            {!isReactionView && <button className={assetStyles.toolbarButton} type="button" aria-label={selectionMode ? '退出选择' : '选择资产'} aria-pressed={selectionMode} onClick={toggleSelectionMode}>
              <CheckSquare size={15} /><span className={assetStyles.selectionLabel}>{selectionMode ? '退出选择' : '选择'}</span>
            </button>}
            <button className={assetStyles.toolbarButton} type="button" onClick={reloadItems} aria-label="刷新资产" title="刷新资产"><RefreshCcw size={16} /></button>
            <AssetToolbarPanel label="工具与帮助" scopeKey={toolbarScope} triggerContent={<><MoreHorizontal size={17} /><span className={assetStyles.toolsLabel}>工具与帮助</span></>}>
              <nav className={assetStyles.toolLinks} aria-label="相关工具"><Link href="/tasks">任务列表</Link><Link href="/multiview?view=generations">3D多视图工作台</Link></nav>
              <GuidedDemo kind="reference" />
            </AssetToolbarPanel>
          </div>
        </header>
        <div className={assetStyles.viewRow}>
          <nav className={assetStyles.viewTabs} aria-label="资产分类">
            {assetViewTabs.filter(tab => !tab.adminOnly || isAdmin).map(tab => <button key={tab.id} type="button" aria-pressed={assetView === tab.id} onClick={() => handleSelectView(tab.id)}>
              {tab.tone === 'enhance' && <Sparkles size={13} aria-hidden="true" />}{tab.label}
            </button>)}
          </nav>
          {user && canUseCompanyTemplates({ ...user, account_type: user.account_type || '' }) && <div className={assetStyles.batchEntry}><StudioBatchHistory key={user.id} userId={user.id} initialId={params.get('imageBatchId') || undefined} /></div>}
        </div>
      </section>

      {(message || error) && <OperationReceipt className={`asset-library-notice ${assetStyles.topNotice} ${error ? 'error' : 'success'}`} status={error || message}
        actions={<>
          {!error && delivery && delivery.owner === user?.id && delivery.message === message &&
            <Link href={delivery.href}>{delivery.label}</Link>}
          <button type="button" onClick={() => { setError(''); setMessage(''); setDelivery(null); }} aria-label="关闭提示"><X size={14} /></button>
        </>} />}

      <ContentLookup />
      {isReactionView && <ContentCollections key={assetView} action={explicitView === 'likes' ? 'like' : 'favorite'} mediaClassName={assetStyles.collectionMedia} preferPreviewImageThumbnails restorePreviewOnMount={false} />}
      {!isReactionView && <>
      <section className={assetStyles.browseToolbar} aria-label="查找资产">
        {!isEnhanceView && <div className={assetStyles.mediaTabs} role="group" aria-label="资产类型">
          {typeTabs.map(tab => <button key={tab.id} type="button" aria-pressed={type === tab.id} onClick={() => { setType(tab.id); resetForFilterChange(); }}>{tab.label}</button>)}
        </div>}
        {scope === 'project' && <div className={assetStyles.scopeField}><ProjectSelector value={projectId} aria-label="选择项目" onChange={event => { setProjectId(event.target.value); resetForFilterChange(); }}>
          <option value="">全部项目</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </ProjectSelector></div>}
        {scope === 'user' && isAdmin && <select className={assetStyles.scopeField} aria-label="选择用户" value={ownerUserId} onChange={event => { setOwnerUserId(event.target.value); resetForFilterChange(); }}>
          <option value="">全部用户</option>{users.map(item => <option key={item.id} value={item.id}>{item.name || item.email || item.username}</option>)}
        </select>}
        <form className={assetStyles.searchField} onSubmit={event => { event.preventDefault(); setKeyword(keywordDraft.trim()); resetForFilterChange(); }}>
          <Search size={15} aria-hidden="true" /><input type="search" aria-label="搜索资产" title="搜索提示词、任务、项目或用户" value={keywordDraft} onChange={event => setKeywordDraft(event.target.value)} placeholder="搜索资产" /><button type="submit">搜索</button>
        </form>
        <div className={assetStyles.browseActions}>
          <AssetToolbarPanel label="筛选资产" scopeKey={toolbarScope} triggerContent={<><Filter size={15} /><span>筛选</span>{activeBrowseFilters.length > 0 && <span className={assetStyles.filterCount}>{activeBrowseFilters.length}</span>}</>}>
            <label className={assetStyles.panelField}>状态<select value={status} onChange={event => { setStatus(event.target.value as AssetStatus); resetForFilterChange(); }}>
              {statusOptions.filter(option => !option.adminOnly || isAdmin).map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select></label>
            {!isEnhanceView && <div className={assetStyles.sourceChoices}>
              <label><input type="checkbox" checked={showUploadedAssets} onChange={event => updateShowUploadedAssets(event.target.checked)} />包含上传素材</label>
              <label title="只看本人已保存到素材库的3D多视图成品图"><input type="checkbox" checked={sourceFilter === 'multiview-output'} onChange={event => { setSourceFilter(event.target.checked ? 'multiview-output' : 'all'); setType('image'); resetForFilterChange(); }} />仅3D多视图成品</label>
            </div>}
            {activeBrowseFilters.length > 0 && <button className={assetStyles.clearFilters} type="button" onClick={clearExtraFilters}>清除额外筛选</button>}
          </AssetToolbarPanel>
          <AssetToolbarPanel label="显示设置" scopeKey={toolbarScope} triggerContent={<><SlidersHorizontal size={15} /><span>显示</span></>}>
            <label className={assetStyles.panelField}>排序<select value={sort} onChange={event => { setSort(event.target.value as AssetSort); resetForFilterChange(); }}>
              {sortOptions.filter(option => !option.adminOnly || isAdmin).map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select></label>
            <label className={assetStyles.panelField}>分组<select value={groupBy} onChange={event => { setGroupBy(event.target.value as AssetGroup); clearSelection(); }}>
              {groupOptions.filter(option => !option.adminOnly || isAdmin).map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select></label>
            <div className={assetStyles.panelField}><span>卡片大小</span><div className={assetStyles.cardSizeChoices} role="group" aria-label="资产卡片尺寸">
              {cardSizeOptions.map(option => <button key={option.id} type="button" title={option.title} aria-pressed={cardSize === option.id} onClick={() => updateCardSize(option.id)}>{option.label}</button>)}
            </div></div>
          </AssetToolbarPanel>
        </div>
      </section>

      {showUploadedAssets && assetUploadReceipt && assetUploadReceipt.ownerId === user?.id && assetUploadReceipt.assets.length > 0 && <UploadSimilarityReview
        key={`${assetUploadReceipt.ownerId}:${assetUploadReceipt.assets[0].upload?.requestId || assetUploadReceipt.assets[0].id}`}
        ownerId={assetUploadReceipt.ownerId} assets={assetUploadReceipt.assets} previewTitle="本次上传" onDismiss={() => setAssetUploadReceipt(null)} />}

      {syncingAssets && showingCachedAssets && !error && (
        <div className="asset-library-sync-note sd2-loading-surface" data-busy="true" aria-live="polite">
          正在同步最新资产，当前先显示上次加载内容。
        </div>
      )}

      {bulkDownloading && (
        <div className="asset-library-notice sd2-loading-surface" data-busy={bulkDownloading} role="status">
          <span>{bulkDownloadStage}</span>
        </div>
      )}

      {selectedIds.length > 0 && (
        <SelectionBar className={`asset-library-bulkbar ${assetStyles.compactBulkbar}`} count={selectedIds.length} summary={`可下载 ${downloadableTaskIds.length} 个，可移动视频 ${movableItemIds.length} 个，可加入参考 ${workspaceReusableItems.length} 个，涉及项目 ${new Set(selectedItems.map(item => item.project?.id || 'unassigned')).size} 个${isAdmin ? `，涉及用户 ${new Set(selectedItems.map(item => item.owner?.id || 'unknown')).size} 位` : ''}`}>

            <button type="button" onClick={clearSelection}>取消选择</button>
            <button type="button" onClick={handleDownload} disabled={bulkDownloading || downloadableTaskIds.length === 0}>
              <Download size={15} />
              {bulkDownloading ? bulkDownloadStage : `下载视频（${downloadableTaskIds.length}/${selectedIds.length}）`}
            </button>
            <button type="button" onClick={handleAddImagesToWorkspace} disabled={moving || workspaceReusableItems.length === 0}>
              <ImagePlus size={15} />
              加入工作区（{workspaceReusableItems.length}/{selectedIds.length}）
            </button>
            <button
              ref={moveAlbumTriggerRef}
              type="button"
              onClick={() => {
                rememberBulkTarget('album');
                setMovePanelOpen((value) => bulkTarget === 'album' ? !value : true);
              }}
              disabled={reusableImageItems.length === 0}
            >
              <FolderPlus size={15} />
              加入图集
            </button>
            <button
              ref={moveProjectTriggerRef}
              type="button"
              onClick={() => {
                rememberBulkTarget('video_project');
                setMovePanelOpen((value) => bulkTarget === 'video_project' ? !value : true);
              }}
              disabled={movableItemIds.length === 0}
            >
              <FolderInput size={15} />
              移动视频
            </button>
            {user && shareItem && <AssetPlazaShare key={`${user.id}:${shareItem.id}`} viewerId={user.id} itemId={shareItem.id} />}
            {user && selectedIds.length > 1 && <AssetPlazaBatchShare
              key={`${user.id}:${selectedIds.join(',')}`}
              viewerId={user.id} itemIds={shareableSelection.map(item => item.id)} total={selectedIds.length}
              onComplete={summary => {
                if (assetPageOwner.current !== user.id) return;
                setError('');
                setMessage(summary);
              }}
            />}
        </SelectionBar>
      )}

      {movePanelOpen && selectedIds.length > 0 && bulkTarget === 'video_project' && (
        <section ref={movePanelRef} className="asset-library-move-panel">
          <div>
            <strong>移动视频任务</strong>
            <span>需要选择目标项目和该项目下的视频卡。</span>
          </div>
          <ProjectSelector  value={moveProjectId} onChange={(event) => setMoveProjectId(event.target.value)}>
            <option value="">选择目标项目</option>
            {manageableProjects.map((project) => (
              <option key={project.id} value={project.id}>{project.name}</option>
            ))}
          </ProjectSelector>
          <select value={moveVideoCardId} onChange={(event) => setMoveVideoCardId(event.target.value)} disabled={!moveProjectId || videoCards.length === 0}>
            <option value="">选择目标视频卡</option>
            {videoCards.map((card) => (
              <option key={card.id} value={card.id}>{card.title}</option>
            ))}
          </select>
          <button type="button" onClick={handleBulkMove} disabled={moving || !moveProjectId || !moveVideoCardId}>
            {moving ? '移动中...' : '确认移动'}
          </button>
        </section>
      )}

      {movePanelOpen && selectedIds.length > 0 && bulkTarget === 'album' && (
        <section ref={movePanelRef} className="asset-library-move-panel asset-library-album-panel">
          <div>
            <strong>加入参考图集</strong>
            <span>只复制图片引用，不删除原资产；仅显示你可编辑的图集。</span>
          </div>
          {referenceAlbums.length > 0 ? (
            <div className="asset-library-target-list" role="listbox" aria-label="选择目标图集">
              {referenceAlbums.map((album) => {
                const active = targetAlbumId === album.id;
                return (
                  <button
                    key={album.id}
                    type="button"
                    className={active ? 'active' : ''}
                    aria-selected={active}
                    role="option"
                    onClick={() => updateTargetAlbum(album.id)}
                  >
                    <strong>{album.name}</strong>
                    <span>{album.project?.name || (album.album_type === 'personal' ? '个人图集' : '可编辑图集')} · {album.image_count} 张</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <span>暂无可编辑图集，请先到参考图集创建或取得编辑权限。</span>
          )}
          <button type="button" onClick={handleAddImagesToAlbum} disabled={moving || reusableImageItems.length === 0 || !targetAlbumId}>
            {moving ? '加入中...' : '确认加入图集'}
          </button>
        </section>
      )}

      <main
        className={`asset-library-content ${selectionMode ? 'is-selecting' : ''}`}
        onPointerDown={handleGridPointerDown}
        onPointerMove={handleGridPointerMove}
        onPointerUp={handleGridPointerUp}
      >
        {returnUnavailable && <OperationReceipt status="原资产不在这一页，已返回素材列表。" />}
        <div className={assetStyles.activeFilters}><FilterSummary filters={activeBrowseFilters} clear={clearExtraFilters} /></div>
        <div ref={gridProbe} className={`asset-library-grid asset-library-grid-${cardSize}`} aria-hidden="true" style={{ height: 0, overflow: 'hidden', margin: 0 }} />
        {loading && (items.length ? <LoadingStatus>正在更新资产，暂时保留上次结果</LoadingStatus> : <LoadingSkeleton label="正在读取资产" grid cards />)}

        {!loading && !error && items.length === 0 && (
          <ExperienceEmpty title={hasBrowseFilters ? '没有符合条件的资产' : '暂无资产'}
            description={isEnhanceView ? '当前没有可超分视频或超分结果，完成视频生成后会自动出现在这里。' : '调整筛选条件，或先到生成页创建视频。'}
            className="asset-library-empty">
            {hasBrowseFilters ? <button type="button" className="btn btn-secondary" onClick={clearBrowseFilters}>清除筛选</button> : <Link href="/generate">去生成视频</Link>}
          </ExperienceEmpty>
        )}

        <Profiler id="AssetLibraryGrid" onRender={assetGridProfilerOnRender}>
        {groupedItems.map((group) => (
          <section key={group.key} className="asset-library-group">
            <h2>
              {groupBy === 'user' ? (
                <UserIdentityBadge
                  user={group.owner}
                  size="sm"
                  subtitle={group.owner?.subtitle || null}
                  className="asset-library-group-owner"
                />
              ) : (
                group.label
              )}
            </h2>
            <div className={`asset-library-grid asset-library-grid-${cardSize}`}>
              {group.items.map((item) => {
                if (item.multiviewGroup) return <MultiviewAssetGroupCard key={item.id} item={item} cardSize={cardSize} onOpenAsset={selectAssetItem} />;
                const contentKey = assetContentKey(item.id);
                const selected = selectedSet.has(item.id);
                const previewed = previewSet.has(item.id);
                const duration = formatDuration(item.duration);
                const specText = formatAssetSpec(item);
                const submissionPending = item.source === 'video_task' && item.status === 'submission_unknown';
                const pendingTaskHref = submissionPending && !selectionMode && item.taskId
                  ? taskDetailHref(item.taskId, currentAssetReturnTo(item)) : null;
                const costBadge = !submissionPending && item.referenceQuote ? `¥${usageCnyDisplay(item.referenceQuote.amountCnyMicros)}` : '';
                const apiImage = item.kind === 'image' && (item.viaApi || item.generationOrigin?.viaApi);
                const enhanceMenuOpen = enhanceMenuItemId === item.id;
                const enhanceStateLabel = item.isEnhanceTask ? '超分结果' : '';
                const newTaskHref = selectionMode ? null : independentTaskHref(item);
                return (
                  <div
                    key={item.id}
                    ref={setCardRef(item.id)}
                    data-asset-card="true" data-list-return={item.id}
                    role="button"
                    tabIndex={0}
                    className={`asset-card asset-card-${cardSize} ${selectionMode ? 'selection-mode' : ''} ${selected ? 'selected' : ''} ${previewed ? 'preview-selected' : ''} ${item.isEnhanceTask ? 'asset-card-enhance-result' : ''} ${enhanceMenuOpen ? 'enhance-menu-open' : ''}`}
                    onClick={(event) => handleCardClick(event, item)}
                    onKeyDown={(event) => handleCardKeyDown(event, item)}
                    onPointerDown={(event) => {
                      if (event.pointerType === 'touch') beginTouchSelect(item);
                    }}
                    onPointerUp={clearTouchTimer}
                    onPointerCancel={clearTouchTimer}
                  >
                    {(selectionMode || selected) && (
                      <button
                        type="button"
                        className="asset-card-check"
                        aria-label={selected ? '取消选择资产' : '选择资产'}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleItem(item.id);
                        }}
                      >
                        {selected ? '✓' : ''}
                      </button>
                    )}
                    <span
                      className={`asset-card-media ${assetStyles.cardMedia} ${item.kind === 'image' ? assetStyles.cardMediaImage : item.kind === 'video' ? assetStyles.cardMediaVideo : assetStyles.cardMediaUnknownRatio}`}
                      data-reaction-surface
                      onClickCapture={event => {
                        if ((event.target as Element).closest('[data-content-reactions]')) return;
                        if (getAssetCardClickAction({
                          selectionMode,
                          shiftKey: event.shiftKey,
                          metaKey: event.metaKey,
                          ctrlKey: event.ctrlKey,
                        }) === 'select') {
                          event.preventDefault(); event.stopPropagation(); handleCardClick(event, item);
                        }
                      }}
                    >
                      {item.kind === 'video' && !selectionMode ? <InlineVideoCover key={`${user?.id || 'anonymous'}:${item.id}:${assetPlaybackSource(item)}`} interaction="hover" assetKey={item.id} contextKey={`${pageScope}:${page}`} src={assetPlaybackSource(item)} title={assetDisplayTitle(item)}
                        disabled={mediaPreviewOpen || Boolean(restoredPreview)} onHoverStart={beginHoverPlayback} isHoverCurrent={isHoverPlaybackCurrent} onHoverStop={endHoverPlayback}>
                        <AssetLibraryThumbnail item={item} />
                      </InlineVideoCover> : item.kind === 'audio' ? (
                        <span className="asset-card-audio-placeholder">
                          <span>音频</span>
                          <small>{item.fileSize ? formatAssetUploadBytes(item.fileSize) : '参考音频'}</small>
                        </span>
                      ) : (
                        <AssetLibraryThumbnail key={`${item.source}:${item.thumbnailUrl || ''}:${item.previewUrl || ''}`} item={item} />
                      )}
                      {(apiImage || costBadge || enhanceStateLabel) && (
                        <span className={apiImage ? `asset-card-top-right-badges ${assetStyles.apiImageBadges}` : 'asset-card-top-right-badges'}>
                          {apiImage && <span className={`asset-card-badge ${assetStyles.apiImageBadge}`} aria-label="通过 API 生成">API</span>}
                          {costBadge && (
                            <span className="asset-card-badge asset-card-cost-badge" title={item.referenceQuote?.detail || '参考单价尚未设置；不代表免费'}>
                              {costBadge}
                            </span>
                          )}
                          {enhanceStateLabel && (
                            <span className="asset-card-badge asset-card-badge-enhance">
                              <Sparkles size={12} aria-hidden="true" />
                              {enhanceStateLabel}
                            </span>
                          )}
                        </span>
                      )}
                      {duration && <span className="asset-card-duration">{duration}</span>}
                      {contentKey && (item.status === 'succeeded' || item.source !== 'video_task') && <ContentReactions contentKey={contentKey} overlay />}
                    </span>
                    <div className="asset-card-meta">
                      {!apiImage && item.generationOrigin && <small>{item.generationOrigin.label}{item.generationOrigin.templateName ? ` · ${item.generationOrigin.templateName}` : ''}</small>}
                      {item.source !== 'asset' && <div className="asset-card-title-row">
                        <strong>{shortText(assetDisplayTitle(item), '未命名资产', 34)}</strong>
                        {item.viaApi && !apiImage && <span className="badge" title="通过 API 生成">API</span>}
                        {item.canEnhanceVideo && item.taskId && (
                          <div
                            className="asset-card-enhance-shell"
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                          >
                            <AssetToolbarPanel
                              label="视频超分"
                              scopeKey={`${user?.id}:${item.id}`}
                              open={enhanceMenuOpen}
                              onOpenChange={open => setEnhanceMenuItemId(open ? item.id : null)}
                              triggerClassName="asset-card-enhance-trigger"
                              contentClassName={assetStyles.enhancePanel}
                              triggerContent={<><Sparkles size={14} aria-hidden="true" /><span>超分</span></>}
                            >
                              <EnhanceVideoAction
                                key={`${user?.id}:${item.id}`}
                                defaultOpen
                                requestOrigin="asset"
                                resolutions={['720p', '1080p', '2k', '4k']}
                                returnTo={currentAssetReturnTo()}
                                task={{ id: item.taskId, project_id: item.project?.id,
                                  provider: item.provider || 'seedance', generation_mode: item.generationMode || '',
                                  local_status: item.status, result_video_url: item.previewUrl,
                                  local_video_path: null, duration: item.duration, video_card_id: item.videoCardId }}
                              />
                            </AssetToolbarPanel>
                          </div>
                        )}
                        {shouldShowDeliveryStage(item) && item.downloadable && item.taskId && (
                          <button
                            type="button"
                            className="asset-card-download-action"
                            data-tooltip={deliveryStatsTooltip(item)}
                            aria-label={`${shortText(assetDisplayTitle(item), '视频', 24)} ${item.localDownloadReady && !item.stableDownloadReady ? '下载原片' : '下载'}；${deliveryStatsTooltip(item).replace(/\n/g, '；')}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              downloadSingleVideo(item);
                            }}
                          >
                            <Download size={12} aria-hidden="true" />
                            <span>{item.localDownloadReady && !item.stableDownloadReady ? '下载原片' : '下载'}</span>
                          </button>
                        )}
                      </div>}
                      {enhanceStateLabel && (
                        <span className="asset-card-enhance-note is-result">
                          AI MediaKit 超分结果
                        </span>
                      )}
                      {shouldShowDeliveryStage(item) && item.deliveryStage?.key !== 'ready' && (
                        <span className={deliveryStageClassName(item.deliveryStage)}>
                          {item.deliveryStage?.label}
                        </span>
                      )}
                      <div className="asset-card-config-row">{specText && <span className="asset-card-spec">{specText}</span>}
                        {pendingTaskHref
                          ? <Link className="asset-card-view" href={pendingTaskHref} prefetch={false} onClick={event => event.stopPropagation()}>
                            <RefreshCcw size={15} aria-hidden="true" />核对原任务
                          </Link>
                          : <button type="button" className="asset-card-view" title="查看资产详情" onClick={event => { event.stopPropagation(); selectAssetItem(item); }}><Eye size={15} />查看</button>}
                      </div>
                      {submissionPending
                        ? <small title={item.errorMessage || undefined}>提交结果待确认 · 费用待核对</small>
                        : item.errorMessage && <small title={item.errorMessage}>{item.errorMessage}</small>}
                      {newTaskHref && <div className="asset-card-config-row">
                        <Link className="asset-card-view" href={newTaskHref} prefetch={false}
                          target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>另开视频任务</Link>
                      </div>}
                      {isAdmin && item.owner && (
                        <UserIdentityBadge
                          user={item.owner}
                          size="sm"
                          className="asset-card-user"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        </Profiler>

        {pagination && (showingCachedAssets ? <p role="status">上次加载的第 {pagination.page} 页，完整数量待更新</p> : <PaginationControls page={pagination.page} totalPages={pagination.total_pages} pageSize={pagination.limit} total={pagination.total} label="资产" onPageChange={setPage} busy={syncingAssets || loading} />)}
      </main>
      </>}

      {marqueeRect && (
        <div
          className="asset-library-marquee"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
          }}
        />
      )}

      {activeItem && !previewAccountChanged && !mediaPreviewOpen && (
        <aside data-feedback-task-id={activeItem.taskId || undefined} ref={detailDrawerRef} className={`asset-detail-drawer ${assetStyles.detailDrawer} ${activeItem.kind === 'video' ? assetStyles.videoDrawer : ''}`} aria-label="资产详情">
          <div className="asset-detail-header">
            <div>
              <span>{activeItem.isEnhanceTask ? '超分视频资产' : activeItem.kind === 'video' ? '视频资产' : activeItem.kind === 'audio' ? '音频资产' : '图片资产'}</span>
              <h2>{shortText(assetDisplayTitle(activeItem), '资产详情', 42)}</h2>
            </div>
            <button type="button" onClick={closeAssetPreview} aria-label="关闭详情">
              <X size={18} />
            </button>
          </div>
          <div className={assetStyles.detailBody}>
          <div
            className={`asset-detail-preview ${assetStyles.detailPreview} ${activeItem.kind === 'video' ? assetStyles.videoDetailPreview : ''}`}
            style={activeItem.kind === 'video' ? undefined : { aspectRatio: activePreviewAspectRatio }}
          >
            {activeItem.isEnhanceTask && (
              <span className="asset-detail-preview-badge">
                <Sparkles size={12} aria-hidden="true" />
                超分
              </span>
            )}
            {activeItem.kind === 'video' && activePreviewSrc && activeContentKey ? (
              <>
                <AssetPreviewMedia
                  key={`${user?.id || 'anonymous'}:${activeItem.id}:${activePreviewSrc}`}
                  kind="video"
                  scope="drawer"
                  taskId={activeItem.source === 'video_task' ? activeItem.taskId : null}
                  onExpand={openMediaPreview}
                  contentKey={activeContentKey}
                  src={activePreviewSrc}
                  poster={activeItem.thumbnailUrl || undefined}
                  title={assetDisplayTitle(activeItem)}
                  onClaim={claimDetailPlayback}
                  onRelease={releaseDetailPlayback}
                />
              </>
            ) : activeItem.kind === 'audio' && activePreviewSrc && activeContentKey ? (
              <div className="asset-detail-audio-player">
                <span>音频素材</span>
                <AssetPreviewMedia
                  key={`${user?.id || 'anonymous'}:${activeItem.id}:${activePreviewSrc}`}
                  kind="audio"
                  contentKey={activeContentKey}
                  src={activePreviewSrc}
                  title={assetDisplayTitle(activeItem)}
                  onClaim={claimDetailPlayback}
                  onRelease={releaseDetailPlayback}
                />
              </div>
            ) : activeItem.kind === 'image' && activePreviewSrc ? (
              <button
                type="button"
                className={assetStyles.detailPreviewImageButton}
                data-asset-preview-trigger
                onClick={openMediaPreview}
                aria-label="放大预览图片"
              >
                <SessionPreviewImage src={activePreviewSrc} thumbnail={activeItem.thumbnailUrl} alt="资产预览" />
              </button>
            ) : activeDetailMediaSrc ? (
              <img src={activeDetailMediaSrc} alt="资产预览" />
            ) : (
              <div>{mediaFallbackLabel(activeItem)}</div>
            )}
          </div>
          {activeItemPrompt}
          {activeItemDetails()}
          {activeItem.taskId && <TaskPromptGroupOrigin key={`${user?.id}:${activeItem.taskId}`} taskId={activeItem.taskId} />}
          </div>
          <div className={assetStyles.detailFooter}>
            {reuseEntryError && <span role="status">{reuseEntryError}</span>}
            {activeReuseHref ? <button type="button" className="btn btn-primary" onClick={() => {
              if (!user?.id) return;
              const href = authorizeTaskReuseHref(activeReuseHref, user.id, { newDraft: true });
              if (!href) { setReuseEntryError('复用入口暂时无法准备，当前资产和输入未改动，请重试。'); return; }
              previewRestoreGeneration.current += 1;
              previewNavigationGeneration.current += 1;
              window.location.href = href;
            }}><RefreshCcw size={16} aria-hidden="true" />复用输入</button> : <span>{isExternalUser(user)
              ? '当前账号不支持复用生成输入' : '此资产没有可复用的生成输入'}</span>}
          </div>
        </aside>
      )}
      {activeItem && !previewAccountChanged && mediaPreviewOpen && activePreviewSrc && <MediaPreview
        src={activePreviewSrc}
        type={activeItem.kind}
        title={assetDisplayTitle(activeItem)}
        poster={activeItem.source === 'reference_image' && activeItem.referenceImageId
          ? `/api/reference-images/${encodeURIComponent(activeItem.referenceImageId)}/content?variant=thumbnail`
          : activeItem.thumbnailUrl || undefined}
        contentKey={activeContentKey || undefined}
        previewKey={activeItem.id}
        details={activeItemDetails(false)}
        notice={previewNavigationMessage ? <div role="status">{previewNavigationMessage}{previewNavigationRetryable && <button type="button" onClick={() => void moveActiveItem(1)}>继续查找</button>}</div> : undefined}
        hasNavigation={canMovePreviewPrevious || canMovePreviewNext}
        imageNeighbors={imageNeighbors}
        onPrevious={canMovePreviewPrevious ? () => moveActiveItem(-1) : undefined}
        onNext={canMovePreviewNext ? () => moveActiveItem(1) : undefined}
        onClose={() => {
          const generation = ++previewRestoreGeneration.current;
          previewNavigationGeneration.current += 1;
          setMediaPreviewOpen(false);
          playback.setModalBlocked(Boolean(restoredPreview));
          requestAnimationFrame(() => {
            if (generation !== previewRestoreGeneration.current || document.activeElement !== document.body) return;
            detailDrawerRef.current?.querySelector<HTMLElement>('[data-asset-preview-trigger], .asset-detail-preview button')?.focus({ preventScroll: true });
          });
        }}
      />}
      {!activeItem && !previewAccountChanged && restoredPreview && <MediaPreview
        src={restoredPreview.previewUrl as string}
        type={restoredPreview.category as 'image' | 'video' | 'audio'}
        title={restoredPreview.key.startsWith('video_task:') ? restoredPreview.title : assetMediaLabel(restoredPreview.category)}
        poster={restoredPreview.thumbnailUrl || undefined}
        contentKey={restoredPreview.key}
        previewKey={restoredPreview.key}
        onClose={closeAssetPreview}
      />}
    </div>
  );
}

export default function AssetsPage() {
  return (
    <Suspense fallback={<div className="asset-library-page" aria-busy="true">资产管理加载中...</div>}>
      <AssetsPageContent />
    </Suspense>
  );
}
