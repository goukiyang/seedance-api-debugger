'use client';
import { ResourceLibraryAlbumFilter } from '@/components/ResourceLibraryAlbumFilter';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ImageIcon, Maximize, Minimize, Music, Play, RotateCcw, Search, SlidersHorizontal, Upload, X, ZoomIn, Trash2 } from 'lucide-react';
import { useResultPages } from '@/components/useResultPages';
import { ExperienceEmpty, FilterSummary, type ExperienceFilter } from '@/components/experience/ExperienceParts';
import ContentReactions from '@/components/content-reactions/ContentReactions';
import MediaPreview from '@/components/MediaPreview';
import { ZoomableImagePreview } from '@/components/ZoomableImagePreview';
import { UploadProgressIndicator } from '@/components/UploadProgressIndicator';
import { RelativeTime } from '@/components/RelativeTime';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { useProductDialog } from '@/components/useProductDialog';
import { readJsonResponse } from '@/lib/http/json-response';
import { describeUploadFileError, uniqueUploadFiles, type UploadFileFailure, type UploadProgressHandler, type UploadProgressSnapshot, type UploadedAssetPayload } from '@/lib/http/file-upload';
import type { AssetType } from '@/types';
import type { PickerAlbum, PickerItem, PickerResponse, PickerScope, PickerTemplate } from '@/lib/assets/picker-types';
import type { LibraryRemovalState } from '@/lib/assets/library-removal';
import { isImageShareAlbum, templateFilterId } from '@/lib/assets/picker-types';
import type { UploadedAssetSelection, UploadedImagePickerConfirmResult } from '@/components/UploadedImagePicker';
import styles from './ResourceLibraryPicker.module.css';
import type { AvatarReturnTarget } from '@/lib/avatar-random/handoff';
import { isNavItemVisible } from '@/lib/navigation';
import { imageDisplaySource } from '@/lib/media/image-comparison';
import { isClientSessionBlocked } from '@/lib/auth/client-session-boundary';

export type PickerFocusIntent = { id: string; scopeKey: string; revision: number; identities: string[] };
export interface ResourceLibraryPickerProps {
  open: boolean;
  imageOnly?: boolean;
  target?: 'image-studio' | 'workspace' | 'assets' | 'video-task-filter';
  title?: string;
  confirmLabel?: string;
  purpose?: string;
  contextKey?: string;
  focusIntent?: PickerFocusIntent | null;
  onFocusIntentConsumed?: (id: string) => void;
  initialSource?: 'all' | 'template-image' | 'random-person';
  /** Opened from a template page: default the template filter to it (2026-10-25). */
  contextTemplateId?: string;
  maxSelection?: number;
  typeLimits?: Partial<Record<AssetType, number>>;
  acceptedTypes?: AssetType[];
  currentCount: number;
  currentAssetIds: string[];
  currentReferenceImageIds?: string[];
  portalContainer?: Element | null;
  onClose: () => void;
  renderImagePreview?: (props: { src: string; alt: string; onClose: () => void }) => ReactNode;
  onUploadFile?: (file: File, onProgress?: UploadProgressHandler) => Promise<string | UploadedAssetPayload>;
  onConfirm: (ids: string[], assets?: UploadedAssetSelection[]) => Promise<UploadedImagePickerConfirmResult>;
  onConfirmSelection?: (items: PickerItem[]) => Promise<UploadedImagePickerConfirmResult>;
  onUploadedAssetsConfirmed?: (assets: UploadedAssetPayload[]) => void;
  avatarTarget?: AvatarReturnTarget;
  onAvatarApplied?: () => Promise<void>;
  onAvatarConfirm?: ResourceLibraryPickerProps['onConfirm'];
}
type Preferences = { view: 'library' | 'favorites' | 'recent'; scope: PickerScope; source: string; template: string; type: string; query: string; sort: string; album: string; project: string; albumGroup: '' | 'image-shares'; scroll: number; pages: number; filtersOpen: boolean; selectionOpen: boolean };
export type FailedUploadItem = UploadFileFailure & { id: string; file: File };
export function reconcileUploadFailures(current: FailedUploadItem[], attempted: File[], next: FailedUploadItem[]) {
  return [...current.filter(item => !attempted.includes(item.file)), ...next];
}
export function removeUploadFailure(current: FailedUploadItem[], id: string) {
  return current.filter(item => item.id !== id);
}
const defaults: Preferences = { view: 'library', scope: 'mine', source: 'all', template: '', type: 'all', query: '', sort: 'newest', album: '', project: '', albumGroup: '', scroll: 0, pages: 1, filtersOpen: false, selectionOpen: false };
const labels = { image: '图片', video: '视频', audio: '音频' };
function pickerFilterKey(typesKey: string, prefs: Preferences) {
  return JSON.stringify([typesKey, prefs.view, prefs.scope, prefs.source, prefs.template, prefs.type, prefs.query, prefs.sort, prefs.album, prefs.project, ...(prefs.albumGroup ? [prefs.albumGroup] : [])]);
}

function selectionName(item: PickerItem) {
  if (item.generationOrigin?.templateName) return item.generationOrigin.templateName;
  const name = item.fileName.trim();
  const generatedIdentifier = /^(?:(?:image|output|result|seedance|参考图)[-_])?(?:[a-f\d]{24,}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?:\.[a-z\d]+)?$/i;
  return name && !generatedIdentifier.test(name) ? name : item.type === 'image' ? '未命名图片' : `未命名${labels[item.type]}`;
}
const scopes: Array<[PickerScope, string]> = [['mine', '我的素材'], ['project', '项目素材'], ['shared', '共享给我'], ['public', '公共素材']];
function stored<T>(key: string, fallback: T): T { try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; } }
function validKeys(input: unknown): string[] { return Array.isArray(input) ? input.filter((key): key is string => typeof key === 'string' && /^(asset|reference_image|video_task):[a-zA-Z0-9_-]+$/.test(key)).slice(0, 60) : []; }
function failure(result: UploadedImagePickerConfirmResult) { return result === false ? '所选素材未能加入，请重试' : result && typeof result === 'object' && !result.success ? result.message || '所选素材未能加入，请重试' : null; }
function durationText(value: number) { return `${Math.floor(value / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`; }
type ThumbnailReadState = { source: string | null; status: 'loading' | 'ready' | 'failed'; attempt: number };
function retryFailedThumbnailStates(current: Record<string, ThumbnailReadState>, items: PickerItem[]) {
  let next = current;
  for (const item of items) {
    const state = current[item.identity];
    if (state?.status !== 'failed' || state.source !== item.thumbnailUrl) continue;
    if (next === current) next = { ...current };
    next[item.identity] = { ...state, status: 'loading', attempt: state.attempt + 1 };
  }
  return next;
}
function Thumbnail({ item, state, onStateChange }: { item: PickerItem; state?: ThumbnailReadState; onStateChange?: (status: ThumbnailReadState['status']) => void }) {
  const [localStatus, setLocalStatus] = useState<ThumbnailReadState['status']>('loading');
  useEffect(() => { if (!state) setLocalStatus('loading'); }, [item.thumbnailUrl, state]);
  const status = state?.status || localStatus;
  const update = (next: ThumbnailReadState['status']) => onStateChange ? onStateChange(next) : setLocalStatus(next);
  if (!item.thumbnailUrl || item.type === 'audio') return <span className={styles.placeholder}>{item.type === 'audio' ? <Music size={30} /> : <ImageIcon size={26} />}<small>{item.type === 'audio' ? '音频' : '预览不可用'}</small></span>;
  const source = state?.attempt ? `${item.thumbnailUrl}${item.thumbnailUrl.includes('?') ? '&' : '?'}read-retry=${state.attempt}` : item.thumbnailUrl;
  return <>
    {status !== 'failed' && <img src={source} alt={item.fileName} loading="lazy" onLoad={() => update('ready')} onError={() => update('failed')} />}
    {status === 'loading' && <span className={styles.placeholder} role="status" style={{ position: 'absolute', inset: 0 }}><small>读取中</small></span>}
    {status === 'failed' && <span className={styles.placeholder} role="alert"><ImageIcon size={26} /><small>预览暂不可用</small></span>}
  </>;
}
function PickerThumbnailSelection({ item, busy, inUse, order, state, onStateChange, onToggle, onRetry }: {
  item: PickerItem; busy: boolean; inUse: boolean; order: number; state: ThumbnailReadState;
  onStateChange: (status: ThumbnailReadState['status']) => void; onToggle: () => void; onRetry: () => void;
}) {
  return <>
    <button type="button" className={styles.selectCard} disabled={busy || inUse || !!item.unavailableReason} aria-pressed={order >= 0}
      aria-label={`${inUse ? '已添加' : order >= 0 ? '取消选择' : '选择'}${selectionName(item)}`} title={inUse ? '已添加，可放大查看' : item.unavailableReason} onClick={onToggle}>
      <Thumbnail item={item} state={state} onStateChange={onStateChange} />
      {!inUse && <span className={styles.selectionMark} aria-hidden="true">{order >= 0 ? order + 1 : null}</span>}{inUse && <span className={styles.inUse}>已添加</span>}
    </button>
    {state.status === 'failed' && item.thumbnailUrl && <button type="button" aria-label={`重试${selectionName(item)}预览`} onClick={event => { event.stopPropagation(); onRetry(); }}
      style={{ position: 'absolute', left: '50%', top: '50%', zIndex: 4, minHeight: 40, maxWidth: 'calc(100% - 24px)', padding: '6px 10px', transform: 'translate(-50%, -50%)', background: 'rgba(16, 22, 25, .92)', color: 'var(--text-primary, #eef1f2)' }}>
      预览暂不可用，重试
    </button>}
  </>;
}

