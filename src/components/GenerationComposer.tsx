'use client';

import { usePricingModelAvailability } from '@/lib/pricing/use-model-availability';
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import type {
  GenerationMode,
  VideoRatio,
  VideoDuration,
  VideoResolution,
  AssetCollection,
  WorkspaceAssetItem,
} from '@/types';
import { checkPrompt } from '@/components/PromptChecker';
import { useWorkspace, WorkspaceInputRecoveryError, type WorkspaceInputRecovery } from '@/lib/hooks/useWorkspace';
import { uploadSession } from '@/lib/http/upload-session';
import type { CompletedTaskReuse, TaskReuseInputBackup, TaskReuseUndoScope } from '@/lib/navigation/task-reuse-client';
import { readTaskReuseInputBackup, readCompletedTaskReuse, taskReuseUndoMatches, sameTaskReuseReceipt, taskReuseInputSignature, hasTaskReuseInput,
  prepareVideoModeSwitch, readVideoModeSwitch, finishVideoModeSwitch, writeVideoInputDraft, retainModeRecoveryDraft, type VideoInputSurface, type VideoModelChoice, type ModeInputDraft } from '@/lib/navigation/task-reuse-client';
import type { ReuseUndoAction } from '@/components/generate/TaskReuseStatus';
import recoveryStyles from '@/components/generate/reuse-feedback.module.css';
import type { WorkspaceReadResult } from '@/lib/hooks/useWorkspace';
import type { ComposerReuseState } from '@/lib/navigation/task-reuse-intent';
import { ImageSetToolbar } from '@/components/ImageSetToolbar';
import { ReferenceStrip } from '@/components/ReferenceStrip';
import { CharacterAssetPanel, useCharacterAssetDirectory } from '@/components/CharacterAssetPanel';
import type { CharacterAssetDTO, ReferenceImageInput } from '@/lib/character-assets/types';
import { readClientReferenceInputs, referenceInputKey, rebindReferenceMarkers } from '@/lib/character-assets/client-inputs';
import { PromptEditor } from '@/components/PromptEditor';
import { PromptOptimization } from '@/components/generate/PromptOptimization';
import type { PromptOptimizationApplication, VideoPromptContext } from '@/lib/ai-skills/prompt-optimization-contract';
import type { PromptMentionCandidate } from '@/components/PromptMentionPopover';
import { ComposerStatusLine } from '@/components/ComposerStatusLine';
import { ComposerActionBar, type ComposerProviderStatus, type ComposerSelectOption } from '@/components/ComposerActionBar';
import { ErrorTranslator } from '@/components/ErrorTranslator';
import { PromptGroupSelection, type GroupOptimizationRequest } from '@/components/generate/PromptGroupPicker';
import { parseVideoPromptGroupRefs, type VideoPromptGroupRef } from '@/lib/video/prompt-groups';
import './generate/generate-redesign.css';
import type { ReferenceAlbumSelection } from '@/components/ReferenceAlbumPicker';
import type { PickerItem } from '@/lib/assets/picker-types';
import { useMaterialArrival } from '@/components/useMaterialArrival';
import { UploadedImagePicker, type UploadedAssetSelection } from '@/components/UploadedImagePicker';
import MediaPreview from '@/components/MediaPreview';
import { useVideoPricing } from '@/lib/pricing/use-video-pricing';
import { SEEDANCE_EXTENSION_RATIO } from '@/lib/provider/seedance-video-extension';
import { taskDetailHref } from '@/lib/navigation/return-to';
import { seedanceReferenceMediaCapabilities, validateSeedanceReferenceMediaPreflight } from '@/lib/provider/reference-media-policy';
import { SEEDANCE_2_5_MODEL_ID, isSeedanceOverseasModel, isSeedanceArkModel, isSeedanceVideoDuration, seedanceVideoMaxDuration } from '@/lib/provider/seedance-models';
import { SEEDANCE_DRAFT_RESOLUTION } from '@/lib/provider/seedance-draft';
import type { GenerationDefaults } from '@/lib/preferences/generation';
import { readImageResultVideoDraft, saveImageResultVideoDraft, type ImageResultVideoHandoff } from '@/lib/image-result-next/video-draft';
import { TASK_REUSE_WORKSPACE_PARAM } from '@/lib/navigation/task-reuse-intent';
import { isVolcengineIpModelId, volcengineIpModelResolutions } from '@/lib/integrations/volcengine-ip-models';
import type { SerializedGenerationTemplate, TemplateModuleKey, TemplateModuleUsage } from '@/lib/templates/workbench';
import type { AgentPlan } from '@/lib/agent-plans/template-plans';
import type { StudioAssetRole, StudioGenerationHandoff } from '@/lib/template-studio/types';
import type { ContentKey } from '@/lib/content-reactions/types';
import {
  formatUnsupportedStudioParameters,
  getMissingRequiredStudioAssetSlot,
  getStudioMaterialCompatibilityError,
  mapStudioVideoParameters,
} from '@/lib/template-studio-video-handoff';
import { TemplateEditorDrawer } from '@/components/templates/TemplateEditorDrawer';
import { Bot, FileJson, Settings2, RotateCcw, ChevronDown } from 'lucide-react';
import {
  GENERATION_PROMPT_LIMIT_MESSAGE,
  MAX_GENERATION_PROMPT_CHARS,
} from '@/lib/prompt/limits';

const DEFAULT_GENERATION_MODE: GenerationMode = 'all_in_one_reference';
const DEFAULT_RATIO: VideoRatio = '16:9';

type ReferencePreviewRequest = {
  src: string;
  type: WorkspaceAssetItem['type'];
  title: string;
  poster?: string;
  contentKey?: ContentKey;
};
const DEFAULT_DURATION: VideoDuration = 5;
const DEFAULT_RESOLUTION: VideoResolution = '480p';
const TEMPLATE_MODIFIERS = ['更科技', '更快节奏', '更品牌', '更产品', '更情绪化', '更克制'];
const TEMPLATE_WORKBENCH_PREFS_KEY = 'seedance_template_workbench_preferences_v1';

const TEMPLATE_MODULE_LABELS: Record<TemplateModuleKey, string> = {
  character: '角色',
  logo: '标志',
  style: '风格',
  camera: '镜头',
};

type ModuleBuilderType = 'auto' | 'character' | 'logo' | 'style' | 'camera' | 'rule' | 'asset_rule' | 'temporal' | 'prompt_format';
type ResolvedModuleBuilderType = Exclude<ModuleBuilderType, 'auto'>;

const MODULE_BUILDER_OPTIONS: Array<{ value: ModuleBuilderType; label: string; hint: string }> = [
  { value: 'auto', label: '自动判断', hint: '让 Agent 按描述分类' },
  { value: 'character', label: '角色', hint: 'IP、人物、吉祥物' },
  { value: 'logo', label: 'Logo', hint: '标志、字标、品牌露出' },
  { value: 'style', label: '风格', hint: '视觉风格、材质、调色' },
  { value: 'camera', label: '镜头', hint: '景别、运镜、节奏' },
  { value: 'rule', label: '规则', hint: 'MUST / FORBID / SUGGEST' },
  { value: 'asset_rule', label: '素材带规则', hint: '图片素材用途与约束' },
  { value: 'temporal', label: 'Temporal 分段', hint: '时间段、镜头段落' },
  { value: 'prompt_format', label: '提示词格式', hint: '复用视频生成 skills' },
];

const MODULE_BUILDER_TYPE_LABELS: Record<ResolvedModuleBuilderType, string> = {
  character: '角色模块',
  logo: 'Logo模块',
  style: '风格模块',
  camera: '镜头模块',
  rule: '规则模块',
  asset_rule: '素材带规则模块',
  temporal: 'Temporal分段模块',
  prompt_format: '提示词格式模块',
};

const DEFAULT_MODULE_BUILDER_RULES = [
  '不要只生成自然语言描述，必须输出结构化模块。',
  '必须区分 prompt_required / context_only / validation_only。',
  '必须区分 MUST / FORBID / SUGGEST / CONTEXT。',
  '如果是图片素材，必须判断它是角色、Logo、风格、镜头、产品还是反例。',
  '如果缺少关键信息，必须先追问，不要直接生成。',
  '输出结果必须可保存为系统模块。',
].join('\n');

const VIDEO_PROMPT_FORMAT_BLOCK = {
  source: 'sd2-video-generate skill + 通用视频提示词格式',
  format: [
    '(创意名编号)',
    '【开场方式】，【空间/背景】，【主体】为视觉核心。主任务：【最终观众看到什么/记住什么】。限制：【禁止项】。',
    '时间 / 景别 / 运镜 / 内容',
    '(end)',
  ],
  shotFields: ['时间', '景别', '运镜', '内容'],
  rules: [
    '首行创意名最多两个中文字符加三位数字，例如 (弹力001)。',
    '先写总述，再拆镜头。',
    '每一镜只写一个核心动作。',
    '时间必须连续、不重叠，结尾落到目标总时长。',
    '每个分镜必须包含景别和运镜。',
    '内容写可拍画面，不写抽象评价。',
    '禁止项只放在总述限制里，正文默认使用正向画面描述。',
  ],
};

type TemplateWorkbenchPreferences = {
  selectedTemplateId?: string;
  modifiers?: string[];
};

interface PolledTask {
  id: string;
  local_status: string;
  provider_status: string | null;
  result_video_url: string | null;
  error_message: string | null;
  provider_cost_currency: string | null;
  provider_official_amount_minor: number | null;
  provider_final_amount_minor: number | null;
  provider_official_amount_micros: number | null;
  provider_final_amount_micros: number | null;
}

interface ReferenceAlbumOption {
  id: string;
  name: string;
  image_count: number;
  album_type: string;
  owner?: { id?: string; name: string | null; username: string | null; email?: string | null; avatar_url?: string | null; account_type?: string | null };
  project?: { name: string } | null;
  permissions?: { use?: boolean; edit?: boolean };
}

type MuskIntegrationConfig = {
  enabled: boolean;
  ready: boolean;
  base_url: string;
  default_model: string;
  api_key_configured: boolean;
};

function inferSingleReferenceAlbum(assets: WorkspaceAssetItem[]): { id: string; name: string } | null {
  if (assets.length === 0) return null;

  const firstAlbumId = assets[0].referenceAlbumId;
  const firstAlbumName = assets[0].referenceAlbumName;
  if (!firstAlbumId || !firstAlbumName) return null;

  const allFromSameAlbum = assets.every((asset) => {
    return asset.referenceAlbumId === firstAlbumId && asset.referenceAlbumName === firstAlbumName;
  });

  return allFromSameAlbum ? { id: firstAlbumId, name: firstAlbumName } : null;
}

