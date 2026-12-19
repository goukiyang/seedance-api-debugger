'use client';
import { imageStudioPricingChannelId } from '@/lib/image-studio/channels';
import { usePricingModelAvailability } from '@/lib/pricing/use-model-availability';
import { validVideoPricingAmount } from '@/lib/pricing-client';
import { formatImageUiCredits, imageUiQuotePriceText, validImageUiQuote, imageUiQuoteFields, type ImageUiQuote } from '@/app/image-studio/use-studio-batch';
import { studioOutputMismatchDisposition } from '@/lib/image-studio/dimension-mismatch';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, Dice5, Download, Lock, Unlock, Save, Trash2, RotateCcw, UserRound, ImagePlus } from 'lucide-react';
import { useProductDialog } from '@/components/useProductDialog';
import { RelativeTime } from '@/components/RelativeTime';
import { ImageUsageProjectSelect, useImageUsageProject } from '@/components/ImageUsageProjectSelect';
import { ZoomableImagePreview } from '@/components/ZoomableImagePreview';
import { GenerationCompletionSettings, useGenerationCompletionTarget, watchGenerationCompletion } from '@/components/GenerationCompletion';
import type { ResultNavigationIntent } from '@/components/useResultPages';

import { useMaterialArrival } from '@/components/useMaterialArrival';
import { ResourceLibraryPicker } from '@/components/ResourceLibraryPicker';
import { StudioReferenceGrid } from '@/app/image-studio/reference-grid';
import { uploadFileAsAsset, type UploadProgressHandler, type UploadedAssetPayload, type UploadProgressSnapshot } from '@/lib/http/file-upload';
import { UploadProgressIndicator } from '@/components/UploadProgressIndicator';
import type { PickerResponse } from '@/lib/assets/picker-types';
import { MAX_REFERENCE_IMAGES } from '@/lib/image-studio/limits';
import { usePageExitRisk } from '@/lib/hooks/page-exit-guard';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { readJsonResponse } from '@/lib/http/json-response';
import { catalog, fieldLabels, quickFields } from '@/lib/avatar-random/catalog';
import { AVATAR_COMPILER_VERSION, AVATAR_PARSER_VERSION, emptyRules, type AvatarPlan, type AvatarRecord, type AvatarRules, type DescriptionInterpretation } from '@/lib/avatar-random/types';
import { avatarRulesSignature, effectiveConditions } from '@/lib/avatar-random/intent';
import { avatarLayout, avatarOutputCount, isAvatarSheet, avatarSheetSize, avatarSheetLabel, avatarCellLabel } from '@/lib/avatar-random/layout';
import type { DescriptionStatus } from '@/lib/avatar-random/description-parser';
import { IMAGE_STUDIO_MODELS, IMAGE_STUDIO_MODEL_LABELS, IMAGE_STUDIO_MODEL_QUALITY_OPTIONS, IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS, imageStudioNewQualityOptions, imageStudioQualityLabel } from '@/lib/image-studio/model-catalog';
import { AvatarSheetPreview, downloadAvatarCell } from './sheet-preview';
import { GeneratedImageResults, type GeneratedImageResult } from '@/components/GeneratedImageResults';
import type { ImageBillingView } from '@/lib/image-studio/billing-contract';
import { imageBillingPending } from '@/lib/image-studio/billing-contract';
import { useImageBillingRefresh } from '@/lib/hooks/use-image-billing-refresh';
import { imageStudioChannelIssue, imageStudioChannelModel, imageStudioChannelModels, imageStudioChannelReadyForModel, imageStudioChannelUnitCredits, imageStudioEffectiveChannelId, imageStudioUsesLegacyRoute, normalizeImageStudioChannels, useImageStudioChannel, type ImageStudioChannels } from '@/lib/image-studio/channels';
import { ImageGenerationChannelSelect } from '@/components/ImageGenerationChannelSelect';
import { handImageDownloadToBrowser } from '@/lib/media/native-download';
import styles from './studio.module.css';
type Task = { id: string; ordinal: number; status: string; resultDisposition?: string | null; error?: string | null; billing?: ImageBillingView | null; snapshot?: { imageChannelLabel?: string | null; imageSupplierName?: string | null } | null; asset: { id: string; original_url: string; thumbnail_url?: string | null; file_name?: string; mime_type?: string | null } | null };
function hasReturnedImage(task: Task | null | undefined): task is Task & { asset: NonNullable<Task['asset']> } {
  return Boolean(task?.asset) && (task!.status === 'succeeded' || studioOutputMismatchDisposition(task!.resultDisposition));
}
function taskLabel(task: Task) {
  if (studioOutputMismatchDisposition(task.resultDisposition) && task.asset) return '图片已返回';
  if ((task.status === 'failed' || task.status === 'uncertain') && task.error) return task.error;
  return statusLabel[task.status] || '状态待确认';
}
type Payload = { total: number; records: AvatarRecord[]; recentConfigs:AvatarRecord[];recordTasks:Record<string,Task>; nextCursor?: string | null; settings: { model: string; revision: number; prices: Record<string, number | null>; imageChannels?: unknown; billingReadiness?: { models: Record<string, { ready: boolean }> } } };
type AvatarImageQuote = ImageUiQuote & { billingQuoteId: string | null };
type CachedAvatarImageQuote = { planId: string; parameters: string; quote: AvatarImageQuote };
const statusLabel: Record<string, string> = { queued: '排队中', running: '生成中', succeeded: '图片已保存，待人工确认', failed: '生成失败', uncertain: '受理未知，请先查询' };
const descriptionDiagnosticLabels: Record<string, string> = {
  musk_api_not_configured: '文字理解服务未就绪', musk_api_upstream_error: '文字理解服务返回错误',
  musk_api_invalid_response: '文字理解服务回复无法读取', musk_api_empty_content: '文字理解服务没有返回有效内容',
  musk_api_timeout: '等待文字理解回复超时', musk_api_request_failed: '连接文字理解服务失败',
};
const descriptionPhaseLabels: Record<string, string> = {
  awaiting_headers: '等待服务响应', reading_body: '读取服务回复', parsing: '检查服务回复', completed: '已收到回复',
};
function descriptionInterpretationLabel(value?: DescriptionInterpretation) {
  if (value?.mode === 'original' && value.source === 'original-description') return '按原描述生成';
  if (value?.mode === 'parsed' && value.source === 'saved-reply') return '使用已保存的文字回复';
  return '';
}
async function avatarApi<T>(body?: unknown, query = '') { const response = await fetch(`/api/avatar-studio${query}`, { method: body ? 'POST' : 'GET', cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }); const data = await readJsonResponse<T & { error?: string; parse?: DescriptionStatus }>(response); if (!response.ok) throw Object.assign(new Error(data.error || '操作未确认'),{status:response.status,parse:data.parse}); return data; }
export function avatarPlanChannelMatches(plan: Pick<AvatarPlan, 'model' | 'channelId' | 'imageChannel'> & Partial<Pick<AvatarPlan, 'quality'>>,
  channels: ImageStudioChannels, requestedChannelId: string) {
  if ((plan.channelId || 'original') !== requestedChannelId) return false;
  const effective = imageStudioEffectiveChannelId(channels, plan.model, requestedChannelId, plan.quality);
  return plan.imageChannel ? plan.imageChannel.channelId === effective : effective === 'original';
}
export default function AvatarStudio({ ownerId, management, ticketId }: { ownerId: string; management?: boolean; ticketId?: string }) {
  const { isAvailable: modelAvailable, reason: modelAvailabilityReason } = usePricingModelAvailability();
  const usageProject = useImageUsageProject(ownerId, 'avatar-studio');
  function api<T>(body?: unknown, query = '') {
    const value = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
    const scoped = value && ['prepare', 'quote', 'billing-quote', 'submit'].includes(String(value.action));
    if (scoped && !usageProject.ready) return Promise.reject(new Error('正在恢复当前项目选择，请稍候'));
    return avatarApi<T>(scoped ? { ...value, projectId: usageProject.projectId } : body, query);
  }
  const { confirm, prompt: askName, productDialog } = useProductDialog();
  const { refreshCredits } = useAppSession();
  const key = `sd2:avatar-studio:v1:${ownerId}`;
  const [rules, setRules] = useState<AvatarRules>(emptyRules), [plan, setPlan] = useState<AvatarPlan | null>(null), [tasks, setTasks] = useState<Task[]>([]), [records, setRecords] = useState<AvatarRecord[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [model, setModel] = useState(IMAGE_STUDIO_MODELS[0] as string), [quality, setQuality] = useState('auto'), [resolution, setResolution] = useState('1K');
  const [imageChannels, setImageChannels] = useState<unknown>(null);
  const [prices, setPrices] = useState<Record<string, number | null>>({}), [index, setIndex] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [ready, setReady] = useState(false), [advanced, setAdvanced] = useState(false), [tab, setTab] = useState<'config' | 'character' | 'result'>(management ? 'config' : 'result'), [deleted, setDeleted] = useState(false), [pending, setPending] = useState(false);
  const [billingQuote, setBillingQuote] = useState<CachedAvatarImageQuote | null>(null);
  const [billingReadiness, setBillingReadiness] = useState<Payload['settings']['billingReadiness']>();
  const imageChannel = useImageStudioChannel(ownerId, 'avatar-studio', imageChannels, Boolean(imageChannels), { model, quality });
  const selectedChannelModel = imageStudioChannelModel(imageChannel.channel, model);
  const pricingBySpecification = selectedChannelModel?.pricingBySpecification === true;
  const legacyImageRoute = imageStudioUsesLegacyRoute(imageChannel.channels, model, imageChannel.channelId);
  const effectiveImageChannelId = imageStudioEffectiveChannelId(imageChannel.channels, model, imageChannel.channelId, quality);
  const channelModels = imageStudioChannelModels(imageChannel.channels, IMAGE_STUDIO_MODELS);
  const modelChoices = channelModels.filter(item => modelAvailable('image', item));
  const qualityChoices = (model === 'gpt-image-2.5-sunburst' ? imageStudioNewQualityOptions(model) : selectedChannelModel?.qualities ?? (legacyImageRoute ? IMAGE_STUDIO_MODEL_QUALITY_OPTIONS[model as keyof typeof IMAGE_STUDIO_MODEL_QUALITY_OPTIONS] || [] : [])).filter(value => modelAvailable('image', model, { quality: value }, imageStudioPricingChannelId(imageChannel.channels, model, imageChannel.channelId, value)));
  const resolutionChoices = (selectedChannelModel?.resolutions ?? (legacyImageRoute ? IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS[model as keyof typeof IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS] || [] : [])).filter(value => modelAvailable('image', model, { quality, resolution: value }, imageStudioPricingChannelId(imageChannel.channels, model, imageChannel.channelId, quality)));
  const requestedRatio = isAvatarSheet(rules) || rules.people <= 1 ? '1:1' : '3:2';
  const channelIssue = !imageChannel.ready ? '正在读取生图通道，请稍候。' : imageStudioChannelIssue(imageChannel.channel, model, { quality, resolution, ratio: requestedRatio, referenceCount: rules.referenceIds?.length || 0, legacyRoute: legacyImageRoute });
  const [draftBillingEstimate, setDraftBillingEstimate] = useState<{ parameters: string; billingMode: 'fixed' | 'actual'; estimatedCredits: number; expiresAt: string } | null>(null);
  const [quoteVisible, setQuoteVisible] = useState(true);
  useEffect(() => { const update = () => setQuoteVisible(!document.hidden); update(); document.addEventListener('visibilitychange', update); return () => document.removeEventListener('visibilitychange', update); }, []);
  const [recordTasks, setRecordTasks] = useState<Record<string, Task>>({});
  const [resultRecords, setResultRecords] = useState<Record<string, AvatarRecord>>({});
  const [recordTotal, setRecordTotal] = useState<number | null>(null);
  const historySequence = useRef(0);
  const historyPages = useRef({ scope: '', count: 1 });
  const mergeResultRecords = useCallback((records: AvatarRecord[]) => {
    setResultRecords(old => {
      const next = { ...old };
      for (const record of records) if (record.kind === 'result' && record.taskId && (!next[record.taskId] || next[record.taskId].revision <= record.revision)) next[record.taskId] = record;
      return next;
    });
  }, []);
  useEffect(() => { setResultRecords({}); setRecordTotal(null); historySequence.current++; }, [ownerId]);
  const [parseStatus,setParseStatus]=useState<DescriptionStatus|null>(null),[stage,setStage]=useState('');
  const [pickerOpen, setPickerOpen] = useState(false), [referenceUploading, setReferenceUploading] = useState(false);
  const [referenceMetadata, setReferenceMetadata] = useState<{ owner: string; assets: UploadedAssetPayload[] }>({ owner: '', assets: [] });
  const [referenceError, setReferenceError] = useState('');
  const referenceIds = useMemo(() => rules.referenceIds || [], [rules.referenceIds]);
  const [pasteProgress, setPasteProgress] = useState<UploadProgressSnapshot | null>(null), [failedReferences, setFailedReferences] = useState<File[]>([]);
  const pasteLock = useRef(false);
  const [parseBinding,setParseBinding]=useState('');
  const analysisBinding=JSON.stringify([ownerId,rules.description.trim(),rules.descriptionEditedAt||0,AVATAR_PARSER_VERSION]);
  const billingParameters=JSON.stringify([ownerId,avatarRulesSignature(rules),model,quality,resolution,avatarLayout(rules),imageChannel.channelId,effectiveImageChannelId,imageChannel.channelId==='original'?imageChannel.channels.defaultRoutes?.revision:undefined,pricingBySpecification,usageProject.projectId]);
  const previousBillingParameters=useRef(billingParameters);
  useEffect(()=>{if(previousBillingParameters.current!==billingParameters)setBillingQuote(null);previousBillingParameters.current=billingParameters;},[billingParameters]);
  useEffect(()=>{if(!billingQuote?.quote.expiresAt)return;const delay=Date.parse(billingQuote.quote.expiresAt)-Date.now();if(delay<=0){setBillingQuote(null);return;}const timer=window.setTimeout(()=>setBillingQuote(current=>current?.planId===billingQuote.planId?null:current),delay);return()=>window.clearTimeout(timer);},[billingQuote]);
  const visibleBillingQuote=billingQuote&&billingQuote.planId===plan?.id&&billingQuote.parameters===billingParameters
    &&(!billingQuote.quote.expiresAt||Date.parse(billingQuote.quote.expiresAt)>Date.now())?billingQuote.quote:null;
  const visibleDraftBillingEstimate=draftBillingEstimate?.parameters===billingParameters
    &&Date.parse(draftBillingEstimate.expiresAt)>Date.now()?draftBillingEstimate:null;
  const quotablePlan=plan&&plan.model===model&&plan.quality===quality&&plan.resolution===resolution
    &&(plan.projectId??null)===usageProject.projectId&&avatarPlanChannelMatches(plan,imageChannel.channels,imageChannel.channelId)
    &&avatarLayout(plan)===avatarLayout(rules)&&avatarRulesSignature(plan.candidates[0].rules)===avatarRulesSignature(rules)?plan:null;
  const automaticQuoteInput=JSON.stringify(quotablePlan?{action:'billing-quote',projectId:usageProject.projectId,planId:quotablePlan.id,channelId:imageChannel.channelId,...(quotablePlan.imageChannel?{imageChannel:quotablePlan.imageChannel}:{})}:{action:'billing-quote',projectId:usageProject.projectId,rules,model,quality,resolution,channelId:imageChannel.channelId});
  const actualQuoteRequired=legacyImageRoute?billingReadiness?.models?.[model]?.ready===true
    :selectedChannelModel?.actualQuoteRequired===true||selectedChannelModel?.billingMode==='actual';
  useEffect(()=>{
    if(!ready||management||!quoteVisible||busy||pending||visibleBillingQuote||!quotablePlan&&visibleDraftBillingEstimate)return;
    const abort=new AbortController();
    const timer=window.setTimeout(()=>{
      void fetch('/api/avatar-studio',{method:'POST',headers:{'Content-Type':'application/json'},body:automaticQuoteInput,
        signal:AbortSignal.any([abort.signal,AbortSignal.timeout(20000)])}).then(response=>readJsonResponse<AvatarImageQuote&{estimateOnly?:boolean}>(response))
        .then(result=>{
          if(abort.signal.aborted||!validVideoPricingAmount(result.estimatedCredits)||!['fixed','actual'].includes(result.billingMode)||!result.expiresAt||Date.parse(result.expiresAt)<=Date.now())return;
          if(result.estimateOnly===true)setDraftBillingEstimate({parameters:billingParameters,billingMode:result.billingMode,estimatedCredits:result.estimatedCredits,expiresAt:result.expiresAt});
          else if(quotablePlan&&validImageUiQuote(result))setBillingQuote({planId:quotablePlan.id,parameters:billingParameters,quote:result});
        }).catch(()=>{});
    },500);
    return()=>{window.clearTimeout(timer);abort.abort();};
  },[actualQuoteRequired,pricingBySpecification,ready,management,quoteVisible,busy,pending,visibleBillingQuote,visibleDraftBillingEstimate,automaticQuoteInput,billingParameters,quotablePlan]);
  useEffect(()=>{if(!draftBillingEstimate)return;const timer=window.setTimeout(()=>setDraftBillingEstimate(current=>current===draftBillingEstimate?null:current),Math.max(0,Date.parse(draftBillingEstimate.expiresAt)-Date.now()));return()=>window.clearTimeout(timer);},[draftBillingEstimate]);
  const inputSignature=JSON.stringify([ownerId,rules,model,quality,resolution,imageChannel.channelId,effectiveImageChannelId,imageChannel.channelId==='original'?imageChannel.channels.defaultRoutes?.revision:undefined,plan?.id,index,ready,pricingBySpecification,usageProject.projectId]);
  const draftEditBlocked = referenceUploading || pending || tasks.some(task => task.status === 'uncertain' && !hasReturnedImage(task));
  const liveDraft=useRef({ownerId,rules,model,quality,resolution,projectId:usageProject.projectId,channelId:imageChannel.channelId,analysisBinding,inputSignature,revision:0,ownerRevision:0,prices,blocked:referenceUploading||pending||tasks.some(t=>t.status==='uncertain'),draftEditBlocked,ready});
  liveDraft.current={ownerId,rules,model,quality,resolution,projectId:usageProject.projectId,channelId:imageChannel.channelId,analysisBinding,inputSignature,revision:liveDraft.current.revision+(liveDraft.current.inputSignature===inputSignature?0:1),ownerRevision:liveDraft.current.ownerRevision+(liveDraft.current.ownerId===ownerId?0:1),prices,blocked:referenceUploading||pending||tasks.some(t=>t.status==='uncertain'),draftEditBlocked,ready};
  type DraftSnapshot = typeof liveDraft.current;
  const activeParse=parseBinding===analysisBinding?parseStatus:null;
  const canContinueOriginal=activeParse?.state==='unknown'&&activeParse.canContinueOriginal===true&&!activeParse.canRecheck;
  const needsAnalysis=!!rules.description.trim()&&activeParse?.state!=='succeeded';
  const [recentConfigs,setRecentConfigs]=useState<AvatarRecord[]>([]),[sourceTask,setSourceTask]=useState<Task|null>(null);
  const [previousImageTask,setPreviousImageTask]=useState<Task|null>(null);
  const [imagePreview, setImagePreview] = useState<{ src: string; alt: string } | null>(null);
  useEffect(() => { setImagePreview(null); }, [ownerId]);
  function openImage(src: string, alt = '人物结果') { setImagePreview({ src, alt }); }
  const [runningPlans,setRunningPlans]=useState<string[]>([]);
  const editing = useRef<AvatarRecord | null>(null), lock = useRef(false), alive = useRef(true);
  const initializedOwner=useRef<string|null>(null);
  const initialDraft=useRef<{owner:string;signature:string}|null>(null);
  const [storedEditableSignature,setStoredEditableSignature]=useState('');
  const settledTaskPhases = useRef(new Set<string>());
  const querySequences = useRef(new Map<string, number>());
  const planRef=useRef<string|null>(null), filterRef=useRef({tab,deleted}); filterRef.current={tab,deleted};
  const draftSignature=JSON.stringify({rules,planId:plan?.id,index,model,quality,resolution,channelId:imageChannel.channelId,advanced,tab,deleted,previousImageTaskId:previousImageTask?.id,runningPlans});
  const editableSignature=JSON.stringify({rules,model,quality,resolution,channelId:imageChannel.channelId});
  usePageExitRisk({ unsaved: ready && initializedOwner.current===ownerId && initialDraft.current?.owner===ownerId
    && editableSignature!==initialDraft.current.signature && storedEditableSignature!==`${ownerId}:${editableSignature}` ? ['人物工作现场尚未保存'] : [],
    busy: busy || draftEditBlocked ? ['人物操作、参考图上传或原请求尚未确认'] : [], revision: draftSignature });
  const load = useCallback(async (append = false, nextCursor?: string | null) => {
    const owner = liveDraft.current.ownerId, filter = { ...filterRef.current }, sequence = ++historySequence.current;
    const scope = `${owner}:${filter.tab}:${filter.deleted}`;
    if (historyPages.current.scope !== scope) historyPages.current = { scope, count: 1 };
    const valid = () => alive.current && owner === liveDraft.current.ownerId && sequence === historySequence.current && filterRef.current.tab === filter.tab && filterRef.current.deleted === filter.deleted;
    const count = nextCursor ? 1 : Math.min(20, historyPages.current.count);
    const rows: AvatarRecord[] = [], taskRows: Record<string, Task> = {};
    let after = nextCursor, data: Payload | undefined, reads = 0;
    // Refresh the loaded prefix with its matching cursor, not a fresh head plus stale tail.
    for (; reads < count; reads++) {
      const params = new URLSearchParams({ kind: filter.tab, deleted: filter.deleted ? '1' : '0' });
      if (after) params.set('cursor', after);
      data = await api<Payload>(undefined, `?${params}`);
      if (!valid()) return;
      rows.push(...data.records); Object.assign(taskRows, data.recordTasks);
      after = data.nextCursor;
      if (!after) { reads++; break; }
    }
    if (!data || !valid()) return;
    historyPages.current.count = nextCursor ? historyPages.current.count + 1 : reads;
    setRecords(old => Array.from(new Map([...(nextCursor && append ? old : []), ...rows].map(record => [record.id, record])).values()));
    setRecordTasks(old => ({ ...old, ...taskRows }));
    mergeResultRecords(rows);
    setRecordTotal(Number.isSafeInteger(data.total) && data.total >= 0 ? data.total : null);
    setRecentConfigs(data.recentConfigs); setCursor(data.nextCursor || null); setPrices(data.settings.prices); setBillingReadiness(data.settings.billingReadiness);
    setImageChannels(data.settings.imageChannels ?? null);
    return data;
  }, [mergeResultRecords]);
  const queryPlan = useCallback(async (id: string) => {
    const owner=liveDraft.current.ownerId;
    const sequence = (querySequences.current.get(id) || 0) + 1;
    querySequences.current.set(id, sequence);
    const data = await api<{ plan: AvatarPlan; tasks: Task[];sourceTask?:Task|null; resultRecords: AvatarRecord[] }>(undefined, `?plan=${encodeURIComponent(id)}`);
    if (!alive.current||owner!==liveDraft.current.ownerId||planRef.current!==id||querySequences.current.get(id)!==sequence) return data;
    setPlan(old => old?.id===id ? old : data.plan);
    mergeResultRecords(data.resultRecords || []);
    setTasks(data.tasks);setSourceTask(data.sourceTask||null);
    const latestTasks = data.sourceTask ? [...data.tasks, data.sourceTask] : data.tasks;
    setRecordTasks(old => ({ ...old, ...Object.fromEntries(latestTasks.map(task => [task.id, task])) }));
    const settled = data.tasks.filter(task => ['succeeded','failed','uncertain'].includes(task.status)).map(task => `${task.id}:${task.status}:${task.billing?.status}:${task.billing?.chargedCredits}`);
    // Refresh once per settlement phase, not on every task poll.
    if (settled.some(phase => !settledTaskPhases.current.has(phase))) {
      settled.forEach(phase => settledTaskPhases.current.add(phase));
      void refreshCredits({ force: true });
    }
    if (data.tasks.length) {setPending(false);try{localStorage.removeItem(`${key}:pending`);}catch{}}
    return data;
  }, [key, refreshCredits, mergeResultRecords]);
  useImageBillingRefresh([...tasks, ...(sourceTask ? [sourceTask] : []),
    ...records.flatMap(record => record.taskId && recordTasks[record.taskId] ? [recordTasks[record.taskId]] : [])],
    async () => { await load(true); if (planRef.current) await queryPlan(planRef.current); }, ready);
  useEffect(() => { let active=true;alive.current = true;initializedOwner.current=null;setReady(false);setPickerOpen(false);setReferenceUploading(false);setReferenceMetadata({owner:'',assets:[]});setReferenceError('');setFailedReferences([]);setPasteProgress(null);setRules(emptyRules);setPlan(null);planRef.current=null;setTasks([]);setSourceTask(null);setPreviousImageTask(null);setRunningPlans([]);setRecords([]);setRecordTasks({});setParseStatus(null);setParseBinding('');editing.current=null;setPending(false);querySequences.current.clear();settledTaskPhases.current.clear();void (async () => { try {
    const data = await load(); if (!active) return;
    let saved: { rules?: AvatarRules; planId?: string; index?: number; model?: string; quality?: string; resolution?: string; advanced?: boolean; deleted?: boolean; tab?: 'config' | 'character' | 'result'; previousImageTaskId?:string; runningPlans?:string[] } = {};
    try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch { /* Invalid saved state uses defaults. */ }
    if (saved.rules && typeof saved.rules.description === 'string' && saved.rules.description.length<=3000 && saved.rules.choices && saved.rules.locks && [1,2,3,4].includes(saved.rules.people) && (isAvatarSheet(saved.rules) ? saved.rules.people === 1 && saved.rules.candidates === avatarSheetSize(saved.rules.layout) ** 2 : [1,2,4].includes(saved.rules.candidates))) {setRules({...saved.rules,layout:avatarLayout(saved.rules),referenceIds:Array.isArray(saved.rules.referenceIds)?Array.from(new Set(saved.rules.referenceIds.filter(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)).slice(0,MAX_REFERENCE_IMAGES))):[]});if(saved.rules.configId){try{const restored=await api<{record:AvatarRecord}>(undefined,`?record=${encodeURIComponent(saved.rules.configId)}`);if(restored.record.kind==='config'&&restored.record.revision===saved.rules.configRevision)editing.current=restored.record;else setNotice('命名配置已变化，保留本机草稿；请另存规则。');}catch{setNotice('命名配置已不可用，保留本机草稿；请另存规则。');}}}
    setModel(IMAGE_STUDIO_MODELS.includes(saved.model as typeof IMAGE_STUDIO_MODELS[number]) ? saved.model! : data?.settings.model || IMAGE_STUDIO_MODELS[0]);
    setAdvanced(saved.advanced === true); if (!management && ['config','character','result'].includes(saved.tab || '')) setTab(saved.tab!);
    setDeleted(saved.deleted === true);
    if(saved.quality)setQuality(saved.quality);if(saved.resolution)setResolution(saved.resolution);
    if(Array.isArray(saved.runningPlans))setRunningPlans(saved.runningPlans.filter(id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id)));
    if(typeof saved.previousImageTaskId==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(saved.previousImageTaskId)){try{const previous=await api<{sourceTask:Task|null; resultRecords: AvatarRecord[]}>(undefined,`?imageTask=${encodeURIComponent(saved.previousImageTaskId)}`);if(active){setPreviousImageTask(previous.sourceTask?.asset?previous.sourceTask:null);mergeResultRecords(previous.resultRecords||[]);}}catch{}}
    if(!active)return;
    const pendingId=localStorage.getItem(`${key}:pending`);
    const resumeId=pendingId||saved.planId;
    if (resumeId && /^[a-zA-Z0-9-]{1,100}$/.test(resumeId)) { planRef.current=resumeId;if(pendingId)setPending(true);try { const recovered = await queryPlan(resumeId);if(!active)return;setPlan(recovered.plan);if(!saved.model)setModel(recovered.plan.model);if(!saved.quality)setQuality(recovered.plan.quality);if(!saved.resolution)setResolution(recovered.plan.resolution); setIndex(Math.max(0, Math.min(recovered.plan.candidates.length - 1, Number(saved.index) || 0))); } catch { if(active)setNotice('上次人物草稿暂不可读取，未重复提交；已保留可读设置。'); } }
  } catch (e) { if(active)setError((e as Error).message); } finally { if (active) {initializedOwner.current=ownerId;setReady(true);} } })(); return () => { active=false;alive.current = false; }; }, [key, ownerId, load, management, queryPlan]);
  useEffect(() => {
    if (!ready||initializedOwner.current!==ownerId) { initialDraft.current=null; return; }
    if (initialDraft.current?.owner!==ownerId) initialDraft.current={owner:ownerId,signature:editableSignature};
    try { localStorage.setItem(key, draftSignature); if(localStorage.getItem(key)!==draftSignature)throw Error('草稿未保留'); setStoredEditableSignature(`${ownerId}:${editableSignature}`); }
    catch { setNotice('本机无法保存工作现场，请勿刷新；本次仍可编辑或另存。'); }
  }, [key, ownerId, ready, draftSignature, editableSignature]);
  useEffect(() => { if (!ready) return; const scrollKey=`${key}:scroll:${management?'configs':'studio'}`;let position=0;try{position=Number(localStorage.getItem(scrollKey));}catch{} const frame=requestAnimationFrame(()=>{if(Number.isFinite(position)&&position>0)window.scrollTo(0,position);}); const save=()=>{try{localStorage.setItem(scrollKey,String(window.scrollY));}catch{}};window.addEventListener('scroll',save,{passive:true});return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',save);}; },[key,management,ready]);
  useEffect(() => { if (!plan || !tasks.some(t => ['queued','running'].includes(t.status))) return; const timer = setInterval(() => { if (!document.hidden) void queryPlan(plan.id).catch(e => setError(e.message)); }, 5000); return () => clearInterval(timer); }, [plan?.id, tasks, queryPlan]);
  useEffect(()=>{if(!ready||!runningPlans.length)return;let active=true,busy=false;const refresh=async()=>{if(busy||document.hidden)return;busy=true;try{for(const id of runningPlans){try{const data=await api<{tasks:Task[]}>(undefined,`?plan=${encodeURIComponent(id)}`);if(!active)return;setRecordTasks(old=>({...old,...Object.fromEntries(data.tasks.map(task=>[task.id,task]))}));if(data.tasks.length&&data.tasks.every(task=>!['queued','running','uncertain'].includes(task.status)&&!imageBillingPending(task.billing)))setRunningPlans(old=>old.filter(value=>value!==id));}catch{}}}finally{busy=false;}};void refresh();const timer=setInterval(()=>void refresh(),5000);return()=>{active=false;clearInterval(timer);};},[ready,runningPlans]);
  useEffect(()=>{if(ready)void load().catch(e=>setError(e.message));},[ready,tab,deleted,load]);
  useEffect(()=>{setParseStatus(null);setParseBinding('');if(!ready||!rules.description.trim())return;let active=true;const binding=analysisBinding;const timer=setTimeout(()=>void api<{parse:DescriptionStatus}>({action:'parse-status',description:rules.description}).then(data=>{if(active&&!lock.current&&liveDraft.current.analysisBinding===binding){setParseStatus(data.parse);setParseBinding(binding);}}).catch(()=>undefined),600);return()=>{active=false;clearTimeout(timer);};},[ready,analysisBinding,rules.description]);
  useEffect(()=>{if(!ticketId)return;const receive=(e:MessageEvent)=>{if(e.origin===location.origin&&e.source===window.opener&&e.data?.type==='sd2:avatar-applied'&&e.data.ticketId===ticketId)setNotice('原任务已确认回填，没有启动生成。');};window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);},[ticketId]);
  useEffect(() => {
    setReferenceError('');
    if (!ready || !referenceIds.length) { setReferenceMetadata({ owner: ownerId, assets: [] }); return; }
    let active = true;
    const params = new URLSearchParams({ target: 'image-studio', scope: 'mine', types: 'image', keys: referenceIds.map(id => `asset:${id}`).join(',') });
    params.set('protocol', 'catalog-paged-v2');
    void fetch(`/api/assets/picker?${params}`, { cache: 'no-store' }).then(async response => {
      const data = await readJsonResponse<PickerResponse>(response);
      if (!response.ok) throw new Error('参考图信息读取失败，可重新打开素材库或移除后添加');
      if (active && liveDraft.current.ownerId === ownerId) {
        const assets = data.items.filter(item => item.assetId && referenceIds.includes(item.assetId)).map(item => ({id:item.assetId!,originalUrl:item.originalUrl,thumbnailUrl:item.thumbnailUrl,fileName:item.fileName}));
        setReferenceMetadata({ owner: ownerId, assets });
        if (assets.length !== referenceIds.length) setReferenceError('部分参考图已不可用，请移除或重新选择；没有自动更换图片。');
      }
    }).catch(error => { if (active && liveDraft.current.ownerId === ownerId) setReferenceError(error.message); });
    return () => { active = false; };
  }, [ownerId, ready, referenceIds]);
  const referenceArrival = useMaterialArrival(`${ownerId}:${ticketId || 'draft'}`);
  const references = referenceIds.map(id => referenceMetadata.owner === ownerId ? referenceMetadata.assets.find(asset => asset.id === id) || {id} : {id});
  function addReferences(ids: string[]) {
    if (!ready || ownerId !== liveDraft.current.ownerId || busy || referenceUploading || liveDraft.current.draftEditBlocked) throw new Error('当前账号或草稿暂不能修改参考图');
    const next = Array.from(new Set([...referenceIds, ...ids]));
    if (next.length > MAX_REFERENCE_IMAGES) throw new Error(`最多选择${MAX_REFERENCE_IMAGES}张参考图；保持同人时还需为身份基准留一张位置`);
    setRules(old => ({ ...old, referenceIds: next }));
  }
  async function uploadReference(file: File, onProgress?: UploadProgressHandler) {
    const ownerRevision = liveDraft.current.ownerRevision;
    if (busy || liveDraft.current.draftEditBlocked) throw new Error('请先等待当前操作完成');
    setReferenceUploading(true);
    try {
      const asset = await uploadFileAsAsset(file, { onProgress });
      if (ownerRevision !== liveDraft.current.ownerRevision || ownerId !== liveDraft.current.ownerId) throw new Error('账号已变化，图片没有添加到当前草稿');
      return asset;
    } finally { if (ownerRevision === liveDraft.current.ownerRevision) setReferenceUploading(false); }
  }
  async function uploadPastedReferences(files: File[]) {
    if (!files.length || !ready || busy || liveDraft.current.draftEditBlocked || pasteLock.current) return;
    if (files.some(file => !file.type.startsWith('image/')) || referenceIds.length + files.length > MAX_REFERENCE_IMAGES) { setError(`请选择图片，参考图合计最多${MAX_REFERENCE_IMAGES}张`); return; }
    const ownerRevision = liveDraft.current.ownerRevision;
    pasteLock.current = true; setReferenceUploading(true); setFailedReferences([]); setError('');
    const uploaded: string[] = [], failed: File[] = [];
    let message = '';
    try {
      for (const file of files) {
        if (ownerRevision !== liveDraft.current.ownerRevision || !alive.current) break;
        try {
          const asset = await uploadFileAsAsset(file, { onProgress: progress => { if (ownerRevision === liveDraft.current.ownerRevision) setPasteProgress(progress); } });
          if (!asset.id) throw new Error('上传未返回可用素材，请在素材库重新读取');
          uploaded.push(asset.id);
        } catch (error) { failed.push(file); message = (error as Error).message; }
      }
      if (ownerRevision === liveDraft.current.ownerRevision && alive.current) {
        setRules(old => ({ ...old, referenceIds: Array.from(new Set([...(old.referenceIds || []), ...uploaded])) }));
        setFailedReferences(failed); setError(message);
        if (uploaded.length) setNotice(`已添加${uploaded.length}张参考图；没有生成图片或扣除生成点数。`);
      }
    } finally {
      pasteLock.current = false;
      if (ownerRevision === liveDraft.current.ownerRevision) { setReferenceUploading(false); setPasteProgress(null); }
    }
  }
  const sheet=!!plan&&isAvatarSheet(plan), draftSheet=isAvatarSheet(rules), layoutChanged=!!plan&&avatarLayout(plan)!==avatarLayout(rules);
  const current = plan?.candidates[index], task = tasks.find(t => t.ordinal === (sheet ? 1 : index + 1))||sourceTask;
  const imageTask=task?.asset && !resultRecords[task.id]?.deletedAt ? task : previousImageTask && !resultRecords[previousImageTask.id]?.deletedAt ? previousImageTask : null, image=imageTask?.asset;
  const conditionsChanged=!!current&&avatarRulesSignature(rules,false)!==avatarRulesSignature(current.rules,false);
  const activePrompt=sheet?plan!.sheetPrompt||'':current?.prompt||'';
  const currentRecord = records.find(r => r.taskId === imageTask?.id);
  const candidateResults = plan ? (sheet ? [{ candidateIndex: 0, output: tasks.find(value => value.ordinal === 1) || sourceTask, draftId: `draft:${plan.id}:sheet` }]
    : plan.candidates.map((candidate, candidateIndex) => ({ candidateIndex, output: tasks.find(value => value.ordinal === candidateIndex + 1) || (candidateIndex === 0 ? sourceTask : null), draftId: `draft:${candidate.characterId}:${candidateIndex}` }))) : [];
  if (previousImageTask?.asset && !candidateResults.some(value => value.output?.id === previousImageTask.id)) candidateResults.push({ candidateIndex: -1, output: previousImageTask, draftId: previousImageTask.id });
  const sharedResults = candidateResults.filter(value => !value.output || !resultRecords[value.output.id]?.deletedAt).map(({ candidateIndex, output, draftId }) => ({
    id: output?.id || draftId, candidateIndex, output,
    label: candidateIndex < 0 ? '保留的上一张人物图片' : sheet ? avatarSheetLabel(plan?.layout) : `候选 ${candidateIndex + 1}`,
    status: output ? taskLabel(output) : '人物草稿，尚未出图',
    billing: output?.billing,
    pending: Boolean(output && ['queued', 'running'].includes(output.status)),
    notice: hasReturnedImage(output) && studioOutputMismatchDisposition(output.resultDisposition) ? output.error : undefined,
    error: studioOutputMismatchDisposition(output?.resultDisposition) && output.asset ? undefined : output?.error,
    media: hasReturnedImage(output) ? {
      src: output.asset.original_url, thumbnailSrc: output.asset.thumbnail_url || undefined, alt: '人物整图',
      fileName: output.asset.file_name || 'avatar.png', contentKey: `asset:${output.asset.id}` as const, imageSharing: false,
      comparisonCandidates: [...tasks, ...(sourceTask ? [sourceTask] : []), ...Object.values(recordTasks)].flatMap(value => hasReturnedImage(value) ? [{ src: value.asset.original_url, thumbnailSrc: value.asset.thumbnail_url || undefined, alt: '人物整图', contentKey: `asset:${value.asset.id}` as const }] : []),
    } : undefined,
    download: hasReturnedImage(output) ? () => handImageDownloadToBrowser(`/api/image-studio/download?id=${encodeURIComponent(output.id)}`, output.asset.file_name || 'avatar.png') : undefined,
  } satisfies GeneratedImageResult & { candidateIndex: number; output: Task | null | undefined }));
  const blocked = referenceUploading || pending || tasks.some(t => t.status === 'uncertain');

  const completionTarget = useGenerationCompletionTarget(ownerId);
  const completionResultScope = `sd2:avatar-results:v1:${ownerId}:${plan?.id || 'retained'}:${avatarLayout(plan || rules)}`;
  const [completionNavigation, setCompletionNavigation] = useState<ResultNavigationIntent | null>(null);
  useEffect(() => {
    if (!completionTarget || completionTarget.kind !== 'avatar') { setCompletionNavigation(null); return; }
    if (!ready || initializedOwner.current !== ownerId) return;
    let current = true;
    const expectedOwner = liveDraft.current.ownerRevision;
    void api<{ sourceTask: Task | null; resultRecords: AvatarRecord[] }>(undefined, `?imageTask=${encodeURIComponent(completionTarget.taskId)}`).then(data => {
      if (!current || !alive.current || expectedOwner !== liveDraft.current.ownerRevision || ownerId !== liveDraft.current.ownerId) return;
      if (data.sourceTask?.id !== completionTarget.taskId || !hasReturnedImage(data.sourceTask)) return;
      setPreviousImageTask(data.sourceTask); mergeResultRecords(data.resultRecords || []);
      setCompletionNavigation({ id: `completion:${completionTarget.requestId}`, revision: completionTarget.requestId,
        scopeKey: completionResultScope, targetId: completionTarget.taskId });
    }).catch(() => { /* Keep the pending reminder when this owner-only result cannot be read. */ });
    return () => { current = false; };
  }, [completionTarget?.requestId, ownerId, ready, completionResultScope, mergeResultRecords]);

  function assertDraft(draft: DraftSnapshot) {
    if(!alive.current||liveDraft.current.revision!==draft.revision||liveDraft.current.ownerRevision!==draft.ownerRevision)throw new Error('当前草稿或账号已变化，旧请求不会继续出图；请按当前内容重新生成。');
  }
  function showParse(parse: DescriptionStatus, draft: DraftSnapshot) {assertDraft(draft);setParseStatus(parse);setParseBinding(draft.analysisBinding);}
  function checkGeneration(draft: DraftSnapshot) {
    assertDraft(draft);
    if(!draft.ready||management)throw new Error('人物页面尚未就绪，请等待或返回人物生成。');
    if(liveDraft.current.blocked)throw new Error('原提交尚未确认，请先查询原任务；不能重复生成。');
    const effective=imageStudioEffectiveChannelId(imageChannel.channels,draft.model,draft.channelId,draft.quality);
    const channel=imageChannel.channels.items.find(item=>item.id===(draft.model==='gpt-image-2.5-sunburst'?effective:draft.channelId));
    const capability=imageStudioChannelModel(channel,draft.model);
    const legacy=imageStudioUsesLegacyRoute(imageChannel.channels,draft.model,draft.channelId);
    const scoped=capability?.pricingBySpecification===true;
    const unit=imageStudioChannelUnitCredits(capability,legacy,effective,draft.prices[draft.model]);
    if(legacy&&!scoped&&!validVideoPricingAmount(unit))throw new Error('当前模型图片价格尚未就绪，本次未调用文字模型或提交图片。');
    if(!legacy||scoped){
      const ratio=isAvatarSheet(draft.rules)||draft.rules.people<=1?'1:1':'3:2';
      const issue=imageStudioChannelIssue(channel,draft.model,{quality:draft.quality,resolution:draft.resolution,ratio,referenceCount:draft.rules.referenceIds?.length||0,legacyRoute:false});
      if(issue)throw new Error(`${issue} 本次未调用文字模型或提交图片。`);
      if(capability?.billingMode==='fixed'&&!scoped&&!validVideoPricingAmount(unit))throw new Error('当前生图通道尚未配置固定点数，本次未调用文字模型或提交图片。');
    }
    const selected=draft.model as typeof IMAGE_STUDIO_MODELS[number];
    if(!IMAGE_STUDIO_MODELS.includes(selected)||(legacy
      &&(!IMAGE_STUDIO_MODEL_QUALITY_OPTIONS[selected]?.some(option=>option===draft.quality)||!IMAGE_STUDIO_MODEL_RESOLUTION_OPTIONS[selected]?.some(option=>option===draft.resolution))))throw new Error('当前图片模型或参数不可用，请先调整；本次未调用文字模型或提交图片。');
  }
  async function checkImageSettings(draft: DraftSnapshot) {
    setStage('检查图片价格和通道');
    const response=await fetch('/api/image-studio/settings',{cache:'no-store'});
    const settings=await readJsonResponse<{error?:string;prices:Record<string,number|null>;modelReady:Record<string,boolean>;imageChannels?:unknown;billingReadiness?:Payload['settings']['billingReadiness']}>(response);
    assertDraft(draft);
    if(!response.ok)throw new Error(settings.error||'图片设置尚未确认，本次未调用文字模型或提交图片。');
    setBillingReadiness(settings.billingReadiness); setImageChannels(settings.imageChannels ?? null);
    const freshChannels=normalizeImageStudioChannels(settings.imageChannels);
    const freshChannel=freshChannels.items.find(item=>item.id===draft.channelId);
    const freshCapability=imageStudioChannelModel(freshChannel,draft.model);
    const freshLegacy=imageStudioUsesLegacyRoute(freshChannels,draft.model,draft.channelId);
    if(imageStudioEffectiveChannelId(freshChannels,draft.model,draft.channelId,draft.quality)!==imageStudioEffectiveChannelId(imageChannel.channels,draft.model,draft.channelId,draft.quality))throw new Error('后台默认供应商已变化，请核对当前供应商后重新点击；本次未调用文字模型或提交图片。');
    const freshScoped=freshCapability?.pricingBySpecification===true;
    const ratio=isAvatarSheet(draft.rules)||draft.rules.people<=1?'1:1':'3:2';
    const freshIssue=freshLegacy&&!freshScoped?null:imageStudioChannelIssue(freshChannel,draft.model,{quality:draft.quality,resolution:draft.resolution,ratio,referenceCount:draft.rules.referenceIds?.length||0,legacyRoute:false});
    if(freshIssue)throw new Error(`${freshIssue} 本次未调用文字模型或提交图片。`);
    const unit=settings.prices?.[draft.model];
    if(freshLegacy&&!freshScoped&&unit!==draft.prices[draft.model]){
      setPrices(old=>({...old,[draft.model]:unit??null}));
      throw new Error('图片价格已变化，请核对按钮上方的新报价后重新点击；本次未调用文字模型或提交图片。');
    }
    if(freshLegacy&&settings.modelReady?.[draft.model]!==true)throw new Error('当前模型图片通道尚未就绪，本次未调用文字模型或提交图片。');
    if(!freshLegacy&&(!freshChannel||!imageStudioChannelReadyForModel(freshChannel,draft.model,settings.modelReady?.[draft.model])
      ||freshCapability?.billingMode==='fixed'&&!freshScoped&&freshCapability.fixedPoints==null&&!['shared','banana'].includes(draft.channelId)))throw new Error('当前图片通道或固定点数尚未就绪；本次未调用文字模型或提交图片。');
  }
  async function run(work: () => Promise<void>) { if (lock.current) return; const draft=liveDraft.current; lock.current = true; setBusy(true); setError(''); try { await work(); } catch (e) { if(alive.current&&liveDraft.current.ownerRevision===draft.ownerRevision&&liveDraft.current.revision===draft.revision){setError((e as Error).message);if((e as {parse?:DescriptionStatus}).parse)showParse((e as {parse:DescriptionStatus}).parse,draft);} } finally { lock.current = false; if(alive.current){setBusy(false);setStage('');} } }
  async function readParse(draft: DraftSnapshot, allowAnalysis: boolean, retryToken?: string, recheckOnly=false, allowOriginal=false) {
    if(!draft.rules.description.trim())return null;
    setStage('检查人物文案');
    let {parse}=await api<{parse:DescriptionStatus}>({action:'parse-status',description:draft.rules.description});
    showParse(parse,draft);
    if(parse.state==='succeeded'&&!recheckOnly)return parse;
    if(allowOriginal && !recheckOnly && parse.canContinueOriginal && !parse.canRecheck)return parse;
    let rechecked=false;
    const request=async(free:boolean)=>{
      assertDraft(draft);setStage(free?'免费重检已有回复':'理解人物文案');
      const data=await api<{parse:DescriptionStatus}>({action:free?'parse-recheck':'analyze',description:draft.rules.description,draftRevision:draft.rules.descriptionEditedAt||0,approveTextModel:!free,...(!free&&retryToken?{parseRetryToken:retryToken}:{})});
      showParse(data.parse,draft);return data.parse;
    };
    if(parse.canRecheck){rechecked=true;parse=await request(true);}
    else if(!recheckOnly&&allowAnalysis&&(parse.state==='not-started'||parse.state==='failed'&&retryToken&&retryToken===parse.retryToken)){
      try {parse=await request(false);}
      catch(e){assertDraft(draft);const receipt=(e as {parse?:DescriptionStatus}).parse;if(!receipt?.canRecheck)throw e;showParse(receipt,draft);rechecked=true;parse=await request(true);}
    }
    if(!rechecked&&parse.state!=='succeeded'&&parse.canRecheck)parse=await request(true);
    if(parse.state!=='succeeded')throw Object.assign(new Error(`${parse.message} 本次未提交图片，正文和旧图保留。`),{parse});
    return parse;
  }
  async function analyze(retryToken?:string, recheck=false) { await run(async()=>{
    const draft=liveDraft.current;
    if(retryToken&&!(await confirm('上次文字理解费用可能已经产生。重新理解会主动调用一次文字模型，可能再次产生上游费用，金额未知；本次不生成图片。',{title:'重新理解',confirmLabel:'重新理解一次'})))return;
    assertDraft(draft);
    const parse=await readParse(draft,!!retryToken,retryToken,recheck);
    if(parse)setNotice('文案已理解；本次没有提交图片。点击生成可按当前报价出图。');
  }); }
  async function submit(next: AvatarPlan, original=liveDraft.current, direct=false) {
    assertDraft(original);
    if ((next.projectId ?? null) !== original.projectId) throw new Error('项目选择已变化，请按当前项目重新报价；人物和原任务保留。');
    if(liveDraft.current.blocked)throw new Error('原提交尚未确认，请先查询；本次未重复出图。');
    if(next.model!==original.model||next.quality!==original.quality||next.resolution!==original.resolution||avatarLayout(next)!==avatarLayout(original.rules))throw new Error('返回的图片参数与当前选择不一致，本次未提交；请重新准备。');
    if(next.candidates.some(candidate=>candidate.members.length!==original.rules.people))throw new Error('返回的人数与当前选择不一致，本次未提交；正文和原参数保留。');
    if((next.unitCredits===null&&!actualQuoteRequired&&!pricingBySpecification||next.unitCredits!==null&&!validVideoPricingAmount(next.unitCredits))||!next.imageReady){setNotice('人物草稿已准备，图片通道或报价尚未就绪；本次未提交图片。');return;}
    const count=avatarOutputCount(next),expectedCount=isAvatarSheet(original.rules)?1:original.rules.candidates;
    if(!avatarPlanChannelMatches(next,imageChannel.channels,original.channelId))throw new Error('人物草稿使用的生图通道与当前选择不同，请按当前通道重新准备；尚未提交图片。');
    const quoteParameters=JSON.stringify([ownerId,avatarRulesSignature(next.candidates[0].rules),next.model,next.quality,next.resolution,avatarLayout(next),original.channelId,imageStudioEffectiveChannelId(imageChannel.channels,next.model,original.channelId,next.quality),original.channelId==='original'?imageChannel.channels.defaultRoutes?.revision:undefined,pricingBySpecification,original.projectId]);
    let quote=billingQuote?.planId===next.id&&billingQuote.parameters===quoteParameters
      &&(!billingQuote.quote.expiresAt||Date.parse(billingQuote.quote.expiresAt)>Date.now())?billingQuote.quote:null;
    if(!quote){
      setStage('确认图片报价');
      const result=await api<AvatarImageQuote>({action:'billing-quote',planId:next.id,channelId:original.channelId,...(next.imageChannel?{imageChannel:next.imageChannel}:{})});
      assertDraft(original);
      if(!validImageUiQuote(result))throw new Error('本次图片报价信息不完整，尚未提交。');
      if((next.channelId||'original')!=='original'&&(!next.imageChannel||result.imageChannel?.channelId!==next.imageChannel.channelId
        ||result.imageChannel.configRevision!==next.imageChannel.configRevision))throw new Error('生图通道配置已变化，当前报价未绑定到人物草稿；尚未提交图片。');
      quote=result;
      setBillingQuote({planId:next.id,parameters:quoteParameters,quote:result});
      if(direct){
        setPlan(next);
        setNotice(`${imageUiQuotePriceText(result)}，本次未提交；请核对后再次点击生成。`);
        return;
      }
    }
    if((next.channelId||'original')!=='original'&&(!next.imageChannel||quote?.imageChannel?.channelId!==next.imageChannel.channelId
      ||quote.imageChannel.configRevision!==next.imageChannel.configRevision))throw new Error('生图通道配置已变化，当前报价未绑定到人物草稿；尚未提交图片。');
    if(quote.expiresAt&&Date.parse(quote.expiresAt)<=Date.now()){setBillingQuote(null);setNotice('图片报价已过期，本次未提交；请再次点击获取新报价。');return;}
    if(direct&&(next.channelId||'original')==='original'&&(!pricingBySpecification&&next.unitCredits!==original.prices[original.model]||count!==expectedCount)){
      setPrices(old=>({...old,[next.model]:next.unitCredits}));
      setNotice(`图片报价已变化：${count}张，共${formatImageUiCredits(quote.estimatedCredits)}点。本次未提交图片，请核对新报价后重新点击生成。`);
      return;
    }
    if(!direct){
      setStage('等待确认图片费用');
      if (!(await confirm(`${isAvatarSheet(next)?`1张${avatarSheetLabel(next.layout)}，${next.candidates.length}位不同人物、每格1人`:`${count}张独立候选，每张${next.candidates[0].members.length}人`}，${imageUiQuotePriceText(quote)}。仅本次明确的人物要求会用于生成。`, { title: '确认生成', confirmLabel: '生成图片' }))) return;
    }
    assertDraft(original);
    if(quote.expiresAt&&Date.parse(quote.expiresAt)<=Date.now()){setBillingQuote(null);setNotice('图片报价已过期，本次未提交；请再次点击获取新报价。');return false;}
    // Save the exact request before POST so reload can query it without replaying payment.
    localStorage.setItem(key,JSON.stringify({...JSON.parse(draftSignature),rules:next.candidates[0].rules,planId:next.id,index:0,model:next.model,quality:next.quality,resolution:next.resolution,...(imageTask?.asset?{previousImageTaskId:imageTask.id}:{})}));
    localStorage.setItem(`${key}:pending`,next.id);
    if(imageTask?.asset)setPreviousImageTask(imageTask);
    if(plan&&tasks.some(task=>['queued','running'].includes(task.status)))setRunningPlans(old=>Array.from(new Set([...old,plan.id])));
    setPlan(next);setRules(next.candidates[0].rules);setTasks([]);setSourceTask(null);setIndex(0);
    planRef.current=next.id;setPending(true);
    setStage('提交图片任务');
    setBillingQuote(null);
    try {
      try { await api({ action: 'submit', id: next.id, layout:avatarLayout(next),rules:next.candidates[0].rules,model:next.model,quality:next.quality,resolution:next.resolution,channelId:original.channelId,...imageUiQuoteFields(quote) });watchGenerationCompletion(ownerId, next.id, 'avatar', count, crypto.randomUUID(), 0, { baselineTaskIds: tasks.filter(hasReturnedImage).map(task => task.id) }); }
      finally { if (alive.current && liveDraft.current.ownerRevision===original.ownerRevision && planRef.current===next.id) await refreshCredits({ force: true }); }
      if(!alive.current||liveDraft.current.ownerRevision!==original.ownerRevision||planRef.current!==next.id)return true;
      setPending(false);setNotice('图片任务已提交，正在查询结果；尚未代表已出图。'); await queryPlan(next.id); await load();
      return true;
    }
    catch (e) { if(!alive.current||liveDraft.current.ownerRevision!==original.ownerRevision||planRef.current!==next.id)return;if ((e as {status?:number}).status && (e as {status:number}).status<500) {setPending(false);localStorage.removeItem(`${key}:pending`);} setError((e as Error).message);await queryPlan(next.id).catch(() => undefined); throw e; }
  }
  async function prepare(action = 'new', field?: string, reroll = false, forceNew=false) { await run(async () => {
    const draft=liveDraft.current;
    if(draft.blocked)throw new Error('原提交尚未确认，请先查询原任务；不能微调或新建人物');
    if(action!=='tweak'){checkGeneration(draft);await checkImageSettings(draft);}
    const parse=await readParse(draft,action==='new',undefined,false,action==='new');
    assertDraft(draft);setStage('准备人物和图片报价');
    const originalBindingMatches=!parse?.canContinueOriginal||!!plan?.descriptionInterpretation
      &&plan.descriptionInterpretation.mode==='original'
      &&plan.descriptionInterpretation.source==='original-description'
      &&plan.descriptionInterpretation.descriptionId===parse.descriptionId
      &&plan.descriptionInterpretation.parserVersion===parse.parserVersion
      &&plan.descriptionInterpretation.originalAttemptRequestId===parse.requestId;
    const reusable=action==='new'&&!forceNew&&plan&&!tasks.length&&avatarRulesSignature(draft.rules)===avatarRulesSignature(plan.candidates[0].rules)
      &&draft.projectId===(plan.projectId??null)&&draft.model===plan.model&&draft.quality===plan.quality&&draft.resolution===plan.resolution&&avatarPlanChannelMatches(plan,imageChannel.channels,draft.channelId)&&avatarLayout(draft.rules)===avatarLayout(plan)&&originalBindingMatches;
    if(reusable){await submit(plan,draft,true);return;}
    const reprice=action==='new'&&!forceNew&&plan&&originalBindingMatches&&plan.candidates.length===draft.rules.candidates&&avatarRulesSignature(draft.rules)===avatarRulesSignature(plan.candidates[0].rules)&&(!tasks.length||draft.projectId!==(plan.projectId??null)||draft.model!==plan.model||draft.quality!==plan.quality||draft.resolution!==plan.resolution||!avatarPlanChannelMatches(plan,imageChannel.channels,draft.channelId));
    const result = await api<{plan:AvatarPlan}>(reprice?{action:'quote',id:plan!.id,rules:draft.rules,model:draft.model,channelId:draft.channelId,quality:draft.quality,resolution:draft.resolution,layout:avatarLayout(draft.rules)}:{ action: 'prepare', rules:reroll&&field?{...draft.rules,choices:{...draft.rules.choices,[field]:''}}:draft.rules, ...(parse?{descriptionId:parse.descriptionId,parserVersion:parse.parserVersion,...(parse.canContinueOriginal&&!parse.canRecheck?{descriptionMode:'original',originalAttemptRequestId:parse.requestId}:{})}:{}), model:draft.model, channelId:draft.channelId, quality:draft.quality, resolution:draft.resolution, previousId: plan?.id, previousIndex: index, baselineAssetId: sheet?undefined:current?.baselineAssetId || image?.id, actionType: action, ...(field ? { field } : {}) });
    assertDraft(draft);
    if(action==='tweak'){planRef.current=result.plan.id;setPlan(result.plan);setRules(result.plan.candidates[0].rules);setSourceTask(null);setTasks([]);setIndex(0);setPending(false);setNotice('仅修改人物草稿，尚未生成图片或扣除图片点数。');}
    else {const submitted=await submit(result.plan,draft,action==='new');if(!submitted){assertDraft(draft);if(!image){planRef.current=result.plan.id;setPlan(result.plan);setSourceTask(null);setTasks([]);setIndex(0);}}}
  }); }
  async function saveRules(copy = false) { await run(async () => {
    const active = copy ? null : editing.current;
    const initialName = active?.name || current?.standardDescription.slice(0, 16) || '人物规则';
    await askName('配置名称', initialName, { title: copy ? '另存规则' : '保存规则', confirmLabel: '保存', maxLength: 80, onSubmit: async name => {
      await api({ action: 'save', id: active?.id, revision: active?.revision, name, record: { kind: 'config', rules } }); editing.current = null; await load(); setNotice('随机规则已保存，历史人物与结果未改变。');
    } });
  }); }
  function rememberResult() {
    if(imageTask?.asset)setPreviousImageTask(imageTask);
    if(plan&&tasks.some(task=>['queued','running'].includes(task.status)))setRunningPlans(old=>Array.from(new Set([...old,plan.id])));
  }
  function resetDraft() {rememberResult();planRef.current=null;setSourceTask(null);setRules(emptyRules);setPlan(null);setTasks([]);setIndex(0);editing.current=null;setPending(false);}
  async function quoteOriginal() { await run(async()=>{
    const draft=liveDraft.current;
    if(!plan||blocked)throw new Error('请先查询原任务；本次没有重复生成');
    if(conditionsChanged)throw new Error('人物条件已变化，请先按当前文案和条件准备人物；旧图片仍保留');
    setStage('更新图片报价');const data=await api<{plan:AvatarPlan}>({action:'quote',id:plan.id,rules,model,channelId:draft.channelId,quality,resolution,layout:avatarLayout(rules)});
    assertDraft(draft);await submit(data.plan,draft);
  }); }
  async function mutate(record: AvatarRecord, action: string, extra: Record<string,unknown> = {}) {
    const owner = liveDraft.current.ownerId;
    const result = await api<{ record: AvatarRecord }>({ action, id: record.id, revision: record.revision, ...extra });
    if (!alive.current || owner !== liveDraft.current.ownerId) return;
    if (result.record.id !== record.id || result.record.kind !== record.kind || result.record.taskId !== record.taskId || (action === 'delete' && !result.record.deletedAt)) throw new Error('结果未确认，请重新读取；未从页面移除图片');
    mergeResultRecords([result.record]);
    await load().catch(error => setError(`已保存，但列表暂未更新：${error.message}`));
  }
  async function removeResult(output: Task) {
    const owner = liveDraft.current.ownerId;
    const data = await api<{ sourceTask: Task | null; resultRecords: AvatarRecord[] }>(undefined, `?imageTask=${encodeURIComponent(output.id)}`);
    if (!alive.current || owner !== liveDraft.current.ownerId) return;
    const record = data.resultRecords.find(record => record.taskId === output.id && record.kind === 'result' && !record.deletedAt);
    if (!record || data.sourceTask?.asset?.id !== output.asset?.id) throw new Error('这张图片的结果记录暂不可确认，请重新读取；没有删除任务、账单或原件');
    if (!await confirm('将这张图片移到人物结果的“最近删除”？可撤销，任务、账单、资产和原件都会保留。', { title: '删除这张图', confirmLabel: '删除', danger: true })) return;
    if (!alive.current || owner !== liveDraft.current.ownerId) return;
    await mutate(record, 'delete');
    if (alive.current && owner === liveDraft.current.ownerId) setNotice('这张图片已移到最近删除，可撤销；任务、账单和原件保留。');
  }
  async function restore(record: AvatarRecord) { await run(async () => {
    if(liveDraft.current.draftEditBlocked)throw new Error('原提交尚未确认，请先查询原任务');
    rememberResult();
    if (record.kind === 'config') { if(imageTask?.asset)setPreviousImageTask(imageTask);setRules({...record.rules!,layout:avatarLayout(record.rules!),configId:record.id,configRevision:record.revision,choiceSources:Object.fromEntries(Object.keys(record.rules!.choices).map(key=>[key,'config']))}); editing.current = record;planRef.current=null;setPlan(null);setTasks([]);setSourceTask(null); setNotice('已载入配置；修改后选择保存或另存为。'); return; }
    const result = await api<{plan:AvatarPlan;sourceTask?:Task|null}>({ action: 'restore', id: record.id }); setRules({...result.plan.candidates[0].rules,layout:avatarLayout(result.plan)});planRef.current=result.plan.id; setPlan(result.plan);setModel(result.plan.model);setQuality(result.plan.quality);setResolution(result.plan.resolution);setSourceTask(result.sourceTask||null); setIndex(0); setTasks([]); setPending(false); setNotice('已恢复完整人物、条件、锁和历史生成参数；没有新建任务或扣除点数。出图前需更新报价。');
  }); }
  function setChoice(field: string, value: string) { setRules(old => ({ ...old, choices: { ...old.choices, [field]: value },choiceSources:{...old.choiceSources,[field]:'user'},choiceEditedAt:{...old.choiceEditedAt,[field]:Date.now()} })); }
  async function returnImage() { await run(async () => { if (!ticketId || !image) return;if(!window.opener||window.opener.closed)throw new Error('原窗口已关闭，请在原任务的素材库重新选择；图片仍保留。'); const response = await fetch('/api/avatar-studio/handoff', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({action:'choose', id:ticketId, assetId:image.id}) }); const data = await readJsonResponse<{error?:string}>(response); if (!response.ok) throw new Error(data.error || '返回未确认'); window.opener.postMessage({ type: 'sd2:avatar-return', ticketId }, location.origin); window.opener.focus(); setNotice('已选择这张，正在等待原任务确认；原图仍保存在我的素材。'); }); }
  const visibleRecords = records.filter(r => r.kind === tab && Boolean(r.deletedAt) === deleted);
  const historyResults = visibleRecords.filter(record => record.kind === 'result').map(record => {
    const output = tasks.find(value => value.id === record.taskId) || (sourceTask?.id === record.taskId ? sourceTask : recordTasks[record.taskId || '']);
    const assetId = output?.asset?.id || record.assetId;
    return {
      id: record.id, record, output, label: record.name,
      status: output ? taskLabel(output) : '状态未读取',
      notice: hasReturnedImage(output) && studioOutputMismatchDisposition(output.resultDisposition) ? output.error : undefined,
      billing: output?.billing,
      pending: Boolean(output && ['queued', 'running'].includes(output.status)),
      media: assetId ? { src: output?.asset?.original_url || `/api/image-studio/assets/${assetId}`,
        thumbnailSrc: output?.asset?.thumbnail_url || `/api/image-studio/assets/${assetId}?thumbnail=1`,
        alt: record.name, fileName: 'avatar.png', imageSharing: false,
        contentKey: record.deletedAt ? undefined : `asset:${assetId}` as const } : undefined,
      download: hasReturnedImage(output) ? () => handImageDownloadToBrowser(`/api/image-studio/download?id=${encodeURIComponent(output.id)}`, output.asset.file_name || 'avatar.png') : undefined,
    } satisfies GeneratedImageResult & { record: AvatarRecord; output: Task | null | undefined };
  });
  const selectedOptionalConditions = Object.entries(rules.choices)
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([field, value]) => `${fieldLabels[field] || field}：${value}`);
  const clarificationIssues = activeParse?.state === 'needs-clarification'
    ? Array.from(new Set(activeParse.understanding?.issues || []))
    : [];
  if (!ready || initializedOwner.current !== ownerId) return <main className={styles.page}><h1>{management ? '人物配置管理' : '人物生成'}</h1><p role="status">正在读取工作现场</p></main>;
  return <main className={styles.page}>
    <header className={styles.heading}><h1>{management ? '人物配置管理' : '人物生成'}</h1><div className={styles.controls}><Link href={management ? '/tools/avatar-studio' : '/tools/avatar-studio/configs'}>{management ? '返回人物生成' : '管理配置'}</Link>{ticketId && <button type="button" onClick={() => window.opener?.focus()}><ArrowLeft size={15}/>返回原任务</button>}<button type="button" disabled={busy||draftEditBlocked} onClick={resetDraft} title="重置人物草稿"><RotateCcw size={15}/></button></div></header>
    {plan?.warnings?.map((warning,i)=><div role="status" className={styles.notice} key={i}>{warning}</div>)}
    {error && <div role="alert" className={`${styles.notice} ${styles.error}`}>{error}</div>}{notice && <div role="status" className={styles.notice}>{notice}</div>}
    {busy&&stage&&<div role="status" className={styles.notice}>{stage}；当前草稿保留。</div>}
    {layoutChanged&&<div role="status" className={styles.notice}>排版已变，请重新报价；旧图片和人物条件保留，不直接按旧计划提交。</div>}
    {conditionsChanged&&<div role="status" className={styles.notice}>人物条件已变化，旧图片和任务保留；旧报价不能直接出图。</div>}
    {(!management || editing.current) && <fieldset className={styles.layout} disabled={busy||referenceUploading||!ready}>
      <div className={styles.mainColumn}>
      <section aria-label="人物结果" data-avatar-results>
        <GeneratedImageResults items={sharedResults} scope={completionResultScope} navigationIntent={completionNavigation}
          loading={!ready} emptyLabel="暂无人物图片" selectedId={task?.id || (plan ? `draft:${sheet ? plan.id + ':sheet' : plan.candidates[index]?.characterId + ':' + index}` : imageTask?.id)}
          onSelect={item => { if (item.candidateIndex >= 0 && !sheet) setIndex(item.candidateIndex); }}
          renderOverlay={(item, controls) => sheet && item.candidateIndex >= 0 && item.media && plan
            ? <AvatarSheetPreview overlay src={item.media.thumbnailSrc || item.media.src} layout={avatarLayout(plan)} index={index} onSelect={setIndex} onPreview={controls.openPreview} /> : null}
          renderSupplement={item => sheet && item.candidateIndex >= 0 && !item.media && plan ? <div className={styles.controls} aria-label="人物草稿分格">{plan.candidates.map((candidate, cell) => <button type="button" key={candidate.characterId} aria-pressed={index === cell} onClick={() => setIndex(cell)}>{avatarCellLabel(plan.layout, cell)}格人物</button>)}</div> : null}
          renderActions={item => item.media && item.output?.asset ? <>
            <button type="button" disabled={busy||draftEditBlocked||referenceIds.includes(item.output.asset.id)} onClick={()=>{try{addReferences([item.output!.asset!.id]);setNotice('已添加整图参考；没有上传、生成或扣费。');}catch(e){setError((e as Error).message);}}}><ImagePlus size={15}/>整图参考</button>
            {sheet && item.candidateIndex >= 0 && plan && <button type="button" disabled={busy} onClick={()=>void run(async()=>{await downloadAvatarCell(item.media!.src,avatarLayout(plan),index);setNotice('已在本机裁出所选格并交给浏览器下载；没有生成、上传或收费。');})}><Download size={15}/>裁出此格</button>}
          </> : null}
          renderPrimaryActions={item => item.output?.status === 'queued' && item.output.snapshot?.imageChannelLabel ? <button type="button" disabled={busy} onClick={() => void run(async () => {
            if (!await confirm('只取消尚未向供应商请求的排队任务；已受理或结果未知的任务不取消。', { title: '取消排队', confirmLabel: '取消排队' })) return;
            const response = await fetch('/api/image-studio/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', id: item.output!.id }) });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || '取消未确认，请重新查询原任务');
            if (plan) await queryPlan(plan.id); await load();
          })}>取消未受理排队</button> : item.media && item.output?.asset && !sheet && item.candidateIndex >= 0 && plan ? <button type="button" disabled={busy} onClick={()=>void run(async()=>{await askName('人物名称','我的人物',{title:'保存人物',confirmLabel:'保存',onSubmit:async name=>{await api({action:'save',name,planId:plan.id,index:item.candidateIndex,record:{kind:'character'}});await load();}});})}><Save size={15}/>保存这个人</button> : null}
          renderDelete={item => item.media && item.output?.asset ? <button type="button" disabled={busy} title="删除这张图（可撤销）" aria-label={`删除${item.label}（可撤销）`} onClick={() => void run(() => removeResult(item.output!))}><Trash2 size={15}/></button> : null}
        />
        <div className={styles.controls}>
        {current&&<><button type="button" disabled={busy||blocked} onClick={()=>void prepare('new',undefined,false,true)}>{draftSheet?'换一组人物':'换一个人'}</button><button type="button" disabled={busy||blocked||needsAnalysis||sheet||draftSheet||!image&&!current.baselineAssetId} onClick={()=>void prepare('styling')}>换个造型</button>{(!tasks.length||layoutChanged||model!==plan?.model||quality!==plan?.quality||resolution!==plan?.resolution||current.compilerVersion!==AVATAR_COMPILER_VERSION)&&<button type="button" disabled={busy||blocked||conditionsChanged||needsAnalysis||(draftSheet||layoutChanged)&&plan?.candidates.length!==rules.candidates} onClick={()=>void quoteOriginal()}>重新报价并按原人物出图</button>}</>}
        {ticketId&&image&&<button type="button" className={styles.primary} disabled={busy} onClick={()=>void returnImage()}>使用这张并返回</button>}</div>
        {tasks.some(t=>t.status==='failed')&&!tasks.some(t=>['queued','running','uncertain'].includes(t.status))&&<button type="button" className={styles.quiet} disabled={busy||conditionsChanged||needsAnalysis||!plan||!avatarPlanChannelMatches(plan,imageChannel.channels,imageChannel.channelId)} onClick={()=>void run(async()=>{const draft=liveDraft.current;if(!plan||!avatarPlanChannelMatches(plan,imageChannel.channels,draft.channelId))throw new Error('失败任务使用的生图通道与当前选择不同，请按当前档位重新报价；没有新建任务。');const data=await api<{plan:AvatarPlan}>({action:'retry',id:plan!.id,channelId:draft.channelId,...(plan?.imageChannel?{imageChannel:plan.imageChannel}:{})});assertDraft(draft);await submit(data.plan,draft);})}>只重试失败项</button>}
        {previousImageTask?.asset&&imageTask===previousImageTask&&<p className={styles.price}>保留的上一张图片；当前人物或任务还没有新图片。</p>}
        {sheet&&<p className={styles.price}>整图不是单人的身份基准；可裁出所选格下载，保存人物仍需独立原图。</p>}
        {task?.error&&taskLabel(task)!==task.error&&!studioOutputMismatchDisposition(task.resultDisposition)&&<p className={styles.error}>{task.error}</p>}{tasks.length>0&&<p className={styles.price}>已返回 {tasks.filter(hasReturnedImage).length}/{plan?avatarOutputCount(plan):0} 张。图片已保存不代表人物要求已符合。</p>}
      </section>
      <section className={styles.input} aria-label="人物描述与生成" data-avatar-composer onPaste={event=>{
        const files=Array.from(event.clipboardData.items).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter((file):file is File=>!!file);
        if(files.length){event.preventDefault();void uploadPastedReferences(files);}
      }}>
        <div className={styles.referenceHeading}><strong>参考图（可选）</strong><span className={styles.price}>{referenceIds.length}/{MAX_REFERENCE_IMAGES}</span></div>
        <StudioReferenceGrid items={references} arrivedIds={referenceArrival.arrived} labels="auxiliary" compact standalone disabled={busy||draftEditBlocked}
          onChange={items=>setRules(old=>({...old,referenceIds:items.flatMap(item=>item.id?[item.id]:[])}))}
          onPreview={item=>{if(item.originalUrl)openImage(item.originalUrl,'人物参考图');}}>
          <button type="button" className={styles.addReference} disabled={busy||draftEditBlocked||referenceIds.length>=MAX_REFERENCE_IMAGES} onClick={()=>setPickerOpen(true)}><ImagePlus size={24}/><span>添加参考图</span></button>
        </StudioReferenceGrid>
        {referenceError&&<p role="status" className={styles.error}>{referenceError}</p>}
        {pasteProgress&&<UploadProgressIndicator label={pasteProgress.label} percent={pasteProgress.percent} busy/>}
        {!!failedReferences.length&&<div className={styles.controls}><span className={styles.error}>{failedReferences.length}张未上传，正文和已有参考保留</span><button type="button" disabled={busy||draftEditBlocked} onClick={()=>void uploadPastedReferences(failedReferences)}>重试未上传图片</button><button type="button" disabled={busy||draftEditBlocked} onClick={()=>setFailedReferences([])}>移除未上传图片</button></div>}
        <button type="button" className={styles.primary} disabled={!ready||busy||blocked||management||Boolean(channelIssue)} onClick={()=>void prepare()}>{busy?stage||'处理中':canContinueOriginal?'按原描述生成':draftSheet?`生成${avatarSheetLabel(rules.layout)}`:'生成独立头像'}</button>
        {channelIssue&&<p role="status" className={styles.price}>{channelIssue}</p>}{imageChannel.message&&<p role="status" className={styles.price}>{imageChannel.message}</p>}
        {canContinueOriginal&&<p className={styles.price}>原文字回复未取回，不再重复调用文字模型。</p>}
        <p className={styles.estimate}>
          {visibleBillingQuote
            ? imageUiQuotePriceText(visibleBillingQuote)
            : visibleDraftBillingEstimate
              ? imageUiQuotePriceText(visibleDraftBillingEstimate)
              : pricingBySpecification ? '按规格计费，费用待报价' : '费用待估算'}
        </p>
        {referenceUploading&&<span role="status" className={styles.price}>参考图上传中，请等待上传完成后生成。</span>}
        {blocked&&!referenceUploading && <button type="button" className={styles.quiet} onClick={()=>void run(async()=>{const id=planRef.current;if(!id)throw new Error('原计划编号暂不可读取，请保留草稿后重新打开页面；未重复提交');await queryPlan(id);})}>查询原提交，不重复生成</button>}

        <label className={styles.descriptionLabel}>描述你想要的人物<textarea value={rules.description} maxLength={3000} placeholder="反派、沉稳的上班族，或你自己的描述" onChange={e=>setRules(r=>({...r,description:e.target.value,descriptionEditedAt:Date.now()}))}/></label>
        {activeParse&&activeParse.state!=='not-started'&&<div aria-label="文案处理状态" role="status" className={styles.parseStatus}>
          <strong>{activeParse.state==='succeeded'?'可以生成':activeParse.state==='needs-clarification'?'条件有冲突':activeParse.state==='pending'?'正在处理描述':activeParse.state==='failed'?'描述处理失败':'处理状态待确认'}</strong>
          {!!activeParse.message&&<p>{activeParse.message}</p>}
          {!!clarificationIssues.length&&<p>需要确认：{clarificationIssues.join('；')}</p>}
          {activeParse.diagnostics&&<details className={styles.parseDetails}>
            <summary><span>排查信息</span><small>仅显示可安全用于定位的信息</small></summary>
            <div className={styles.parseSummary}>
              {activeParse.diagnostics.code&&descriptionDiagnosticLabels[activeParse.diagnostics.code]&&<p>状态：{descriptionDiagnosticLabels[activeParse.diagnostics.code]}</p>}
              {activeParse.diagnostics.phase&&descriptionPhaseLabels[activeParse.diagnostics.phase]&&<p>阶段：{descriptionPhaseLabels[activeParse.diagnostics.phase]}</p>}
              {activeParse.diagnostics.httpStatus!==undefined&&<p>服务响应状态：{activeParse.diagnostics.httpStatus}</p>}
              {activeParse.diagnostics.timeoutMs!==undefined&&<p>等待上限：{activeParse.diagnostics.timeoutMs.toLocaleString()} 毫秒</p>}
              {activeParse.diagnostics.elapsedMs!==undefined&&<p>已等待：{activeParse.diagnostics.elapsedMs.toLocaleString()} 毫秒</p>}
              {activeParse.diagnostics.headersMs!==undefined&&<p>收到响应耗时：{activeParse.diagnostics.headersMs.toLocaleString()} 毫秒</p>}
              {activeParse.diagnostics.bodyMs!==undefined&&<p>读取回复耗时：{activeParse.diagnostics.bodyMs.toLocaleString()} 毫秒</p>}
              {activeParse.diagnostics.networkCode&&<p>网络状态：{activeParse.diagnostics.networkCode}</p>}
              {activeParse.diagnostics.upstreamRequestId&&<p style={{overflowWrap:'anywhere'}}>上游请求编号：{activeParse.diagnostics.upstreamRequestId}</p>}
            </div>
          </details>}
          {activeParse.state!=='succeeded'&&<div className={styles.controls}><button type="button" disabled={busy} onClick={()=>void run(async()=>{const binding=liveDraft.current.analysisBinding;const data=await api<{parse:DescriptionStatus}>({action:'parse-status',description:rules.description});if(liveDraft.current.analysisBinding===binding){setParseStatus(data.parse);setParseBinding(binding);}})}>查询解析状态</button>{activeParse.canRecheck&&<button type="button" disabled={busy} onClick={()=>void analyze(undefined,true)}>免费重检原回复</button>}{activeParse.retryToken&&activeParse.state==='failed'&&<button type="button" disabled={busy||blocked} onClick={()=>void analyze(activeParse.retryToken)}>确认后重新解析一次</button>}</div>}
        </div>}
        {activeParse&&(activeParse.understanding||activeParse.constraints)&&<details className={styles.parseDetails}>
          <summary><span>理解摘要</span><small>{activeParse.understanding?.summary||'查看当前文案的处理结果'}</small></summary>
          <div className={styles.parseSummary}>
            {activeParse.understanding&&<>{!!activeParse.understanding.explicit.length&&<p>文案明确要求：{activeParse.understanding.explicit.join('；')}</p>}{!!activeParse.understanding.soft.length&&<p>方向：{activeParse.understanding.soft.join('；')}</p>}<p>未指定项可以随机：{activeParse.understanding.randomizable.join('、')||'按已确认条件准备人物'}</p>{activeParse.understanding.issues.map((issue,i)=><p key={i}>{issue}</p>)}</>}
            {activeParse.constraints&&<p>当前生效条件：{effectiveConditions(activeParse.constraints,rules).join('；')||'未指定的外观按允许范围随机'}。同一项以最新文案或快捷条件为准。</p>}
          </div>
        </details>}
        <div className={styles.controls}><button type="button" disabled={busy} onClick={()=>void saveRules()}><Save size={15}/>保存规则</button>{editing.current && <button type="button" disabled={busy} onClick={()=>void saveRules(true)}>另存为</button>}</div>
        <GenerationCompletionSettings ownerId={ownerId} />
        {!!recentConfigs.length&&<section><small>最近配置</small>{recentConfigs.map(r=><button type="button" className={styles.quiet} key={r.id} onClick={()=>void restore(r)}>{r.name}</button>)}</section>}
      </section>
      </div>
      <aside className={styles.detail} aria-label="当前人物信息">
        <details className={styles.optional} open={advanced} onToggle={e=>setAdvanced(e.currentTarget.open)}>
          <summary><span>补充条件（可选）</span><small className={styles.optionalSummary}>{selectedOptionalConditions.length?`已选：${selectedOptionalConditions.join('；')}`:'未设置，按描述或随机'}</small></summary>
          <div className={styles.optionalFields}>
            {quickFields.map(field=><label key={field}>{fieldLabels[field]}{field==='age' ? <input type="text" inputMode="numeric" maxLength={5} placeholder="按描述 / 随机" value={rules.choices[field]||''} onChange={e=>setChoice(field,e.target.value)}/> : <select value={rules.choices[field]||''} onChange={e=>setChoice(field,e.target.value)}><option value="">按描述 / 未指定随机</option>{Array.from(new Set(catalog[field])).map(v=><option key={v}>{v}</option>)}</select>}</label>)}
            {['nationality','ancestry','hair_shape','hair_texture','bangs','parting','hair_arrangement','face_shape','hair_color','skin_tone','temperament','body_type','facial_hair'].map(field=><label key={field}>{fieldLabels[field]}<input list={`avatar-${ownerId}-${field}`} maxLength={120} placeholder="按描述 / 自定义" value={rules.choices[field]||''} onChange={e=>setChoice(field,e.target.value)}/><datalist id={`avatar-${ownerId}-${field}`}>{catalog[field].map(v=><option key={v} value={v}/>)}</datalist></label>)}
            <label>随机强度<select value={rules.intensity} onChange={e=>setRules(r=>({...r,intensity:e.target.value as AvatarRules['intensity']}))}><option value="conservative">保守</option><option value="standard">标准</option><option value="bold">大胆</option></select></label>
          </div>
        </details>
        <div className={styles.controls} aria-label="图片排版"><button type="button" aria-pressed={rules.layout==='contact-sheet'} onClick={()=>setRules(r=>({...r,layout:'contact-sheet',people:1,candidates:4}))}>四宫格（1张）</button><button type="button" aria-pressed={rules.layout==='contact-sheet-9'} onClick={()=>setRules(r=>({...r,layout:'contact-sheet-9',people:1,candidates:9}))}>九宫格（1张）</button><button type="button" aria-pressed={!draftSheet} onClick={()=>setRules(r=>({...r,layout:'independent',candidates:r.candidates===9?4:r.candidates}))}>独立头像</button></div>
        {!draftSheet&&<div className={styles.controls}><button type="button" aria-pressed={rules.people === 1} onClick={() => setRules(r => ({...r,people:1}))}>单人头像</button><button type="button" aria-pressed={rules.people > 1} onClick={() => setRules(r => ({...r,people:2}))}>多人</button>{rules.people > 1 && <select aria-label="每张图片人数" value={rules.people} onChange={e=>setRules(r=>({...r,people:Number(e.target.value) as 2|3|4}))}>{[2,3,4].map(n=><option key={n} value={n}>{n}人</option>)}</select>}</div>}
        <label>图片模型<select value={modelChoices.includes(model) ? model : ''} disabled={busy||pending} onChange={e=>setModel(e.target.value)}><option value="" disabled>{modelAvailabilityReason || "请选择已开放模型"}</option>{modelChoices.map(m=><option key={m} value={m}>{IMAGE_STUDIO_MODEL_LABELS[m as keyof typeof IMAGE_STUDIO_MODEL_LABELS]||m}</option>)}</select></label>
        {model !== 'gpt-image-2.5-sunburst' && <label>供应商<ImageGenerationChannelSelect channels={imageChannel.channels} value={imageChannel.channelId} disabled={busy||pending} onChange={imageChannel.select} model={model} legacyReady={billingReadiness?.models?.[model]?.ready}/></label>}
        <div className={styles.quick}><label>质量<select value={quality} disabled={busy||pending} onChange={e=>setQuality(e.target.value)}>{!qualityChoices.includes(quality)&&<option value={quality} disabled>{model === 'gpt-image-2.5-sunburst' ? '原质量待选择' : `${quality}（当前通道不支持）`}</option>}{qualityChoices.map(q=><option key={q} value={q}>{imageStudioQualityLabel(model,q)}</option>)}</select></label><label>分辨率<select value={resolution} disabled={busy||pending} onChange={e=>setResolution(e.target.value)}>{!resolutionChoices.includes(resolution)&&<option value={resolution} disabled>{resolution}（当前通道不支持）</option>}{resolutionChoices.map(q=><option key={q}>{q}</option>)}</select></label></div>
        <ImageUsageProjectSelect ownerId={ownerId} value={usageProject.projectId} onChange={usageProject.setProjectId} storageIssue={usageProject.storageIssue} disabled={!usageProject.ready || busy || draftEditBlocked} />
        {!draftSheet&&<div className={styles.controls} aria-label="不同候选数量">{[1,2,4].map(n=><button key={n} type="button" aria-pressed={rules.candidates===n} onClick={()=>setRules(r=>({...r,candidates:n as 1|2|4}))}>{n}位候选</button>)}</div>}
        <h2>{sheet?`${avatarCellLabel(plan?.layout,index)}格人物`:'当前人物'}</h2>{current ? <><p>{current.members.map(d=>`${d.fields.gender.value} · ${d.fields.age.value}岁 · ${d.fields.face_shape.value} · ${d.fields.hair_length.value}`).join('；')}</p><small>{sheet?`${avatarSheetLabel(plan?.layout)}保留${plan?.candidates.length}份人物条件；整图不能作为单人身份基准。`:'保持同人使用原图参考，模型仍可能改变面部；基准图不会自动替换。'}</small>{[...quickFields,'face_shape'].map(field=>{const f=current.members[0].fields[field];return <div key={field} className={styles.field}><span>{fieldLabels[field]}</span><select aria-label={`微调${fieldLabels[field]}`} value={rules.choices[field]||f.value} onChange={e=>setChoice(field,e.target.value)}>{Array.from(new Set([f.value,...catalog[field]])).map(v=><option key={v}>{v}</option>)}</select><button type="button" aria-label={`锁定${fieldLabels[field]}`} title={`锁定${fieldLabels[field]}，${f.source==='user'?'用户指定':f.source==='random'?'随机生成':'继承或推断'}`} aria-pressed={!!rules.locks[field]} onClick={()=>setRules(r=>{const locks={...r.locks};if(locks[field])delete locks[field];else locks[field]={...f,locked:true,manualLock:true};return {...r,locks};})}>{rules.locks[field]?<Lock size={14}/>:<Unlock size={14}/>}</button><button type="button" disabled={busy||blocked||sheet||draftSheet||!!rules.locks[field]||f.locked} title={`只重抽${fieldLabels[field]}，不出图`} aria-label={`只重抽${fieldLabels[field]}`} onClick={()=>void prepare('tweak',field,true)}><Dice5 size={15}/></button></div>;})}<div className={styles.controls}>{[...quickFields,'face_shape'].filter(field=>rules.choices[field]&&rules.choices[field]!==current.members[0].fields[field].value).map(field=><button type="button" className={styles.quiet} key={field} disabled={busy||blocked||sheet||draftSheet} onClick={()=>void prepare('tweak',field)}>微调{fieldLabels[field]}</button>)}</div><details><summary>完整人物信息</summary>{current.members.map((dna,i)=><div key={dna.seed}><strong>人物 {i+1}</strong><p>明显特征 {dna.details.filter(d=>d.prominence!=='micro').length} / 默认预算 {dna.featureBudget}</p>{Object.entries(dna.fields).map(([key,f])=><p key={key}>{fieldLabels[key]||key}：{f.value || '未指定'} · {f.source==='user'?'用户指定':f.source==='config'?'配置继承':f.source==='inferred'?'范围推断':'随机生成'}{f.locked?' · 已固定':''}</p>)}</div>)}</details><details><summary>人物描述与提示词</summary><div className={styles.prompt}>{activePrompt}</div><button className={styles.quiet} type="button" onClick={()=>void navigator.clipboard.writeText(activePrompt).catch(()=>setError('复制失败，请手动选择文本'))}><Copy size={15}/>复制提示词</button><small>随机规则 {current.members[0].ruleVersion}，图片模型不提供可复现的生图种子。</small></details>{currentRecord&&<label>人物符合度<select value={currentRecord.qualityStatus||'unreviewed'} onChange={e=>void run(()=>mutate(currentRecord,'quality',{record:{qualityStatus:e.target.value}}))}><option value="unreviewed">未人工确认</option><option value="matches">符合要求</option><option value="mismatch">不符合要求</option></select></label>}</> : <small>生成后查看人物信息</small>}</aside>
    </fieldset>}
    <section className={styles.records}><div className={styles.heading}><div className={styles.controls}>{(['config','character','result'] as const).map(t=><button type="button" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='config'?'随机规则':t==='character'?'保存的人物':'生成历史'}</button>)}</div><label><input type="checkbox" checked={deleted} onChange={e=>setDeleted(e.target.checked)} style={{width:'auto'}}/> 最近删除</label></div>
      {tab === 'result' ? <GeneratedImageResults key={`${ownerId}:${deleted}`} items={historyResults}
        scope={`sd2:avatar-history-results:v1:${ownerId}:${deleted ? 'deleted' : 'active'}`}
        hasMore={Boolean(cursor)} total={recordTotal} loadMore={async () => { if (cursor) await load(true, cursor); }} busy={busy}
        emptyLabel={deleted ? '暂无已删除的生成记录' : '暂无生成历史'}
        renderMetadata={({record, status}) => <div className={styles.recordText}><strong title={record.name}>{record.name}</strong><small><RelativeTime value={record.createdAt}/> · {status}{descriptionInterpretationLabel(record.descriptionInterpretation) ? ` · ${descriptionInterpretationLabel(record.descriptionInterpretation)}` : ''}</small></div>}
        renderPrimaryActions={({record}) => record.deletedAt ? <button type="button" disabled={busy} onClick={()=>void run(()=>mutate(record,'undelete'))}>撤销删除</button> : null}
        renderActions={({record}) => record.deletedAt ? null : <>
          <button type="button" disabled={busy} onClick={()=>void restore(record)}>恢复草稿</button>
        </>}
        renderDelete={({record}) => !record.deletedAt ? <button type="button" title="删除生成记录" aria-label={`删除生成记录：${record.name}`} disabled={busy} onClick={()=>void run(async()=>{if(await confirm(`删除“${record.name}”？可撤销，不删除已有图片、资产或其他历史。`,{title:'删除记录',confirmLabel:'删除',danger:true}))await mutate(record,'delete');})}><Trash2 size={15}/></button> : null}
      /> : <>      {visibleRecords.map(r=>{const t=tasks.find(task=>task.id===r.taskId)||(sourceTask?.id===r.taskId?sourceTask:recordTasks[r.taskId||'']);const interpretation=descriptionInterpretationLabel(r.descriptionInterpretation);const imageSource=[t?.snapshot?.imageSupplierName,t?.snapshot?.imageChannelLabel].filter((value):value is string=>typeof value==='string'&&Boolean(value.trim())).join(' · ');return <article className={styles.record} key={r.id}>{t?.asset||r.assetId?<button type="button" className={styles.recordCover} aria-label={`预览${r.name}`} onClick={()=>openImage(t?.asset?.original_url||`/api/image-studio/assets/${r.assetId}`,r.name)} onDoubleClick={()=>openImage(t?.asset?.original_url||`/api/image-studio/assets/${r.assetId}`,r.name)}><img src={t?.asset?.thumbnail_url||t?.asset?.original_url||`/api/image-studio/assets/${r.assetId}?thumbnail=1`} alt={r.name}/></button>:<span className={styles.recordCover}><UserRound size={24}/></span>}<div className={styles.recordText}><strong>{r.name}</strong><small><RelativeTime value={r.createdAt}/> · {r.kind==='result'?(t?statusLabel[t.status]:'状态未读取'):r.kind==='config'?`配置第${r.revision}版`:'已保存人物'}{imageSource?` · 生成时供应商：${imageSource}`:''}{interpretation?` · ${interpretation}`:''}</small></div><div className={styles.controls}>{r.deletedAt?<button type="button" disabled={busy} onClick={()=>void run(()=>mutate(r,'undelete'))}>撤销删除</button>:<><button type="button" disabled={busy} onClick={()=>void restore(r)}>{r.kind==='config'?'使用/编辑':'恢复草稿'}</button>{r.kind==='config'&&<><button type="button" onClick={()=>void run(async()=>{await askName('配置名称',r.name,{title:'重命名',onSubmit:async name=>mutate(r,'rename',{name})});})}>重命名</button><button type="button" onClick={()=>void run(async()=>{await api({action:'save',name:`${r.name}副本`,record:{kind:'config',rules:r.rules}});await load();})}>复制</button></>}<button type="button" disabled={busy} onClick={()=>void run(async()=>{if(await confirm(`删除“${r.name}”？可撤销，不删除已有图片、资产或其他历史。`,{title:'删除记录',confirmLabel:'删除',danger:true}))await mutate(r,'delete');})}><Trash2 size={15}/>删除</button></>}</div></article>;})}
      </>}

      {tab !== 'result'&&!visibleRecords.length&&<p className={styles.empty}>暂无{deleted?'已删除':''}{tab==='config'?'配置':tab==='character'?'人物':'生成历史'}</p>}{tab !== 'result'&&cursor&&<button type="button" className={styles.quiet} disabled={busy} onClick={()=>void run(async()=>{await load(true,cursor);})}>加载更多</button>}
    </section>
    <ResourceLibraryPicker open={pickerOpen} imageOnly target="image-studio" purpose="avatar-reference" contextKey={`${ownerId}:avatar-reference:${ticketId || "draft"}`} initialSource="random-person" title="添加人物参考图" confirmLabel="添加到参考区" maxSelection={MAX_REFERENCE_IMAGES}
      currentCount={referenceIds.length} currentAssetIds={referenceIds} onClose={()=>setPickerOpen(false)} onUploadFile={uploadReference}
      onConfirm={async ids=>{addReferences(ids);referenceArrival.mark(ids.filter(id => !referenceIds.includes(id)));return true;}}/>
    {imagePreview&&<ZoomableImagePreview src={imagePreview.src} alt={imagePreview.alt} fileName="avatar.png" imageSharing={false}
      comparisonCandidates={[...tasks, ...(sourceTask ? [sourceTask] : []), ...Object.values(recordTasks)].flatMap(task => hasReturnedImage(task) ? [{ src: task.asset.original_url, thumbnailSrc: task.asset.thumbnail_url || undefined, alt: '人物整图', contentKey: `asset:${task.asset.id}` as const }] : [])}
      onClose={()=>setImagePreview(null)}/>} {productDialog}
  </main>;
}