// The template filter choice made while opened from a template is kept for this browser session only.
const templateChoiceKey = (prefsKey: string, templateId: string) => `${prefsKey}:template-context:${templateId}`;
function templateChoice(prefsKey: string, templateId: string) {
  try { return sessionStorage.getItem(templateChoiceKey(prefsKey, templateId)); } catch { return null; }
}
function rememberTemplateChoice(prefsKey: string, templateId: string, value: 'template' | 'all') {
  try { sessionStorage.setItem(templateChoiceKey(prefsKey, templateId), value); } catch { /* Optional preference. */ }
}
export function ResourceLibraryPicker({ open, imageOnly, target = imageOnly ? 'image-studio' : 'assets', title = '添加参考素材', confirmLabel = '添加到参考区', purpose = 'reference', contextKey, focusIntent, onFocusIntentConsumed, initialSource = 'all', contextTemplateId, maxSelection, typeLimits, acceptedTypes, currentCount, currentAssetIds, currentReferenceImageIds = [], portalContainer, onClose, renderImagePreview, onUploadFile, onConfirm, onConfirmSelection, onUploadedAssetsConfirmed, avatarTarget, onAvatarApplied, onAvatarConfirm }: ResourceLibraryPickerProps) {
  const { user, loadingUser, hasLoadedUser, userLoadError, sessionChanged, refreshUser } = useAppSession();
  const referenceFilter = target === 'video-task-filter';
  const pickerId = useId();
  const { confirm: askConfirm, productDialog } = useProductDialog();
  const [removedInSession, setRemovedInSession] = useState(false);
  const [removedItem, setRemovedItem] = useState<Pick<PickerItem,'assetId'|'identity'|'fileName'|'canRemoveFromLibrary'> | null>(null);
  const [removedUploads, setRemovedUploads] = useState<PickerItem[]>([]);
  const [restoredUploadIds, setRestoredUploadIds] = useState<string[]>([]);
  const avatarWindow = useRef<Window|null>(null), avatarTicket = useRef('');
  const returnKey=user&&avatarTarget?`sd2:avatar-return:v1:${user.id}:${avatarTarget.kind}:${avatarTarget.id}:${purpose}`:'';
  const [returnAvailable,setReturnAvailable]=useState(false);
  const avatarCurrent = useRef({avatarTarget,onAvatarApplied,onAvatarConfirm,returnKey,currentAssetIds}); avatarCurrent.current={avatarTarget,onAvatarApplied,onAvatarConfirm,returnKey,currentAssetIds};
  useEffect(()=>{avatarTicket.current='';setReturnAvailable(false);if(returnKey){const ticket=stored<string>(returnKey,'');if(typeof ticket==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(ticket)){avatarTicket.current=ticket;setReturnAvailable(true);}}},[returnKey]);
  useEffect(()=>{setRemovedItem(null);setRemovedInSession(false);if(!user)return;const saved=stored<Pick<PickerItem,'assetId'|'identity'|'fileName'|'canRemoveFromLibrary'>|null>(`sd2:library-undo:${user.id}`,null);if(saved&&typeof saved.fileName==='string'){const identity=saved.identity??(saved.assetId?`asset:${saved.assetId}`:'');if(typeof identity==='string'&&/^(asset|reference_image|video_task):[a-zA-Z0-9_-]{1,100}$/.test(identity))setRemovedItem({...saved,identity,canRemoveFromLibrary:true});}},[user?.id]);
  useEffect(()=>{
    const receive=async(event:MessageEvent)=>{
      if(event.origin!==location.origin||avatarWindow.current&&event.source!==avatarWindow.current||event.data?.type!=='sd2:avatar-return'||event.data.ticketId!==avatarTicket.current||locked.current||!active.current)return;
      const current=avatarCurrent.current;
      if(!current.avatarTarget)return;
      locked.current=true;setBusy(true);setError('');
      try{
        const receiptKey=`${current.returnKey}:receipt:${avatarTicket.current}`;
        const receipt=stored<{assetId?:string;claimToken?:string}>(receiptKey,{});
        if(receipt.assetId&&receipt.claimToken&&current.currentAssetIds.includes(receipt.assetId)){
          const ack=await fetch('/api/avatar-studio/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'ack',id:avatarTicket.current,...receipt})});if(!ack.ok)throw new Error('原回填已保存，但确认未完成，请重试确认');
        }else{
          const response=await fetch('/api/avatar-studio/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'apply',id:avatarTicket.current,signature:current.avatarTarget.sourceSignature})});const data=await readJsonResponse<{error?:string;localDraft?:boolean;assetId?:string;claimToken?:string;applied?:boolean}>(response);if(!response.ok)throw new Error(data.error||'回填未确认');
          if(data.localDraft&&data.assetId&&data.claimToken){
            const metadata=await fetch(`/api/assets/picker?target=image-studio&scope=mine&types=image&keys=asset:${encodeURIComponent(data.assetId)}`);const payload=await readJsonResponse<PickerResponse>(metadata);const item=payload.items.find(i=>i.assetId===data.assetId);if(!metadata.ok||!item)throw new Error('图片暂不可读取，请在我的素材中重新选择');
            if(avatarCurrent.current.avatarTarget?.sourceSignature!==current.avatarTarget.sourceSignature)throw new Error('原页面已修改，未覆盖新编辑');
            if(!current.onAvatarConfirm)throw new Error('原页面不支持安全回填，请手动选择素材');
            localStorage.setItem(receiptKey,JSON.stringify({assetId:data.assetId,claimToken:data.claimToken}));
            const result=await current.onAvatarConfirm([data.assetId],[{id:data.assetId,type:'image',originalUrl:item.originalUrl,thumbnailUrl:item.thumbnailUrl,fileName:item.fileName,width:item.width,height:item.height}]);const problem=failure(result);if(problem)throw new Error(problem);
            const ack=await fetch('/api/avatar-studio/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'ack',id:avatarTicket.current,assetId:data.assetId,claimToken:data.claimToken})});if(!ack.ok)throw new Error('图片草稿已保存，但返回确认未完成，请重试确认');
          }else {if(avatarCurrent.current.avatarTarget?.sourceSignature!==current.avatarTarget.sourceSignature)throw new Error('原页面已修改，图片已保留，未刷新覆盖新编辑');await current.onAvatarApplied?.();}
        }
        localStorage.removeItem(current.returnKey);setReturnAvailable(false);avatarWindow.current?.postMessage({type:'sd2:avatar-applied',ticketId:avatarTicket.current},location.origin);setNotice('人物图片已添加，没有启动生成。');onClose();}
      catch(e){setError(e instanceof Error?e.message:'回填未确认');}
      finally{locked.current=false;setBusy(false);}
    };
    window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
  },[onClose,onConfirm]);
  const openAvatar=async()=>{
    if(!avatarTarget||locked.current)return;
    const windowRef=window.open('about:blank','_blank');if(!windowRef){setError('浏览器未打开人物工具，请允许本次新窗口');return;}
    avatarWindow.current=windowRef;locked.current=true;setBusy(true);setError('');
    try{const response=await fetch('/api/avatar-studio/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'create',target:avatarTarget})});const data=await readJsonResponse<{id?:string;error?:string}>(response);if(!response.ok||!data.id)throw new Error(data.error||'来路保存失败');localStorage.setItem(returnKey,data.id);avatarTicket.current=data.id;setReturnAvailable(true);windowRef.location.href=`/tools/avatar-studio?ticket=${encodeURIComponent(data.id)}`;}
    catch(e){windowRef.close();setError(e instanceof Error?e.message:'人物工具打开失败');}
    finally{locked.current=false;setBusy(false);}
  };
  const typesKey = (imageOnly || referenceFilter ? ['image'] : acceptedTypes || ['image', 'video', 'audio']).join(',');
  const types = useMemo(() => typesKey.split(',') as AssetType[], [typesKey]);
  const sessionReady = Boolean(hasLoadedUser && !loadingUser && !userLoadError && !sessionChanged && !isClientSessionBlocked() && user);
  const prefsKey = user ? `sd2:resource-picker:v1:${user.id}:${target}:${purpose}` : '';
  const positionScope = `${prefsKey}:${contextKey || 'legacy'}`;
  const recentKey = user ? `sd2:resource-recent:v1:${user.id}:${target}` : '';
  const [prefs, setPrefs] = useState<Preferences>(defaults), [ready, setReady] = useState(false), [query, setQuery] = useState('');
  const [templates, setTemplates] = useState<PickerTemplate[]>([]);
  const templateContextId = templateFilterId(contextTemplateId);
  const [sessionOwner, setSessionOwner] = useState('');
  const [notice, setNotice] = useState(''), [directoryNotice, setDirectoryNotice] = useState('');
  const imports = useRef(new Map<string, PickerItem>()), importOwner = useRef('');
  const uploadReceipts = useRef(new Map<string, UploadedAssetPayload>());
  const [items, setItems] = useState<PickerItem[]>([]), [albums, setAlbums] = useState<PickerAlbum[]>([]), [selected, setSelected] = useState<PickerItem[]>([]), [preview, setPreview] = useState<PickerItem | null>(null);
  const [thumbnailStates, setThumbnailStates] = useState<Record<string, ThumbnailReadState>>({});
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [directoryError, setDirectoryError] = useState(''), [total, setTotal] = useState(0), [hasMore, setHasMore] = useState(false), [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(false), [failedUploads, setFailedUploads] = useState<FailedUploadItem[]>([]), [progress, setProgress] = useState<UploadProgressSnapshot | null>(null), [uploadLabel, setUploadLabel] = useState(''), [container, setContainer] = useState<Element | null>(null), [epoch, setEpoch] = useState(0);
  const dialog = useRef<HTMLDivElement>(null), backdrop = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), browse = useRef<HTMLElement>(null), sourceBar = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const browseSurface = useCallback(() => window.matchMedia('(max-width: 760px)').matches ? browse.current : body.current, []);
  const contextFallback = useRef('');
  const sequence = useRef(0), session = useRef(0), locked = useRef(false), restoring = useRef(false), restoration = useRef(0), initializedKey = useRef('');
  const failedUploadIds = useRef(new WeakMap<File, string>());
  const readingMore = useRef(false);
  const lastVisiblePage = useRef<string | null>(null);
  const browseRevision = useRef(0), consumedFocus = useRef(new Set<string>());
  const [navigation, setNavigation] = useState<{ id: string; revision: number; targetId: string; filterKey: string } | null>(null);
  const filterKey = pickerFilterKey(typesKey, prefs);
  const [loadedFilter, setLoadedFilter] = useState('');
  const active = useRef(open && sessionReady); active.current = open && sessionReady;
  const close = () => { if (locked.current) { setError('上传或添加尚未结束，请等待完成'); return; } onClose(); };
  useDialogDismiss({ open: open && Boolean(container), dialogRef: dialog, dismissSurfaceRef: backdrop, onDismiss: () => preview ? setPreview(null) : close() });

  useEffect(() => {
    if (!open) return;
    const modal = Array.from(document.querySelectorAll('dialog[open]')).reverse().find(d => d.matches(':modal'));
    setContainer(portalContainer || modal || document.body);
  }, [open, portalContainer]);

  useEffect(() => {
    if (!open || hasLoadedUser || loadingUser || sessionChanged || isClientSessionBlocked()) return;
    void refreshUser();
  }, [hasLoadedUser, loadingUser, open, refreshUser, sessionChanged]);

  useEffect(() => {
    if (open) return;
    initializedKey.current = '';
    setReady(false);
    sequence.current++;
    session.current++;
  }, [open]);

  useEffect(() => {
    if (!open || sessionReady) return;
    sequence.current++;
    session.current++;
    locked.current = false;
    setBusy(false);
    setLoading(false);
    setPreview(null);
  }, [open, sessionReady]);

  useEffect(() => {
    if (!open || !sessionReady || !user || !prefsKey) return;
    const ownerKey = `${positionScope}:${typesKey}:${initialSource}:${templateContextId}`;
    if (initializedKey.current === ownerKey && ready && sessionOwner === prefsKey) return;
    if (importOwner.current !== recentKey) { imports.current.clear(); uploadReceipts.current.clear(); importOwner.current = recentKey; }
    const raw = stored<Partial<Preferences>>(prefsKey, {}), next = { ...defaults, source: initialSource as string };
    if (['library', 'favorites', 'recent'].includes(raw.view || '')) next.view = raw.view!;
    if (!referenceFilter && scopes.some(([s]) => s === raw.scope)) next.scope = raw.scope!;
    if (['all', 'uploaded', 'generated', 'other', 'template-image', 'random-person', 'other-generated', 'multiview-output', 'unknown', 'video-generated'].includes(raw.source || '')) next.source = raw.source!;
    if (raw.type === 'all' || types.includes(raw.type as AssetType)) next.type = raw.type!;
    if (typeof raw.query === 'string') next.query = raw.query.slice(0, 160);
    if (raw.sort === 'name') next.sort = 'name';
    for (const field of ['album', 'project'] as const) if (typeof raw[field] === 'string' && /^[a-zA-Z0-9_-]{0,100}$/.test(raw[field]!)) next[field] = raw[field]!;
    if (raw.albumGroup === 'image-shares' && !next.album && !next.project) next.albumGroup = raw.albumGroup;
    next.template = templateFilterId(raw.template);
    // Old v1 positions have no target identity; retain their filter preferences only.
    const position = stored<{ scroll?: unknown; pages?: unknown }>(`${positionScope}:position:v2:${pickerFilterKey(typesKey, next)}`, {});
    if (typeof position.scroll === 'number' && Number.isFinite(position.scroll)) next.scroll = Math.max(0, position.scroll);
    if (typeof position.pages === 'number') next.pages = Math.min(20, Math.max(1, Math.floor(position.pages) || 1));
    for (const field of ['filtersOpen', 'selectionOpen'] as const) if (typeof raw[field] === 'boolean') next[field] = raw[field]!;
    // Opened from a template page: show that template's images first, unless the user chose otherwise for it this session.
    if (templateContextId && templateChoice(prefsKey, templateContextId) !== 'all') {
      next.source = 'template-image'; next.template = templateContextId; next.scroll = 0; next.pages = 1;
    }
    contextFallback.current = templateContextId && next.template === templateContextId ? templateContextId : '';
    browseRevision.current++; setNavigation(null); setRemovedInSession(false);
    restoration.current = next.scroll; restoring.current = true; lastVisiblePage.current = null;
    locked.current = false; setBusy(false);
    setPrefs(next); setQuery(next.query); setSelected([]); setRemovedUploads([]); setRestoredUploadIds([]); setItems([]); setThumbnailStates({}); setAlbums([]); setTemplates([]); setTotal(0); setPreview(null); setFailedUploads([]); setError(''); setDirectoryError(''); setNotice(''); setDirectoryNotice(''); setUploadLabel(''); setProgress(null); setSessionOwner(prefsKey);
    initializedKey.current = ownerKey;
    setReady(true);
    return () => { sequence.current++; session.current++; };
  }, [open, prefsKey, ready, recentKey, sessionOwner, sessionReady, types, typesKey, user?.id, initialSource, positionScope, referenceFilter, templateContextId]);
  useEffect(() => {
    if (!open || !ready) return;
    const viewport = window.visualViewport;
    const updateViewport = () => {
      const width = viewport?.width ?? window.innerWidth;
      backdrop.current?.style.setProperty('--picker-viewport-height', `${viewport?.height ?? window.innerHeight}px`);
      backdrop.current?.style.setProperty('--picker-viewport-top', `${viewport?.offsetTop ?? 0}px`);
      backdrop.current?.style.setProperty('--picker-viewport-width', `${width}px`);
      backdrop.current?.style.setProperty('--picker-viewport-left', `${viewport?.offsetLeft ?? 0}px`);
      backdrop.current?.style.setProperty('--picker-columns', width <= 340 ? '1' : '2');
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, [open, ready, sessionOwner]);
  useEffect(() => {
    const bar = sourceBar.current;
    if (!open || !ready || !bar) return;
    const revealSource = () => {
      const selectedSource = bar.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      if (!selectedSource || !bar.clientWidth) return;
      const bounds = bar.getBoundingClientRect(), selectedBounds = selectedSource.getBoundingClientRect();
      // Only move this horizontal strip; do not scroll the gallery or the page.
      if (selectedBounds.left < bounds.left) bar.scrollLeft += selectedBounds.left - bounds.left;
      else if (selectedBounds.right > bounds.right) bar.scrollLeft += selectedBounds.right - bounds.right;
    };
    revealSource();
    const observer = new ResizeObserver(revealSource);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [open, ready, sessionOwner, prefs.source, prefs.view, typesKey]);
  useEffect(() => { if (!sessionReady || !ready || sessionOwner !== prefsKey) return; const timer = setTimeout(() => setPrefs(p => p.query === query ? p : { ...p, query, pages: 1, scroll: 0 }), 250); return () => clearTimeout(timer); }, [query, ready, sessionOwner, prefsKey, sessionReady]);
  useEffect(() => { if (sessionReady && ready && prefsKey && sessionOwner === prefsKey) { try { localStorage.setItem(prefsKey, JSON.stringify({ ...prefs, scroll: 0, pages: 1 })); localStorage.setItem(`${positionScope}:position:v2:${filterKey}`, JSON.stringify({ scroll: prefs.scroll, pages: prefs.pages })); } catch { /* Storage failure never prevents selection. */ } } }, [prefs, ready, prefsKey, sessionOwner, sessionReady, positionScope, filterKey]);
  const readCursor = useRef<string | null>(null);
  const directoryRevision = useRef({ scope: '', revision: '' });
  const fetchPage = useCallback(async (nextPage: number, after?: string | null): Promise<PickerResponse> => {
    const params = new URLSearchParams({ protocol: 'catalog-paged-v2', scope: prefs.scope, source: prefs.source, types: prefs.type === 'all' ? typesKey : prefs.type, q: prefs.query, view: prefs.view, sort: prefs.sort, target, page: String(nextPage) });
    if (prefs.album) params.set('album', prefs.album); if (prefs.project) params.set('project', prefs.project);
    if (prefs.albumGroup) params.set('albumGroup', prefs.albumGroup);
    if (after) params.set('after', after);
    if (prefs.template && prefs.source === 'template-image') params.set('template', prefs.template);
    if (prefs.view === 'recent') params.set('keys', validKeys(stored(recentKey, [])).join(','));
    const scopeParams = new URLSearchParams(params); scopeParams.delete('page'); scopeParams.delete('after');
    const scope = `${sessionOwner}:${scopeParams}`;
    if ((after || nextPage > 1) && directoryRevision.current.scope === scope && directoryRevision.current.revision) params.set('directory_revision', directoryRevision.current.revision);
    const response = await fetch(`/api/assets/picker?${params}`, { cache: 'no-store' });
    const data = await readJsonResponse<PickerResponse & { error?: string }>(response, { invalidJsonMessage: '素材库服务返回了无效内容，请刷新或重新登录' });
    if (!response.ok) throw Object.assign(new Error(data.error || '素材库读取失败'), { status: response.status });
    directoryRevision.current = { scope, revision: data.protocol === 'catalog-paged-v2' ? data.directoryRevision || '' : '' };
    return data;
  }, [prefs.scope, prefs.source, prefs.template, prefs.type, prefs.query, prefs.view, prefs.sort, prefs.album, prefs.project, prefs.albumGroup, typesKey, target, recentKey, sessionOwner]);
  useEffect(() => {
    if (!open || !sessionReady || !ready || sessionOwner !== prefsKey) return;
    const token = ++sequence.current; setLoading(true); setDirectoryError(''); setItems([]); setLoadedFilter(''); setHasMore(false);
    void (async () => {
      try {
        let batch: PickerItem[] = []; const count = restoring.current ? prefs.pages : 1;
        let after: string | null = null;
        for (let nextPage = 1; nextPage <= count; nextPage++) {
          const data = await fetchPage(nextPage, after); if (token !== sequence.current) return;
          after = data.nextCursor || null; readCursor.current = after;
          batch = Array.from(new Map([...batch, ...data.items].map(item => [item.identity, item])).values()); setAlbums(data.albums); setTemplates(data.templates || []); setTotal(data.total); setPage(data.page); setHasMore(data.hasMore); setDirectoryNotice(data.notice || '');
          if (prefs.template) {
            const template = (data.templates || []).find(t => t.id === prefs.template)
              || (data.templates || []).find(t => t.aliases?.includes(prefs.template));
            if (!template) {
              if (contextFallback.current === prefs.template) { contextFallback.current = ''; setNotice('这个模板还没有生成过图片，已显示全部。'); setPrefs(p => ({ ...p, source: 'all', template: '', pages: 1, scroll: 0 })); return; }
              setPrefs(p => ({ ...p, template: '', pages: 1, scroll: 0 })); return;
            }
            if (template.id !== prefs.template) {
              if (contextFallback.current === prefs.template) contextFallback.current = template.id;
              // Keep the restored position and other filters while replacing a verified historical alias.
              setPrefs(p => p.template === prefs.template ? { ...p, template: template.id } : p); return;
            }
          }
          if (prefs.project && !data.albums.some(a => a.project?.id === prefs.project && a.scope === prefs.scope)) setDirectoryNotice('所选项目暂不可用，原筛选已保留。');
          else if (prefs.album && !data.albums.some(a => a.id === prefs.album && a.scope === prefs.scope)) {
            restoring.current = false; setPrefs(p => ({ ...p, album: '', pages: 1, scroll: 0 })); return;
          }
          if (!data.hasMore) break;
        }
        setItems(batch); setThumbnailStates(current => retryFailedThumbnailStates(current, batch)); setLoadedFilter(filterKey);
      } catch (e) { if (token === sequence.current) setDirectoryError(e instanceof Error ? e.message : '素材库读取失败'); }
      finally { if (token === sequence.current) setLoading(false); }
    })();
    return () => { sequence.current++; };
  }, [open, sessionReady, ready, sessionOwner, prefsKey, fetchPage, epoch]);

  const currentIds = new Set(currentAssetIds), currentRefs = new Set(currentReferenceImageIds);
  const existing = (item: PickerItem) => Boolean(item.assetId && currentIds.has(item.assetId) || item.referenceImageId && currentRefs.has(item.referenceImageId) || imports.current.get(item.identity)?.assetId && currentIds.has(imports.current.get(item.identity)!.assetId!));
  const canSelect = (next: PickerItem[]) => {
    if (maxSelection !== undefined && next.length > maxSelection) return `本次还可添加 ${maxSelection} 个素材`;
    for (const type of types) if (typeLimits?.[type] !== undefined && next.filter(i => i.type === type).length > typeLimits[type]!) return `${labels[type]}还可添加 ${typeLimits[type]} 个`;
    if (next.some(i => !types.includes(i.type))) return '当前用途不接收这种素材'; return '';
  };
  const toggle = (item: PickerItem) => {
    if (busy || existing(item) || item.unavailableReason) return;
    const next = selected.some(s => s.identity === item.identity) ? selected.filter(s => s.identity !== item.identity) : [...selected, item];
    const issue = canSelect(next); if (issue) { setError(issue); return; } setSelected(next); setError('');
  };
  const change = (patch: Partial<Preferences>) => {
    if (templateContextId && ('source' in patch || 'template' in patch)) {
      const source = patch.source ?? prefs.source, template = patch.template ?? prefs.template;
      const isContext = template === templateContextId || templates.some(t => t.id === template && t.aliases?.includes(templateContextId));
      rememberTemplateChoice(prefsKey, templateContextId, source === 'template-image' && isContext ? 'template' : 'all');
    } browseRevision.current++; setNavigation(null); sequence.current++; readingMore.current = false; restoring.current = false; browseSurface()?.scrollTo({ top: 0 }); setPrefs(p => ({ ...p, ...patch, scroll: 0, pages: 1 })); };
  const changeSource = (source: string) => { if (prefs.source !== source) change({ source, template: '' }); };
  const removeItem = async (item: Pick<PickerItem,'assetId'|'identity'|'fileName'|'canRemoveFromLibrary'>, restore = false) => {
    if (!item.canRemoveFromLibrary || !/^(asset|reference_image|video_task):[a-zA-Z0-9_-]{1,100}$/.test(item.identity) || locked.current) return;
    const removalSession = session.current;
    if (!restore && !(await askConfirm(`从我的素材库删除“${item.fileName}”？可以撤销。底层文件、已经添加到任务或图集的引用、已共享内容仍保留；这不是彻底删除。`, { title: '删除素材', confirmLabel: '从我的素材库删除', danger: true }))) return;
    if (!active.current || removalSession !== session.current || locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try {
      if (!restore || !restoredUploadIds.includes(item.identity)) {
        const response = await fetch('/api/assets/library/removal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identity: item.identity, assetId: item.assetId, removed: !restore }) });
        const data = await readJsonResponse<{ error?: string }>(response);
        if (!active.current || removalSession !== session.current) return;
        if (!response.ok) throw new Error(data.error || '操作未确认');
      }
      if (restore && removedUploads.some(value => value.identity === item.identity)) {
        setRestoredUploadIds(old => old.includes(item.identity) ? old : [...old, item.identity]);
        setRemovedItem(null); setRemovedInSession(false);
        try { localStorage.removeItem(`sd2:library-undo:${user!.id}`); } catch { /* Optional local undo hint. */ }
        const fresh = await fetch(`/api/assets/picker?target=${target}&scope=mine&keys=${encodeURIComponent(item.identity)}&types=${typesKey}`, { cache: 'no-store' });
        const metadata = await readJsonResponse<PickerResponse>(fresh);
        if (!active.current || removalSession !== session.current) return;
        const restored = fresh.ok ? metadata.items.find(value => value.identity === item.identity) : undefined;
        if (!restored || restored.unavailableReason) throw new Error('已撤销移出，素材使用权尚未确认；请重新核对，无需重传');
        const next = [...selected.filter(value => value.identity !== restored.identity), restored];
        const issue = canSelect(next);
        if (issue) throw new Error(`已撤销移出；${issue}`);
        setSelected(next); setRemovedUploads(old => old.filter(value => value.identity !== item.identity));
        setRestoredUploadIds(old => old.filter(value => value !== item.identity));
      }
      if (!restore) { setItems(old => old.filter(i => i.identity !== item.identity)); setSelected(old => old.filter(i => i.identity !== item.identity)); imports.current.delete(item.identity); }
      setRemovedInSession(!restore); setRemovedItem(restore ? null : item);if(user){try{if(restore)localStorage.removeItem(`sd2:library-undo:${user.id}`);else localStorage.setItem(`sd2:library-undo:${user.id}`,JSON.stringify({assetId:item.assetId,identity:item.identity,fileName:item.fileName,canRemoveFromLibrary:true}));}catch{setNotice('删除已确认；本机无法记住撤销入口，请在关闭窗口前撤销。');}} setEpoch(v => v + 1);
    } catch (e) { if (active.current && removalSession === session.current) setError(e instanceof Error ? e.message : '操作失败'); }
    finally { if (removalSession === session.current) { locked.current = false; setBusy(false); } }
  };
  const loadMore = async () => {
    if (loading || readingMore.current || loadedFilter !== filterKey || !hasMore) return;
    const token = sequence.current, previousRevision = directoryRevision.current;
    let refreshing = false;
    readingMore.current = true; setLoading(true); setDirectoryError('');
    try {
      let data: PickerResponse, refreshed: PickerItem[] | null = null;
      try { data = await fetchPage(page + 1, readCursor.current); }
      catch (cause) {
        if (!(cause instanceof Error) || !('status' in cause) || cause.status !== 409) throw cause;
        refreshing = true;
        // A fresh cursor cannot be appended to rows from the previous directory revision.
        data = await fetchPage(1);
        if (token !== sequence.current) return;
        refreshed = data.items;
        for (let nextPage = 2; nextPage <= page + 1 && data.hasMore; nextPage++) {
          data = await fetchPage(nextPage, data.nextCursor || null);
          if (token !== sequence.current) return;
          refreshed = Array.from(new Map([...refreshed, ...data.items].map(item => [item.identity, item])).values());
        }
      }
      if (token !== sequence.current) return;
      readCursor.current = data.nextCursor || null;
      setItems(old => refreshed ?? Array.from(new Map([...old, ...data.items].map(item => [item.identity, item])).values()));
      setPage(data.page); setHasMore(data.hasMore); setTotal(data.total); setPrefs(p => ({ ...p, pages: data.page }));
      if (refreshed) { setAlbums(data.albums); setTemplates(data.templates || []); setDirectoryNotice(data.notice || ''); }
    } catch (e) {
      if (token === sequence.current) {
        if (refreshing) directoryRevision.current = previousRevision;
        setDirectoryError(e instanceof Error ? e.message : '读取失败'); throw e;
      }
    } finally { if (token === sequence.current) { readingMore.current = false; setLoading(false); } }
  };
  const pageStorageKey = `${positionScope}:page:v2:${filterKey}`;
  const resultPages = useResultPages({
    items: loadedFilter === filterKey && sessionOwner === prefsKey ? items.map(item => ({ id: item.identity, item })) : [],
    storageKey: pageStorageKey, visible: open && ready && sessionOwner === prefsKey,
    busy: loading || loadedFilter !== filterKey, error: Boolean(directoryError), hasMore: loadedFilter === filterKey && hasMore,
    total: loadedFilter === filterKey ? total : null,
    loadMore, currentId: null,
    navigationIntent: navigation?.filterKey === filterKey ? { ...navigation, scopeKey: pageStorageKey } : null,
  });
  useEffect(() => {
    if (resultPages.restoring || loading) return;
    if (!resultPages.pageItems.length) return;
    const pageKey = `${pageStorageKey}:${resultPages.start}`;
    if (restoring.current) {
      browseSurface()?.scrollTo({ top: restoration.current }); restoring.current = false; lastVisiblePage.current = pageKey; return;
    }
    if (lastVisiblePage.current === pageKey) return;
    lastVisiblePage.current = pageKey;
    browseSurface()?.scrollTo({ top: 0 });
  }, [pageStorageKey, resultPages.start, resultPages.restoring, resultPages.pageItems.length, loading, browseSurface]);
  useEffect(() => {
    if (!open || !ready || !sessionReady || sessionOwner !== prefsKey || !focusIntent || focusIntent.scopeKey !== contextKey) return;
    const key = JSON.stringify([positionScope, focusIntent.id, focusIntent.revision]);
    if (consumedFocus.current.has(key)) return;
    consumedFocus.current.add(key); onFocusIntentConsumed?.(focusIntent.id);
    const identities = validKeys(focusIntent.identities);
    if (!identities.length) return;
    const token = session.current, revision = ++browseRevision.current;
    sequence.current++; readingMore.current = false; restoring.current = false; setNavigation(null);
    void (async () => {
      try {
        const params = new URLSearchParams({ target, scope: 'mine', source: 'all', types: typesKey, keys: identities.join(',') });
        const response = await fetch(`/api/assets/picker?${params}`, { cache: 'no-store' });
        const data = await readJsonResponse<PickerResponse>(response);
        if (!active.current || token !== session.current || revision !== browseRevision.current) return;
        const targetItem = data.items?.find(item => identities.includes(item.identity));
        if (!response.ok || !targetItem) { setNotice('素材已上传，列表信息待核对；原素材和当前选择已保留。'); setEpoch(value => value + 1); return; }
        const next = { ...defaults, filtersOpen: prefs.filtersOpen, selectionOpen: prefs.selectionOpen };
        setPrefs(next); setQuery(''); setPage(1); setItems([]); setLoadedFilter(''); setHasMore(false);
        setNavigation({ id: focusIntent.id, revision, targetId: targetItem.identity, filterKey: pickerFilterKey(typesKey, next) });
        setEpoch(value => value + 1);
      } catch {
        if (active.current && token === session.current && revision === browseRevision.current) { setNotice('素材已上传，列表信息待核对；原素材和当前选择已保留。'); setEpoch(value => value + 1); }
      }
    })();
  }, [open, ready, sessionReady, sessionOwner, prefsKey, positionScope, contextKey, focusIntent?.id, focusIntent?.revision, target, typesKey]);
  const refreshDirectory = (next: Preferences = { ...prefs, query }) => {
    if (locked.current) return;
    // Invalidate in-flight reads before changing the complete filter snapshot.
    sequence.current++; readCursor.current = null;
    resultPages.reset();
    try { localStorage.removeItem(`${positionScope}:page:v2:${pickerFilterKey(typesKey, next)}`); } catch { /* Optional browse position. */ }
    setQuery(next.query); change(next);
    setPage(1); setTotal(0); setHasMore(false); setLoadedFilter(''); setLoading(true);
    setEpoch(value => value + 1);
  };
  const resetFilterPreferences = () => ({ ...defaults, filtersOpen: prefs.filtersOpen, selectionOpen: prefs.selectionOpen });
  const showAllGenerated = () => refreshDirectory({ ...resetFilterPreferences(), source: 'generated' });
  const upload = async (files: File[]) => {
    if (referenceFilter || !onUploadFile || !sessionReady || locked.current || !files.length) return;
    if (files.some(file => !types.includes(file.type.split('/')[0] as AssetType))) { setError(`请选择${types.map(t => labels[t]).join('、')}文件`); return; }
    locked.current = true; setBusy(true); setError(''); setNotice(''); const token = session.current;
    const operationRevision = ++browseRevision.current; sequence.current++; readingMore.current = false; restoring.current = false; setNavigation(null);
    let duplicates = 0;
    try {
      const unique = await uniqueUploadFiles(files); files = unique.files; duplicates = unique.duplicates;
      if (token !== session.current || !active.current) { if (token === session.current) locked.current = false; return; }
      const issue = canSelect([...selected, ...files.map((file, index) => ({ type: file.type.split('/')[0] as AssetType, identity: `upload:${index}` } as PickerItem))]);
      if (issue) throw new Error(issue);
    } catch (cause) { if (token === session.current) { setError(cause instanceof Error ? cause.message : '文件核对失败'); setBusy(false); locked.current = false; setEpoch(value => value + 1); } return; }
    const kinds = files.map(file => file.type.split('/')[0] as AssetType);
    const uploaded: PickerItem[] = [], removed: PickerItem[] = [], failed: FailedUploadItem[] = [], verified = new Set<string>(); let uploadWarning = '';
    for (let index = 0; index < files.length; index++) {
      if (token !== session.current || !active.current) break;
      const file = files[index]; setUploadLabel(`${index + 1}/${files.length} ${file.name}`); setProgress(null);
      let uploadedId: string | undefined;
      try {
        const result = await onUploadFile(file, p => { if (token === session.current) setProgress(p); });
        if (token !== session.current) break;
        const id = typeof result === 'string' ? result : result.id; uploadedId = id;
        if (!id) throw new Error('上传结果缺少素材编号');
        if (typeof result !== 'string') uploadReceipts.current.set(id, result);
        // Keep uploaded IDs even when metadata retrieval fails, so a retry never retransmits them.
        const fallback: PickerItem = { key: `asset:${id}`, identity: `asset:${id}`, assetId: id, id, type: kinds[index], originalUrl: typeof result === 'string' ? '' : result.originalUrl || '', thumbnailUrl: typeof result === 'string' ? null : result.thumbnailUrl || null, fileName: file.name, width: typeof result === 'string' ? null : result.width || null, height: typeof result === 'string' ? null : result.height || null, duration: null, createdAt: new Date().toISOString(), source: 'uploaded' };
        uploaded.push(fallback);
        const response = await fetch(`/api/assets/picker?target=${target}&keys=${encodeURIComponent(`asset:${id}`)}&types=${typesKey}`, { cache: 'no-store' });
        const data = await readJsonResponse<PickerResponse>(response, { invalidJsonMessage: '文件已上传，素材信息读取失败；请重新读取，不必重传' });
        const item = response.ok ? data.items.find(i => i.assetId === id) : undefined;
        if (token !== session.current || !active.current) break;
        if (item) { uploaded[uploaded.length - 1] = item; verified.add(item.identity); }
        else {
          const lookup = await fetch(`/api/assets/library/removal?identities=${encodeURIComponent(fallback.identity)}`, { cache: 'no-store' });
          const metadata = await readJsonResponse<{ states?: LibraryRemovalState[] }>(lookup);
          if (token !== session.current || !active.current) break;
          if (lookup.ok && metadata.states?.some(value => value.identity === fallback.identity && value.status === 'removed')) {
            uploaded.pop(); removed.push({ ...fallback, canRemoveFromLibrary: true });
          } else uploadWarning = '文件已上传，素材使用权尚未确认；添加时会重新核对，无需重传';
        }
      } catch (cause) {
        if (token !== session.current || !active.current) break;
        if (uploadedId) uploadWarning = cause instanceof Error ? cause.message : '文件已上传，素材信息暂时不可用；添加时会重新核对';
        else {
          let id = failedUploadIds.current.get(file);
          if (!id) { id = crypto.randomUUID(); failedUploadIds.current.set(file, id); }
          failed.push({ id, file, ...describeUploadFileError(cause) });
        }
      }
    }
    if (token === session.current) {
      setSelected(old => [...old, ...uploaded.filter(i => !existing(i) && !old.some(o => o.identity === i.identity))]);
      setRemovedUploads(old => Array.from(new Map([...old, ...removed].map(item => [item.identity, item])).values()));
      const targetItem = uploaded.find(item => verified.has(item.identity));
      if (operationRevision === browseRevision.current && targetItem) {
        const next = { ...defaults, filtersOpen: prefs.filtersOpen, selectionOpen: prefs.selectionOpen };
        setPrefs(next); setQuery(''); setPage(1); setLoadedFilter('');
        setNavigation({ id: crypto.randomUUID(), revision: operationRevision, targetId: targetItem.identity, filterKey: pickerFilterKey(typesKey, next) });
      }
      setEpoch(e => e + 1);
      setFailedUploads(old => reconcileUploadFailures(old, files, failed)); setError(uploadWarning); setProgress(null); setUploadLabel(''); setBusy(false);
      setNotice(uploaded.length ? `已上传或复用 ${uploaded.length} 个素材${duplicates ? `，本批 ${duplicates} 个相同文件已合并选择` : ''}；点击“${confirmLabel}”后才会加入。` : '');
      locked.current = false;
    }
  };
  const confirm = async () => {
    if (!sessionReady || locked.current || !selected.length) return;
    const issue = canSelect(selected); if (issue) { setError(issue); return; }
    locked.current = true; setBusy(true); setError('');
    const confirmationSession = session.current;
    try {
      const validated: PickerItem[] = [];
      for (const scope of referenceFilter ? ['mine'] : scopes.map(([s]) => s)) {
        const params = new URLSearchParams({ target, scope, types: typesKey, keys: selected.map(i => i.referenceImageId ? `reference_image:${i.referenceImageId}` : i.key).join(',') });
        for (let p = 1; ; p++) {
          params.set('page', String(p)); const response = await fetch(`/api/assets/picker?${params}`, { cache: 'no-store' });
          const data = await readJsonResponse<PickerResponse>(response, { invalidJsonMessage: '素材权限核对失败，请重试' });
          if (!response.ok) throw new Error('素材权限核对失败，请重试'); validated.push(...data.items); if (!data.hasMore) break;
        }
      }
      const ordered = selected.map(i => validated.find(v => v.identity === i.identity && (!i.referenceImageId || v.referenceImageId === i.referenceImageId)));
      if (referenceFilter) {
        if (!active.current || confirmationSession !== session.current) return;
        if (ordered.some(item => !item)) throw new Error('部分参考图已不可访问，请重新选择');
        const confirmed = ordered.filter((item): item is PickerItem => Boolean(item));
        const result = onConfirmSelection ? await onConfirmSelection(confirmed) : await onConfirm(confirmed.map(item => item.key), confirmed);
        const message = failure(result);
        if (message) throw new Error(message);
        if (active.current && confirmationSession === session.current) onClose();
        return;
      }
      if (ordered.some(i => !i)) {
        const missing = selected.filter((_, index) => !ordered[index]);
        const lookup = await fetch(`/api/assets/library/removal?identities=${encodeURIComponent(missing.map(item => item.identity).join(','))}`, { cache: 'no-store' });
        const metadata = await readJsonResponse<{ states?: LibraryRemovalState[] }>(lookup);
        if (!active.current || confirmationSession !== session.current) return;
        if (!lookup.ok) throw new Error('素材状态暂不可核对，请重新读取；原选择保留');
        const removed = missing.filter(item => metadata.states?.some(value => value.identity === item.identity && value.status === 'removed'));
        if (removed.length) {
          setRemovedUploads(old => Array.from(new Map([...old, ...removed.map(item => ({ ...item, canRemoveFromLibrary: true }))].map(item => [item.identity, item])).values()));
          setSelected(old => old.filter(item => !removed.some(value => value.identity === item.identity)));
          throw new Error('部分素材已从素材库移出，撤销移出后可添加；文件无需重传');
        }
        throw new Error('部分素材已失效或无权使用，请移除后重试');
      }
      const readyItems = ordered as PickerItem[];
      if (readyItems.some(item => item.unavailableReason)) throw new Error('部分素材暂不能用于此处，请移除后重试');
      if (!active.current || confirmationSession !== session.current) return;
      const attachedItems: PickerItem[] = [];
      for (const item of readyItems) {
        if (!item.importUrl) { attachedItems.push(item); continue; }
        const cached = imports.current.get(item.identity);
        if (cached) {
          const response = await fetch(`/api/assets/picker?target=${target}&keys=${encodeURIComponent(cached.key)}&types=${item.type}`, { cache: 'no-store' });
          const data = await readJsonResponse<PickerResponse>(response, { invalidJsonMessage: '素材已导入，信息读取失败；请重试添加，不必重传' });
          if (!active.current || confirmationSession !== session.current) return;
          const owned = response.ok ? data.items.find(i => i.assetId === cached.assetId) : undefined;
          if (!owned) throw new Error('已导入素材暂不可用，请重新读取后重试');
          imports.current.set(item.identity, owned); attachedItems.push(owned); continue;
        }
        // Only existing authorized original/download endpoints are used; preview URLs are never copied.
        setUploadLabel(`准备添加 ${item.fileName}`);
        const response = await fetch(item.importUrl, { cache: 'no-store' });
        if (!response.ok) throw new Error('原素材不可下载或权限已变化，请重试');
        const blob = await response.blob();
        if (!blob.size || !blob.type.startsWith(`${item.type}/`)) throw new Error('原素材文件不可用，请重试');
        if (!active.current || confirmationSession !== session.current) return;
        if (!onUploadFile) throw new Error('此入口不支持导入素材');
        const result = await onUploadFile(new File([blob], item.fileName, { type: blob.type }), p => setProgress(p));
        const id = typeof result === 'string' ? result : result.id;
        if (!id) throw new Error('素材导入结果缺少编号');
        if (!active.current || confirmationSession !== session.current) return;
        if (typeof result !== 'string') uploadReceipts.current.set(id, result);
        const fallback: PickerItem = { ...item, id, assetId: id, referenceImageId: undefined, importUrl: undefined, key: `asset:${id}`, identity: `asset:${id}`, originalUrl: typeof result === 'string' ? '' : result.originalUrl || '' };
        imports.current.set(item.identity, fallback);
        const metadataResponse = await fetch(`/api/assets/picker?target=${target}&keys=${encodeURIComponent(`asset:${id}`)}&types=${item.type}`, { cache: 'no-store' });
        const metadata = await readJsonResponse<PickerResponse>(metadataResponse, { invalidJsonMessage: '素材已导入，信息读取失败；请重试添加，不必重传' });
        if (!active.current || confirmationSession !== session.current) return;
        const owned = metadataResponse.ok ? metadata.items.find(i => i.assetId === id) : undefined;
        const imported = owned || fallback;
        imports.current.set(item.identity, imported); attachedItems.push(imported);
        if (!owned) throw new Error('素材已导入，信息暂不可用；请重试添加，不必重传');
      }
      if (!active.current || confirmationSession !== session.current) return;
      const uniqueItems = attachedItems.filter((item, index, all) => all.findIndex(other => other.identity === item.identity) === index);
      const result = onConfirmSelection ? await onConfirmSelection(uniqueItems) : await onConfirm(uniqueItems.map(i => i.id), uniqueItems);
      const message = failure(result); if (message) throw new Error(message);
      if (active.current && confirmationSession === session.current && onUploadedAssetsConfirmed) {
        const confirmedUploads = uniqueItems.flatMap(item => { const receipt = uploadReceipts.current.get(item.id); return receipt ? [receipt] : []; });
        if (confirmedUploads.length) onUploadedAssetsConfirmed(confirmedUploads);
      }
      if (active.current && confirmationSession === session.current) for (const item of uniqueItems.filter(item => item.type === 'image')) {
        const descriptor = imageDisplaySource(item.originalUrl, 'hd-description');
        if (descriptor === item.originalUrl) continue;
        const url = new URL(descriptor, location.origin); url.searchParams.set('hd-priority', 'recent');
        void fetch(url, { credentials: 'same-origin', cache: 'no-store' }).catch(() => {});
      }
      if (recentKey) { try { localStorage.setItem(recentKey, JSON.stringify([...readyItems.map(i => i.key), ...validKeys(stored(recentKey, []))].filter((k, i, all) => all.indexOf(k) === i).slice(0, 60))); } catch { /* Local recent history is not cloud sync. */ } }
      if (active.current && confirmationSession === session.current) onClose();
    } catch (e) { if (confirmationSession === session.current) setError(e instanceof Error ? e.message : '添加失败，请重试'); }
    finally {
      if (confirmationSession === session.current) { locked.current = false; setBusy(false); setUploadLabel(''); setProgress(null); }
    }
  };

  if (!open || !container) return null;
  if (!sessionReady || !ready || sessionOwner !== prefsKey) {
    const loginHref = `/login?next=${encodeURIComponent(typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}${window.location.hash}`)}`;
    const blockedSession = sessionChanged || isClientSessionBlocked();
    return createPortal(<div ref={backdrop} className={styles.backdrop}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={title} className={styles.dialog}>
        <header className={`${styles.header} exp-heading`}><h2>{title}</h2><div className={styles.commands}><button type="button" aria-label="关闭素材库" title="关闭素材库" onClick={close}><X size={20} /></button></div></header>
        <div className={styles.empty} role={userLoadError ? 'alert' : 'status'}>
          <div>{blockedSession ? '登录状态已变化，当前选择仍保留，请重新登录后继续。' : userLoadError ? userLoadError : hasLoadedUser && !user ? '登录后才能读取素材，当前页面内容不会清除。' : sessionReady ? '正在准备素材库' : '正在确认登录状态'}</div>
          {userLoadError && !blockedSession && <button type="button" disabled={loadingUser} onClick={() => void refreshUser({ force: true })}>重新确认</button>}
          {(blockedSession || hasLoadedUser && !user) && <button type="button" onClick={() => window.location.assign(loginHref)}>前往登录</button>}
        </div>
      </div>
      {productDialog}
    </div>, container);
  }
  const scopedAlbums = albums.filter(a => a.scope === prefs.scope), projects = Array.from(new Map(scopedAlbums.flatMap(a => a.project ? [[a.project.id, a.project] as const] : [])).values());
  const selectedCounts = { image: selected.filter(i => i.type === 'image').length, video: selected.filter(i => i.type === 'video').length, audio: selected.filter(i => i.type === 'audio').length };
  const availableScopes = scopes.filter(([s]) => s === 'mine' || !referenceFilter && albums.some(a => a.scope === s));
  const generatedLabel = '生成的';
  const generatedViewNotice = prefs.source === 'generated' && prefs.view !== 'library'
    ? prefs.view === 'favorites' ? '当前仅显示我喜欢的生成素材' : '当前仅显示本账号在本浏览器最近用过的生成素材' : '';
  const sourceLabels: Record<string, string> = { uploaded: '上传的', generated: generatedLabel, 'template-image': '模板生图', 'random-person': '随机人物', 'other-generated': '其他生成', 'multiview-output': '3D多视图' };
  const filters: ExperienceFilter[] = [
    ...(prefs.query ? [{ id: 'query', label: `搜索：${prefs.query}`, remove: () => { setQuery(''); change({ query: '' }); } }] : []),
    ...(prefs.scope !== 'mine' ? [{ id: 'scope', label: scopes.find(([scope]) => scope === prefs.scope)?.[1] || '所选范围', remove: () => change({ scope: 'mine', album: '', project: '', albumGroup: '' }) }] : []),
    ...(prefs.source !== 'all' ? [{ id: 'source', label: sourceLabels[prefs.source] || '所选来源', remove: () => changeSource('all') }] : []),
    ...(prefs.album ? [{ id: 'album', label: scopedAlbums.find(album => album.id === prefs.album)?.name || '所选图集暂不可用', remove: () => change({ album: '' }) }] : []),
    ...(prefs.albumGroup ? [{ id: 'albumGroup', label: '分享图片', remove: () => change({ albumGroup: '' }) }] : []),
    ...(prefs.project ? [{ id: 'project', label: projects.find(project => project.id === prefs.project)?.name || '所选项目暂不可用', remove: () => change({ project: '' }) }] : []),
    ...(prefs.type !== 'all' ? [{ id: 'type', label: labels[prefs.type as AssetType], remove: () => change({ type: 'all' }) }] : []),
    ...(prefs.source === 'template-image' && prefs.template ? [{ id: 'template', label: templates.find(template => template.id === prefs.template)?.name || '所选模板暂不可用', remove: () => change({ template: '' }) }] : []),
    ...(prefs.sort !== 'newest' ? [{ id: 'sort', label: '按名称', remove: () => change({ sort: 'newest' }) }] : []),
  ];
  const activeFilterCount = filters.length;
  const selectionDetails = [
    currentCount ? `已添加 ${currentCount} 项` : '',
    maxSelection !== undefined ? `还可添加 ${Math.max(0, maxSelection - selected.length)} 项` : '',
    types.length > 1 ? types.flatMap(t => typeLimits?.[t] !== undefined ? [`${labels[t]}还可选 ${Math.max(0, typeLimits[t]! - selectedCounts[t])}`] : selectedCounts[t] ? [`${labels[t]} ${selectedCounts[t]}`] : []).join(' · ') : '',
  ].filter(Boolean).join(' · ');
  const imageShareAlbums = scopedAlbums.filter(album => isImageShareAlbum(album.id));
  const collectionAlbums = scopedAlbums.filter(album => !isImageShareAlbum(album.id) || album.name !== '分享的图片' || album.count > 1);
  const albumOptions = [
    { value: '', label: '全部图集与项目', group: '' },
    ...collectionAlbums.map(album => ({ value: `album:${album.id}`, label: album.name, count: album.count, group: '图集' })),
    ...projects.map(project => ({ value: `project:${project.id}`, label: project.name, group: '项目' })),
    ...(imageShareAlbums.length ? [{ value: 'group:image-shares', label: '分享图片', group: '分享' }] : []),
    ...(prefs.album && isImageShareAlbum(prefs.album) && !collectionAlbums.some(album => album.id === prefs.album) ? [{ value: `album:${prefs.album}`, label: '上次查看的单图分享', group: '分享' }] : []),
  ];
  const rememberScroll = (element: HTMLElement) => {
    if (!restoring.current && element === browseSurface()) setPrefs(p => ({ ...p, scroll: element.scrollTop }));
  };
  return createPortal(<div ref={backdrop} className={styles.backdrop}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={title} className={`${styles.dialog} ${expanded ? styles.expanded : ''}`}
      onDragOver={e => { if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); void upload(Array.from(e.dataTransfer.files)); }}
      onPaste={e => { const files = Array.from(e.clipboardData.items).filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).filter((f): f is File => !!f); if (files.length) { e.preventDefault(); e.stopPropagation(); void upload(files); } }}>
      <header className={`${styles.header} exp-heading`}><h2>{title}</h2><div className={styles.commands}>
        {avatarTarget && types.includes('image') && isNavItemVisible({label:'人物生成',href:'/tools/avatar-studio',imageStudioOnly:true},user) && <button type="button" aria-label="生成人物" disabled={busy||avatarTarget.capacity<1} onClick={()=>void openAvatar()}><ImageIcon size={18}/><span>生成人物</span></button>}
        {returnAvailable&&avatarTarget&&<button type="button" disabled={busy} onClick={()=>{avatarWindow.current=window.open(`/tools/avatar-studio?ticket=${encodeURIComponent(avatarTicket.current)}`,'_blank');}}>继续上次人物回填</button>}
        <button type="button" className={styles.expandWindow} title={expanded ? '收起窗口' : '展开窗口'} aria-label={expanded ? '收起窗口' : '展开窗口'} onClick={() => setExpanded(v => !v)}>{expanded ? <Minimize size={18} /> : <Maximize size={18} />}</button>
        <button type="button" aria-label="关闭素材库" title="关闭素材库" onClick={close}><X size={20} /></button>
      </div></header>
      <input hidden ref={input} type="file" accept={types.map(t => `${t}/*`).join(',')} multiple={maxSelection !== 1} onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; void upload(files); }} />
      <div className={styles.topbar}><nav className={styles.tabs} aria-label="浏览素材">{([['library', '素材库'], ['favorites', '我的喜欢'], ['recent', '最近使用']] as const).map(([view, label]) => <button key={view} type="button" aria-pressed={prefs.view === view} onClick={() => change({ view })}>{label}</button>)}</nav><label className={styles.search}><Search size={18} /><input type="search" aria-label="搜索素材名称、图集" placeholder="搜索素材名称、图集" value={query} maxLength={160} onChange={e => { browseRevision.current++; setNavigation(null); setQuery(e.target.value); }} /></label><button type="button" className={styles.filterToggle} aria-expanded={prefs.filtersOpen} aria-controls={`${pickerId}-filters`} onClick={() => { if (!prefs.filtersOpen) browseSurface()?.scrollTo({ top: 0 }); setPrefs(p => ({ ...p, filtersOpen: !p.filtersOpen })); }}><SlidersHorizontal size={17} /><span>筛选{activeFilterCount ? ` ${activeFilterCount}` : ''}</span></button></div>
      <div className={styles.layout}><section ref={browse} className={styles.main} aria-label="素材目录" onScroll={e => { if (e.target === e.currentTarget) rememberScroll(e.currentTarget); }} onWheel={() => { restoring.current = false; }} onTouchStart={() => { restoring.current = false; }}>
        <div className={styles.filters}>
          <div className={styles.sourceControl} role="group" aria-label="素材来源"><span>来源</span><div ref={sourceBar} className={styles.sourceSegments}>
            <button type="button" aria-pressed={prefs.source === 'all'} onClick={() => changeSource('all')}>全部来源</button>
            <button type="button" aria-pressed={prefs.source === 'uploaded'} onClick={() => changeSource('uploaded')}>上传的</button>
            <button type="button" aria-pressed={prefs.source === 'generated'} onClick={() => changeSource('generated')}>{generatedLabel}</button>
            {types.includes('image') && <>
              <button type="button" aria-pressed={prefs.source === 'template-image'} onClick={() => changeSource('template-image')}>模板生图</button>
              <button type="button" aria-pressed={prefs.source === 'random-person'} onClick={() => changeSource('random-person')}>随机人物</button>
              <button type="button" aria-pressed={prefs.source === 'other-generated'} onClick={() => changeSource('other-generated')}>其他生成</button>
              <button type="button" aria-pressed={prefs.source === 'multiview-output'} onClick={() => changeSource('multiview-output')}>3D多视图</button>
              <button type="button" aria-pressed={prefs.source === 'unknown'} onClick={() => changeSource('unknown')}>来源待识别</button>
            </>}
            {types.includes('video') && <button type="button" aria-pressed={prefs.source === 'video-generated'} onClick={() => changeSource('video-generated')}>视频生成</button>}
            <button type="button" aria-pressed={prefs.source === 'other'} onClick={() => changeSource('other')}>其他素材</button>
          </div></div>
          <div className={styles.catalogControls}>
            <label className={styles.scopeControl}><span>范围</span><select aria-label="素材范围" value={prefs.scope} onChange={e => change({ scope: e.target.value as PickerScope, album: '', project: '', albumGroup: '' })}>{availableScopes.map(([scope, label]) => <option key={scope} value={scope}>{label}</option>)}{!availableScopes.some(([scope]) => scope === prefs.scope) && <option value={prefs.scope}>此范围已不可用</option>}</select></label>
            <ResourceLibraryAlbumFilter key={`${sessionOwner}:${prefs.scope}`} options={albumOptions} value={prefs.album ? `album:${prefs.album}` : prefs.project ? `project:${prefs.project}` : prefs.albumGroup ? 'group:image-shares' : ''} onChange={value => { const [kind, id = ''] = value.split(':'); change({ album: kind === 'album' ? id : '', project: kind === 'project' ? id : '', albumGroup: kind === 'group' ? 'image-shares' : '' }); }} />
            {prefs.source === 'template-image' && <label className={styles.sortControl}><span>模板</span><select aria-label="具体模板" value={prefs.template} onChange={e => change({ template: e.target.value })}><option value="">全部模板</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
          </div>
          <div id={`${pickerId}-filters`} className={`${styles.filterDetails} ${prefs.filtersOpen ? styles.filterDetailsOpen : ''}`}>
          {types.length > 1 && <div className={`${styles.segments} ${styles.typeSegments}`} aria-label="素材类型">{['all', ...types].map(t => <button key={t} type="button" aria-pressed={prefs.type === t} onClick={() => change({ type: t })}>{t === 'all' ? '全部' : labels[t as AssetType]}</button>)}</div>}
          <label className={styles.sortControl}><span>排序</span><select aria-label="排序" value={prefs.sort} onChange={e => change({ sort: e.target.value })}><option value="newest">最新添加</option><option value="name">名称</option></select></label>
          <button type="button" className={styles.refreshDirectory} disabled={busy || loading} onClick={() => refreshDirectory()}>刷新列表</button>
          <button type="button" className={styles.resetFilter} title="重置筛选和浏览位置" aria-label="重置筛选和浏览位置" disabled={busy} onClick={() => refreshDirectory(resetFilterPreferences())}><RotateCcw size={16} /><span className={styles.mobileResetLabel}>重置</span></button>
          </div>
          <FilterSummary filters={filters} disabled={busy} clear={() => refreshDirectory({ ...resetFilterPreferences(), view: prefs.view })} />
        </div>
        {generatedViewNotice && <div className={styles.generatedScope}><span>{generatedViewNotice}</span><button type="button" disabled={busy} onClick={showAllGenerated}>查看我的全部生成</button></div>}
        {uploadLabel && <UploadProgressIndicator busy label={progress?.label || '准备上传'} detail={uploadLabel} percent={progress?.percent} />}
        {directoryNotice && <div role="status" className={styles.notice}>{directoryNotice}</div>}
        {notice && <div role="status" className={styles.notice}>{notice}</div>}
        {removedItem && <div role={removedInSession ? 'status' : undefined} className={styles.notice}>{removedInSession ? '已从我的素材库移出，文件和已有引用保留。' : `上次移出：${removedItem.fileName}`}<button type="button" disabled={busy} onClick={() => void removeItem(removedItem, true)}>{removedInSession ? '撤销移出' : '撤销上次移出素材库'}</button></div>}
        {removedUploads.map(item => <div key={item.identity} role="status" className={`${styles.notice} ${styles.removedUpload}`}><span>{item.fileName}{restoredUploadIds.includes(item.identity) ? '已撤销移出，等待核对。' : '已从素材库移出。'}</span><button type="button" disabled={busy} onClick={() => void removeItem(item, true)}><RotateCcw size={14} />{restoredUploadIds.includes(item.identity) ? '重新核对并选择' : '撤销移出并选择'}</button></div>)}
        {error && <div role="alert" className={styles.error}>{error}</div>}
        {(directoryError || resultPages.navigationIssue) && <div role="alert" className={styles.error}>{directoryError || resultPages.navigationIssue}<button type="button" disabled={busy || loading} onClick={() => { setDirectoryError(''); resultPages.retry(); if (directoryError || !resultPages.restoring || !hasMore) setEpoch(v => v + 1); }}>{!directoryError && resultPages.restoring && hasMore ? '继续翻页' : '重新读取'}</button>{resultPages.restoring && directoryError && <button type="button" disabled={busy || loading} onClick={() => { resultPages.retry(); setEpoch(v => v + 1); }}>刷新目录</button>}</div>}
        {!!failedUploads.length && <div role="alert" className={styles.uploadFailures}>{failedUploads.map(failure => <div key={failure.id} className={styles.uploadFailure}>
          <span><strong>{failure.file.name}</strong><small>{failure.message}</small></span>
          <span className={styles.uploadFailureActions}>{failure.recovery !== 'none' && <button type="button" disabled={busy} aria-label={`${failure.recovery === 'query' ? '核对原上传' : failure.recovery === 'resume' || failure.code === 'RAW_UPLOAD_NOT_ACCEPTED' ? '继续上传' : '重试上传'}：${failure.file.name}`} onClick={() => void upload([failure.file])}>{failure.recovery === 'query' ? '核对原上传' : failure.recovery === 'resume' || failure.code === 'RAW_UPLOAD_NOT_ACCEPTED' ? '继续上传' : '重试上传'}</button>}<button type="button" disabled={busy} aria-label={`移除失败文件：${failure.file.name}`} onClick={() => setFailedUploads(old => removeUploadFailure(old, failure.id))}>移除</button></span>
        </div>)}</div>}
        <div ref={body} className={styles.body} aria-busy={loading} onScroll={e => rememberScroll(e.currentTarget)} onWheel={() => { restoring.current = false; }} onTouchStart={() => { restoring.current = false; }}>
          <div ref={resultPages.gridRef} className={styles.grid}>{resultPages.pageItems.map(({ item }) => { const order = selected.findIndex(s => s.identity === item.identity), inUse = existing(item);
            const storedThumbnailState = thumbnailStates[item.identity];
            const thumbnailState = storedThumbnailState?.source === item.thumbnailUrl ? storedThumbnailState : { source: item.thumbnailUrl, status: 'loading' as const, attempt: 0 };
            const setThumbnailStatus = (status: ThumbnailReadState['status']) => setThumbnailStates(current => {
              const existingState = current[item.identity];
              const latest = existingState?.source === item.thumbnailUrl ? existingState : thumbnailState;
              return latest.status === status ? current : { ...current, [item.identity]: { ...latest, status } };
            });
            const retryThumbnail = () => setThumbnailStates(current => {
              const existingState = current[item.identity];
              const latest = existingState?.source === item.thumbnailUrl ? existingState : thumbnailState;
              return { ...current, [item.identity]: { ...latest, status: 'loading', attempt: latest.attempt + 1 } };
            });
            return <article key={item.identity} className={`${styles.card} ${order >= 0 ? styles.selected : ''}`}>
            <div className={styles.cover} data-reaction-surface>
            <PickerThumbnailSelection item={item} busy={busy} inUse={inUse} order={order} state={thumbnailState}
              onStateChange={setThumbnailStatus} onToggle={() => toggle(item)} onRetry={retryThumbnail} />
            {!referenceFilter && item.canRemoveFromLibrary && <button type="button" className={styles.removeButton} title="从我的素材库删除" aria-label={`从我的素材库删除：${selectionName(item)}`} disabled={busy} onClick={() => void removeItem(item)}><Trash2 size={17} /></button>}
            <button type="button" className={styles.preview} title={item.type === 'image' ? '放大图片' : `播放${labels[item.type]}`} aria-label={`${item.type === 'image' ? '放大' : '播放'}${item.fileName}`} onClick={() => setPreview(item)}>{item.type === 'image' ? <ZoomIn size={17} /> : <Play size={20} fill="currentColor" />}</button>
            {item.type !== 'image' && <span className={styles.duration}>{item.duration != null ? durationText(item.duration) : '时长未知'}</span>}
            {!referenceFilter && <span className={styles.cardReactions}><ContentReactions contentKey={item.key} favoriteOnly imageSharing={false} onChange={() => { if (prefs.view === 'favorites') setEpoch(v => v + 1); }} /></span>}
            </div>
            <div className={styles.meta}><strong title={selectionName(item)}>{selectionName(item)}</strong>{item.unavailableReason && <small className={styles.compatibility}>{item.unavailableReason}</small>}
              <small>{item.generationOrigin?.label || (item.source === 'uploaded' ? '上传的' : '其他素材')}</small>
              <details className={styles.cardDetails}><summary>详情</summary><small className={styles.originalName}>{item.fileName}</small><small>{item.source === 'generated' ? '生成' : item.source === 'uploaded' ? '上传' : '图集'}{item.width && item.height ? ` · ${item.width} × ${item.height}` : ''} · <RelativeTime value={item.createdAt} /></small></details>
            </div>
          </article>; })}</div>
          {loading && <div className={styles.empty} role="status">正在读取素材</div>}{!loading && !directoryError && !resultPages.navigationIssue && loadedFilter === filterKey && !items.length && <ExperienceEmpty className={styles.empty} title={prefs.view === 'recent' ? '还没有匹配的最近素材' : '没有符合条件的素材'} description={filters.length ? '可以移除筛选，已选素材会继续保留。' : '可以上传素材，或切换来源查看。'}>
            {filters.length > 0 && <button type="button" disabled={busy} onClick={() => refreshDirectory({ ...resetFilterPreferences(), view: prefs.view })}>清除筛选</button>}
            {prefs.view === 'recent' && <button type="button" disabled={busy} onClick={() => change({ view: 'library' })}>打开素材库</button>}
          </ExperienceEmpty>}
          <div className={styles.more}><span>{loadedFilter === filterKey ? `${total} 个素材` : loading ? '正在读取目录' : '目录尚未读取成功'}</span><nav className={styles.pagination} aria-label="素材分页" onPointerDown={() => { browseRevision.current++; }} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") browseRevision.current++; }}>
            <button type="button" title="回到第一页" aria-label="回到第一页素材" disabled={loading || busy || (!resultPages.start && !resultPages.restoring)} onClick={resultPages.reset}><ChevronFirst size={17} /></button>
            <button type="button" title="上一页" aria-label="上一页素材" disabled={!resultPages.start || loading || busy || (resultPages.restoring && !directoryError && !resultPages.navigationIssue)} onClick={resultPages.previous}><ChevronLeft size={17} /></button>
            <span role="status">第 {resultPages.page}{resultPages.pages === null ? ' 页，仍有更多' : ` / ${resultPages.pages} 页`}{resultPages.restoring && !resultPages.navigationIssue && !directoryError ? '，正在读取目标页' : ''}</span>
            <button type="button" title="下一页" aria-label="下一页素材" disabled={!resultPages.canNext || loading || busy || resultPages.restoring} onClick={resultPages.next}><ChevronRight size={17} /></button>
            <button type="button" title="最后一页" aria-label="最后一页素材" disabled={!resultPages.canLast || loading || busy || resultPages.restoring} onClick={resultPages.last}><ChevronLast size={17} /></button>
          </nav></div>
        </div>
      </section></div>
      <footer className={styles.footer}>{!referenceFilter && <button type="button" className={styles.uploadAction} disabled={busy || maxSelection === 0} onClick={() => input.current?.click()}><Upload size={18} /><span>上传素材</span></button>}<div className={styles.count}><strong>已选 {selected.length} 项</strong><small>{selectionDetails}</small></div>
        {types.some(type => typeLimits?.[type] !== undefined) && <small className={styles.mobileLimits}>{types.filter(type => typeLimits?.[type] !== undefined).map(type => `${labels[type]} ${selectedCounts[type]}/${typeLimits![type]}`).join(' · ')}</small>}
        <button type="button" className={styles.selectionToggle} aria-expanded={prefs.selectionOpen} aria-controls={`${pickerId}-selection`} onClick={() => setPrefs(p => ({ ...p, selectionOpen: !p.selectionOpen }))}><span>已选 {selected.length}</span><ChevronDown size={16} /></button>
        <div id={`${pickerId}-selection`} className={`${styles.selectionPanel} ${prefs.selectionOpen ? styles.selectionPanelOpen : ''}`}><small className={styles.selectionDetails}>{selectionDetails}</small><div className={styles.selection}>{selected.map((item, index) => <div key={item.identity} className={styles.selectedThumb} title={item.fileName}><Thumbnail item={item} /><span>{index + 1}</span><button type="button" disabled={busy} aria-label={`移除${item.fileName}`} onClick={() => toggle(item)}><X size={13} /></button></div>)}</div></div>
        <div className={`${styles.footerActions} exp-dialog-actions`}><button type="button" className={styles.cancelAction} disabled={busy} onClick={close}>取消</button><button type="button" className={styles.primary} disabled={busy || !selected.length || !!canSelect(selected)} onClick={() => void confirm()}>{busy && !uploadLabel ? referenceFilter ? '正在核对' : '正在添加' : `${confirmLabel}${selected.length ? `（${selected.length}）` : ''}`}</button></div>
      </footer>
    </div>
    {preview && (preview.type === 'image' ? renderImagePreview ? renderImagePreview({ src: preview.previewUrl || preview.originalUrl, alt: selectionName(preview), onClose: () => setPreview(null) }) : <ZoomableImagePreview contentKey={preview.key} src={preview.previewUrl || preview.originalUrl} thumbnailSrc={preview.thumbnailUrl || undefined} alt={selectionName(preview)} fileName={preview.fileName} safeDetails={{ width: preview.width || undefined, height: preview.height || undefined, fileSize: preview.fileSize ?? undefined }} onClose={() => setPreview(null)} /> : <MediaPreview contentKey={preview.key} src={preview.previewUrl || preview.originalUrl} type={preview.type} title={preview.fileName} poster={preview.thumbnailUrl || undefined} onClose={() => setPreview(null)} />)}
    {productDialog}
  </div>, container);
}