function dedupeReferenceAlbums(albums: ReferenceAlbumOption[]): ReferenceAlbumOption[] {
  const seen = new Set<string>();
  return albums.filter((album) => {
    if (album.image_count <= 0) return false;
    const key = album.id;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function studioRoleForAsset(
  assetId: string,
  workspaceRole: string | null,
  handoff: StudioGenerationHandoff,
): StudioAssetRole {
  if (workspaceRole === 'first_frame') return 'first';
  if (workspaceRole === 'last_frame') return 'last';
  return handoff.assets.find((asset) => asset.assetId === assetId)?.role || 'reference';
}

function studioParameterField(key: string): string | null {
  const aliases: Record<string, string[]> = {
    provider: ['provider'],
    model: ['model'],
    generationMode: ['generationMode', 'generation_mode', 'mode'],
    ratio: ['ratio', 'aspectRatio', 'aspect_ratio'],
    duration: ['duration', 'durationSeconds', 'duration_seconds'],
    resolution: ['resolution'],
    seed: ['seed'],
    generateAudio: ['generateAudio', 'generate_audio'],
    returnLastFrame: ['returnLastFrame', 'return_last_frame'],
    watermark: ['watermark'],
    draft: ['draft'],
    h3LoraId: ['h3LoraId', 'h3_lora_id', 'loraId', 'lora_id'],
  };
  return Object.entries(aliases).find(([, keys]) => keys.includes(key))?.[0] || null;
}

function appendReferenceMarkers(value: string, labels: string[]): string {
  if (labels.length === 0) return value;
  const markers = labels.map((label) => `@${label}`).join(' ');
  const separator = value.length === 0 || /\s$/.test(value) ? '' : ' ';
  return `${value}${separator}${markers}`;
}

function formatReferenceTokens(labels: string[]): string {
  return labels.map((label) => `@${label}`).join(' ');
}

function readTemplateWorkbenchPreferences(): TemplateWorkbenchPreferences {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TEMPLATE_WORKBENCH_PREFS_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as TemplateWorkbenchPreferences;
  } catch {
    return {};
  }
}

function writeTemplateWorkbenchPreferences(patch: TemplateWorkbenchPreferences) {
  if (typeof window === 'undefined') return;
  const current = readTemplateWorkbenchPreferences();
  window.localStorage.setItem(TEMPLATE_WORKBENCH_PREFS_KEY, JSON.stringify({ ...current, ...patch }));
}

function initialTemplateModifiers() {
  const stored = readTemplateWorkbenchPreferences().modifiers;
  return Array.isArray(stored) && stored.length > 0
    ? stored.filter((modifier) => TEMPLATE_MODIFIERS.includes(modifier)).slice(0, TEMPLATE_MODIFIERS.length)
    : ['更科技'];
}

function moduleUsage(template: SerializedGenerationTemplate, key: TemplateModuleKey): TemplateModuleUsage {
  return template.module_bindings.module_usage?.[key] === 'reference' ? 'reference' : 'required';
}

function templateModuleItems(template: SerializedGenerationTemplate) {
  return (Object.keys(TEMPLATE_MODULE_LABELS) as TemplateModuleKey[])
    .map((key) => {
      const value = template.module_bindings[key];
      if (!value) return null;
      return {
        key,
        label: TEMPLATE_MODULE_LABELS[key],
        value,
        usage: moduleUsage(template, key),
      };
    })
    .filter((item): item is { key: TemplateModuleKey; label: string; value: string; usage: TemplateModuleUsage } => Boolean(item));
}

function resolveModuleBuilderType(intent: string, selectedType: ModuleBuilderType): ResolvedModuleBuilderType {
  if (selectedType !== 'auto') return selectedType;
  const text = intent.toLowerCase();
  if (/提示词|prompt|格式|分镜|景别|运镜/.test(text)) return 'prompt_format';
  if (/logo|标志|字标|品牌露出/.test(text)) return 'logo';
  if (/角色|人物|ip|吉祥物|兔|猫|形象/.test(text)) return 'character';
  if (/风格|质感|色彩|调色|材质|氛围/.test(text)) return 'style';
  if (/镜头|景别|运镜|推入|拉远|横移|跟随/.test(text)) return 'camera';
  if (/素材|图片|参考图|反例|绑定/.test(text)) return 'asset_rule';
  if (/时间|分段|temporal|段落|节奏/.test(text)) return 'temporal';
  return 'rule';
}

function moduleTargetForType(moduleType: ResolvedModuleBuilderType): string {
  if (moduleType === 'asset_rule') return 'asset';
  if (moduleType === 'prompt_format') return 'prompt';
  if (moduleType === 'temporal') return 'timeline';
  return moduleType;
}

function createModuleBuilderDraft(params: {
  intent: string;
  selectedType: ModuleBuilderType;
  rules: string;
  template: SerializedGenerationTemplate | null;
  duration: VideoDuration;
}) {
  const moduleType = resolveModuleBuilderType(params.intent, params.selectedType);
  const target = moduleTargetForType(moduleType);
  const cleanIntent = params.intent.trim().replace(/\s+/g, ' ');
  const fallbackName = MODULE_BUILDER_TYPE_LABELS[moduleType];
  const moduleName = cleanIntent ? cleanIntent.slice(0, 26) : fallbackName;
  const templateModules = params.template ? templateModuleItems(params.template) : [];
  const priority = moduleType === 'prompt_format' || moduleType === 'rule' ? 90 : 80;

  const promptBlock = moduleType === 'prompt_format'
    ? VIDEO_PROMPT_FORMAT_BLOCK
    : {
        description: cleanIntent || `为当前模板新增${fallbackName}。`,
        usage: moduleType === 'asset_rule'
          ? '识别素材用途并生成绑定规则。'
          : moduleType === 'temporal'
            ? `按 ${params.duration}s 生成连续分段和镜头节奏。`
            : '作为模板生成时的可注入提示词块。',
        adminReview: '管理员必须审核、修改并保存后才会进入正式模块库。',
      };

  return {
    moduleType,
    moduleName,
    source: 'module_builder_agent_draft',
    status: 'draft_requires_admin_review',
    templateContext: params.template ? {
      templateId: params.template.id,
      templateName: params.template.name,
      version: params.template.version,
      modules: templateModules.map((item) => ({
        key: item.key,
        name: item.value,
        usage: item.usage === 'required' ? 'prompt_required' : 'context_only',
      })),
      activeRuleCount: params.template.rules.filter((rule) => rule.status === 'active').length,
      assetCount: params.template.assets.filter((asset) => asset.status === 'active').length,
    } : null,
    builderRules: {
      defaultRules: DEFAULT_MODULE_BUILDER_RULES.split('\n'),
      sessionRules: params.rules.split('\n').map((rule) => rule.trim()).filter(Boolean),
    },
    assetBinding: moduleType === 'asset_rule'
      ? {
          assetId: null,
          usage: 'auto_classify_asset_role',
          requiresAssetReview: true,
        }
      : null,
    promptBlock,
    rules: [
      {
        ruleType: 'MUST',
        injectionMode: 'prompt_required',
        target,
        content: moduleType === 'prompt_format'
          ? '必须按通用视频提示词格式输出：创意名编号、总述、连续分镜行和 (end)。'
          : `必须把“${cleanIntent || fallbackName}”转成可注入的结构化模块。`,
        priority,
      },
      {
        ruleType: 'FORBID',
        injectionMode: 'validation_only',
        target,
        content: '禁止只输出自然语言说明，禁止跳过管理员确认直接入库。',
        priority: 100,
      },
      {
        ruleType: 'SUGGEST',
        injectionMode: moduleType === 'rule' ? 'validation_only' : 'context_only',
        target,
        content: '缺少关键素材、角色、Logo、目标时先追问，再生成最终模块。',
        priority: 70,
      },
    ],
    injectionMode: moduleType === 'rule' ? 'validation_only' : 'prompt_required',
    priority,
  };
}

interface Props {
  promptOptimizationEnabled?: boolean;
  videoRedesign?: boolean;
  videoSurface?: VideoInputSurface;
  allowVideoPromptGroups?: boolean;
  videoModelChoices?: VideoModelChoice[];
  modeSwitchBlocker?: string | null;
  modeSwitchInitializing?: boolean;
  feishuEnabled?: boolean;
  collections: AssetCollection[];
  creationContextKey?: string;
  reuseWorkspaceTabId?: string;
  initialSettings?: GenerationDefaults | null;
  preferencesReady?: boolean;
  onSettingsChange?: (settings: Omit<GenerationDefaults, 'projectId' | 'seedMode'>) => void;
  videoCardDefaults?: {
    id: string;
    ratio?: VideoRatio | null;
    duration?: VideoDuration | null;
    resolution?: VideoResolution | null;
  } | null;
  reuseDraft?: {
    extendVideo?: boolean;
    draft?: boolean;
    videoCardId?: string | null;
    model?: string | null;
    taskId: string;
    reuseKey: number;
    prompt: string;
    videoPromptGroups?: VideoPromptGroupRef[];
    referenceImageInputs?: ReferenceImageInput[];
    characterAssetReferences?: TaskReuseInputBackup['fields']['characterAssetReferences'];
    generationMode: GenerationMode;
    ratio: VideoRatio;
    duration: VideoDuration;
    resolution: VideoResolution;
    seed: number;
    generateAudio: boolean;
    returnLastFrame: boolean;
    watermark: boolean;
    resolutionApprovalConfirmed?: boolean;
  } | null;
  studioHandoff?: StudioGenerationHandoff | null;
  imageResultHandoff?: ImageResultVideoHandoff | null;
  interactionLocked?: boolean;
  onWorkspaceBusyChange?: (busy: boolean, reason?: 'read-error' | 'pending-attach' | 'uploading' | 'upload-failed' | 'saving' | 'picker-open' | 'loading' | null) => void;
  onWorkspaceRefreshReady?: (refresh: (() => Promise<WorkspaceReadResult>) | null) => void;
  inputRecoveryScope?: string | (() => string);
  completedTaskReuse?: CompletedTaskReuse | null;
  inputRecoveryContext?: () => Omit<TaskReuseUndoScope, 'workspaceId'>;
  onReuseUndoReady?: (action: ReuseUndoAction | null) => void;
  onInputRecoveryReady?: (capture: (() => TaskReuseInputBackup | false) | null) => void;
  onCaptureInputRecoveryTarget?: (target?: { projectId: string; videoCardId: string; videoBranchId: string }) => (() => void);
  onReuseStateChange?: (state: ComposerReuseState) => void;
  onPrepareReuseReady?: (prepare: (() => void) | null) => void;
  onReuseDraftApplied?: (taskId: string, reuseKey: number, outcome: 'applied' | 'read_failed' | 'context_changed' | 'unsupported', message?: string) => void;
  onCollectionLoad: (collectionId: string) => Promise<void>;
  onCollectionSave: (name: string) => Promise<void>;
  onCollectionNew: (name: string) => Promise<void>;
  require1080pApproval: boolean;
  submitAccessory?: React.ReactNode;
  creationRecovery?: React.ReactNode;
  creationRecoveryMessage?: string | null;
  settingsContent?: React.ReactNode;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  onSubmit: (params: {
    prompt: string;
    promptOptimizationApplicationId?: string;
    videoPromptGroups?: VideoPromptGroupRef[];
    generationMode: GenerationMode;
    ratio: VideoRatio;
    extendVideo?: boolean;
    duration: VideoDuration;
    resolution: VideoResolution;
    seed: number;
    generateAudio: boolean;
    returnLastFrame: boolean;
    watermark: boolean;
    resolutionApprovalConfirmed: boolean;
    referenceImageIds: string[];
    referenceImageInputs?: ReferenceImageInput[];
    referenceVideoUrls: string[];
    referenceAudioUrls: string[];
    templateId: string | null;
    agentRunId: string | null;
    selectedAgentPlanKey: string | null;
    agentPromptSnapshot: string | null;
    finalPromptSnapshot: string | null;
    promptUserEdited: boolean;
    provider: string | null;
    model: string | null;
    h3LoraId: string | null;
    pricingRevision: string | null;
    pricingQuoteToken?: string;
    quotedEstimatedCost?: number;
    draft: boolean;
    templateStudioRunId: string | null;
    imageResultReceiptId?: string | null;
    templateStudioAssets: Array<{ assetId: string; role: StudioAssetRole; type: 'image' | 'video' | 'audio'; slotKey?: string }>;
    templateStudioParameters: Record<string, unknown>;
  }) => Promise<void>;
  submitError: string | null;
  submitErrorDebug?: object | null;
  isSubmitting: boolean;
  hasRecordedSubmission?: boolean;
  result: {
    id: string;
    provider_task_id: string;
    prompt_rendered?: string;
    reference_image_notice?: string | null;
  } | null;
  polledResult: PolledTask | null;
  isPolling: boolean;
  onReset: () => void;
  selectedVideoCardId?: string | null;
  canManageTemplates?: boolean;
  templateMode?: 'disabled' | 'workbench';
  initialTemplateId?: string | null;
  resultReturnTo?: string;
  studioReturnTo?: string | null;
  submitDisabledReason?: string | null;
  providerLabel?: string;
  providerOptions?: ComposerSelectOption[];
  selectedProvider?: string | null;
  pricingProvider?: string;
  pricingModelId?: string;
  pricingProjectId?: string | null;
  onProviderChange?: (provider: string) => void;
  h3CapabilitiesReady?: boolean;
  providerStatus?: ComposerProviderStatus | null;
  modelLabel?: string;
  modelOptions?: ComposerSelectOption[];
  allowExtendedSeedanceDuration?: boolean;
  onModelChange?: (model: string) => void;
  auxiliaryLabel?: string;
  auxiliaryOptions?: ComposerSelectOption[];
  selectedAuxiliary?: string | null;
  onAuxiliaryChange?: (value: string) => void;
  seedanceDraft?: {
    createEnabled: boolean;
    message: string;
  };
  seedanceVideoExtensionEnabled?: boolean;
}

export function GenerationComposer({
  promptOptimizationEnabled = false,
  videoRedesign = false,
  videoSurface,
  allowVideoPromptGroups = false,
  videoModelChoices,
  modeSwitchBlocker = null,
  modeSwitchInitializing = false,
  feishuEnabled = false,
  collections,
  creationContextKey,
  reuseWorkspaceTabId,
  initialSettings,
  preferencesReady = false,
  onSettingsChange,
  videoCardDefaults,
  onCollectionLoad,
  onCollectionSave,
  onCollectionNew,
  onSubmit,
  submitAccessory,
  creationRecovery,
  creationRecoveryMessage,
  settingsContent,
  settingsOpen,
  onSettingsOpenChange,
  submitError,
  submitErrorDebug,
  isSubmitting,
  hasRecordedSubmission = false,
  result,
  polledResult,
  isPolling,
  onReset,
  reuseDraft,
  studioHandoff = null,
  imageResultHandoff = null,
  interactionLocked = false,
  onWorkspaceBusyChange,
  onWorkspaceRefreshReady,
  inputRecoveryScope = '',
  completedTaskReuse = null,
  inputRecoveryContext,
  onReuseUndoReady,
  onInputRecoveryReady,
  onCaptureInputRecoveryTarget,
  onReuseStateChange,
  onPrepareReuseReady,
  onReuseDraftApplied,
  require1080pApproval,
  selectedVideoCardId,
  canManageTemplates = false,
  templateMode = 'disabled',
  initialTemplateId = null,
  resultReturnTo = '/generate',
  studioReturnTo = null,
  submitDisabledReason = null,
  providerLabel = 'Seedance 视频',
  providerOptions = [],
  selectedProvider = 'seedance',
  pricingProvider,
  pricingModelId,
  pricingProjectId,
  onProviderChange,
  h3CapabilitiesReady = false,
  providerStatus = null,
  modelLabel = 'Seedance 2.0',
  modelOptions = [],
  allowExtendedSeedanceDuration = false,
  onModelChange,
  auxiliaryLabel = '',
  auxiliaryOptions = [],
  selectedAuxiliary = null,
  onAuxiliaryChange,
  seedanceVideoExtensionEnabled,
  seedanceDraft = {
    createEnabled: false,
    message: '暂未读取到样片能力配置，请刷新页面后重试。',
  },
}: Props) {
  const { isAvailable: modelAvailable, reason: modelAvailabilityReason } = usePricingModelAvailability();
  const workspace = useWorkspace(reuseWorkspaceTabId);
  const generationComposerRef = React.useRef<HTMLDivElement | null>(null);
  const workspaceOperationCountRef = React.useRef(0);
  const workspaceReadCountRef = React.useRef(0);
  const reuseMountedRef = React.useRef(true);
  useEffect(() => { reuseMountedRef.current = true; return () => { reuseMountedRef.current = false; }; }, []);
  const templateEnabled = templateMode === 'workbench';
  const appliedReuseDraftRef = React.useRef<string | null>(null);
  const appliedInitialSettingsRef = React.useRef(false);
  const appliedVideoCardDefaultsRef = React.useRef<string | null>(null);
  const settingsTouchedRef = React.useRef(false);
  const reuseEditRevisionRef = React.useRef(0);
  const [reuseReadCompleteKey, setReuseReadCompleteKey] = useState<string | null>(null);
  const reportedReuseAppliedRef = React.useRef<string | null>(null);
  const appliedTemplateDefaultsRef = React.useRef<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<ReferencePreviewRequest | null>(null);
  const [showAlbumPicker, setShowAlbumPicker] = useState(false);
  const [showUploadedImagePicker, setShowUploadedImagePicker] = useState(false);
  // “替换” a reference through the shared picker (project rule, 2026-10-25).
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [referenceAlbums, setReferenceAlbums] = useState<ReferenceAlbumOption[]>([]);
  const [currentReferenceAlbumId, setCurrentReferenceAlbumId] = useState<string | null>(null);
  const [currentReferenceAlbumName, setCurrentReferenceAlbumName] = useState<string | null>(null);
  const [mentionNotice, setMentionNotice] = useState<string | null>(null);
  const [templates, setTemplates] = useState<SerializedGenerationTemplate[]>([]);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [demandText, setDemandText] = useState('');
  const [selectedModifiers, setSelectedModifiers] = useState<string[]>(initialTemplateModifiers);
  const [agentPlans, setAgentPlans] = useState<AgentPlan[]>([]);
  const [selectedPlanKey, setSelectedPlanKey] = useState<string | null>(null);
  const [agentRunId, setAgentRunId] = useState<string | null>(null);
  const [agentPromptSnapshot, setAgentPromptSnapshot] = useState<string | null>(null);
  const [promptUserEdited, setPromptUserEdited] = useState(false);
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [templateDrawerOpen, setTemplateDrawerOpen] = useState(false);
  const [templateSaveBusy, setTemplateSaveBusy] = useState(false);
  const [templateSaveError, setTemplateSaveError] = useState<string | null>(null);

  const [moduleBuilderType, setModuleBuilderType] = useState<ModuleBuilderType>('auto');
  const [moduleBuilderIntent, setModuleBuilderIntent] = useState('');
  const [moduleBuilderRules, setModuleBuilderRules] = useState(DEFAULT_MODULE_BUILDER_RULES);
  const [moduleBuilderDraft, setModuleBuilderDraft] = useState('');
  const [moduleBuilderNotice, setModuleBuilderNotice] = useState<string | null>(null);
  const [moduleBuilderBusy, setModuleBuilderBusy] = useState(false);
  const [moduleBuilderAgentRunId, setModuleBuilderAgentRunId] = useState<string | null>(null);
  const [muskConfig, setMuskConfig] = useState<MuskIntegrationConfig | null>(null);
  const [muskConfigLoading, setMuskConfigLoading] = useState(false);
  const [muskConfigError, setMuskConfigError] = useState<string | null>(null);
  const pendingMentionRequestRef = React.useRef<{
    source: 'history' | 'album';
    resolve: (insertText: string | null) => void;
  } | null>(null);

  // Composer 内部状态（受控于参数 props 透传）
  const [generationMode, setGenerationMode] = useState<GenerationMode>(DEFAULT_GENERATION_MODE);
  const referenceArrival = useMaterialArrival(`${workspace.workspace?.id || ''}:${generationMode}`);
  const [prompt, setPromptValue] = useState('');
  const [optimizationApplication, setOptimizationApplication] = useState<PromptOptimizationApplication | null>(null);
  const [groupOptimization, setGroupOptimization] = useState<(GroupOptimizationRequest & { scope: string }) | null>(null);
  const setPrompt = useCallback((value: React.SetStateAction<string>) => {
    setPromptValue(value);
    setOptimizationApplication(null);
  }, []);
  const [promptAttempted, setPromptAttempted] = useState(false);
  const [videoPromptGroups, setVideoPromptGroups] = useState<VideoPromptGroupRef[]>([]);
  const promptGroupsEnabled = videoRedesign && Boolean(videoSurface) && allowVideoPromptGroups;
  const ordinaryPromptMissing = videoRedesign && !prompt.trim() && !(promptGroupsEnabled && videoPromptGroups.length);
  useEffect(() => { if (!ordinaryPromptMissing) setPromptAttempted(false); }, [ordinaryPromptMissing]);
  const [ratio, setRatio] = useState<VideoRatio>(DEFAULT_RATIO);
  const [duration, setDuration] = useState<VideoDuration>(DEFAULT_DURATION);
  const [resolution, setResolution] = useState<VideoResolution>(DEFAULT_RESOLUTION);
  const [seed, setSeed] = useState<number>(-1);
  const [generateAudio, setGenerateAudio] = useState(true);
  const [returnLastFrame, setReturnLastFrame] = useState(false);
  const [watermark, setWatermark] = useState(false);
  const [selectedModel, setSelectedModel] = useState(videoSurface === 'normal' ? '' : modelOptions[0]?.id || '');
  const [draftMode, setDraftMode] = useState(false);
  const [extensionSource, setExtensionSource] = useState<string | null>(null);
  const [referenceImageInputs, setReferenceImageInputs] = useState<ReferenceImageInput[] | undefined>();
  const [referenceImageIssue, setReferenceImageIssue] = useState<string | null>(null);
  const [characterAssetReferences, setCharacterAssetReferences] = useState<TaskReuseInputBackup['fields']['characterAssetReferences']>();
  const [insertReferenceRequest, setInsertReferenceRequest] = useState<{ id: number; label: string } | null>(null);
  const characterOwner = workspace.workspace?.owner_id || null;
  const characterDirectory = useCharacterAssetDirectory(characterOwner, Boolean(videoSurface && !templateEnabled && !studioHandoff));
  const restoreReferenceInputs = useCallback((raw: unknown, issue?: string | null, snapshots?: TaskReuseInputBackup['fields']['characterAssetReferences']) => {
    const readableSnapshots = Array.isArray(snapshots) ? snapshots.filter(item => item && typeof item.characterAssetId === 'string'
      && Number.isSafeInteger(item.revision) && typeof item.name === 'string' && typeof item.assetId === 'string'
      && typeof item.uri === 'string' && Number.isSafeInteger(item.position)) : undefined;
    const snapshotIssue = snapshots !== undefined && (!readableSnapshots || readableSnapshots.length !== snapshots.length)
      || issue != null && typeof issue !== 'string' ? '原角色快照无法读取，选择和提示词已保留。请清除失效引用后重新选择。' : null;
    setCharacterAssetReferences(readableSnapshots);
    try { setReferenceImageInputs(readClientReferenceInputs(raw)); setReferenceImageIssue(snapshotIssue || (typeof issue === 'string' ? issue : null)); }
    catch (cause) { setReferenceImageInputs([]); setReferenceImageIssue(cause instanceof Error ? cause.message : '原角色引用无法读取，请清除失效引用后重新选择。'); }
  }, []);
  const orderedReferenceInputs = useMemo<ReferenceImageInput[]>(() => {
    const sites: ReferenceImageInput[] = workspace.assets.filter(asset => asset.type === 'image' && asset.referenceImageId
      && (!studioHandoff || studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'reference'))
      .sort((left, right) => imageResultHandoff?.intent === 'video' ? Number(right.role === 'first_frame') - Number(left.role === 'first_frame') : 0)
      .map(asset => ({ kind: 'site_image', referenceImageId: asset.referenceImageId! }));
    if (!referenceImageInputs) return sites;
    const retained = referenceImageInputs;
    const included = new Set(retained.map(referenceInputKey));
    return [...retained, ...sites.filter(input => !included.has(referenceInputKey(input)))];
  }, [referenceImageInputs, workspace.assets, studioHandoff, imageResultHandoff]);
  const selectedCharacters = useMemo(() => orderedReferenceInputs.filter((input): input is Extract<ReferenceImageInput, {kind:'ark_asset'}> => input.kind === 'ark_asset'), [orderedReferenceInputs]);
  const characterIssueFor = useCallback((input: Extract<ReferenceImageInput, {kind:'ark_asset'}>) => {
    if (!characterDirectory.ready) return characterDirectory.error || '正在核对角色目录，请稍候';
    if (characterDirectory.error) return characterDirectory.error;
    const record = characterDirectory.assets.find(asset => asset.id === input.characterAssetId);
    if (!record) return '记录不可用或无访问权限，请移除后重新选择';
    if (record.deletedAt) return '记录已删除，请恢复后显式更新，或从本次移除';
    if (!record.enabled) return '记录已停用，请启用后显式更新，或从本次移除';
    if (record.revision !== input.revision) return '角色版本已变化，请显式更新或从本次移除';
    return null;
  }, [characterDirectory.ready, characterDirectory.error, characterDirectory.assets]);
  const missingSiteReferences = referenceImageInputs?.filter((input): input is Extract<ReferenceImageInput, {kind:'site_image'}> => input.kind === 'site_image' && !workspace.assets.some(asset => asset.type === 'image' && asset.referenceImageId === input.referenceImageId)) || [];
  const characterBlocker = referenceImageIssue || (missingSiteReferences.length && !workspace.loading ? '部分原图片不在当前参考区，原编号已保留。请重新读取素材，或显式移除失效图片引用。' : null) || (selectedCharacters.length ? videoSurface !== 'ip'
    ? '私域角色仅支持 IP 线路，请明确选择 IP 型号切换后使用。'
    : generationMode !== 'all_in_one_reference' ? '角色资产仅支持全能参考，请切回全能参考或移除角色；当前选择已保留。'
    : orderedReferenceInputs.length > seedanceReferenceMediaCapabilities(selectedModel).imageLimit ? `图片与角色合计最多 ${seedanceReferenceMediaCapabilities(selectedModel).imageLimit} 项，请移除多余参考。`
    : workspace.assets.some(asset => asset.type === 'image' && !asset.referenceImageId) ? '部分图片尚未准备完成，请等待站内图片引用就绪后使用角色。'
    : selectedCharacters.map(characterIssueFor).find(Boolean) || null : null);

  const [resolutionApprovalConfirmed, setResolutionApprovalConfirmed] = useState(false);
  const [studioSettingsReady, setStudioSettingsReady] = useState(false);
  const [imageResultDraftReady, setImageResultDraftReady] = useState(false);
  const [imageResultDraftMessage, setImageResultDraftMessage] = useState('');
  type InputRecovery = { workspace: WorkspaceInputRecovery; backup: TaskReuseInputBackup; restoreFields: () => void; source?: 'mode-switch'; materialsMissing?: boolean };
  const [modeRecovery, setModeRecovery] = useState<InputRecovery | null>(null);
  const [modeSwitchNonce] = useState(() => typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mode_switch') || '' : '');
  const [modeSwitchReady, setModeSwitchReady] = useState(!modeSwitchNonce);
  const [unapplied, setUnapplied] = useState<TaskReuseInputBackup['fields']['unapplied']>();
  const [inputRecovery, setInputRecovery] = useState<InputRecovery | null>(null);
  const [inputRecoveryPair, setInputRecoveryPair] = useState<{ previous: InputRecovery; next: InputRecovery; pendingTarget: InputRecovery | null } | null>(null);
  const [inputRecoveryBusy, setInputRecoveryBusy] = useState(false);
  const [inputRecoveryMessage, setInputRecoveryMessage] = useState('');
  const [inputRecoveryIssue, setInputRecoveryIssue] = useState(false);
  const recoveryScopeRef = React.useRef(inputRecoveryScope); recoveryScopeRef.current = inputRecoveryScope;
  const recoveryContextRef = React.useRef(inputRecoveryContext); recoveryContextRef.current = inputRecoveryContext;
  const [recoveryBinding, setRecoveryBinding] = useState<{ record: CompletedTaskReuse; side: 'undo' | 'redo'; signature: string } | null>(null);
  const [studioCorrectedParameters, setStudioCorrectedParameters] = useState<string[]>([]);
  const appliedStudioBaseRunRef = React.useRef<string | null>(null);
  const appliedStudioProviderRunRef = React.useRef<string | null>(null);
  const appliedStudioModelRunRef = React.useRef<string | null>(null);
  const appliedStudioLoraRunRef = React.useRef<string | null>(null);

  const reportWorkspaceBusy = useCallback(() => {
    const uploadStatuses = Object.values(workspace.uploadStatuses);
    const reason = workspace.pendingWorkspaceAttach
      ? 'pending-attach'
      : uploadStatuses.some((status) => status === 'uploading')
        ? 'uploading'
        : uploadStatuses.some((status) => status === 'failed')
          ? 'upload-failed'
          : workspace.error
            ? 'read-error'
            : workspaceOperationCountRef.current > 0 || templateSaveBusy
              ? 'saving'
              : showAlbumPicker || showUploadedImagePicker || templateDrawerOpen
                ? 'picker-open'
                : workspace.loading || workspaceReadCountRef.current > 0 || templateLoading || agentBusy || moduleBuilderBusy || muskConfigLoading || Boolean(studioHandoff && !studioSettingsReady)
                  ? 'loading'
                  : null;
    onWorkspaceBusyChange?.(reason !== null, reason);
    // Preserve the older busy contract for every existing caller. This page's
    // optional bridge can additionally distinguish reads from user operations.
    onReuseStateChange?.({
      initializing: reason === 'loading' && !agentBusy && !moduleBuilderBusy,
      reason: inputRecoveryBusy || inputRecoveryPair ? 'recovery-pending'
        : agentBusy || moduleBuilderBusy ? 'agent-running' : reason,
      editRevision: reuseEditRevisionRef.current,
    });
  }, [agentBusy, moduleBuilderBusy, inputRecoveryBusy, inputRecoveryPair, muskConfigLoading, onWorkspaceBusyChange, onReuseStateChange, showAlbumPicker, showUploadedImagePicker, studioHandoff, studioSettingsReady, templateDrawerOpen, templateLoading, templateSaveBusy, workspace.error, workspace.loading, workspace.pendingWorkspaceAttach, workspace.uploadStatuses]);

  const prepareReuse = useCallback(() => {
    // These selectors only stage a choice. Template editing remains open to protect its unique draft.
    setShowAlbumPicker(false);
    setShowUploadedImagePicker(false);
    pendingMentionRequestRef.current?.resolve(null);
    pendingMentionRequestRef.current = null;
  }, []);
  useEffect(() => { onPrepareReuseReady?.(prepareReuse); return () => onPrepareReuseReady?.(null); }, [onPrepareReuseReady, prepareReuse]);

  const markReuseInputChanged = useCallback(() => {
    if (!onReuseStateChange || interactionLocked) return;
    reuseEditRevisionRef.current += 1;
    settingsTouchedRef.current = true;
    reportWorkspaceBusy();
  }, [interactionLocked, onReuseStateChange, reportWorkspaceBusy]);

  const runWorkspaceOperation = useCallback(async <T,>(operation: () => Promise<T>, userChange = true, readOnly = false): Promise<T> => {
    if (userChange) markReuseInputChanged();
    const counter = readOnly ? workspaceReadCountRef : workspaceOperationCountRef;
    counter.current += 1;
    reportWorkspaceBusy();
    try {
      return await operation();
    } finally {
      counter.current = Math.max(0, counter.current - 1);
      reportWorkspaceBusy();
    }
  }, [markReuseInputChanged, reportWorkspaceBusy]);

  const refreshWorkspaceForParent = useCallback(
    () => runWorkspaceOperation(() => workspace.refresh(), false, true),
    [runWorkspaceOperation, workspace.refresh],
  );
  const makeInputRecovery = useCallback((): InputRecovery | null => {
    const snapshot = workspace.captureRecovery();
    if (!snapshot) return null;
    const restoreTarget = onCaptureInputRecoveryTarget?.();
    const backup: TaskReuseInputBackup = { version: 1, hadInput: Boolean(prompt.trim() || videoPromptGroups.length || snapshot.items.length || settingsTouchedRef.current), workspace: snapshot,
      fields: { prompt, videoPromptGroups, promptOptimizationApplication: optimizationApplication, referenceImageInputs: referenceImageInputs === undefined ? undefined : orderedReferenceInputs, referenceImageIssue, characterAssetReferences, generationMode, ratio, duration, resolution, seed, generateAudio, returnLastFrame, watermark, resolutionApprovalConfirmed, draftMode, unapplied,
        ...(extensionSource ? { extensionSourceId: extensionSource } : {}),
        model: selectedModel, provider: selectedProvider, auxiliary: selectedAuxiliary, projectId: recoveryContextRef.current?.().projectId || '',
        videoBranchId: recoveryContextRef.current?.().videoBranchId || '', videoCardId: selectedVideoCardId || '' } };
    return { workspace: snapshot, backup, restoreFields: () => {
      settingsTouchedRef.current = true; appliedVideoCardDefaultsRef.current = selectedVideoCardId || null;
      setPrompt(prompt); setVideoPromptGroups(videoPromptGroups); restoreReferenceInputs(referenceImageInputs, referenceImageIssue, characterAssetReferences); setGenerationMode(generationMode); setRatio(ratio); setDuration(duration); setResolution(resolution); setSeed(seed);
      setGenerateAudio(generateAudio); setReturnLastFrame(returnLastFrame); setWatermark(watermark); setDraftMode(draftMode); setExtensionSource(extensionSource);
      setUnapplied(unapplied);
      setResolutionApprovalConfirmed(resolutionApprovalConfirmed); setSelectedModel(selectedModel);
      setCurrentReferenceAlbumId(currentReferenceAlbumId); setCurrentReferenceAlbumName(currentReferenceAlbumName);
      if (selectedProvider) onProviderChange?.(selectedProvider);
      onModelChange?.(selectedModel); if (selectedAuxiliary != null) onAuxiliaryChange?.(selectedAuxiliary);
      restoreTarget?.();
    } };
  }, [workspace.captureRecovery, selectedVideoCardId, prompt, videoPromptGroups, generationMode, ratio, duration, resolution, seed, generateAudio,
    returnLastFrame, watermark, draftMode, extensionSource, resolutionApprovalConfirmed, selectedModel, selectedProvider, selectedAuxiliary, onProviderChange, onModelChange, onAuxiliaryChange,
    currentReferenceAlbumId, currentReferenceAlbumName, onCaptureInputRecoveryTarget, unapplied, referenceImageInputs, orderedReferenceInputs, referenceImageIssue, characterAssetReferences, restoreReferenceInputs, setPrompt, optimizationApplication]);
  const captureInputRecovery = useCallback(() => {
    const value = makeInputRecovery();
    if (!value) { setInputRecoveryIssue(true); setInputRecoveryMessage('当前输入或素材尚未确认，未替换；请先完成素材准备后重试。'); return false; }
    setRecoveryBinding(null); setInputRecovery(hasTaskReuseInput(value.backup) ? value : null); setInputRecoveryIssue(false); setInputRecoveryMessage(''); return value.backup;
  }, [makeInputRecovery]);
  useEffect(() => { onInputRecoveryReady?.(captureInputRecovery); return () => onInputRecoveryReady?.(null); }, [onInputRecoveryReady, captureInputRecovery]);
  const restoredBackupScope = React.useRef('');
  useEffect(() => {
    const current = workspace.workspace, session = uploadSession();
    if (!current || workspace.loading || current.owner_id !== session.ownerId || restoredBackupScope.current === current.id) return;
    restoredBackupScope.current = current.id;
    try {
      const tab = reuseWorkspaceTabId || sessionStorage.getItem('workspace_tab_id') || 'default';
      const backup = readTaskReuseInputBackup(current.owner_id, tab);
      if (!backup || backup.workspace.workspaceId !== current.id || !hasTaskReuseInput(backup)) return;
      const value = backup.fields;
      if (!['all_in_one_reference', 'first_last_frame', 'smart_multi_frame'].includes(value.generationMode) || typeof value.ratio !== 'string'
        || typeof value.resolution !== 'string' || !Number.isFinite(value.duration) || !Number.isFinite(value.seed)) return;
      const restoreTarget = onCaptureInputRecoveryTarget?.({ projectId: value.projectId || '', videoCardId: value.videoCardId || '', videoBranchId: value.videoBranchId || '' });
      setInputRecovery({ workspace: { ...backup.workspace, epoch: session.epoch }, backup, restoreFields: () => {
        settingsTouchedRef.current = true;
        setPrompt(value.prompt); restoreReferenceInputs(value.referenceImageInputs, value.referenceImageIssue, value.characterAssetReferences); setVideoPromptGroups(parseVideoPromptGroupRefs(value.videoPromptGroups)); setGenerationMode(value.generationMode as GenerationMode); setRatio(value.ratio as VideoRatio);
        setDuration(value.duration as VideoDuration); setResolution(value.resolution as VideoResolution); setSeed(value.seed);
        setGenerateAudio(value.generateAudio === true); setReturnLastFrame(value.returnLastFrame === true); setWatermark(value.watermark === true); setResolutionApprovalConfirmed(false);
        setDraftMode(videoSurface === 'ip' ? false : value.draftMode === true); setUnapplied(value.unapplied);
        if (value.model) { setSelectedModel(value.model); onModelChange?.(value.model); }
        if (value.provider) onProviderChange?.(value.provider);
        if (value.auxiliary != null) onAuxiliaryChange?.(value.auxiliary);
        restoreTarget?.();
      } });
      const completed = readCompletedTaskReuse(current.owner_id, tab);
      if (completed?.applied.inputReplaced) setRecoveryBinding({ record: completed, side: 'undo', signature: '' });
      setInputRecoveryMessage('');
    } catch { /* Optional recovery never replaces current input during initialization. */ }
  }, [workspace.workspace, workspace.loading, onModelChange, onProviderChange, onAuxiliaryChange, onCaptureInputRecoveryTarget, videoSurface, restoreReferenceInputs, reuseWorkspaceTabId, setPrompt]);
  useEffect(() => {
    if (!completedTaskReuse || !inputRecovery || !completedTaskReuse.applied.inputReplaced
      || inputRecovery.workspace.ownerId !== completedTaskReuse.accountId
      || inputRecovery.workspace.workspaceId !== completedTaskReuse.operation.workspaceId
      || taskReuseInputSignature(inputRecovery.backup) !== taskReuseInputSignature(completedTaskReuse.backup)) return;
    const current = makeInputRecovery();
    setRecoveryBinding({ record: completedTaskReuse, side: 'undo', signature: current ? taskReuseInputSignature(current.backup) : '' });
    // Bind once to the actually completed receipt, not again after a later input capture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completedTaskReuse]);
  const ordinaryDraftKey = creationContextKey ? `sd2:video-input-draft:v2:${creationContextKey}` : '';
  const [ordinaryDraftLoaded, setOrdinaryDraftLoaded] = useState('');
  const applyModeFields = useCallback((value: TaskReuseInputBackup['fields']) => {
    settingsTouchedRef.current = true; appliedInitialSettingsRef.current = true;
    setPrompt(value.prompt); restoreReferenceInputs(value.referenceImageInputs, value.referenceImageIssue, value.characterAssetReferences); setVideoPromptGroups(parseVideoPromptGroupRefs(value.videoPromptGroups));
    setGenerationMode(value.generationMode as GenerationMode); setRatio(value.ratio as VideoRatio); setDuration(value.duration as VideoDuration);
    setResolution(value.resolution as VideoResolution); setSeed(value.seed); setGenerateAudio(value.generateAudio); setReturnLastFrame(value.returnLastFrame);
    setWatermark(value.watermark); setDraftMode(videoSurface === 'ip' ? false : value.draftMode === true); setResolutionApprovalConfirmed(false);
    setExtensionSource(videoSurface === 'normal' && typeof value.extensionSourceId === 'string' ? value.extensionSourceId : null);
    setUnapplied(value.unapplied); setSelectedModel(value.model); onModelChange?.(value.model);
    if (videoSurface !== 'ip' && value.auxiliary != null) onAuxiliaryChange?.(value.auxiliary);
  }, [videoSurface, onModelChange, onAuxiliaryChange, restoreReferenceInputs, setPrompt]);
  const makeModeRecovery = useCallback((draft: ModeInputDraft, current: WorkspaceInputRecovery): InputRecovery | null => {
    if (draft.workspace && (draft.workspace.ownerId !== current.ownerId || draft.workspace.tabId !== current.tabId || draft.workspace.workspaceId !== current.workspaceId)) return null;
    const snapshot = draft.workspace ? { ...draft.workspace, epoch: current.epoch } : current;
    const restoreTarget = typeof draft.fields.projectId === 'string' ? onCaptureInputRecoveryTarget?.({ projectId: draft.fields.projectId,
      videoCardId: draft.fields.videoCardId || '', videoBranchId: draft.fields.videoBranchId || '' }) : undefined;
    return { workspace: snapshot, backup: { version: 1, workspace: snapshot, fields: draft.fields }, source: 'mode-switch', materialsMissing: !draft.workspace,
      restoreFields: () => { applyModeFields(draft.fields); restoreTarget?.(); } };
  }, [applyModeFields, onCaptureInputRecoveryTarget]);
  const loadedModeRecovery = React.useRef('');
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!videoSurface || url.searchParams.get('mode_switch_error') !== '1') return;
    setInputRecoveryIssue(true); setInputRecoveryMessage('输入交接未完成，已返回原线路。两份原稿仍保留，请核对当前素材后重试。');
    url.searchParams.delete('mode_switch_error'); window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [videoSurface]);
  React.useLayoutEffect(() => {
    if (!videoSurface || !creationContextKey || !workspace.workspace || workspace.loading || modeSwitchInitializing || studioHandoff || imageResultHandoff) return;
    const current = workspace.captureRecovery();
    if (!current || creationContextKey !== `${current.ownerId}:${videoSurface === 'ip' ? 'ip:ip' : 'ordinary:standard'}:tab:${current.tabId}`) return;
    if (modeSwitchNonce && !modeSwitchReady) {
      // Explicit route handoff precedes ordinary drafts and late account preferences.
      settingsTouchedRef.current = true;
      let handoff: ReturnType<typeof readVideoModeSwitch> = null;
      try {
        handoff = readVideoModeSwitch(localStorage, current.ownerId, current.tabId, creationContextKey, modeSwitchNonce);
        if (!handoff || handoff.targetSurface !== videoSurface || reuseDraft || reuseEditRevisionRef.current !== 0) throw new Error('输入交接已失效，原稿仍保留。');
        const target = recoveryContextRef.current?.();
        const fields = handoff.targetInput.fields;
        if (!target || (['projectId', 'videoCardId', 'videoBranchId'] as const).some(key => (target[key] || '') !== (fields[key] || ''))) throw new Error('保存位置已变化，未覆盖当前输入。');
        finishVideoModeSwitch(localStorage, handoff, current, reuseEditRevisionRef.current);
        applyModeFields(handoff.targetInput.fields);
        if (handoff.previousTarget) setModeRecovery(makeModeRecovery(handoff.previousTarget, current));
        loadedModeRecovery.current = creationContextKey;
        setOrdinaryDraftLoaded(ordinaryDraftKey); setModeSwitchReady(true);
        const url = new URL(window.location.href); url.searchParams.delete('mode_switch'); url.searchParams.delete('mode_switch_from');
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      } catch (cause) {
        setInputRecoveryIssue(true); setInputRecoveryMessage(cause instanceof Error ? cause.message : '输入尚未接续。');
        const from = handoff?.sourceSurface || new URLSearchParams(window.location.search).get('mode_switch_from');
        if (from === 'normal' || from === 'ip') {
          const url = new URL(window.location.href); url.pathname = from === 'ip' ? '/generate/ip' : '/generate';
          url.searchParams.delete('mode_switch'); url.searchParams.delete('mode_switch_from'); url.searchParams.set('mode_switch_error', '1');
          window.location.replace(`${url.pathname}${url.search}`);
        }
      }
      return;
    }
    if (loadedModeRecovery.current !== creationContextKey) {
      loadedModeRecovery.current = creationContextKey;
      try {
        const saved = readVideoModeSwitch(localStorage, current.ownerId, current.tabId, creationContextKey);
        if (saved?.previousTarget) setModeRecovery(makeModeRecovery(saved.previousTarget, current));
      } catch { setInputRecoveryIssue(true); setInputRecoveryMessage('浏览器暂时无法读取换线前输入，请保留当前页面。'); }
    }
  }, [videoSurface, creationContextKey, workspace, modeSwitchNonce, modeSwitchReady, modeSwitchInitializing, studioHandoff, imageResultHandoff, reuseDraft,
    applyModeFields, makeModeRecovery, ordinaryDraftKey]);
  React.useLayoutEffect(() => {
    if (!ordinaryDraftKey || ordinaryDraftLoaded === ordinaryDraftKey || !preferencesReady || !modeSwitchReady) return;
    try {
      if (!studioHandoff && !imageResultHandoff && !reuseDraft && !interactionLocked && !settingsTouchedRef.current) {
        const saved = JSON.parse(localStorage.getItem(ordinaryDraftKey) || 'null');
        if (saved?.version === 2 && typeof saved.prompt === 'string' && saved.prompt.length <= 20000
          && ['all_in_one_reference', 'first_last_frame', 'smart_multi_frame'].includes(saved.generationMode)
          && typeof saved.ratio === 'string' && typeof saved.resolution === 'string' && Number.isFinite(saved.duration) && saved.duration > 0
          && Number.isFinite(saved.seed) && typeof saved.model === 'string') {
          const restoredGroups = parseVideoPromptGroupRefs(saved.videoPromptGroups);
          settingsTouchedRef.current = true; setPrompt(saved.prompt); restoreReferenceInputs(saved.referenceImageInputs, saved.referenceImageIssue, saved.characterAssetReferences); setVideoPromptGroups(restoredGroups); setGenerationMode(saved.generationMode); setRatio(saved.ratio);
          const application = saved.promptOptimizationApplication;
          if (application && typeof application.id === 'string' && application.id.length <= 80
            && typeof application.projectId === 'string' && typeof application.workspaceId === 'string'
            && application.groupKey === JSON.stringify(restoredGroups)) setOptimizationApplication(application);
          setDuration(saved.duration); setResolution(saved.resolution); setSeed(saved.seed); setGenerateAudio(saved.generateAudio === true);
          setReturnLastFrame(saved.returnLastFrame === true); setWatermark(saved.watermark === true); setResolutionApprovalConfirmed(false);
          setDraftMode(videoSurface === 'ip' ? false : saved.draftMode === true);
          setExtensionSource(videoSurface === 'normal' && typeof saved.extensionSourceId === 'string' ? saved.extensionSourceId : null);
          setUnapplied(saved.unapplied);
          if (saved.model) { setSelectedModel(saved.model); onModelChange?.(saved.model); }
        }
      }
    } catch { /* Invalid optional local data never blocks a new draft. */ }
    setOrdinaryDraftLoaded(ordinaryDraftKey);
  }, [ordinaryDraftKey, ordinaryDraftLoaded, preferencesReady, studioHandoff, imageResultHandoff, reuseDraft, interactionLocked, onModelChange, modeSwitchReady, videoSurface, restoreReferenceInputs, setPrompt]);
  useEffect(() => {
    if (!ordinaryDraftKey || ordinaryDraftLoaded !== ordinaryDraftKey || !modeSwitchReady || studioHandoff || imageResultHandoff || interactionLocked
      || reuseDraft && reportedReuseAppliedRef.current !== `${reuseDraft.taskId}:${reuseDraft.reuseKey}`) return;
    const timer = setTimeout(() => {
      try {
        const complete = makeInputRecovery();
        if (complete && creationContextKey) writeVideoInputDraft(localStorage, creationContextKey, complete.backup);
        else if (!videoSurface) localStorage.setItem(ordinaryDraftKey, JSON.stringify({ version: 2, prompt, videoPromptGroups, referenceImageInputs, referenceImageIssue, characterAssetReferences, generationMode, ratio, duration, resolution, seed, generateAudio, returnLastFrame, watermark, draftMode, unapplied, model: selectedModel }));
      }
      catch { setInputRecoveryIssue(true); setInputRecoveryMessage('本次输入暂时无法记住，请保留页面；已提交任务不受影响。'); }
    }, 200);
    return () => clearTimeout(timer);
  }, [ordinaryDraftKey, ordinaryDraftLoaded, studioHandoff, imageResultHandoff, interactionLocked, reuseDraft, prompt, videoPromptGroups, generationMode, ratio, duration, resolution, seed, generateAudio, returnLastFrame, watermark, draftMode, selectedModel, unapplied, makeInputRecovery, creationContextKey, modeSwitchReady, videoSurface, referenceImageInputs, referenceImageIssue, characterAssetReferences]);
  const readRecoveryScope = () => typeof recoveryScopeRef.current === 'function' ? recoveryScopeRef.current() : recoveryScopeRef.current;
  const readUndoScope = (): TaskReuseUndoScope | null => {
    const target = recoveryContextRef.current?.(), current = workspace.workspace;
    if (!target || !current) return null;
    return { ...target, workspaceId: current.id };
  };
  const undoScope = readUndoScope();
  const undoAllowed = Boolean(recoveryBinding && undoScope && taskReuseUndoMatches(recoveryBinding.record, undoScope, recoveryBinding.side));
  const currentRecovery = recoveryBinding ? makeInputRecovery() : null;
  const hasLaterEdits = Boolean(recoveryBinding?.side === 'undo' && (!currentRecovery || taskReuseInputSignature(currentRecovery.backup) !== recoveryBinding.signature));
  const recoveryReceiptCurrent = () => {
    if (!recoveryBinding) return true;
    const current = readCompletedTaskReuse(recoveryBinding.record.accountId, recoveryBinding.record.operation.tabId), scope = readUndoScope();
    return Boolean(current && sameTaskReuseReceipt(current, recoveryBinding.record) && scope && taskReuseUndoMatches(recoveryBinding.record, scope, recoveryBinding.side));
  };
  const restoreInputRecovery = async (target = inputRecovery) => {
    if (!target || inputRecoveryBusy || interactionLocked || workspace.loading || workspace.pendingWorkspaceAttach) return;
    if (target.source !== 'mode-switch' && !recoveryReceiptCurrent()) { setInputRecoveryIssue(true); setInputRecoveryMessage('账号、保存位置或复用记录已变化，未覆盖当前输入。原备份仍保留。'); return; }
    if (inputRecoveryPair?.pendingTarget && inputRecoveryPair.pendingTarget !== target) {
      setInputRecoveryIssue(true); setInputRecoveryMessage('原恢复的素材关联结果尚未确认，请先继续原恢复；两份输入仍保留在本页。'); return;
    }
    const pair = inputRecoveryPair || { previous: target, next: makeInputRecovery(), pendingTarget: null };
    if (!pair.next) { setInputRecoveryIssue(true); setInputRecoveryMessage('当前素材尚未确认，未开始恢复；请先完成素材准备。'); return; }
    if (target.source === 'mode-switch') pair.next.source = 'mode-switch';
    const previous = target, next = target === pair.previous ? pair.next : pair.previous;
    // Retain both sides before the first write, including when a later role/read step fails.
    setInputRecoveryPair({ previous: pair.previous, next: pair.next, pendingTarget: target });
    markReuseInputChanged(); const edit = reuseEditRevisionRef.current, scope = readRecoveryScope();
    setInputRecoveryBusy(true);
    let associationConfirmed = false;
    try {
      if (previous.source === 'mode-switch' && creationContextKey) retainModeRecoveryDraft(localStorage, creationContextKey, next.backup);
      if (!previous.materialsMissing) await runWorkspaceOperation(() => workspace.restoreRecovery(previous.workspace), false);
      associationConfirmed = true;
      const session = uploadSession();
      if (session.ownerId !== previous.workspace.ownerId || session.epoch !== previous.workspace.epoch
        || readRecoveryScope() !== scope || reuseEditRevisionRef.current !== edit || previous.source !== 'mode-switch' && !recoveryReceiptCurrent()) throw new Error('账号、保存位置或输入已变化，参数未覆盖；两份输入仍保留。');
      previous.restoreFields();
      if (previous.source === 'mode-switch') setModeRecovery({ ...next, source: 'mode-switch' }); else setInputRecovery(next);
      setInputRecoveryPair(null); setInputRecoveryIssue(false); setInputRecoveryMessage(previous.materialsMissing ? '已恢复旧稿正文和参数；此旧稿未记录素材，当前素材保持不变。' : '已恢复所选输入，另一份输入也保留在本页。');
      if (previous.source !== 'mode-switch' && recoveryBinding && target === pair.previous) setRecoveryBinding(value => value ? { ...value, side: value.side === 'undo' ? 'redo' : 'undo' } : null);
    } catch (cause) {
      setInputRecoveryIssue(true);
      if (cause instanceof WorkspaceInputRecoveryError) associationConfirmed = cause.associationConfirmed;
      setInputRecoveryPair({ previous: pair.previous, next: pair.next, pendingTarget: associationConfirmed ? null : target });
      setInputRecoveryMessage(`${cause instanceof Error ? cause.message : '恢复尚未完成。'} 两份输入仍保留在本页。${associationConfirmed ? '可重试原恢复，或返回刚才输入。' : '请先继续原恢复，核对原素材关联。'}`);
    }
    finally { setInputRecoveryBusy(false); }
  };
  const restoreRecoveryRef = React.useRef(restoreInputRecovery); restoreRecoveryRef.current = restoreInputRecovery;
  useEffect(() => {
    const available = recoveryBinding?.side === 'undo' && undoAllowed && !inputRecoveryBusy && !interactionLocked && !workspace.loading && !inputRecoveryPair;
    onReuseUndoReady?.(available ? { run: () => { void restoreRecoveryRef.current(); }, hasLaterEdits } : null);
    return () => onReuseUndoReady?.(null);
  }, [recoveryBinding?.side, recoveryBinding?.record.operation.requestId, undoAllowed, inputRecoveryBusy, interactionLocked, workspace.loading, inputRecoveryPair, hasLaterEdits, onReuseUndoReady]);

  useEffect(() => {
    const element = generationComposerRef.current;
    if (!element) return;
    if (!modeSwitchReady || interactionLocked || inputRecoveryBusy || inputRecoveryPair || imageResultHandoff && !imageResultDraftReady) element.setAttribute('inert', '');
    else element.removeAttribute('inert');
  }, [modeSwitchReady, interactionLocked, inputRecoveryBusy, inputRecoveryPair, imageResultHandoff, imageResultDraftReady]);

  useEffect(() => {
    reportWorkspaceBusy();
  }, [reportWorkspaceBusy]);

  useEffect(() => {
    onWorkspaceRefreshReady?.(refreshWorkspaceForParent);
    return () => onWorkspaceRefreshReady?.(null);
  }, [onWorkspaceRefreshReady, refreshWorkspaceForParent]);

  useEffect(() => {
    if (!studioHandoff) {
      setStudioSettingsReady(true);
      return;
    }
    const mapping = mapStudioVideoParameters(studioHandoff.parameters);
    const parameters = mapping.supported;

    if (appliedStudioBaseRunRef.current !== studioHandoff.runId) {
      setStudioSettingsReady(false);
      setStudioCorrectedParameters([]);
      setPrompt(studioHandoff.prompt);
      if (parameters.generationMode) setGenerationMode(parameters.generationMode);
      else if (studioHandoff.assets.some((asset) => asset.role === 'first' || asset.role === 'last')) {
        setGenerationMode('first_last_frame');
      }
      if (parameters.ratio) setRatio(parameters.ratio);
      if (parameters.duration) setDuration(parameters.duration);
      if (parameters.resolution) setResolution(parameters.resolution);
      if (parameters.seed !== undefined) setSeed(parameters.seed);
      if (parameters.generateAudio !== undefined) setGenerateAudio(parameters.generateAudio);
      if (parameters.returnLastFrame !== undefined) setReturnLastFrame(parameters.returnLastFrame);
      if (parameters.watermark !== undefined) setWatermark(parameters.watermark);
      if (parameters.draft !== undefined) setDraftMode(parameters.draft);
      appliedStudioBaseRunRef.current = studioHandoff.runId;
    }

    if (parameters.provider && appliedStudioProviderRunRef.current !== studioHandoff.runId) {
      onProviderChange?.(parameters.provider);
      appliedStudioProviderRunRef.current = studioHandoff.runId;
    }

    const requestedProvider = parameters.provider || selectedProvider;
    const hasModelParameter = parameters.model !== undefined;
    if (hasModelParameter && appliedStudioModelRunRef.current !== studioHandoff.runId) {
      const capabilitiesReady = requestedProvider === 'h3' ? h3CapabilitiesReady : modelOptions.length > 0;
      if (selectedProvider !== requestedProvider || !capabilitiesReady) return;
      if (parameters.model && modelOptions.some((option) => option.id === parameters.model)) {
        setSelectedModel(parameters.model);
        onModelChange?.(parameters.model);
        appliedStudioModelRunRef.current = studioHandoff.runId;
      }
    }

    const hasLoraParameter = parameters.h3LoraId !== undefined;
    if (hasLoraParameter && requestedProvider === 'h3' && appliedStudioLoraRunRef.current !== studioHandoff.runId) {
      if (selectedProvider !== 'h3') return;
      if (!h3CapabilitiesReady) return;
      if (parameters.h3LoraId && auxiliaryOptions.some((option) => option.id === parameters.h3LoraId)) {
        onAuxiliaryChange?.(parameters.h3LoraId);
        appliedStudioLoraRunRef.current = studioHandoff.runId;
      }
    }

    setStudioSettingsReady(true);
  }, [studioHandoff, modelOptions, auxiliaryOptions, selectedProvider, h3CapabilitiesReady, onProviderChange, onModelChange, onAuxiliaryChange, setPrompt]);

  const studioUnsupportedReason = useMemo(() => {
    if (!studioHandoff) return null;
    const mapping = mapStudioVideoParameters(studioHandoff.parameters);
    const unsupported = mapping.unsupported.filter(({ key }) => {
      const field = studioParameterField(key);
      return !field || !studioCorrectedParameters.includes(field);
    });
    if (mapping.supported.model && !modelOptions.some((option) => option.id === mapping.supported.model)
      && !studioCorrectedParameters.includes('model')) {
      unsupported.push({ key: 'model', value: mapping.supported.model });
    }
    if (mapping.supported.h3LoraId && selectedProvider === 'h3'
      && !auxiliaryOptions.some((option) => option.id === mapping.supported.h3LoraId)
      && !studioCorrectedParameters.includes('h3LoraId')) {
      unsupported.push({ key: 'h3LoraId', value: mapping.supported.h3LoraId });
    }
    return formatUnsupportedStudioParameters(unsupported);
  }, [studioHandoff, studioCorrectedParameters, modelOptions, auxiliaryOptions, selectedProvider]);

  const markStudioParameterCorrected = useCallback((field: string) => {
    markReuseInputChanged();
    settingsTouchedRef.current = true;
    setStudioCorrectedParameters((current) => current.includes(field) ? current : [...current, field]);
  }, [markReuseInputChanged]);

  const need1080pApproval = require1080pApproval && resolution === '1080p';

  useEffect(() => {
    if (!videoRedesign && !studioHandoff && selectedModel !== SEEDANCE_2_5_MODEL_ID) setDraftMode(false);
  }, [videoRedesign, selectedModel, studioHandoff]);
  const selectedTemplate = useMemo(() => {
    if (!templateEnabled) return null;
    return templates.find((template) => template.id === selectedTemplateId) || templates[0] || null;
  }, [selectedTemplateId, templateEnabled, templates]);

  // ============================================================================
  // Validation
  // ============================================================================

  const imageReferenceAssets = useMemo(() => {
    return workspace.assets.filter((asset) => asset.type === 'image'
      && (!studioHandoff || studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'reference'));
  }, [studioHandoff, workspace.assets]);

  const referenceVideos = useMemo(() => workspace.assets.filter(asset => asset.type === 'video' && Boolean(asset.originalUrl)
    && (!studioHandoff || studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'reference')), [studioHandoff, workspace.assets]);
  const referenceVideoUrls = useMemo(() => referenceVideos.map(asset => asset.originalUrl), [referenceVideos]);
  const extensionAvailable = seedanceVideoExtensionEnabled === true && videoSurface === 'normal' && !templateEnabled && !studioHandoff
    && selectedProvider === 'seedance' && selectedModel === SEEDANCE_2_5_MODEL_ID && generationMode === 'all_in_one_reference' && !draftMode;
  const extensionReference = extensionAvailable && referenceVideos.length === 1 ? referenceVideos[0] : undefined;
  const extendVideo = Boolean(extensionReference && extensionSource === extensionReference.assetId);

  useEffect(() => {
    if (extensionSource && preferencesReady && modeSwitchReady && seedanceVideoExtensionEnabled !== undefined
      && workspace.workspace && !workspace.loading && !extendVideo) setExtensionSource(null);
  }, [extendVideo, extensionSource, preferencesReady, modeSwitchReady, seedanceVideoExtensionEnabled, workspace.workspace, workspace.loading]);

  const validation = useMemo(() => {
    return checkPrompt(prompt, selectedCharacters.length ? orderedReferenceInputs.length : imageReferenceAssets.length, duration);
  }, [prompt, imageReferenceAssets.length, duration, selectedCharacters.length, orderedReferenceInputs.length]);

  const referenceMediaPreflightBlocker = useMemo(() => {
    const issue = validateSeedanceReferenceMediaPreflight({
      model: selectedModel,
      metadataValidation: 'known-only',
      images: workspace.assets
        .filter((asset) => asset.type === 'image')
        .map((asset) => ({
          url: asset.originalUrl,
          name: asset.fileName,
          mimeType: asset.mimeType,
          width: asset.width,
          height: asset.height,
        })),
      videos: workspace.assets
        .filter((asset) => asset.type === 'video')
        .map((asset) => ({
          url: asset.originalUrl,
          name: asset.fileName,
          mimeType: asset.mimeType,
          width: asset.width,
          height: asset.height,
        })),
      audios: workspace.assets
        .filter((asset) => asset.type === 'audio')
        .map((asset) => ({
          url: asset.originalUrl,
          name: asset.fileName,
          mimeType: asset.mimeType,
        })),
    });
    return issue?.message || null;
  }, [workspace.assets, selectedModel]);

  const durationModel = allowExtendedSeedanceDuration && selectedProvider === 'seedance' ? selectedModel : null;
  const durationBlocker = isSeedanceVideoDuration(duration, durationModel)
    ? null
    : `当前模型仅支持 4–${seedanceVideoMaxDuration(durationModel)} 秒，已保留你选择的 ${duration} 秒。请重新选择时长，或切换支持该时长的模型。确认前不会提交或扣点。`;

  const hasUploadingMaterial = Object.values(workspace.uploadStatuses).some((status) => status === 'uploading');
  const hasFailedMaterial = Object.values(workspace.uploadStatuses).some((status) => status === 'failed');
  const isRestoringStudioSettings = Boolean(studioHandoff && !studioSettingsReady);

  const submitBlockerState = useMemo(() => {
    const reason = (() => {
    if (!modeSwitchReady) return { message: '正在接续当前输入，请保留页面', tone: 'progress' as const };
    if (characterBlocker) return characterBlocker;
    if (videoSurface && !promptGroupsEnabled && videoPromptGroups.length) return '当前账号尚不能使用所选提示词组，原选择已保留，请先核对账号。';
    const unavailable = modelOptions.find(option => option.id === selectedModel && option.disabled);
    if (unavailable) return unavailable.disabledReason || '当前型号不可用。';
    if (videoSurface && !modelOptions.some(option => option.id === selectedModel)) return '当前型号不可用，原参数已保留，请明确选择可用型号。';
    if (imageResultHandoff) {
      if (!imageResultDraftReady || workspace.loading) return { message: '正在恢复这次图片接续草稿', tone: 'progress' as const };
      if (imageResultHandoff.intent === 'video') {
        if (generationMode !== 'first_last_frame') return '这张图已放在首帧。请选择首尾帧模式后生成；不会改放参考图。';
        if (!modelOptions.some(option => option.id === selectedModel)) return '原视频模型目前不可用，请明确选择支持首帧的可用模型。';
        if (!['seedance', 'h3'].includes(selectedProvider || '')) return '当前模型未确认支持首帧，请明确选择支持首帧的模型。';
        const frames = workspace.assets.filter(asset => asset.type === 'image');
        if (frames.filter(asset => asset.role === 'first_frame').length !== 1 || frames.filter(asset => asset.role === 'last_frame').length > 1
          || frames.some(asset => !['first_frame', 'last_frame'].includes(asset.role || '')) || workspace.assets.some(asset => asset.type !== 'image')) {
          return '首帧素材已改变，请保留一个首帧及至多一个尾帧，移除不适用参考后再生成。';
        }
      }
    }
    if (durationBlocker) return durationBlocker;
    if (promptGroupsEnabled && draftMode && selectedModel !== SEEDANCE_2_5_MODEL_ID) return '样片与当前型号不兼容，请关闭样片或选择 Seedance 2.5（海外）';
    if (draftMode && resolution !== SEEDANCE_DRAFT_RESOLUTION) {
      return { message: `样片仅支持 ${SEEDANCE_DRAFT_RESOLUTION}，当前 ${resolution} 参数已保留。请将清晰度改为 ${SEEDANCE_DRAFT_RESOLUTION}，或取消“${SEEDANCE_DRAFT_RESOLUTION}样片”后生成正式片。`, tone: 'hint' as const };
    }
    if (reuseDraft?.model && selectedModel === reuseDraft.model && !modelOptions.some((option) => option.id === selectedModel)) {
      return '原任务模型目前不可选，已保留原参数，请明确选择可用模型后再生成。';
    }
    if (isVolcengineIpModelId(selectedModel) && !volcengineIpModelResolutions(selectedModel).includes(resolution)) {
      return '当前模型不支持所选清晰度，请切换模型或重新选择清晰度。';
    }
    if (isVolcengineIpModelId(selectedModel) && generationMode !== 'all_in_one_reference' && workspace.assets.some((asset) => asset.type !== 'image')) {
      return '当前模式不能使用视频或音频参考，请切换全能参考模式或移除这些素材。';
    }
    if (isVolcengineIpModelId(selectedModel) && generationMode === 'first_last_frame' && imageReferenceAssets.length > 2) {
      return '首尾帧模式最多使用两张图片，请移除多余图片或切换全能参考模式。';
    }
    if (!videoRedesign && !prompt.trim()) return '请填写提示词';
    if (prompt.length > MAX_GENERATION_PROMPT_CHARS) {
      return `${GENERATION_PROMPT_LIMIT_MESSAGE}，当前 ${prompt.length} 字`;
    }

    // 检查上传状态
    if (hasUploadingMaterial) return { message: '素材上传中，请稍候', tone: 'progress' as const };

    if (hasFailedMaterial) return '存在上传失败的素材，请移除后重试';

    if (workspace.pendingWorkspaceAttach) {
      return '素材已上传成功，但加入参考区失败，请先重试加入参考区。';
    }

    if (referenceMediaPreflightBlocker) {
      return referenceMediaPreflightBlocker;
    }

    if (isRestoringStudioSettings) return { message: '正在恢复模板参数与模型能力，请稍候', tone: 'progress' as const };
    if (studioHandoff && studioUnsupportedReason) return studioUnsupportedReason;
    if (studioHandoff) {
      const materialCompatibilityError = getStudioMaterialCompatibilityError({
        provider: selectedProvider || 'seedance',
        generationMode,
        assets: workspace.assets.map((asset) => ({
          role: studioRoleForAsset(asset.assetId, asset.role, studioHandoff),
          type: asset.type,
        })),
      });
      if (materialCompatibilityError) return materialCompatibilityError;
    }
    if (studioHandoff && draftMode && (selectedProvider !== 'seedance' || selectedModel !== SEEDANCE_2_5_MODEL_ID)) {
      return '模板 Draft 参数与当前 Provider/模型不兼容，请修正后提交';
    }
    if (studioHandoff && generationMode !== 'first_last_frame'
      && workspace.assets.some((asset) => {
        const role = studioRoleForAsset(asset.assetId, asset.role, studioHandoff);
        return role === 'first' || role === 'last';
      })) {
      return '模板包含首尾帧素材，请切换到首尾帧模式后提交';
    }
    if (studioHandoff) {
      const currentStudioAssets = workspace.assets.map((asset) => {
        const sourceAsset = studioHandoff.assets.find((item) => item.assetId === asset.assetId);
        return {
          assetId: asset.assetId,
          role: studioRoleForAsset(asset.assetId, asset.role, studioHandoff),
          type: asset.type,
          ...(sourceAsset?.slotKey ? { slotKey: sourceAsset.slotKey } : {}),
        };
      });
      const missingRequiredSlot = getMissingRequiredStudioAssetSlot(
        studioHandoff.snapshot.recipe?.assetSlots,
        currentStudioAssets,
      );
      if (missingRequiredSlot) return `模板必填素材槽「${missingRequiredSlot.label}」缺少素材，请返回模板工作台补齐`;
    }
    if (generationMode === 'first_last_frame' && studioHandoff) {
      const studioFrames = workspace.assets.filter((asset) => {
        const role = studioRoleForAsset(asset.assetId, asset.role, studioHandoff);
        return role === 'first' || role === 'last';
      });
      if (studioFrames.some((asset) => asset.type !== 'image')) return '首尾帧素材必须是图片，当前模板参数不能安全映射';
      if (studioFrames.filter((asset) => studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'first').length !== 1
        || studioFrames.filter((asset) => studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'last').length > 1) {
        return '首尾帧素材角色不完整，请返回模板工作台修正';
      }
    } else if (generationMode === 'first_last_frame' && imageResultHandoff?.intent !== 'video' && imageReferenceAssets.length < 2) {
      return `首尾帧模式至少需要 2 个图片参考，当前 ${imageReferenceAssets.length} 个`;
    }
    if (generationMode === 'smart_multi_frame' && imageReferenceAssets.length < 3) {
      return `智能多帧模式至少需要 3 个图片参考，当前 ${imageReferenceAssets.length} 个`;
    }
    if (!validation.valid) {
      return `提示词引用了图${validation.maxMissing}，但当前只有 ${selectedCharacters.length ? orderedReferenceInputs.length : imageReferenceAssets.length} 个图片参考`;
    }
    if (need1080pApproval && !resolutionApprovalConfirmed) {
      return '1080p 生成需要先确认审批通过。';
    }
    if (draftMode && isSeedanceArkModel(selectedModel)) return '当前线路暂不支持样片，请取消样片后继续；输入已保留。';
    if (draftMode && !seedanceDraft.createEnabled) {
      return seedanceDraft.message;
    }
    return null;
    })();
    return typeof reason === 'string' ? { message: reason, tone: 'error' as const } : reason;
  }, [modeSwitchReady, characterBlocker, videoSurface, promptGroupsEnabled, durationBlocker, prompt, videoRedesign, videoPromptGroups, hasUploadingMaterial, hasFailedMaterial, workspace.pendingWorkspaceAttach, workspace.assets, workspace.loading, imageReferenceAssets.length, generationMode, need1080pApproval, resolutionApprovalConfirmed, validation, referenceMediaPreflightBlocker, draftMode, seedanceDraft, studioHandoff, imageResultHandoff, imageResultDraftReady, isRestoringStudioSettings, studioUnsupportedReason, ratio, duration, resolution, selectedProvider, selectedModel, reuseDraft?.model, modelOptions, orderedReferenceInputs.length, selectedCharacters.length]);
  const submitBlocker = submitBlockerState?.message || null;

  const composerStatus = useMemo(() => {
    if (isSubmitting) {
      return { message: hasRecordedSubmission ? null : '提交中...', tone: 'progress' as const };
    }
    if (durationBlocker) return { message: durationBlocker, tone: 'error' as const };
    if (mentionNotice && !submitBlocker && !submitDisabledReason) {
      return { message: mentionNotice, tone: 'hint' as const };
    }
    if (!videoRedesign && !prompt.trim()) {
      return {
        message: '请填写提示词',
        tone: 'hint' as const,
      };
    }
    if (submitBlocker) {
      const tone = submitBlockerState?.tone || 'error';
      return { message: submitBlocker, tone };
    }
    if (submitDisabledReason) {
      return { message: submitDisabledReason, tone: 'hint' as const };
    }
    return { message: null, tone: 'ok' as const };
  }, [isSubmitting, hasRecordedSubmission, durationBlocker, mentionNotice, prompt, videoRedesign, videoPromptGroups, submitBlocker, submitDisabledReason, submitBlockerState]);

  const videoPricing = useVideoPricing({ provider: pricingProvider || selectedProvider || 'seedance',
    model: pricingModelId || selectedModel, resolution, duration, context: (pricingProvider || selectedProvider) === 'volcengine_ip' ? undefined : {
      project_id: pricingProjectId, video_card_id: selectedVideoCardId, ratio: extendVideo ? SEEDANCE_EXTENSION_RATIO : ratio,
      ...(extendVideo ? { omni_reference_task_type: 'extend', creation_contract_version: 2, entry: 'ordinary', generation_mode: generationMode } : {}),
      ...(referenceImageInputs !== undefined ? { reference_image_inputs: orderedReferenceInputs } : {}),
      ...(promptGroupsEnabled && videoPromptGroups.length ? { video_prompt_groups: videoPromptGroups, video_prompt_groups_contract: 1,
        creation_contract_version: 2, entry: 'ordinary', prompt, generation_mode: generationMode, seed,
        generate_audio: generateAudio, return_last_frame: returnLastFrame, watermark, lora_id: selectedAuxiliary || undefined,
        reference_image_ids: workspace.assets.filter(a => a.type === 'image')
          .sort((left, right) => imageResultHandoff?.intent === 'video' ? Number(right.role === 'first_frame') - Number(left.role === 'first_frame') : 0)
          .map(a => a.referenceImageId).filter(Boolean),
        reference_audio_urls: workspace.assets.filter(a => a.type === 'audio').map(a => a.originalUrl) } : {}),
      draft: selectedProvider === 'seedance' && selectedModel === SEEDANCE_2_5_MODEL_ID && draftMode,
      reference_video_urls: referenceVideoUrls,
      template_studio_run_id: studioHandoff?.runId,
      ...(studioHandoff ? { template_studio_assets: workspace.assets.map(asset => ({ assetId: asset.assetId,
        role: studioRoleForAsset(asset.assetId, asset.role, studioHandoff), type: asset.type,
        ...(studioHandoff.assets.find(source => source.assetId === asset.assetId)?.slotKey ? { slotKey: studioHandoff.assets.find(source => source.assetId === asset.assetId)?.slotKey } : {}) })) } : {}),
    } }, !durationBlocker && preferencesReady);
  const canValidatePrompt = !isSubmitting && !submitBlocker && !submitDisabledReason && (videoRedesign || !!videoPricing.quote) && !(need1080pApproval && !resolutionApprovalConfirmed);
  const canPressSubmit = canValidatePrompt && !ordinaryPromptMissing;
  const estimatedPoints = videoPricing.quote?.estimatedCost ?? null;

  const activeRules = useMemo(() => {
    return selectedTemplate?.rules.filter((rule) => rule.status === 'active') || [];
  }, [selectedTemplate]);

  const templateAssets = useMemo(() => {
    return selectedTemplate?.assets.filter((asset) => asset.status === 'active') || [];
  }, [selectedTemplate]);
  const selectedTemplateModules = useMemo(() => {
    return selectedTemplate ? templateModuleItems(selectedTemplate) : [];
  }, [selectedTemplate]);
  const requiredModuleCount = selectedTemplateModules.filter((item) => item.usage === 'required').length;
  const referenceModuleCount = selectedTemplateModules.filter((item) => item.usage === 'reference').length;

  // 已按即梦 @图片N 规则引用的图片序号
  const usedRefs = useMemo(() => {
    return validation.referencedFigures.map((n) => `图片${n}`);
  }, [validation.referencedFigures]);

  const referenceLabels = useMemo(() => {
    const siteLabels = imageReferenceAssets.map((asset, index) => {
      const label = `图片${index + 1}`;
      const titleParts = [
        label,
        asset.fileName,
        asset.referenceAlbumName ? `来自 ${asset.referenceAlbumName}` : null,
      ].filter(Boolean);
      const contentKey: ContentKey | undefined = asset.referenceImageId
        ? `reference_image:${asset.referenceImageId}` : asset.assetId ? `asset:${asset.assetId}` : undefined;
      const mediaUrl = asset.referenceImageId
        ? `/api/reference-images/${encodeURIComponent(asset.referenceImageId)}/content?`
        : asset.assetId ? `/api/content-reactions/media?key=${encodeURIComponent(`asset:${asset.assetId}`)}&` : null;
      return {
        label,
        title: titleParts.join(' · '),
        thumbnailUrl: mediaUrl ? `${mediaUrl}variant=thumbnail` : asset.thumbnailUrl || undefined,
        previewUrl: mediaUrl ? `${mediaUrl}variant=preview` : undefined,
        contentKey,
      };
    });
    if (referenceImageInputs === undefined) return siteLabels;
    return orderedReferenceInputs.map((input, index) => {
      if (input.kind === 'site_image') {
        const assetIndex = imageReferenceAssets.findIndex(asset => asset.referenceImageId === input.referenceImageId);
        return { ...(siteLabels[assetIndex] || { title: '失效图片引用', thumbnailUrl: undefined, previewUrl: undefined, contentKey: undefined }), label: `图片${index + 1}` };
      }
      const asset = characterDirectory.assets.find(item => item.id === input.characterAssetId);
      const snapshot = characterAssetReferences?.find(item => item.characterAssetId === input.characterAssetId && item.revision === input.revision);
      return { label: `图片${index + 1}`, title: `${snapshot?.name || asset?.name || '角色资产'} · 角色`,
        thumbnailUrl: asset?.revision === input.revision ? asset.thumbnailUrl || undefined : undefined, previewUrl: undefined, contentKey: undefined };
    });
  }, [imageReferenceAssets, referenceImageInputs, orderedReferenceInputs, characterDirectory.assets, characterAssetReferences]);

  const muskReady = muskConfig?.ready === true && modelAvailable('text', muskConfig.default_model || '');
  const moduleBuilderDisabled = moduleBuilderBusy || muskConfigLoading || !muskReady;
  const muskStatusText = muskConfigLoading
    ? '正在检查 LLM 配置...'
    : muskReady
      ? `LLM 已就绪：${muskConfig?.default_model || 'gpt-5.5'}`
      : muskConfig?.ready === true ? modelAvailabilityReason || '当前文字模型已在费率页关闭。'
        : muskConfigError || 'LLM 未配置，无法生成模块或模板。';

  const mentionCandidates = useMemo<PromptMentionCandidate[]>(() => {
    return [
      {
        id: 'create-subject',
        type: 'action',
        action: 'create_subject',
        label: '创建主体',
        description: '主体库下一批开放，当前先用图集复用',
      },
      ...imageReferenceAssets.map((asset, index): PromptMentionCandidate => {
        const orderedIndex = orderedReferenceInputs.findIndex(input => input.kind === 'site_image' && input.referenceImageId === asset.referenceImageId);
        const label = `图片${orderedIndex < 0 ? index + 1 : orderedIndex + 1}`;
        const titleParts = [
          asset.fileName,
          asset.referenceAlbumName ? `来自 ${asset.referenceAlbumName}` : null,
        ].filter(Boolean);
        return {
          id: `image:${asset.assetId}`,
          type: 'image',
          token: `@${label}`,
          label,
          title: asset.fileName,
          description: titleParts.join(' · '),
          thumbnailUrl: asset.thumbnailUrl || asset.originalUrl,
          referenceImageId: asset.referenceImageId,
          assetId: asset.assetId,
        };
      }),
      ...selectedCharacters.map((input): PromptMentionCandidate => {
        const index = orderedReferenceInputs.findIndex(item => referenceInputKey(item) === referenceInputKey(input));
        const label = `图片${index + 1}`, reference = referenceLabels[index];
        return { id: referenceInputKey(input), type: 'image', token: `@${label}`, label, title: reference?.title || '角色资产', thumbnailUrl: reference?.thumbnailUrl, description: characterIssueFor(input) || '角色资产' };
      }),
      {
        id: 'source:history',
        type: 'source',
        source: 'history',
        label: '从历史素材选择',
        description: '选择曾经上传过的图片、视频或音频',
      },
      {
        id: 'source:album',
        type: 'source',
        source: 'album',
        label: '从图集选择',
        description: '我的图集、项目图集、公共图集',
      },
    ];
  }, [imageReferenceAssets, orderedReferenceInputs, selectedCharacters, referenceLabels, characterIssueFor]);

  const currentReferenceImageIds = useMemo(() => {
    return workspace.assets
      .map((asset) => asset.referenceImageId)
      .filter((id): id is string => Boolean(id));
  }, [workspace.assets]);

  const refreshReferenceAlbums = useCallback(async () => {
    try {
      const res = await fetch('/api/reference-albums?scope=all');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || '图集读取失败');
      setReferenceAlbums(dedupeReferenceAlbums(data.albums || []));
    } catch {
      setReferenceAlbums([]);
    }
  }, []);

  const loadTemplates = useCallback(async (preferredTemplateId?: string | null) => {
    setTemplateLoading(true);
    setTemplateError(null);
    try {
      const res = await fetch('/api/templates');
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || '模板读取失败');
      const items = (data.templates || []) as SerializedGenerationTemplate[];
      setTemplates(items);
      setSelectedTemplateId((current) => {
        const preferred = preferredTemplateId || current || readTemplateWorkbenchPreferences().selectedTemplateId;
        return preferred && items.some((template) => template.id === preferred) ? preferred : items[0]?.id || null;
      });
      if (preferredTemplateId && !items.some((template) => template.id === preferredTemplateId)) {
        setTemplateError('选择的模板不可用，已切换到默认模板');
      }
      return items;
    } catch (error) {
      setTemplateError(error instanceof Error ? error.message : '模板读取失败');
      return [];
    } finally {
      setTemplateLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshReferenceAlbums();
  }, [refreshReferenceAlbums]);

  useEffect(() => {
    if (!templateEnabled) return;
    void loadTemplates(initialTemplateId);
  }, [initialTemplateId, loadTemplates, templateEnabled]);

  useEffect(() => {
    if (!templateEnabled || !canManageTemplates) return;
    let cancelled = false;
    setMuskConfigLoading(true);
    setMuskConfigError(null);
    fetch('/api/admin/integrations/musk', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || data.message || '读取 Musk API 配置失败');
        if (!cancelled) setMuskConfig(data.config || null);
      })
      .catch((error) => {
        if (!cancelled) {
          setMuskConfig(null);
          setMuskConfigError(error instanceof Error ? error.message : '读取 Musk API 配置失败');
        }
      })
      .finally(() => {
        if (!cancelled) setMuskConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canManageTemplates, templateEnabled]);

  useEffect(() => {
    if (!templateEnabled || !selectedTemplateId) return;
    writeTemplateWorkbenchPreferences({ selectedTemplateId });
  }, [selectedTemplateId, templateEnabled]);

  useEffect(() => {
    if (!templateEnabled) return;
    writeTemplateWorkbenchPreferences({ modifiers: selectedModifiers });
  }, [selectedModifiers, templateEnabled]);

  useEffect(() => {
    if (!templateEnabled || !selectedTemplate || reuseDraft) return;
    if (appliedTemplateDefaultsRef.current === selectedTemplate.id) return;
    appliedTemplateDefaultsRef.current = selectedTemplate.id;
    if (selectedTemplate.defaults.ratio) setRatio(selectedTemplate.defaults.ratio as VideoRatio);
    if (selectedTemplate.defaults.duration) setDuration(selectedTemplate.defaults.duration as VideoDuration);
    if (selectedTemplate.defaults.resolution) setResolution(selectedTemplate.defaults.resolution as VideoResolution);
  }, [reuseDraft, selectedTemplate, templateEnabled]);

  useEffect(() => {
    if (!mentionNotice) return;
    const timer = window.setTimeout(() => setMentionNotice(null), 4200);
    return () => window.clearTimeout(timer);
  }, [mentionNotice]);

  useEffect(() => {
    if (workspace.assets.length === 0) return;
    const inferredAlbum = inferSingleReferenceAlbum(workspace.assets);
    setCurrentReferenceAlbumId(inferredAlbum?.id ?? null);
    setCurrentReferenceAlbumName(inferredAlbum?.name ?? null);
  }, [workspace.assets]);

  useEffect(() => {
    const reuseKey = reuseDraft ? `${reuseDraft.taskId}:${reuseDraft.reuseKey}` : null;
    if (!reuseDraft || studioHandoff || appliedReuseDraftRef.current === reuseKey) return;
    appliedReuseDraftRef.current = reuseKey; settingsTouchedRef.current = true;
    if (reuseDraft.model && modelOptions.length && !modelOptions.some(option => option.id === reuseDraft.model)) { onReuseDraftApplied?.(reuseDraft.taskId, reuseDraft.reuseKey, 'unsupported', '原模型当前不可用，服务器素材已恢复，当前参数未替换。'); return; }
    setPrompt(reuseDraft.prompt);
    restoreReferenceInputs(reuseDraft.referenceImageInputs, null, reuseDraft.characterAssetReferences);
    setVideoPromptGroups(parseVideoPromptGroupRefs(reuseDraft.videoPromptGroups));
    setGenerationMode(reuseDraft.generationMode);
    if (!reuseDraft.extendVideo) setRatio(reuseDraft.ratio);
    setExtensionSource(null);
    setDuration(reuseDraft.duration);
    if (reuseDraft.model) {
      setSelectedModel(reuseDraft.model);
      onModelChange?.(reuseDraft.model);
    }
    setResolution(reuseDraft.resolution);
    setSeed(reuseDraft.seed);
    setGenerateAudio(reuseDraft.generateAudio);
    setReturnLastFrame(reuseDraft.returnLastFrame);
    setWatermark(reuseDraft.watermark);
    if (typeof reuseDraft.draft === 'boolean') setDraftMode(reuseDraft.draft);
    setResolutionApprovalConfirmed(
      require1080pApproval && reuseDraft.resolution === '1080p' ? Boolean(reuseDraft.resolutionApprovalConfirmed) : false,
    );
    setReuseReadCompleteKey(null);
    void runWorkspaceOperation(() => workspace.refresh(), false, true).then(result => {
      if (!reuseMountedRef.current || appliedReuseDraftRef.current !== reuseKey) return;
      if (!result.applied) { onReuseDraftApplied?.(reuseDraft.taskId, reuseDraft.reuseKey, 'read_failed', result.error || '服务器已完成，参考区读取尚未确认；可以重新读取同一结果。'); return; }
      if (reuseDraft.extendVideo && videoSurface === 'normal') {
        const videos = result.workspace?.assets.filter(asset => asset.type === 'video' && asset.originalUrl) ?? [];
        if (videos.length === 1) setExtensionSource(videos[0].assetId);
      }
      setReuseReadCompleteKey(reuseKey);
    }).catch(() => onReuseDraftApplied?.(reuseDraft.taskId, reuseDraft.reuseKey, 'read_failed', '服务器已完成，参考区暂不可读。'));
  }, [reuseDraft, studioHandoff, require1080pApproval, workspace, modelOptions, onModelChange, runWorkspaceOperation, restoreReferenceInputs, onReuseDraftApplied, videoSurface, setPrompt]);

  useEffect(() => {
    if (!reuseDraft || !onReuseDraftApplied || studioHandoff || workspace.loading || workspace.error) return;
    const reuseKey = `${reuseDraft.taskId}:${reuseDraft.reuseKey}`;
    if (reuseReadCompleteKey !== reuseKey || reportedReuseAppliedRef.current === reuseKey) return;
    if (prompt !== reuseDraft.prompt || generationMode !== reuseDraft.generationMode || !reuseDraft.extendVideo && ratio !== reuseDraft.ratio
      || duration !== reuseDraft.duration || resolution !== reuseDraft.resolution || seed !== reuseDraft.seed
      || generateAudio !== reuseDraft.generateAudio || returnLastFrame !== reuseDraft.returnLastFrame
      || watermark !== reuseDraft.watermark || typeof reuseDraft.draft === 'boolean' && draftMode !== reuseDraft.draft
      || (reuseDraft.model && selectedModel !== reuseDraft.model)) { reportedReuseAppliedRef.current = reuseKey; onReuseDraftApplied(reuseDraft.taskId, reuseDraft.reuseKey, 'context_changed', '服务器已完成复用，当前参数已有新编辑，未继续覆盖。'); return; }
    reportedReuseAppliedRef.current = reuseKey;
    onReuseDraftApplied(reuseDraft.taskId, reuseDraft.reuseKey, 'applied');
  }, [reuseDraft, reuseReadCompleteKey, onReuseDraftApplied, studioHandoff, workspace.loading, workspace.error,
    prompt, generationMode, ratio, duration, resolution, seed, generateAudio, returnLastFrame, watermark, draftMode, selectedModel]);

  useEffect(() => {
    if (imageResultHandoff) return;
    if (!modeSwitchReady || !initialSettings || appliedInitialSettingsRef.current || settingsTouchedRef.current || reuseDraft || studioHandoff) return;
    appliedInitialSettingsRef.current = true;
    setGenerationMode(initialSettings.generationMode);
    setRatio(initialSettings.ratio);
    setDuration(initialSettings.duration);
    if (initialSettings.model && modelOptions.some((option) => option.id === initialSettings.model && !option.disabled)) {
      setSelectedModel(initialSettings.model);
      onModelChange?.(initialSettings.model);
    }
    setResolution(initialSettings.resolution);
    setSeed(-1);
    setGenerateAudio(initialSettings.generateAudio);
    setReturnLastFrame(initialSettings.returnLastFrame);
    setWatermark(initialSettings.watermark);
    setResolutionApprovalConfirmed(false);
  }, [initialSettings, reuseDraft, studioHandoff, imageResultHandoff, modelOptions, onModelChange, modeSwitchReady]);

  useEffect(() => {
    if (!imageResultHandoff || !preferencesReady || imageResultDraftReady) return;
    const draft = readImageResultVideoDraft(imageResultHandoff);
    const settings = draft?.settings || initialSettings;
    setPrompt(draft?.prompt || '');
    setGenerationMode(draft?.settings.generationMode || (imageResultHandoff.intent === 'video-reference' ? 'all_in_one_reference' : 'first_last_frame'));
    if (settings) {
      setRatio(settings.ratio); setDuration(settings.duration); setResolution(settings.resolution);
      setGenerateAudio(settings.generateAudio); setReturnLastFrame(settings.returnLastFrame); setWatermark(settings.watermark);
    }
    const model = draft?.model || settings?.model;
    if (model) { setSelectedModel(model); onModelChange?.(model); }
    appliedInitialSettingsRef.current = true;
    setImageResultDraftReady(true);
  }, [imageResultHandoff, preferencesReady, imageResultDraftReady, initialSettings, onModelChange, setPrompt]);
  useEffect(() => {
    if (!imageResultHandoff || !imageResultDraftReady) return;
    const timer = setTimeout(() => {
      const saved = saveImageResultVideoDraft(imageResultHandoff, { version: 1, prompt, model: selectedModel,
        settings: { model: selectedModel, generationMode, ratio, duration, resolution, generateAudio, returnLastFrame, watermark, seedMode: 'random', projectId: null } });
      setImageResultDraftMessage(saved ? '' : '本次视频草稿无法记住，请保留当前页面，关闭前复制动作文字。');
    }, 250);
    return () => clearTimeout(timer);
  }, [imageResultHandoff, imageResultDraftReady, prompt, selectedModel, generationMode, ratio, duration, resolution, generateAudio, returnLastFrame, watermark]);

  useEffect(() => {
    if (!videoCardDefaults) { appliedVideoCardDefaultsRef.current = null; return; }
    if (!preferencesReady || studioHandoff || imageResultHandoff || appliedVideoCardDefaultsRef.current === videoCardDefaults.id) return;
    const initializing = appliedVideoCardDefaultsRef.current === null;
    appliedVideoCardDefaultsRef.current = videoCardDefaults.id;
    // Card recommendations initialize a selection, never resynchronize over later edits.
    if (reuseDraft?.videoCardId === videoCardDefaults.id || (initializing && (initialSettings || reuseDraft || settingsTouchedRef.current))) return;
    if (videoCardDefaults.ratio) setRatio(videoCardDefaults.ratio);
    if (videoCardDefaults.duration) setDuration(videoCardDefaults.duration);
    if (videoCardDefaults.resolution) setResolution(videoCardDefaults.resolution);
  }, [videoCardDefaults, preferencesReady, studioHandoff, imageResultHandoff, reuseDraft, initialSettings]);

  useEffect(() => {
    if (!need1080pApproval) {
      setResolutionApprovalConfirmed(false);
    }
  }, [need1080pApproval]);

  useEffect(() => {
    if (videoSurface !== 'normal' || selectedModel || !modeSwitchReady || !preferencesReady
      || ordinaryDraftLoaded !== ordinaryDraftKey || studioHandoff || imageResultHandoff || reuseDraft || interactionLocked) return;
    const model = modelOptions.find(option => option.id === initialSettings?.model && !option.disabled)?.id
      || modelOptions.find(option => !option.disabled && (isSeedanceArkModel(option.id) || isSeedanceOverseasModel(option.id)))?.id;
    if (model) {
      setSelectedModel(model);
      onModelChange?.(model);
    }
  }, [videoSurface, selectedModel, modeSwitchReady, preferencesReady, ordinaryDraftLoaded, ordinaryDraftKey,
    studioHandoff, imageResultHandoff, reuseDraft, interactionLocked, initialSettings?.model, modelOptions, onModelChange]);

  useEffect(() => {
    if (videoSurface || !modeSwitchReady) return;
    if (studioHandoff && !studioSettingsReady && Object.hasOwn(studioHandoff.parameters, 'model')) return;
    const fallbackModel = modelOptions[0]?.id || '';
    if (!fallbackModel || selectedModel) return;
    if (!modelOptions.some((option) => option.id === selectedModel)) {
      if (reuseDraft?.model === selectedModel) return;
      if (imageResultHandoff) return;
      setSelectedModel(fallbackModel);
      onModelChange?.(fallbackModel);
    }
  }, [modelOptions, onModelChange, selectedModel, studioHandoff, studioSettingsReady, imageResultHandoff, reuseDraft?.model, videoSurface, modeSwitchReady]);

  // ============================================================================
  // Handlers
  // ============================================================================
  const selectVideoModel = (id: string, referenceOverride?: { inputs: ReferenceImageInput[]; snapshots: TaskReuseInputBackup['fields']['characterAssetReferences']; insertLabel?: string }) => {
    const choice = videoModelChoices?.find(option => option.id === id);
    if (!choice || choice.disabled || !videoSurface) return;
    if (interactionLocked || isSubmitting || inputRecoveryBusy || inputRecoveryPair) return;
    if (choice.surface === videoSurface) {
      markStudioParameterCorrected('model'); setSelectedModel(choice.model); onModelChange?.(choice.model); return;
    }
    const blocked = modeSwitchBlocker || (!modeSwitchReady || ordinaryDraftLoaded !== ordinaryDraftKey ? '输入恢复尚未完成，请稍候' : null);
    if (blocked || interactionLocked || isSubmitting || inputRecoveryBusy || inputRecoveryPair) {
      setInputRecoveryIssue(true); setInputRecoveryMessage(blocked || '当前操作尚未完成，请先核对原操作。'); return;
    }
    const before = makeInputRecovery(), revision = reuseEditRevisionRef.current;
    if (!before || !creationContextKey) { setInputRecoveryIssue(true); setInputRecoveryMessage('当前素材尚未确认，未切换线路。'); return; }
    try {
      if (referenceOverride) {
        let nextPrompt = before.backup.fields.prompt;
        if (referenceOverride.insertLabel && !new RegExp(`@${referenceOverride.insertLabel}(?!\\d)`).test(nextPrompt)) {
          const textarea = generationComposerRef.current?.querySelector<HTMLTextAreaElement>('.composer-prompt-textarea');
          const start = textarea?.selectionStart ?? nextPrompt.length;
          const marker = `@${referenceOverride.insertLabel}`;
          nextPrompt = `${nextPrompt.slice(0, start)}${marker}${nextPrompt.slice(start)}`;
          if (nextPrompt.length > MAX_GENERATION_PROMPT_CHARS) throw new Error('提示词已达长度上限，请先留出图片引用位置后再切换。');
        }
        before.backup.fields = { ...before.backup.fields, prompt: nextPrompt, referenceImageInputs: referenceOverride.inputs, characterAssetReferences: referenceOverride.snapshots };
      }
      const handoff = prepareVideoModeSwitch(localStorage, creationContextKey, videoSurface, before.backup, choice, revision, crypto.randomUUID(), feishuEnabled);
      const now = uploadSession();
      if (now.ownerId !== before.workspace.ownerId || now.epoch !== before.workspace.epoch || reuseEditRevisionRef.current !== revision) throw new Error('账号或当前输入已变化，未切换线路。');
      const url = new URL(window.location.href); url.pathname = choice.surface === 'ip' ? '/generate/ip' : '/generate';
      url.search = '';
      if (reuseWorkspaceTabId) url.searchParams.set(TASK_REUSE_WORKSPACE_PARAM, reuseWorkspaceTabId);
      url.searchParams.set('mode_switch', handoff.nonce); url.searchParams.set('mode_switch_from', videoSurface);
      for (const [key, value] of [['project_id', before.backup.fields.projectId], ['video_card_id', before.backup.fields.videoCardId], ['video_branch_id', before.backup.fields.videoBranchId]] as const) if (value) url.searchParams.set(key, value);
      window.location.assign(`${url.pathname}${url.search}`);
    } catch (cause) { setInputRecoveryIssue(true); setInputRecoveryMessage(cause instanceof Error ? cause.message : '输入尚未可靠保留，未切换线路。'); }
  };

  useEffect(() => {
    if (!preferencesReady || !onSettingsChange || studioHandoff || imageResultHandoff || isRestoringStudioSettings || interactionLocked
      || ordinaryDraftKey && ordinaryDraftLoaded !== ordinaryDraftKey || reuseDraft && reportedReuseAppliedRef.current !== `${reuseDraft.taskId}:${reuseDraft.reuseKey}`) return;
    const timeout = setTimeout(() => onSettingsChange({
      model: selectedModel || null,
      generationMode,
      ratio,
      duration,
      resolution,
      generateAudio,
      returnLastFrame,
      watermark,
    }), 400);
    return () => clearTimeout(timeout);
  }, [preferencesReady, onSettingsChange, studioHandoff, imageResultHandoff, isRestoringStudioSettings, interactionLocked, ordinaryDraftKey, ordinaryDraftLoaded, reuseDraft, selectedModel, generationMode, ratio, duration, resolution, generateAudio, returnLastFrame, watermark]);

  const handleSubmit = useCallback(async () => {
    if (submitBlocker || submitDisabledReason || isSubmitting || (!videoRedesign || extendVideo) && !videoPricing.quote) return;
    if (ordinaryPromptMissing) {
      setPromptAttempted(true);
      generationComposerRef.current?.querySelector<HTMLTextAreaElement>('.composer-prompt-textarea')?.focus();
      return;
    }
    await onSubmit({
      prompt,
      promptOptimizationApplicationId: promptOptimizationEnabled && optimizationApplication && optimizationApplication.projectId === pricingProjectId
        && optimizationApplication.workspaceId === workspace.workspace?.id
        && optimizationApplication.groupKey === JSON.stringify(videoPromptGroups) ? optimizationApplication.id : undefined,
      ...(promptGroupsEnabled ? { videoPromptGroups } : {}),
      generationMode,
      ratio,
      extendVideo,
      duration,
      resolution,
      seed,
      generateAudio,
      returnLastFrame,
      watermark,
      resolutionApprovalConfirmed: need1080pApproval ? resolutionApprovalConfirmed : false,
      ...(referenceImageInputs !== undefined ? { referenceImageInputs: orderedReferenceInputs } : {}),
      referenceImageIds: referenceImageInputs !== undefined ? orderedReferenceInputs.filter((input): input is Extract<ReferenceImageInput, {kind:'site_image'}> => input.kind === 'site_image').map(input => input.referenceImageId) : workspace.assets
        .filter((asset) => asset.type === 'image' && (!studioHandoff || studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'reference'))
        .sort((left, right) => imageResultHandoff?.intent === 'video' ? Number(right.role === 'first_frame') - Number(left.role === 'first_frame') : 0)
        .map((asset) => asset.referenceImageId)
        .filter((id): id is string => Boolean(id)),
      referenceVideoUrls,
      referenceAudioUrls: workspace.assets
        .filter((asset) => asset.type === 'audio' && Boolean(asset.originalUrl) && (!studioHandoff || studioRoleForAsset(asset.assetId, asset.role, studioHandoff) === 'reference'))
        .map((asset) => asset.originalUrl),
      templateId: selectedTemplate?.id || null,
      agentRunId,
      selectedAgentPlanKey: selectedPlanKey,
      agentPromptSnapshot,
      finalPromptSnapshot: prompt,
      promptUserEdited,
      provider: selectedProvider || null,
      model: selectedModel || null,
      h3LoraId: videoSurface === 'ip' ? null : selectedAuxiliary || null,
      pricingRevision: videoPricing.quote?.pricing_revision ?? null,
      pricingQuoteToken: videoPricing.quote?.pricing_quote_token,
      quotedEstimatedCost: videoPricing.quote?.estimatedCost ?? videoPricing.lastKnownAmount,
      draft: videoSurface === 'ip' ? false : draftMode,
      templateStudioRunId: studioHandoff?.runId || null,
      imageResultReceiptId: imageResultHandoff?.receiptId || null,
      templateStudioAssets: studioHandoff ? workspace.assets.map((asset) => ({
        assetId: asset.assetId,
        role: studioRoleForAsset(asset.assetId, asset.role, studioHandoff),
        type: asset.type,
        ...(studioHandoff.assets.find((sourceAsset) => sourceAsset.assetId === asset.assetId)?.slotKey
          ? { slotKey: studioHandoff.assets.find((sourceAsset) => sourceAsset.assetId === asset.assetId)?.slotKey }
          : {}),
      })) : [],
      templateStudioParameters: studioHandoff ? {
        provider: selectedProvider,
        model: selectedModel,
        generationMode,
        ratio,
        duration,
        resolution,
        seed,
        generateAudio,
        returnLastFrame,
        watermark,
        draft: draftMode,
        h3LoraId: selectedProvider === 'h3' ? selectedAuxiliary || '' : '',
      } : {},
    });
  }, [
    submitBlocker,
    submitDisabledReason,
    isSubmitting,
    videoPricing.quote,
    videoPricing.lastKnownAmount,
    ordinaryPromptMissing,
    onSubmit,
    imageResultHandoff,
    prompt,
    optimizationApplication,
    promptOptimizationEnabled,
    pricingProjectId,
    workspace.workspace?.id,
    videoRedesign,
    promptGroupsEnabled,
    videoSurface,
    videoPromptGroups,
    generationMode,
    ratio,
    extendVideo,
    referenceVideoUrls,
    duration,
    resolution,
    seed,
    generateAudio,
    returnLastFrame,
    watermark,
    need1080pApproval,
    resolutionApprovalConfirmed,
    workspace.assets,
    referenceImageInputs, orderedReferenceInputs,
    selectedTemplate?.id,
    agentRunId,
    selectedPlanKey,
    agentPromptSnapshot,
    promptUserEdited,
    selectedProvider,
    selectedModel,
    selectedAuxiliary,
    draftMode,
    studioHandoff,
  ]);

  const handlePromptChange = useCallback((nextPrompt: string) => {
    markReuseInputChanged();
    setPromptValue(nextPrompt);
    if (referenceImageIssue?.startsWith('素材顺序已变化')) setReferenceImageIssue(null);
    if (agentPromptSnapshot !== null && nextPrompt !== agentPromptSnapshot) {
      setPromptUserEdited(true);
    }
  }, [agentPromptSnapshot, markReuseInputChanged, referenceImageIssue]);

  const toggleModifier = useCallback((modifier: string) => {
    markReuseInputChanged();
    setSelectedModifiers((current) => {
      return current.includes(modifier)
        ? current.filter((item) => item !== modifier)
        : [...current, modifier];
    });
  }, [markReuseInputChanged]);

  const handleSelectTemplate = useCallback((templateId: string | null) => {
    markReuseInputChanged();
    setSelectedTemplateId(templateId);
    setAgentPlans([]);
    setSelectedPlanKey(null);
    setAgentRunId(null);
    setAgentPromptSnapshot(null);
  }, [markReuseInputChanged]);

  const handleGeneratePlans = useCallback(async () => {
    if (!selectedTemplate) {
      setAgentError('请先选择模板');
      return;
    }
    if (!demandText.trim()) {
      setAgentError('请填写本次视频需求');
      return;
    }
    setAgentBusy(true);
    setAgentError(null);
    try {
      const res = await fetch('/api/agent/template-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: selectedTemplate.id,
          video_card_id: selectedVideoCardId || null,
          input: {
            text: demandText.trim(),
            modifiers: selectedModifiers,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || '方案生成失败');
      const plans = Array.isArray(data.plans) ? data.plans as AgentPlan[] : [];
      setAgentPlans(plans);
      setAgentRunId(data.agent_run_id || null);
      const nextPlanKey = data.recommended_plan_key || plans[0]?.key || null;
      setSelectedPlanKey(nextPlanKey);
      const nextPrompt = plans.find((plan) => plan.key === nextPlanKey)?.prompt || data.prompt || '';
      setAgentPromptSnapshot(nextPrompt);
      setPromptUserEdited(false);
      setPrompt(nextPrompt);
    } catch (error) {
      setAgentError(error instanceof Error ? error.message : '方案生成失败');
    } finally {
      setAgentBusy(false);
    }
  }, [demandText, selectedModifiers, selectedTemplate, selectedVideoCardId, setPrompt]);

  const handleGenerateModuleBuilderDraft = useCallback(async () => {
    if (!canManageTemplates) {
      setModuleBuilderNotice('只有管理员可以生成或编辑模块草稿。');
      return;
    }
    if (!selectedTemplate) {
      setModuleBuilderNotice('请先选择模板。');
      return;
    }
    if (!moduleBuilderIntent.trim()) {
      setModuleBuilderNotice('请先描述要创建的模块。');
      return;
    }
    if (muskConfigLoading || !muskReady) {
      setModuleBuilderNotice(muskStatusText);
      return;
    }

    setModuleBuilderBusy(true);
    setModuleBuilderNotice(null);
    setModuleBuilderAgentRunId(null);
    try {
      const res = await fetch('/api/templates/module-builder/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: selectedTemplate.id,
          module_type: moduleBuilderType,
          intent: moduleBuilderIntent,
          session_rules: moduleBuilderRules,
          context_asset_ids: currentReferenceImageIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Module Builder 生成失败');

      setModuleBuilderAgentRunId(data.agent_run_id || null);
      if (data.needs_clarification) {
        setModuleBuilderDraft(JSON.stringify({
          needsClarification: true,
          questions: data.questions || [],
          agentRunId: data.agent_run_id || null,
        }, null, 2));
        setModuleBuilderNotice(`LLM 需要追问：${(data.questions || [])[0] || '请补充关键信息'}`);
        return;
      }

      setModuleBuilderDraft(JSON.stringify(data.draft || {
        error: 'LLM 没有返回可保存草稿',
        validationErrors: data.validation_errors || [],
        agentRunId: data.agent_run_id || null,
      }, null, 2));
      setModuleBuilderNotice(
        Array.isArray(data.validation_errors) && data.validation_errors.length > 0
          ? `结构化校验未通过：${data.validation_errors.join('；')}`
          : '已由真实 LLM 生成结构化模块草稿，保存前仍需管理员审核。',
      );
    } catch (error) {
      setModuleBuilderNotice(error instanceof Error ? error.message : 'Module Builder 生成失败');
    } finally {
      setModuleBuilderBusy(false);
    }
  }, [
    canManageTemplates,
    currentReferenceImageIds,
    moduleBuilderIntent,
    moduleBuilderRules,
    moduleBuilderType,
    muskConfigLoading,
    muskReady,
    muskStatusText,
    selectedTemplate,
  ]);

  const handleCopyModuleBuilderDraft = useCallback(async () => {
    if (!moduleBuilderDraft) {
      setModuleBuilderNotice('请先生成模块草稿。');
      return;
    }
    try {
      await navigator.clipboard.writeText(moduleBuilderDraft);
      setModuleBuilderNotice('模块草稿 JSON 已复制。');
    } catch {
      setModuleBuilderNotice('复制失败，请直接选中预览内容复制。');
    }
  }, [moduleBuilderDraft]);

  const handleSelectPlan = useCallback((plan: AgentPlan) => {
    markReuseInputChanged();
    setSelectedPlanKey(plan.key);
    setAgentPromptSnapshot(plan.prompt);
    setPromptUserEdited(false);
    setPrompt(plan.prompt);
  }, [markReuseInputChanged, setPrompt]);

  const handleSaveTemplate = useCallback(async (payload: Record<string, unknown>) => {
    if (!selectedTemplate) return false;
    setTemplateSaveBusy(true);
    setTemplateSaveError(null);
    try {
      const res = await fetch(`/api/templates/${selectedTemplate.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.template?.id) throw new Error(data.message || data.error || '模板保存结果尚未确认');
      await loadTemplates(data.template?.id || selectedTemplate.id);
      return true;
    } catch (error) {
      setTemplateSaveError(error instanceof Error ? error.message : '模板保存失败');
      return false;
    } finally {
      setTemplateSaveBusy(false);
    }
  }, [loadTemplates, selectedTemplate]);

  const handleLoadCollection = useCallback(async (collectionId: string) => {
    if (!captureInputRecovery()) return;
    await runWorkspaceOperation(async () => { await onCollectionLoad(collectionId); await workspace.refresh(); });
  }, [captureInputRecovery, onCollectionLoad, runWorkspaceOperation, workspace.refresh]);

  const handleSaveCollection = useCallback(async (name: string) => {
    await runWorkspaceOperation(() => onCollectionSave(name));
  }, [onCollectionSave, runWorkspaceOperation]);

  const handleNewCollection = useCallback(async (name: string) => {
    await runWorkspaceOperation(() => onCollectionNew(name));
  }, [onCollectionNew, runWorkspaceOperation]);

  const changeReferenceOrder = useCallback((next: ReferenceImageInput[]) => {
    markReuseInputChanged();
    const result = rebindReferenceMarkers(prompt, orderedReferenceInputs, next);
    setPrompt(result.prompt); setReferenceImageIssue(result.issue); setReferenceImageInputs(next);
  }, [markReuseInputChanged, prompt, orderedReferenceInputs, setPrompt]);
  const handleRemove = useCallback(async (assetId: string) => {
    if (assetId.startsWith('character:') || assetId.startsWith('site:')) {
      changeReferenceOrder(orderedReferenceInputs.filter(input => referenceInputKey(input) !== assetId)); return;
    }
    const asset = workspace.assets.find(item => item.assetId === assetId);
    if (referenceImageInputs === undefined) { await runWorkspaceOperation(() => workspace.removeAsset(assetId)); return; }
    const removed = await runWorkspaceOperation(async () => { await workspace.removeAsset(assetId); return workspace.refresh(); });
    if (referenceImageInputs && asset?.referenceImageId && removed.applied && !removed.workspace?.assets.some(item => item.assetId === assetId)) changeReferenceOrder(orderedReferenceInputs.filter(input => input.kind !== 'site_image' || input.referenceImageId !== asset.referenceImageId));
  }, [runWorkspaceOperation, workspace, referenceImageInputs, orderedReferenceInputs, changeReferenceOrder]);

  const handleReorder = useCallback(async (newOrder: Array<{ assetId: string; sortOrder: number }>) => {
    const siteOrder = newOrder.filter(item => workspace.assets.some(asset => asset.assetId === item.assetId));
    await runWorkspaceOperation(() => workspace.reorderAssets(siteOrder.map((item, index) => ({ ...item, sortOrder: index }))));
    if (referenceImageInputs) {
      const next = newOrder.flatMap(item => {
        if (item.assetId.startsWith('character:') || item.assetId.startsWith('site:')) return orderedReferenceInputs.filter(input => referenceInputKey(input) === item.assetId);
        const asset = workspace.assets.find(asset => asset.assetId === item.assetId);
        return asset?.type === 'image' && asset.referenceImageId ? [{ kind: 'site_image' as const, referenceImageId: asset.referenceImageId }] : [];
      });
      changeReferenceOrder(next);
    }
  }, [runWorkspaceOperation, workspace, referenceImageInputs, orderedReferenceInputs, changeReferenceOrder]);

  const retainReplacementPosition = useCallback((assetId: string, result: WorkspaceReadResult, nextAssetId?: string) => {
    const old = workspace.assets.find(asset => asset.assetId === assetId);
    if (!referenceImageInputs || !old?.referenceImageId || !result.applied || !result.workspace) return;
    const index = workspace.assets.findIndex(asset => asset.assetId === assetId);
    const replacement = nextAssetId ? result.workspace.assets.find(asset => asset.assetId === nextAssetId) : result.workspace.assets[index];
    if (!replacement?.referenceImageId || result.workspace.assets.some(asset => asset.assetId === assetId)) return;
    const next: ReferenceImageInput[] = referenceImageInputs.map(input => input.kind === 'site_image' && input.referenceImageId === old.referenceImageId
      ? { kind: 'site_image', referenceImageId: replacement.referenceImageId! } : input);
    if (new Set(next.map(referenceInputKey)).size !== next.length) {
      setReferenceImageIssue('替换结果与本次另一张图片重复，原选择与提示词已保留。请移除失效图片引用并核对图号后重新选择。');
      return;
    }
    setReferenceImageInputs(next);
  }, [workspace.assets, referenceImageInputs]);
  const handleReplace = useCallback(async (assetId: string, file: File) => {
    if (!workspace.assets.some(asset => asset.assetId === assetId)) return;
    await runWorkspaceOperation(async () => {
      await workspace.replaceAsset(assetId, file);
      if (referenceImageInputs !== undefined) retainReplacementPosition(assetId, await workspace.refresh());
      await refreshReferenceAlbums();
    });
  }, [runWorkspaceOperation, workspace, refreshReferenceAlbums, retainReplacementPosition, referenceImageInputs]);

  const handlePreview = useCallback((src: string, type?: WorkspaceAssetItem['type'], title?: string, poster?: string, contentKey?: ContentKey) => {
    if (!type) return;
    setPreviewMedia({ src, type, title: title || '参考素材', poster, contentKey });
  }, []);

  const handleReferencePreview = useCallback((label: string) => {
    const reference = referenceLabels.find(item => item.label === label);
    if (reference?.previewUrl && reference.contentKey) {
      handlePreview(reference.previewUrl, 'image', reference.title, reference.thumbnailUrl, reference.contentKey);
    }
  }, [handlePreview, referenceLabels]);

  const resolvePendingMentionRequest = useCallback((insertText: string | null) => {
    if (!pendingMentionRequestRef.current) return;
    pendingMentionRequestRef.current.resolve(insertText);
    pendingMentionRequestRef.current = null;
  }, []);

  const handleMentionPickerClose = useCallback((source: 'history' | 'album') => {
    if (source === 'history') setShowUploadedImagePicker(false);
    if (source === 'album') setShowAlbumPicker(false);
    if (pendingMentionRequestRef.current?.source === source) {
      resolvePendingMentionRequest(null);
    }
  }, [resolvePendingMentionRequest]);

  const addReferenceImagesAndGetLabels = useCallback(async (
    referenceImageIds: string[],
    selectedAssets: ReferenceAlbumSelection[] = [],
  ) => {
    const uniqueReferenceImageIds = uniqueStrings(referenceImageIds);
    if (uniqueReferenceImageIds.length === 0) return [];

    const existingLabelByReferenceId = new Map<string, string>();
    imageReferenceAssets.forEach((asset, index) => {
      if (asset.referenceImageId) {
        existingLabelByReferenceId.set(asset.referenceImageId, `图片${orderedReferenceInputs.findIndex(input => input.kind === 'site_image' && input.referenceImageId === asset.referenceImageId) + 1 || index + 1}`);
      }
    });

    const idsToAdd = uniqueReferenceImageIds.filter((id) => !existingLabelByReferenceId.has(id));

    const labelByReferenceId = new Map(existingLabelByReferenceId);
    const selectedTypeByReferenceId = new Map(selectedAssets.map((asset) => [asset.id, asset.type]));
    const imageIdsToAdd = idsToAdd.filter((id) => {
      const assetType = selectedTypeByReferenceId.get(id);
      return assetType == null || assetType === 'image';
    });
    imageIdsToAdd.forEach((id, index) => {
      labelByReferenceId.set(id, `图片${Math.max(imageReferenceAssets.length, orderedReferenceInputs.length) + index + 1}`);
    });

    const labelsToInsert = uniqueReferenceImageIds
      .map((id) => labelByReferenceId.get(id))
      .filter((label): label is string => Boolean(label));

    if (idsToAdd.length > 0) {
      await runWorkspaceOperation(() => workspace.addReferenceImages(idsToAdd));
    }
    await refreshReferenceAlbums();
    return labelsToInsert;
  }, [workspace, imageReferenceAssets, orderedReferenceInputs, refreshReferenceAlbums, runWorkspaceOperation]);

  const handleAddReferenceImages = useCallback(async (
    referenceImageIds: string[],
    selectedAssets?: ReferenceAlbumSelection[],
  ) => {
    const labelsToInsert = await addReferenceImagesAndGetLabels(referenceImageIds, selectedAssets);
    const insertText = formatReferenceTokens(labelsToInsert);
    if (pendingMentionRequestRef.current?.source === 'album') {
      resolvePendingMentionRequest(insertText || null);
      return;
    }
    const nextPrompt = appendReferenceMarkers(prompt, labelsToInsert);
    if (nextPrompt.length > MAX_GENERATION_PROMPT_CHARS) {
      throw new Error(`${GENERATION_PROMPT_LIMIT_MESSAGE}，无法自动插入 @图片 标记`);
    }
    setPrompt((currentPrompt) => {
      const next = appendReferenceMarkers(currentPrompt, labelsToInsert);
      return next.length <= MAX_GENERATION_PROMPT_CHARS ? next : currentPrompt;
    });
  }, [addReferenceImagesAndGetLabels, prompt, resolvePendingMentionRequest, setPrompt]);

  const addUploadedAssetsAndGetLabels = useCallback(async (
    assetIds: string[],
    selectedAssets: UploadedAssetSelection[] = [],
  ) => {
    const uniqueAssetIds = uniqueStrings(assetIds);
    if (uniqueAssetIds.length === 0) return [];

    const existingLabelByAssetId = new Map<string, string>();
    imageReferenceAssets.forEach((asset, index) => {
      existingLabelByAssetId.set(asset.assetId, `图片${orderedReferenceInputs.findIndex(input => input.kind === 'site_image' && input.referenceImageId === asset.referenceImageId) + 1 || index + 1}`);
    });

    const idsToAdd = uniqueAssetIds.filter((id) => !existingLabelByAssetId.has(id));

    const labelByAssetId = new Map(existingLabelByAssetId);
    const selectedTypeByAssetId = new Map(selectedAssets.map((asset) => [asset.id, asset.type]));
    const imageIdsToAdd = idsToAdd.filter((id) => {
      const assetType = selectedTypeByAssetId.get(id);
      return assetType == null || assetType === 'image';
    });
    imageIdsToAdd.forEach((id, index) => {
      labelByAssetId.set(id, `图片${Math.max(imageReferenceAssets.length, orderedReferenceInputs.length) + index + 1}`);
    });
    const labelsToInsert = uniqueAssetIds
      .map((id) => labelByAssetId.get(id))
      .filter((label): label is string => Boolean(label));

    if (idsToAdd.length > 0) {
      await runWorkspaceOperation(() => workspace.addAssets(idsToAdd));
      await refreshReferenceAlbums();
    }
    return labelsToInsert;
  }, [workspace, imageReferenceAssets, orderedReferenceInputs, refreshReferenceAlbums, runWorkspaceOperation]);

  const handleAddUploadedAssets = useCallback(async (
    assetIds: string[],
    selectedAssets?: UploadedAssetSelection[],
  ) => {
    const labelsToInsert = await addUploadedAssetsAndGetLabels(assetIds, selectedAssets);
    const insertText = formatReferenceTokens(labelsToInsert);
    if (pendingMentionRequestRef.current?.source === 'history') {
      resolvePendingMentionRequest(insertText || null);
      return;
    }
    const nextPrompt = appendReferenceMarkers(prompt, labelsToInsert);
    if (nextPrompt.length > MAX_GENERATION_PROMPT_CHARS) {
      throw new Error(`${GENERATION_PROMPT_LIMIT_MESSAGE}，无法自动插入 @图片 标记`);
    }
    setPrompt((currentPrompt) => {
      const next = appendReferenceMarkers(currentPrompt, labelsToInsert);
      return next.length <= MAX_GENERATION_PROMPT_CHARS ? next : currentPrompt;
    });
  }, [addUploadedAssetsAndGetLabels, prompt, resolvePendingMentionRequest, setPrompt]);

  const handleMentionSelect = useCallback((candidate: PromptMentionCandidate) => {
    if (candidate.type === 'image') return candidate.token;
    if (candidate.type === 'action') {
      setMentionNotice('主体能力将在第二批开放；当前可以先用图集保存和复用参考素材。');
      return null;
    }
    if (candidate.disabled) return null;
    if (pendingMentionRequestRef.current) {
      pendingMentionRequestRef.current.resolve(null);
      pendingMentionRequestRef.current = null;
    }
    return new Promise<string | null>((resolve) => {
      pendingMentionRequestRef.current = { source: candidate.source, resolve };
      if (candidate.source === 'history') setShowUploadedImagePicker(true);
      if (candidate.source === 'album') setShowAlbumPicker(true);
    });
  }, []);

  const handleLoadReferenceAlbum = useCallback(async (albumId: string, albumName: string) => {
    if (!captureInputRecovery()) return;
    await runWorkspaceOperation(() => workspace.loadReferenceAlbum(albumId, seedanceReferenceMediaCapabilities(selectedModel).imageLimit));
    setCurrentReferenceAlbumId(albumId);
    setCurrentReferenceAlbumName(albumName);
  }, [workspace, selectedModel, captureInputRecovery, runWorkspaceOperation]);

  const handleSaveCurrentAsReferenceAlbum = useCallback(async (name: string) => {
    if (workspace.assets.length === 0) throw new Error('当前没有可保存的参考素材');
    const albumId = await runWorkspaceOperation(() => workspace.saveCurrentAsReferenceAlbum(name));
    setCurrentReferenceAlbumId(albumId);
    setCurrentReferenceAlbumName(name);
    await refreshReferenceAlbums();
  }, [workspace, refreshReferenceAlbums, runWorkspaceOperation]);

  const handleCreateReferenceAlbum = useCallback(async (name: string) => {
    const albumId = await runWorkspaceOperation(async () => {
      const nextAlbumId = await workspace.createReferenceAlbum(name);
      await workspace.clearAssets();
      return nextAlbumId;
    });
    setCurrentReferenceAlbumId(albumId);
    setCurrentReferenceAlbumName(name);
    await refreshReferenceAlbums();
  }, [workspace, refreshReferenceAlbums, runWorkspaceOperation]);

  const characterPreviews = useMemo(() => Object.fromEntries(selectedCharacters.map(input => {
    const asset = characterDirectory.assets.find(item => item.id === input.characterAssetId);
    const snapshot = characterAssetReferences?.find(item => item.characterAssetId === input.characterAssetId && item.revision === input.revision);
    return [referenceInputKey(input), { asset: asset?.revision === input.revision ? asset : undefined,
      name: snapshot?.name || asset?.name || '角色资产', issue: characterIssueFor(input) || undefined }];
  })), [selectedCharacters, characterDirectory.assets, characterAssetReferences, characterIssueFor]);
  const visualReferenceAssets = useMemo<WorkspaceAssetItem[]>(() => {
    if (referenceImageInputs === undefined) return workspace.assets;
    // These view models exist only in ReferenceStrip; no character is stored as an uploaded file.
    const images = orderedReferenceInputs.flatMap((input, index): WorkspaceAssetItem[] => {
      if (input.kind === 'site_image') {
        const asset = workspace.assets.find(item => item.referenceImageId === input.referenceImageId);
        return asset ? [asset] : [{ id: referenceInputKey(input), assetId: referenceInputKey(input), referenceImageId: input.referenceImageId,
          sortOrder: index, role: null, type: 'image', originalUrl: '', thumbnailUrl: null, fileName: '失效图片引用', width: null, height: null, fileSize: 0, mimeType: '', createdAt: new Date(0) }];
      }
      const key = referenceInputKey(input), preview = characterPreviews[key];
      return [{ id: key, assetId: key, sortOrder: index, role: null, type: 'image', originalUrl: '',
        thumbnailUrl: preview.asset?.thumbnailUrl || null, fileName: preview.name, width: null, height: null,
        fileSize: 0, mimeType: '', createdAt: new Date(0) }];
    });
    return [...images, ...workspace.assets.filter(asset => asset.type !== 'image')];
  }, [workspace.assets, orderedReferenceInputs, referenceImageInputs, characterPreviews]);
  const joinCharacter = (asset: CharacterAssetDTO, targetChoice?: string) => {
    if (interactionLocked || isSubmitting || inputRecoveryBusy || inputRecoveryPair || !modeSwitchReady) return;
    const existing = selectedCharacters.find(input => input.characterAssetId === asset.id);
    const inputs: ReferenceImageInput[] = existing ? orderedReferenceInputs : [...orderedReferenceInputs, { kind: 'ark_asset', characterAssetId: asset.id, revision: asset.revision }];
    const position = inputs.findIndex(input => input.kind === 'ark_asset' && input.characterAssetId === asset.id) + 1;
    const snapshots = existing ? characterAssetReferences : [...(characterAssetReferences || []), { characterAssetId: asset.id, revision: asset.revision,
      name: asset.name, assetId: asset.assetId, uri: `asset://${asset.assetId}`, position }];
    if (videoSurface !== 'ip') {
      if (!targetChoice) return;
      selectVideoModel(targetChoice, { inputs, snapshots, insertLabel: existing ? undefined : `图片${position}` }); return;
    }
    if (existing) return;
    markReuseInputChanged(); setReferenceImageInputs(inputs); setCharacterAssetReferences(snapshots);
    setInsertReferenceRequest({ id: Date.now(), label: `图片${position}` });
  };
  const updateSelectedCharacter = (input: Extract<ReferenceImageInput, {kind:'ark_asset'}>) => {
    const asset = characterDirectory.assets.find(item => item.id === input.characterAssetId);
    if (!asset || asset.deletedAt || !asset.enabled || interactionLocked || isSubmitting) return;
    markReuseInputChanged();
    setReferenceImageInputs(orderedReferenceInputs.map(item => item.kind === 'ark_asset' && item.characterAssetId === asset.id ? { ...item, revision: asset.revision } : item));
    setCharacterAssetReferences(current => [...(current || []).filter(item => item.characterAssetId !== asset.id), { characterAssetId: asset.id, revision: asset.revision,
      name: asset.name, assetId: asset.assetId, uri: `asset://${asset.assetId}`, position: orderedReferenceInputs.findIndex(item => referenceInputKey(item) === referenceInputKey(input)) + 1 }]);
  };

  // ============================================================================
  // Render
  // ============================================================================

  const videoOptimizationContext: Omit<VideoPromptContext, 'prompt'> | undefined = promptOptimizationEnabled && workspace.workspace ? {
    projectId: pricingProjectId || '', workspaceId: workspace.workspace.id,
    groupKey: JSON.stringify(videoPromptGroups), model: selectedModel,
    referenceMode: generationMode, duration, ratio, resolution,
    assetKeys: workspace.assets.map(asset => asset.assetId),
  } : undefined;
  const groupOptimizationScope = JSON.stringify([workspace.workspace?.owner_id, workspace.workspace?.id,
    pricingProjectId, videoOptimizationContext?.groupKey]);

  return (
    <>
      {inputRecoveryMessage && (inputRecoveryIssue || !inputRecovery || inputRecoveryPair) && <p className={recoveryStyles.recovery} role="status">{inputRecoveryMessage}</p>}
      {(inputRecovery || modeRecovery) && <details className={recoveryStyles.recovery} open={inputRecoveryPair ? true : undefined}><summary>输入恢复</summary>
        {recoveryBinding && !undoAllowed && <p>保存位置或账号已变化，当前不能恢复这份输入。</p>}
        {recoveryBinding && undoAllowed && <p>{recoveryBinding.side === 'redo' ? '将返回刚才输入，当前内容也会保留。' : hasLaterEdits ? '将恢复复用前输入；当前修改会保留，可返回刚才输入。' : '将恢复复用前输入。'}</p>}
        {inputRecoveryMessage && !inputRecoveryIssue && !inputRecoveryPair && <p role="status">{inputRecoveryMessage}</p>}
        {inputRecovery && <button type="button" disabled={inputRecoveryBusy || interactionLocked || workspace.loading || Boolean(recoveryBinding && !undoAllowed) || Boolean(inputRecoveryPair?.pendingTarget && inputRecoveryPair.pendingTarget !== inputRecoveryPair.previous)} onClick={() => void restoreInputRecovery(inputRecoveryPair?.previous || inputRecovery)}>{inputRecoveryBusy ? '正在恢复输入…' : inputRecoveryPair ? '继续原恢复' : recoveryBinding ? recoveryBinding.side === 'undo' ? '撤销上次复用' : '返回刚才输入' : '恢复替换前输入'}</button>}
        {modeRecovery && <><button type="button" disabled={inputRecoveryBusy || interactionLocked || workspace.loading || Boolean(inputRecoveryPair?.pendingTarget && inputRecoveryPair.pendingTarget !== modeRecovery)} onClick={() => void restoreInputRecovery(modeRecovery)}>恢复本线路换线前输入</button>
          {modeRecovery.materialsMissing && <p>此旧稿未记录素材，恢复时保留当前素材。</p>}</>}
        {inputRecoveryPair && <button type="button" disabled={inputRecoveryBusy || interactionLocked || workspace.loading || Boolean(inputRecoveryPair.pendingTarget && inputRecoveryPair.pendingTarget !== inputRecoveryPair.next)} onClick={() => void restoreInputRecovery(inputRecoveryPair.next)}>返回刚才输入</button>}
      </details>}
      {videoSurface === 'ip' && unapplied && (unapplied.draftMode || unapplied.auxiliary || unapplied.feishu || unapplied.h3) ? <p className={recoveryStyles.recovery} role="status">本线路未应用{[unapplied.draftMode ? '样片' : '', unapplied.h3 ? 'H3选项' : '', unapplied.auxiliary ? 'LoRA' : '', unapplied.feishu ? '飞书发送' : ''].filter(Boolean).join('、')}，原线路输入已保留。</p> : null}
      <div
        ref={generationComposerRef}
        className={`generation-composer ${videoRedesign ? 'generation-composer--video' : ''}`}
        onChangeCapture={markReuseInputChanged}
        onPaste={event => {
          if (!videoRedesign || interactionLocked || isSubmitting || !(event.target instanceof HTMLElement)
            || !event.target.closest('.generation-composer--video')) return;
          const files = Array.from(event.clipboardData.files).filter(file => /^(image|video|audio)\//.test(file.type));
          if (!files.length) return;
          event.preventDefault();
          void runWorkspaceOperation(async () => { for (const file of files) await workspace.uploadAsset(file); })
            .catch(cause => setMentionNotice(cause instanceof Error ? cause.message : '素材未能加入，原输入已保留'));
        }}
        aria-busy={interactionLocked || Boolean(imageResultHandoff && !imageResultDraftReady) || workspace.loading || workspaceOperationCountRef.current > 0}
      >
        {imageResultHandoff && <p className="composer-prefill-notice" role="status">{imageResultHandoff.intent === 'video-reference' ? '图片已加入视频参考图，默认全能参考。' : '这次图片已放在首帧，生成时请选择首尾帧模式。'}模型、时长和画面设置沿用有效个人偏好。请填写动作并确认费用后生成。{imageResultDraftMessage && <span>{imageResultDraftMessage}</span>}</p>}
        {templateEnabled && (
        <section className="template-workbench" aria-label="模板驱动生成">
          <div className="template-workbench-header">
            <div>
              <span className="template-workbench-kicker">模板</span>
              <h2>{selectedTemplate?.name || '选择模板'}</h2>
              <p>{selectedTemplate?.description || '模板会自动带入角色、标志、风格、规则和提示词格式。'}</p>
            </div>
            <details className="template-switcher">
              <summary>
                <span>切换模板</span>
                <strong>{selectedTemplate?.name || (templateLoading ? '正在加载模板' : '暂无可用模板')}</strong>
              </summary>
              <div className="template-selector-list" role="listbox" aria-label="选择生成模板">
                {templates.map((template) => {
                  const active = selectedTemplate?.id === template.id;
                  const modules = templateModuleItems(template);
                  return (
                    <button
                      key={template.id}
                      type="button"
                      className={active ? 'is-active' : ''}
                      onClick={() => handleSelectTemplate(template.id)}
                      disabled={templateLoading}
                      aria-selected={active}
                      role="option"
                    >
                      <strong>{template.name}</strong>
                      <span>{template.version} · {modules.length || 0} 个模块</span>
                    </button>
                  );
                })}
                {!templateLoading && templates.length === 0 && <span className="template-selector-empty">暂无可用模板</span>}
              </div>
            </details>
          </div>

          {templateError && <div className="template-workbench-message is-error">{templateError}</div>}

          {selectedTemplate && (
            <div className="template-loaded-grid">
              <div className="template-loaded-block">
                <span>模块</span>
                <strong>
                  {selectedTemplateModules.length > 0
                    ? selectedTemplateModules.map((item) => `${item.label}：${item.value}`).join(' / ')
                    : '未绑定'}
                </strong>
                {selectedTemplateModules.length > 0 && (
                  <small>{requiredModuleCount} 个强制插入，{referenceModuleCount} 个仅参考</small>
                )}
              </div>
              <div className="template-loaded-block">
                <span>规则</span>
                <strong>{activeRules.length} 条</strong>
              </div>
              <div className="template-loaded-block">
                <span>分段</span>
                <strong>{selectedTemplate.temporal.enabled ? `${selectedTemplate.temporal.segment}s` : '关闭'}</strong>
              </div>
              <div className="template-loaded-block">
                <span>素材</span>
                <strong>{templateAssets.length} 个</strong>
              </div>
            </div>
          )}

          <div className="template-flow-steps" aria-label="模板生成步骤">
            <span className={demandText.trim() ? 'is-done' : 'is-active'}>1. 输入需求</span>
            <span className={agentPlans.length > 0 ? 'is-done' : demandText.trim() ? 'is-active' : ''}>2. 选择方案</span>
            <span className={prompt.trim() ? 'is-active' : ''}>3. 提交生成</span>
          </div>

          <div className="template-demand-row">
            <label className="template-demand-field">
              <span>你想生成什么视频？</span>
              <textarea
                value={demandText}
                onChange={(event) => setDemandText(event.currentTarget.value)}
                placeholder="例如：做一个科技品牌宣传视频，突出新品发布、稳定标志和快速产品动线。"
                rows={4}
              />
            </label>
            <div className="template-modifier-panel">
              <span>风格调节</span>
              <div className="template-modifier-list">
                {TEMPLATE_MODIFIERS.map((modifier) => (
                  <button
                    key={modifier}
                    type="button"
                    className={selectedModifiers.includes(modifier) ? 'is-active' : ''}
                    onClick={() => toggleModifier(modifier)}
                  >
                    {modifier}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="template-plan-generate"
                onClick={handleGeneratePlans}
                disabled={agentBusy || !selectedTemplate || !demandText.trim()}
              >
                {agentBusy ? '生成中...' : '生成 4 个方案'}
              </button>
            </div>
          </div>

          {agentError && <div className="template-workbench-message is-error">{agentError}</div>}

          {agentPlans.length > 0 && (
            <div className="template-plan-grid" aria-label="Agent 生成方案">
              {agentPlans.map((plan) => (
                <article
                  key={plan.key}
                  className={`template-plan-card ${selectedPlanKey === plan.key ? 'is-selected' : ''}`}
                >
                  <button type="button" className="template-plan-card-main" onClick={() => handleSelectPlan(plan)}>
                    <span className="template-plan-thumb" aria-hidden="true">
                      <span>{plan.key}</span>
                      <small>{selectedTemplate?.temporal.enabled ? `${selectedTemplate.temporal.segment}s` : `${duration}s`}</small>
                    </span>
                    <span className="template-plan-card-copy">
                      <span className="template-plan-key">{plan.key}</span>
                      <strong>{plan.title}</strong>
                      <small>{plan.angle}</small>
                      <em>{plan.fit}</em>
                    </span>
                  </button>
                  <div className="template-plan-card-actions">
                    <button type="button" onClick={() => handleSelectPlan(plan)}>查看方案</button>
                    <button type="button" className="is-primary" onClick={() => handleSelectPlan(plan)}>使用此方案</button>
                  </div>
                  <ul className="template-plan-structure">
                    {plan.structure.slice(0, 3).map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <p className="template-plan-risk">注意：{plan.risk}</p>
                </article>
              ))}
            </div>
          )}

          <div className="template-prompt-preview">
            <div>
              <span>提示词预览</span>
              <strong>
                {selectedPlanKey ? `方案 ${selectedPlanKey}` : agentRunId ? '已生成方案' : '等待方案'}
                {promptUserEdited ? ' · 已编辑' : ''}
              </strong>
            </div>
            {agentPromptSnapshot && prompt !== agentPromptSnapshot && (
              <button
                type="button"
                onClick={() => {
                  setPrompt(agentPromptSnapshot);
                  setPromptUserEdited(false);
                }}
              >
                恢复 Agent 版本
              </button>
            )}
          </div>

          {canManageTemplates && (
            <details className="template-admin-tools">
              <summary>
                <span>管理员工具</span>
                <strong>{muskStatusText}</strong>
              </summary>
              <div className="template-workbench-admin-actions">
                <button
                  type="button"
                  className="template-workbench-admin-chip"
                  onClick={() => setTemplateDrawerOpen(true)}
                  disabled={!selectedTemplate}
                >
                  编辑模板
                </button>
                <a className="template-workbench-admin-link" href={agentRunId ? `/admin/agent-runs/${agentRunId}` : '/admin/agent-runs'}>
                  查看链路
                </a>
              </div>
              <section className={`template-llm-builder ${muskReady ? '' : 'is-locked'}`} aria-label="LLM 模板配置与模块生成器">
                <div className="template-llm-builder-head">
                  <div>
                    <span className="template-llm-builder-kicker">
                      <Bot size={14} aria-hidden="true" />
                      Module Builder Agent
                    </span>
                    <h3>新增模块 / 规则</h3>
                    <p>管理员描述模块用途，Agent 生成结构化草稿；保存前必须人工确认。</p>
                  </div>
                  <div className="template-llm-builder-actions">
                    <a href="/admin/integrations">
                      <Settings2 size={14} aria-hidden="true" />
                      API 设置
                    </a>
                    <button
                      type="button"
                      onClick={() => setTemplateDrawerOpen(true)}
                      disabled={!selectedTemplate}
                    >
                      <FileJson size={14} aria-hidden="true" />
                      高级编辑
                    </button>
                  </div>
                </div>
                {!muskReady && (
                  <p className="template-llm-builder-note is-warning">
                    {muskStatusText} 请先到 API 设置完成配置。
                  </p>
                )}

                <div className="template-llm-builder-grid">
                  <div className="template-llm-builder-inputs">
                    <label className="template-llm-builder-field">
                      <span>模块类型</span>
                      <select
                        value={moduleBuilderType}
                        onChange={(event) => setModuleBuilderType(event.currentTarget.value as ModuleBuilderType)}
                        disabled={moduleBuilderDisabled}
                      >
                        {MODULE_BUILDER_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label} · {option.hint}</option>
                        ))}
                      </select>
                    </label>
                    <label className="template-llm-builder-field">
                      <span>描述要创建的模块或规则</span>
                      <textarea
                        value={moduleBuilderIntent}
                        onChange={(event) => setModuleBuilderIntent(event.currentTarget.value)}
                        placeholder="例如：我要新增一个兔子 IP 角色模块，它是白色兔子，性格活泼，要用于品牌宣传视频。"
                        rows={4}
                        disabled={moduleBuilderDisabled}
                      />
                    </label>
                    <details className="template-llm-builder-rules">
                      <summary>
                        LLM生成规则设定
                        <small>高级项，默认不用改。</small>
                      </summary>
                      <textarea
                        value={moduleBuilderRules}
                        onChange={(event) => setModuleBuilderRules(event.currentTarget.value)}
                        rows={7}
                        disabled={moduleBuilderDisabled}
                      />
                      <div className="template-llm-builder-rule-actions">
                        <button type="button" onClick={() => setModuleBuilderRules(DEFAULT_MODULE_BUILDER_RULES)} disabled={moduleBuilderDisabled}>
                          恢复默认规则
                        </button>
                        <button type="button" onClick={() => setModuleBuilderNotice('本次生成规则已保留在当前页面草稿中。')} disabled={moduleBuilderDisabled}>
                          保存当前生成规则
                        </button>
                      </div>
                    </details>
                    <div className="template-llm-builder-buttons">
                      <button
                        type="button"
                        className="is-primary"
                        onClick={handleGenerateModuleBuilderDraft}
                        disabled={moduleBuilderDisabled}
                      >
                        {moduleBuilderBusy ? 'LLM 生成中...' : moduleBuilderDraft ? '重新生成' : '生成模块草稿'}
                      </button>
                      <button type="button" onClick={handleCopyModuleBuilderDraft} disabled={!moduleBuilderDraft || moduleBuilderBusy}>
                        复制 JSON
                      </button>
                      {demandText.trim() && (
                        <button type="button" onClick={() => setModuleBuilderIntent(demandText.trim())} disabled={moduleBuilderDisabled}>
                          使用本次需求
                        </button>
                      )}
                      {moduleBuilderAgentRunId && (
                        <a href={`/admin/agent-runs/${moduleBuilderAgentRunId}`}>查看生成链路</a>
                      )}
                    </div>
                    {moduleBuilderNotice && <p className="template-llm-builder-note">{moduleBuilderNotice}</p>}
                  </div>

                  <div className="template-llm-builder-preview">
                    <div>
                      <span>生成结果预览</span>
                      <strong>{moduleBuilderDraft ? '结构化草稿' : '等待 LLM 生成'}</strong>
                    </div>
                    <pre>{moduleBuilderDraft || JSON.stringify({
                      moduleType: 'character',
                      moduleName: '兔子IP',
                      promptBlock: { description: '白色兔子IP角色，保持核心识别点。' },
                      rules: [
                        { ruleType: 'MUST', injectionMode: 'prompt_required', target: 'character', priority: 95 },
                        { ruleType: 'FORBID', injectionMode: 'validation_only', target: 'character', priority: 100 },
                      ],
                      status: 'draft_requires_admin_review',
                    }, null, 2)}</pre>
                  </div>
                </div>
              </section>
            </details>
          )}
        </section>
        )}

        {templateEnabled ? (
          <details className="template-advanced-panel">
            <summary>
              <span>参考素材和图集</span>
              <strong>{workspace.assets.length > 0 ? `${workspace.assets.length} 个参考素材` : '默认不使用参考素材'}</strong>
            </summary>
            <ImageSetToolbar
              collections={collections}
              onLoad={handleLoadCollection}
              onSave={handleSaveCollection}
              onNew={handleNewCollection}
              onOpenReferenceAlbums={() => setShowAlbumPicker(true)}
              referenceAlbums={referenceAlbums}
              currentReferenceAlbumId={currentReferenceAlbumId}
              currentReferenceAlbumName={currentReferenceAlbumName}
              onReferenceAlbumLoad={handleLoadReferenceAlbum}
              onReferenceAlbumSaveCurrent={handleSaveCurrentAsReferenceAlbum}
              onReferenceAlbumCreate={handleCreateReferenceAlbum}
              loading={workspace.loading}
            />
            <ReferenceStrip
              accessibleOrdering={videoRedesign}
              model={selectedModel}
              assets={workspace.assets}
              arrivedIds={referenceArrival.arrived}
              uploadStatuses={workspace.uploadStatuses}
              onUpload={(file, onProgress) => runWorkspaceOperation(() => workspace.uploadAsset(file, onProgress))}
              onRemove={handleRemove}
              onReorder={handleReorder}
              onReplace={handleReplace}
              onPreview={handlePreview}
              onOpenHistory={() => setShowUploadedImagePicker(true)}
              onReplaceFromLibrary={assetId => { if (workspace.assets.some(asset => asset.assetId === assetId)) setReplaceTargetId(assetId); }}
              generationMode={generationMode}
              loading={workspace.loading}
            />
          </details>
        ) : (
          <>
            <div className="character-assets-heading">
            <details className={videoRedesign ? 'video-composer-albums' : 'video-composer-albums-legacy'} open={videoRedesign ? undefined : true}>
            <summary>{videoRedesign ? <>图集与素材集<ChevronDown size={14} /></> : null}</summary>
            <ImageSetToolbar
              collections={collections}
              onLoad={handleLoadCollection}
              onSave={handleSaveCollection}
              onNew={handleNewCollection}
              onOpenReferenceAlbums={() => setShowAlbumPicker(true)}
              referenceAlbums={referenceAlbums}
              currentReferenceAlbumId={currentReferenceAlbumId}
              currentReferenceAlbumName={currentReferenceAlbumName}
              onReferenceAlbumLoad={handleLoadReferenceAlbum}
              onReferenceAlbumSaveCurrent={handleSaveCurrentAsReferenceAlbum}
              onReferenceAlbumCreate={handleCreateReferenceAlbum}
              loading={workspace.loading}
            />
            </details>
            {videoSurface && !studioHandoff && <CharacterAssetPanel ownerId={characterOwner} directory={characterDirectory}
              selectedIds={selectedCharacters.map(input => input.characterAssetId)} isIp={videoSurface === 'ip'}
              disabled={interactionLocked || isSubmitting || inputRecoveryBusy || Boolean(inputRecoveryPair)}
              capacity={Math.max(0, seedanceReferenceMediaCapabilities(selectedModel).imageLimit - orderedReferenceInputs.length)}
              switchChoices={(videoModelChoices || []).filter(choice => choice.surface === 'ip').map(choice => ({ ...choice, disabled: choice.disabled || Boolean(modeSwitchBlocker), disabledReason: choice.disabledReason || modeSwitchBlocker || undefined }))}
              thumbnails={workspace.assets.filter(asset => asset.type === 'image' && asset.referenceImageId).map(asset => ({ id: asset.referenceImageId!, name: asset.fileName,
                thumbnailUrl: referenceLabels.find(reference => reference.contentKey === `reference_image:${asset.referenceImageId}`)?.thumbnailUrl || null }))}
              onJoin={joinCharacter} />}
            </div>
            <ReferenceStrip
              accessibleOrdering={videoRedesign}
              addLabel={videoRedesign ? '素材' : undefined}
              model={selectedModel}
              assets={visualReferenceAssets}
              videoExtension={extensionReference && {
                assetId: extensionReference.assetId,
                enabled: extendVideo,
                disabled: interactionLocked || isSubmitting || workspace.loading,
                onChange: enabled => {
                  markReuseInputChanged();
                  setExtensionSource(enabled ? extensionReference.assetId : null);
                },
              }}
              characterPreviews={characterPreviews}
              onInsertReference={label => setInsertReferenceRequest({ id: Date.now(), label })}
              arrivedIds={referenceArrival.arrived}
              uploadStatuses={workspace.uploadStatuses}
              onUpload={(file, onProgress) => runWorkspaceOperation(() => workspace.uploadAsset(file, onProgress))}
              onRemove={handleRemove}
              onReorder={handleReorder}
              onReplace={handleReplace}
              onPreview={handlePreview}
              onOpenHistory={() => setShowUploadedImagePicker(true)}
              onReplaceFromLibrary={assetId => { if (workspace.assets.some(asset => asset.assetId === assetId)) setReplaceTargetId(assetId); }}
              generationMode={generationMode}
              loading={workspace.loading}
            />
            {extensionAvailable && referenceVideos.length > 1 && <p className="ref-extension-hint">如需续写，请只保留一段参考视频。</p>}
          </>
        )}

        {missingSiteReferences.length > 0 && !workspace.loading && <div className="character-assets-selection-warning" role="alert">部分原图片不在当前参考区，原编号已保留。
          <button type="button" disabled={interactionLocked || isSubmitting} onClick={() => void refreshWorkspaceForParent()}>重新读取素材</button>
          <button type="button" disabled={interactionLocked || isSubmitting} onClick={() => changeReferenceOrder(orderedReferenceInputs.filter(input => input.kind !== 'site_image' || !missingSiteReferences.some(missing => missing.referenceImageId === input.referenceImageId)))}>移除失效图片引用</button></div>}
        {referenceImageIssue && <div className="character-assets-selection-warning" role="alert">{referenceImageIssue}
          {!referenceImageIssue.startsWith('素材顺序已变化') && <button type="button" disabled={interactionLocked || isSubmitting} onClick={() => {
            markReuseInputChanged(); setReferenceImageInputs(undefined); setCharacterAssetReferences(undefined); setReferenceImageIssue(null);
          }}>清除失效引用</button>}</div>}
        {selectedCharacters.map(input => {
          const issue = characterIssueFor(input), asset = characterDirectory.assets.find(item => item.id === input.characterAssetId);
          if (!issue) return null;
          return <div key={input.characterAssetId} className="character-assets-selection-warning" role="status">{characterPreviews[referenceInputKey(input)].name}：{issue}
            {asset && asset.enabled && !asset.deletedAt && asset.revision !== input.revision && <button type="button" disabled={interactionLocked || isSubmitting} onClick={() => updateSelectedCharacter(input)}>更新为当前版本</button>}
            <button type="button" disabled={interactionLocked || isSubmitting} onClick={() => void handleRemove(referenceInputKey(input))}>从本次移除</button></div>;
        })}
        {referenceMediaPreflightBlocker && (
          <div className="reference-media-quality-warning">
            {referenceMediaPreflightBlocker}
          </div>
        )}

        {workspace.pendingWorkspaceAttach && (
          <div className="workspace-attach-retry">
            <span>
              素材已上传成功，但加入参考区失败。系统已保留素材 ID，可直接重试，不需要重新上传。
            </span>
            <button type="button" onClick={() => { void runWorkspaceOperation(() => workspace.retryPendingAttach(), false); }} disabled={workspace.loading || interactionLocked}>
              {workspace.loading ? '正在重试...' : `重试加入参考区（${workspace.pendingWorkspaceAttach.assetIds.length} 个）`}
            </button>
          </div>
        )}

        {templateEnabled ? (
          <details className="template-advanced-panel template-prompt-editor-panel">
            <summary>
              <span>查看 / 编辑最终提示词</span>
              <strong>{prompt.trim() ? (promptUserEdited ? '已手动编辑' : '已由方案生成') : '选择方案后自动生成'}</strong>
            </summary>
            <PromptEditor
              value={prompt}
              onChange={handlePromptChange}
              referenceLabels={referenceLabels}
              onPreviewReference={handleReferencePreview}
              mentionCandidates={mentionCandidates}
              onMentionSelect={handleMentionSelect}
            />
          </details>
        ) : (
          <PromptEditor
            compactVideo={videoRedesign}
            beforeExpand={videoOptimizationContext && workspace.workspace && <PromptOptimization
              key={JSON.stringify([workspace.workspace.owner_id, workspace.workspace.id, pricingProjectId, videoPromptGroups])}
              ownerId={workspace.workspace.owner_id}
              currentApplicationId={optimizationApplication?.id}
              context={{ ...videoOptimizationContext, prompt }}
              groupActions={videoPromptGroups.length ? {
                run: () => setGroupOptimization({ action: 'run', scope: groupOptimizationScope }),
                choose: openPersonal => setGroupOptimization({ action: 'choose', openPersonal, scope: groupOptimizationScope }),
              } : undefined}
              disabled={interactionLocked || isSubmitting}
              onApply={(text, application) => { handlePromptChange(text); setOptimizationApplication(application); }}
            />}
            insertReferenceRequest={insertReferenceRequest}
            validationMessage={ordinaryPromptMissing && promptAttempted ? '请填写本次要求或选择提示词组' : null}
            value={prompt}
            onChange={handlePromptChange}
            referenceLabels={referenceLabels}
            onPreviewReference={handleReferencePreview}
            mentionCandidates={mentionCandidates}
            onMentionSelect={handleMentionSelect}
          />
        )}

        {promptGroupsEnabled && <PromptGroupSelection refs={videoPromptGroups} disabled={interactionLocked || isSubmitting}
          optimizationContext={videoOptimizationContext}
          optimizationRequest={groupOptimization?.scope === groupOptimizationScope ? groupOptimization : undefined}
          onCloseOptimization={() => setGroupOptimization(null)}
          onChange={(refs, applicationId) => {
            markReuseInputChanged();
            setVideoPromptGroups(refs);
            if (applicationId && videoOptimizationContext) {
              setOptimizationApplication({ id: applicationId, projectId: videoOptimizationContext.projectId,
                workspaceId: videoOptimizationContext.workspaceId, groupKey: JSON.stringify(refs) });
            }
          }} onUploadFile={workspace.uploadAssetToHistory} />}

        {/* 状态行 */}
        {(!videoRedesign || Boolean(composerStatus.message) && !submitError && composerStatus.message !== referenceMediaPreflightBlocker && !workspace.pendingWorkspaceAttach && composerStatus.message !== creationRecoveryMessage) && <ComposerStatusLine
          message={composerStatus.message}
          tone={composerStatus.tone}
          usedRefs={usedRefs}
          hasPrompt={prompt.trim().length > 0}
          hasAssets={workspace.assets.length > 0}
          hasBlockingUpload={Object.values(workspace.uploadStatuses).some((s) => s === 'uploading' || s === 'failed')}
        />}

        {/* 错误 */}
        {submitError && (
          <div className="composer-error-wrap">
            <ErrorTranslator
              error={submitError}
              rawError={submitError}
              debugInfo={submitErrorDebug as Parameters<typeof ErrorTranslator>[0]['debugInfo']}
              onCopy={() => { navigator.clipboard.writeText(submitError); }}
            />
          </div>
        )}

        {need1080pApproval && (
          <label className="composer-resolution-approval">
            <input
              type="checkbox"
              checked={resolutionApprovalConfirmed}
              onChange={(event) => setResolutionApprovalConfirmed(event.currentTarget.checked)}
            />
            <span>
              我已确认审批中心存在有效 1080p 审批记录，允许直接生成
              <a href="/approvals" target="_blank" rel="noreferrer">查看审批</a>
            </span>
          </label>
        )}

        {/* 入队提示：短暂展示，不阻塞下一次生成 */}
        {result && videoRedesign && <div className="video-composer-accepted" role="status">
          <span>已提交</span><a href={taskDetailHref(result.id, resultReturnTo)}>查看任务</a>
          {result.reference_image_notice && <span>{result.reference_image_notice}</span>}
        </div>}
        {result && !videoRedesign && (
          <div className="composer-queue-notice">
            <div className="composer-queue-copy">
              <span className="composer-queue-kicker">已加入队列</span>
              <strong>任务已创建，可以继续创建下一段</strong>
              <small>
                {polledResult?.id === result.id && ['succeeded', 'failed', 'cancelled'].includes(polledResult.local_status)
                  ? `当前状态：${polledResult.local_status === 'succeeded' ? '已完成' : polledResult.local_status === 'failed' ? '失败' : '已取消'}`
                  : isPolling
                    ? '系统正在后台查询生成进度，最近任务会自动更新。'
                    : '任务已提交，最近任务会继续显示进度。'}
              </small>
              {result.reference_image_notice && (
                <small>{result.reference_image_notice}</small>
              )}
            </div>
            <div className="composer-queue-actions">
              <a href={taskDetailHref(result.id, resultReturnTo)} className="composer-result-link">查看详情</a>
              {studioReturnTo && <a href={studioReturnTo} className="composer-result-link">返回模板工作台</a>}
              <button type="button" className="composer-result-reset" onClick={onReset}>
                收起
              </button>
            </div>
          </div>
        )}

        {/* 参数栏 */}
        {onSettingsChange && !studioHandoff && !videoRedesign && (
          <button
            type="button"
            className="composer-result-reset"
            title="重置当前模型参数，保留提示词、素材和保存位置"
            aria-label="重置当前模型参数，保留提示词、素材和保存位置"
            disabled={!preferencesReady || isSubmitting}
            onClick={() => {
              settingsTouchedRef.current = true;
              setGenerationMode(DEFAULT_GENERATION_MODE);
              setRatio(DEFAULT_RATIO);
              setDuration(DEFAULT_DURATION);
              setResolution(DEFAULT_RESOLUTION);
              setSeed(-1);
              setGenerateAudio(true);
              setReturnLastFrame(false);
              setWatermark(false);
              setResolutionApprovalConfirmed(false);
              setDraftMode(false);
            }}
          ><RotateCcw size={16} aria-hidden="true" /></button>
        )}
        {!videoRedesign && !canPressSubmit && <p role="status" style={{ margin: '8px 0', color: isSubmitting || submitBlockerState?.tone === 'progress' ? '#a4f2df' : '#fbbf24', overflowWrap: 'anywhere' }}>{isSubmitting ? '正在提交，请等待结果，不要重复点击。' : submitBlocker || submitDisabledReason || (!videoPricing.quote ? videoPricing.error || '正在读取报价' : '请先确认1080p审批已通过。')}
          {videoPricing.error && <button type="button" className="btn-icon" title="重新报价" aria-label="重新报价" onClick={videoPricing.refresh}><RotateCcw size={16} aria-hidden="true" /></button>}
        </p>}
        {creationRecovery}
        <ComposerActionBar
          videoRedesign={videoRedesign}
          generationMode={generationMode}
          ratio={ratio}
          followsReferenceVideo={extendVideo}
          duration={duration}
          resolution={resolution}
          points={estimatedPoints}
          canSubmit={canPressSubmit || videoRedesign && ordinaryPromptMissing && canValidatePrompt}
          isSubmitting={isSubmitting}
          hasRecordedSubmission={hasRecordedSubmission}
          onSubmit={handleSubmit}
          submitAccessory={submitAccessory}
          settingsOpen={settingsOpen}
          onSettingsOpenChange={onSettingsOpenChange}
          settingsDisabled={interactionLocked || isSubmitting}
          parameterAccessory={videoSurface !== 'ip' && (selectedModel === SEEDANCE_2_5_MODEL_ID || videoRedesign && draftMode) && (
            <label className="composer-chip" title={!seedanceDraft.createEnabled ? seedanceDraft.message : undefined}>
              <input
                type="checkbox"
                checked={draftMode}
                disabled={!draftMode && !seedanceDraft.createEnabled}
                onChange={(event) => {
                  markStudioParameterCorrected('draft');
                  const checked = event.currentTarget.checked;
                  setDraftMode(checked);
                  if (checked) {
                    markStudioParameterCorrected('resolution');
                    setResolution(SEEDANCE_DRAFT_RESOLUTION);
                  }
                }}
              />
              <span>样片模式</span>
            </label>
          )}
          settingsContent={videoRedesign ? <fieldset className="video-composer-settings-fields" disabled={interactionLocked || isSubmitting}>
            <legend>生成设置</legend>
            <div className="video-composer-extra-fields">
              <label><input type="checkbox" checked={generateAudio} onChange={e => { markStudioParameterCorrected('generateAudio'); setGenerateAudio(e.target.checked); }} />生成声音</label>
              <label><input type="checkbox" checked={watermark} onChange={e => { markStudioParameterCorrected('watermark'); setWatermark(e.target.checked); }} />水印</label>
              <label><input type="checkbox" checked={returnLastFrame} onChange={e => { markStudioParameterCorrected('returnLastFrame'); setReturnLastFrame(e.target.checked); }} />返回尾帧</label>
              <label>随机种子<input type="number" min={-1} max={2147483647} value={seed} onChange={e => { markStudioParameterCorrected('seed'); setSeed(Number(e.target.value)); }} /></label>
            </div>
            {settingsContent}
            {onSettingsChange && !studioHandoff && <button type="button" className="composer-chip" disabled={!preferencesReady || isSubmitting}
              title="重置参数，保留提示词、素材、提示词组和项目" onClick={() => {
                markReuseInputChanged(); settingsTouchedRef.current = true;
                setGenerationMode(DEFAULT_GENERATION_MODE); setRatio(DEFAULT_RATIO); setDuration(DEFAULT_DURATION); setResolution(DEFAULT_RESOLUTION);
                setSeed(-1); setGenerateAudio(true); setReturnLastFrame(false); setWatermark(false); setResolutionApprovalConfirmed(false); setDraftMode(false);
              }}><RotateCcw size={15} />重置参数</button>}
          </fieldset> : undefined}
          pricingStatus={videoRedesign ? <span className="video-composer-price" role="status" title={videoPricing.error || undefined}>
            {videoPricing.loading ? '正在计算费用…' : videoPricing.quote ? `约 ${estimatedPoints} 点` : '费用暂不可用'}
            {!videoPricing.loading && !videoPricing.quote && <button type="button" className="btn-icon" title="重新报价" aria-label="重新报价" onClick={videoPricing.refresh}><RotateCcw size={15} /></button>}
          </span> : undefined}
          providerLabel={providerLabel}
          providerOptions={providerOptions}
          selectedProvider={selectedProvider}
          onProviderChange={(provider) => {
            markStudioParameterCorrected('provider');
            onProviderChange?.(provider);
          }}
          providerStatus={providerStatus}
          modelLabel={modelLabel}
          modelOptions={videoModelChoices ? videoModelChoices.map(option => ({ ...option,
            detail: `全能参考 ${seedanceReferenceMediaCapabilities(option.model).imageLimit} 张图 · ${option.detail}`,
            disabled: option.disabled || option.surface !== videoSurface && Boolean(modeSwitchBlocker),
            disabledReason: option.disabledReason || (option.surface !== videoSurface ? modeSwitchBlocker || undefined : undefined) }))
            : modelOptions}
          selectedModel={videoModelChoices ? `${videoSurface}:${selectedModel}` : selectedModel}
          parameterModel={selectedModel}
          durationModel={durationModel}
          onModelChange={(model) => {
            if (videoModelChoices) { selectVideoModel(model); return; }
            if (modelOptions.find(option => option.id === model)?.disabled) return;
            markStudioParameterCorrected('model');
            setSelectedModel(model);
            onModelChange?.(model);
          }}
          auxiliaryLabel={auxiliaryLabel}
          auxiliaryOptions={auxiliaryOptions}
          selectedAuxiliary={selectedAuxiliary}
          onAuxiliaryChange={(value) => {
            markStudioParameterCorrected('h3LoraId');
            onAuxiliaryChange?.(value);
          }}
          onModeChange={(value) => {
            markStudioParameterCorrected('generationMode');
            setGenerationMode(value);
          }}
          onRatioChange={(value) => {
            markStudioParameterCorrected('ratio');
            setRatio(value);
          }}
          onDurationChange={(value) => {
            markStudioParameterCorrected('duration');
            setDuration(value);
          }}
          onResolutionChange={(value) => {
            markStudioParameterCorrected('resolution');
            setResolution(value);
          }}
          compactControls={templateEnabled}
        />
      </div>

      {previewMedia && <MediaPreview
        src={previewMedia.src}
        type={previewMedia.type}
        title={previewMedia.title}
        poster={previewMedia.poster}
        contentKey={previewMedia.contentKey}
        previewKey={previewMedia.contentKey}
        onClose={() => setPreviewMedia(null)}
      />}

      {replaceTargetId && !interactionLocked && <UploadedImagePicker open target="workspace" title="替换这一项素材" confirmLabel="用它替换"
        purpose={`video-${generationMode}-replace`} contextKey={`${creationContextKey || 'video'}:replace`} maxSelection={1}
        acceptedTypes={[workspace.assets.find(asset => asset.assetId === replaceTargetId)?.type || 'image']}
        currentCount={0} currentAssetIds={workspace.assets.map(asset => asset.assetId)} currentReferenceImageIds={currentReferenceImageIds}
        onClose={() => setReplaceTargetId(null)}
        onUploadFile={(file, onProgress) => runWorkspaceOperation(() => workspace.uploadAssetToHistory(file, onProgress))}
        onConfirm={async () => ({ success: false, message: '请选择一项素材' })}
        onConfirmSelection={async (items: PickerItem[]) => {
          const nextId = items[0]?.assetId;
          if (items.length !== 1 || !nextId) return { success: false, message: '请选择一项素材' };
          await runWorkspaceOperation(async () => {
            await workspace.replaceAssetWithLibrary(replaceTargetId, nextId);
            if (referenceImageInputs !== undefined) retainReplacementPosition(replaceTargetId, await workspace.refresh(), nextId);
            await refreshReferenceAlbums();
          });
          referenceArrival.mark([items[0].referenceImageId || nextId]);
          setReplaceTargetId(null);
          return { success: true };
        }} />}
      <UploadedImagePicker
        contextKey={creationContextKey || `video:${pricingProjectId || 'draft'}:${selectedVideoCardId || 'new'}`}
        open={(showUploadedImagePicker || showAlbumPicker) && !interactionLocked}
        target="workspace"
        title={generationMode === 'first_last_frame' ? '添加首尾帧素材' : '添加视频参考素材'}
        confirmLabel="添加到视频参考区"
        purpose={`video-${generationMode}`}
        acceptedTypes={generationMode === 'all_in_one_reference' ? ['image', 'video', 'audio'] : ['image']}
        typeLimits={{
          image: Math.max(0, (generationMode === 'first_last_frame' ? 2 : seedanceReferenceMediaCapabilities(selectedModel).imageLimit) - Math.max(workspace.assets.filter(a => a.type === 'image').length, orderedReferenceInputs.length)),
          video: Math.max(0, seedanceReferenceMediaCapabilities(selectedModel).videoLimit - workspace.assets.filter(a => a.type === 'video').length),
          audio: Math.max(0, seedanceReferenceMediaCapabilities(selectedModel).audioLimit - workspace.assets.filter(a => a.type === 'audio').length),
        }}
        currentCount={workspace.assets.length}
        currentAssetIds={workspace.assets.map((asset) => asset.assetId)}
        currentReferenceImageIds={currentReferenceImageIds}
        avatarTarget={workspace.workspace ? {
          kind: 'workspace',
          id: workspace.workspace.id,
          currentAssetIds: workspace.assets.map(asset => asset.assetId),
          capacity: Math.max(0, (generationMode === 'first_last_frame' ? 2 : seedanceReferenceMediaCapabilities(selectedModel).imageLimit)
            - Math.max(imageReferenceAssets.length, orderedReferenceInputs.length)),
          imageLimit: generationMode === 'first_last_frame' ? 2 : seedanceReferenceMediaCapabilities(selectedModel).imageLimit,
          videoModel: selectedModel,
          sourceSignature: JSON.stringify([workspace.workspace.id, generationMode, selectedModel, prompt,
            workspace.assets.map(asset => [asset.assetId, asset.role, asset.referenceImageId])]),
          role: generationMode === 'first_last_frame'
            ? (workspace.assets.some(asset => asset.role === 'first_frame') ? 'last_frame' : 'first_frame')
            : 'reference_image',
        } : undefined}
        onAvatarApplied={async () => {
          const result = await refreshWorkspaceForParent();
          if (!result.applied) throw new Error(result.error || '参考区已变化，图片已保留，请在当前参考区重新读取。');
        }}
        onClose={() => { handleMentionPickerClose('history'); handleMentionPickerClose('album'); }}
        onUploadFile={(file, onProgress) => runWorkspaceOperation(() => workspace.uploadAssetToHistory(file, onProgress))}
        onConfirm={handleAddUploadedAssets}
        onConfirmSelection={async (items: PickerItem[]) => {
          const newItems = items.filter(item => !workspace.assets.some(a => a.assetId === item.assetId || a.referenceImageId && a.referenceImageId === item.referenceImageId));
          const labelList = newItems.filter(item => item.type === 'image').map((_, index) => `图片${Math.max(imageReferenceAssets.length, orderedReferenceInputs.length) + index + 1}`);
          const next = appendReferenceMarkers(prompt, labelList);
          if (next.length > MAX_GENERATION_PROMPT_CHARS) throw new Error(`${GENERATION_PROMPT_LIMIT_MESSAGE}，无法自动插入 @图片 标记`);
          await runWorkspaceOperation(() => workspace.addLibrarySelection(newItems.map(item => item.referenceImageId ? { referenceImageId: item.referenceImageId } : { assetId: item.assetId })));
          referenceArrival.mark(newItems.map(item => item.referenceImageId || item.assetId).filter((id): id is string => Boolean(id)));
          if (pendingMentionRequestRef.current) resolvePendingMentionRequest(formatReferenceTokens(labelList) || null);
          else setPrompt(current => appendReferenceMarkers(current, labelList));
        }}
      />

      {templateEnabled && (
        <TemplateEditorDrawer
          open={templateDrawerOpen}
          template={selectedTemplate}
          saving={templateSaveBusy}
          error={templateSaveError}
          onClose={() => setTemplateDrawerOpen(false)}
          onSave={handleSaveTemplate}
        />
      )}
    </>
  );
}
