'use client';
import { hasVerifiedLocalVideoDelivery, videoDetailDeliveryPending, type PrivateApiVideoDelivery } from '@/lib/video/delivery-status';
import { isVideoSubmissionUnconfirmed, pendingVideoNewTaskHref, videoPendingStatusLabel } from '@/components/generate/video-submission-state';
import SafeRetryStatus from '@/components/generation-retry/SafeRetryStatus';
import { ProjectSelector } from '@/components/ProjectSelector';
import DraftUpgradeAction from '@/components/creation/DraftUpgradeAction';
import VideoCreationHistory from '@/components/creation/VideoCreationHistory';
import { VideoFeishuStatus } from '@/components/generate/VideoFeishuStatus';
import { PromptGroupHistory } from '@/components/generate/PromptGroupPicker';
import { TaskOptimizationFeedback } from '@/components/generate/TaskPromptGroupOrigin';
import type { ReferenceImageInput } from '@/lib/character-assets/types';
import type { VideoPromptGroupRef } from '@/lib/video/prompt-groups';

import { MultiviewEntry } from '@/components/MultiviewEntry';
import ContentReactions from '@/components/content-reactions/ContentReactions';
import { CopyTextButton, InlineActionFeedback, useInlineActionFeedback } from '@/components/InlineActionFeedback';
import { ExperienceActions, OperationReceipt } from '@/components/experience/ExperienceParts';
import MediaPreview from '@/components/MediaPreview';
import { VideoLoopButton } from '@/components/VideoLoopButton';
import { useMediaPreviewState, useVideoLoopState } from '@/lib/hooks/use-media-preview-state';
import loopStyles from './video-loop.module.css';
import resultStyles from './TaskResult.module.css';
import { useAppSession } from '@/lib/context/AppSessionContext';
import { useWorkspaceScroll } from '@/lib/hooks/use-workspace-scroll';
import { LoadingSkeleton } from '@/components/LoadingState';
import { RelativeTime } from '@/components/RelativeTime';

import { useEffect, useRef, useState, useCallback, type MouseEvent } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  PlayCircle,
  RefreshCcw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { TaskGenerationMode } from '@/types';
import { TASK_GENERATION_MODE_LABELS } from '@/types';
import { SEEDANCE_EXTENSION_RATIO } from '@/lib/provider/seedance-video-extension';
import { ThumbnailCard } from '@/components/ThumbnailCard';
import UserIdentityBadge from '@/components/UserIdentityBadge';
import EnhanceVideoAction from '@/components/EnhanceVideoAction';
import { AdminVideoSubmissionResolution } from '@/components/AdminVideoSubmissionResolution';
import {
  formatAmountMicrosWithFixedCny,
  formatAmountMinorWithFixedCny,
  formatCurrencyAmountWithFixedCny,
} from '@/lib/costs/currency';
import { sanitizeReturnTo, taskDetailHref, taskReturnLabel } from '@/lib/navigation/return-to';
import { authorizeTaskReuseHref, enhanceWorkspaceHref, taskReuseHref } from '@/lib/navigation/task-reuse';
import { showVideoCardManagementUi } from '@/lib/navigation';
import type { DisplayUser } from '@/lib/users/display';
import { isExternalUser } from '@/lib/access/external-role';
import { useVideoPricing } from '@/lib/pricing/use-video-pricing';

interface VideoTask {
  reference_image_inputs?: ReferenceImageInput[];
  character_asset_references?: Array<{ characterAssetId: string; revision: number; name: string; assetId: string; uri: string; position: number }>;
  video_prompt_groups?: VideoPromptGroupRef[];
  id: string;
  provider: string;
  model: string;
  generation_mode: TaskGenerationMode;
  prompt: string;
  source_type: string;
  source_label: string | null;
  source_request_id: string | null;
  ratio: string | null;
  duration: number | null;
  resolution: string | null;
  seed: number | null;
  generate_audio: boolean | null;
  return_last_frame: boolean | null;
  watermark: boolean | null;
  reference_image_urls: string | null;
  reference_video_urls: string | null;
  reference_audio_urls: string | null;
  first_frame_url: string | null;
  last_frame_url: string | null;
  frame_image_urls: string | null;
  callback_url: string | null;
  execution_expires_after: number | null;
  local_status: string;
  provider_task_id: string | null;
  is_draft?: boolean;
  provider_draft_task_id?: string | null;
  draft_upgrade_mode?: string | null;
  source_draft_task_id?: string | null;
  draft_contract_version?: string | null;
  provider_status: string | null;
  result_video_url: string | null;
  protected_module?: boolean;
  playable_available?: boolean;
  play_url?: string | null;
  download_url?: string | null;
  result_last_frame_url: string | null;
  local_video_path: string | null;
  public_video_url: string | null;
  public_video_storage_provider: string | null;
  public_video_storage_key?: string | null;
  public_video_file_size?: number | null;
  public_video_cached_at?: string | null;
  raw_create_response: string | null;
  raw_status_response: string | null;
  error_code: string | null;
  error_message: string | null;
  project_id: string | null;
  project?: { id: string; name: string; type: string; status?: string | null } | null;
  video_card_id: string | null;
  video_branch_id?: string | null;
  video_card?: { id: string; title: string; objective: string | null; status: string; project_id: string } | null;
  template_id?: string | null;
  generation_template?: { id: string; name: string; template_key: string; version: string; status: string } | null;
  agent_run_id?: string | null;
  selected_agent_plan_key?: string | null;
  prompt_user_edited?: boolean | null;
  owner?: DisplayUser | null;
  user?: DisplayUser | null;
  submitted_user?: DisplayUser | null;
  estimated_cost: number | null;
  actual_cost: number | null;
  frozen_cost: number | null;
  refund_amount: number | null;
  provider_cost_status: string;
  provider_official_amount_minor: number | null;
  provider_final_amount_minor: number | null;
  provider_official_amount_micros?: number | null;
  provider_final_amount_micros?: number | null;
  provider_cost_currency: string | null;
  provider_cost_confirmed_at: string | null;
  provider_billing_status?: string | null;
  provider_billing_time?: string | number | null;
  provider_usage_snapshot?: string | null;
  provider_client_request_id?: string | null;
  cost_allocation_status: string;
  retention_status: string;
  user_deleted_at: string | null;
  user_deleted_by: string | null;
  admin_hidden_at: string | null;
  admin_hidden_by: string | null;
  restored_at: string | null;
  restored_by: string | null;
  delete_reason: string | null;
  cost_ledgers?: OfficialChargeLedger[];
  costLedgers?: OfficialChargeLedger[];
  params_json: string | null;
  reference_images_json: string | null;
  provider_payload_json: string | null;
  created_at: string;
  updated_at: string;
  delivery_status?: string | null;
  private_api_delivery?: PrivateApiVideoDelivery;
  completed_at: string | null;
}

interface ProjectOption {
  id: string;
  name: string;
  type: string;
  status: string;
  my_role?: string | null;
  can_manage_project?: boolean;
}

interface VideoCardOption {
  id: string;
  project_id: string;
  title: string;
  status: string;
}

interface OfficialChargeLedger {
  id: string;
  event_type?: string | null;
  amount_minor?: number | null;
  amount_micros?: number | null;
  currency?: string | null;
  provider_task_id?: string | null;
  billing_status?: string | null;
  billing_time?: string | number | null;
  usage_total_tokens?: number | null;
  usage_quantity?: number | null;
  usage_unit?: string | null;
  official_charge_id?: string | null;
  confidence?: string | null;
  cost_source?: string | null;
  occurred_at?: string | null;
  created_at?: string | null;
}

interface ProviderBillingMeta {
  actualCost: number | null;
  currency: string | null;
  billingStatus: string | null;
  billingTime: string | number | null;
  usageTotalTokens: number | null;
  completionTokens: number | null;
  providerTaskId: string | null;
  clientRequestId: string | null;
}

type CompareSide = 'source' | 'enhanced';

// Seedance 参考图资产元数据（与 generate/page.tsx 的 SelectedReferenceAsset 对应）
interface ReferenceAssetMeta {
  localAssetId: string;
  provider: string;
  providerAssetId: string;
  name: string;
  originalUrl: string;
  providerPreviewUrl?: string | null;
  providerStatus?: string | null;
  order: number;
}

// ============================================================================
// ReferenceImageDebug — 参考图调试信息区块
// ============================================================================

interface RefImageDebugEntry {
  index: number;
  label: string;
  originalUrl: string;
  resolvedUrl: string | null;
  fileSize: number;
  mimeType: string;
  status: 'resolved' | 'skipped' | 'failed';
}

interface ProviderPayloadDebug {
  model?: string;
  generation_mode?: string;
  resolved_mode?: string;
  prompt?: string;
  content_item_count?: number;
  reference_images_count?: number;
  first_frame_base64_status?: string;
  last_frame_base64_status?: string;
  ratio?: string;
  duration?: number;
  resolution?: string;
  content?: Array<Record<string, unknown>>;
}

interface ReferenceImageDebugProps {
  task: VideoTask;
  refImagesDebug: RefImageDebugEntry[];
  providerPayload: ProviderPayloadDebug;
}

function referenceDebugStatusClass(status: RefImageDebugEntry['status']) {
  if (status === 'resolved') return 'bg-green-200 text-green-800';
  return 'bg-gray-200 text-zinc-900';
}

function ReferenceImageDebug({ task, refImagesDebug, providerPayload }: ReferenceImageDebugProps) {
  const [showDebug, setShowDebug] = useState(false);

  const hasRefImages = refImagesDebug.length > 0;
  const hasPayload = Object.keys(providerPayload).length > 0;

  if (!hasRefImages && !hasPayload) {
    return null;
  }

  const referenceImages = parseJsonArray(task.reference_image_urls).filter(url => !url.startsWith('asset://'));

  return (
    <div className="task-debug-block">
      <div className="flex items-center justify-between mb-4">
        <h2 className="section-title mb-0">
          参考图调试信息
          {refImagesDebug.length > 0 && (
            <span className={`ml-2 text-xs px-2 py-0.5 rounded ${
              refImagesDebug.some(i => i.status === 'resolved')
                ? 'bg-green-100 text-green-700'
                : 'bg-yellow-100 text-yellow-700'
            }`}>
              {refImagesDebug.filter(i => i.status === 'resolved').length}/{refImagesDebug.length} 已解析
            </span>
          )}
        </h2>
        <button
          className="text-sm text-blue-500"
          onClick={() => setShowDebug(!showDebug)}
        >
          {showDebug ? '收起' : '展开'}
        </button>
      </div>

      {showDebug && (
        <div className="space-y-4">

          {/* 1. 前端输入 — Workspace 中的参考图 */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
              <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs">1</span>
              前端输入 — Workspace 参考图 ({referenceImages.length} 张)
            </h3>
            <div className="flex flex-wrap gap-2">
              {referenceImages.map((url, i) => (
                <div key={i} className="flex-shrink-0">
                  <ThumbnailCard
                    thumbnailUrl={url}
                    originalUrl={url}
                    fileName={`图${i + 1}`}
                    type="image"
                    index={i}
                    isDragging={false}
                    isDragOver={false}
                  />
                </div>
              ))}
              {referenceImages.length === 0 && (
                <span className="text-xs text-gray-400 py-2">无</span>
              )}
            </div>
          </div>

          {/* 2. 后端接收 — base64 解析状态 */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
              <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs">2</span>
              后端接收 — 图片解析状态
            </h3>
            <div className="space-y-1">
              {refImagesDebug.map((img) => (
                <div key={img.index} className={`text-xs p-2 rounded ${
                  img.status === 'resolved' ? 'bg-green-50' : 'bg-gray-50'
                }`}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{img.label}</span>
                    <span className={`px-1.5 py-0.5 rounded text-xs ${referenceDebugStatusClass(img.status)}`}>
                      {img.status === 'resolved' ? '✓ base64 已解析' :
                       img.status === 'failed' ? '✗ 解析失败' : '跳过'}
                    </span>
                    <span className="text-gray-500">{img.mimeType}</span>
                    {img.fileSize > 0 && (
                      <span className="text-gray-500">{(img.fileSize / 1024).toFixed(1)} KB</span>
                    )}
                  </div>
                  <div className="text-gray-400 mt-0.5 truncate" title={img.originalUrl}>
                    原始路径: {img.originalUrl}
                  </div>
                  {img.resolvedUrl && img.resolvedUrl !== img.originalUrl && (
                    <div className="text-green-600 mt-0.5 truncate" title={img.resolvedUrl}>
                      已解析: {img.resolvedUrl}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 3. Provider 请求 — resolved mode + content array */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
              <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs">3</span>
              Provider 请求 — 最终 Payload
            </h3>

            <div className="bg-gray-50 p-3 rounded text-xs space-y-1 mb-2">
              <div><span className="text-gray-500">resolved_mode:</span> <span className="font-medium">{providerPayload.resolved_mode || task.generation_mode}</span></div>
              <div><span className="text-gray-500">content items:</span> <span className="font-medium">{providerPayload.content_item_count ?? 0}</span></div>
              <div><span className="text-gray-500">reference_images_count:</span> <span className="font-medium">{providerPayload.reference_images_count ?? 0}</span></div>
              <div><span className="text-gray-500">first_frame:</span> <span className="font-medium">{providerPayload.first_frame_base64_status ?? 'none'}</span></div>
            </div>

            {/* 渲染后的 Prompt */}
            {providerPayload.prompt && (
              <div className="mb-2">
                <div className="text-xs text-gray-500 mb-1">Prompt (渲染后):</div>
                <div className="bg-gray-50 p-3 rounded text-xs text-gray-700 whitespace-pre-wrap break-all">
                  {providerPayload.prompt}
                </div>
              </div>
            )}

            {/* Content Array 详情 */}
            {providerPayload.content && providerPayload.content.length > 0 && (
              <div>
                <div className="text-xs text-gray-500 mb-1">Content Array ({providerPayload.content.length} 项):</div>
                <div className="space-y-1">
                  {providerPayload.content.map((item, i) => {
                    const itemWithUnknown = item as Record<string, unknown>;
                    return (
                      <div key={i} className="bg-gray-50 p-2 rounded text-xs">
                        <span className="font-medium text-gray-700">[{i + 1}]</span>{' '}
                        <span className="text-blue-600">{String(itemWithUnknown.type || '')}</span>
                        {itemWithUnknown.role ? <span className="ml-1 text-gray-500">({String(itemWithUnknown.role)})</span> : null}
                        {itemWithUnknown.text ? <span className="ml-1 text-gray-600 truncate max-w-xs">&quot;{String(itemWithUnknown.text).slice(0, 60)}...&quot;</span> : null}
                        {itemWithUnknown.image_url ? <span className="ml-1 text-green-600 break-all">{String((itemWithUnknown.image_url as Record<string, unknown>).url || '').slice(0, 80)}</span> : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4. Provider 返回 */}
          <div>
            <h3 className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
              <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-xs">4</span>
              Provider 返回
            </h3>
            {task.raw_create_response ? (
              <details className="text-xs">
                <summary className="cursor-pointer text-blue-500 mb-1">raw_create_response</summary>
                <pre className="bg-gray-900 text-green-400 p-2 rounded overflow-auto max-h-48 whitespace-pre-wrap break-all">
                  {JSON.stringify(JSON.parse(task.raw_create_response || '{}'), null, 2)}
                </pre>
              </details>
            ) : (
              <span className="text-xs text-gray-400">暂无</span>
            )}
          </div>

        </div>
      )}
    </div>
  );
}

function getStatusClass(status: string) {
  const statusMap: Record<string, string> = {
    draft: 'status-draft',
    submitted: 'status-submitted',
    running: 'status-running',
    succeeded: 'status-succeeded',
    failed: 'status-failed',
    cancelled: 'status-cancelled',
  };
  return statusMap[status] || 'status-draft';
}

function getStatusText(status: string) {
  const textMap: Record<string, string> = {
    draft: '草稿',
    submitted: '已提交',
    running: '生成中',
    succeeded: '已完成',
    failed: '失败',
    cancelled: '已取消',
  };
  return videoPendingStatusLabel(status) || textMap[status] || status;
}

function getRetentionClass(status: string) {
  if (status === 'user_deleted') return 'status-failed';
  if (status === 'admin_hidden') return 'status-cancelled';
  if (status === 'retained') return 'status-running';
  return 'status-succeeded';
}

function getRetentionText(status: string) {
  if (status === 'user_deleted') return '用户已移除';
  if (status === 'admin_hidden') return '管理员隐藏';
  if (status === 'retained') return '留存';
  return '可见';
}

function videoCardStatusLabel(status: string) {
  if (status === 'draft') return '草稿';
  if (status === 'active') return '生成中';
  if (status === 'reviewing') return '评审中';
  if (status === 'finalized') return '已定稿';
  if (status === 'sealed') return '已封板';
  if (status === 'archived') return '已归档';
  return status || '-';
}

function costStatusLabel(status: string) {
  if (status === 'estimated_by_rule') return '规则预估';
  if (status === 'provisional_settled') return '临时结算';
  if (status === 'official_confirmed') return '官方确认';
  if (status === 'reconciled') return '已对账';
  if (status === 'failed_no_charge') return '失败未收费';
  if (status === 'unknown') return '待确认';
  if (status === 'disputed') return '异常';
  return '未记录';
}

function taskSourceLabel(task: Pick<VideoTask, 'source_type' | 'source_label'>) {
  if (task.source_type === 'codex_api') return task.source_label || 'Codex API';
  if (task.source_type === 'web') return task.source_label || 'Web UI';
  return task.source_label || task.source_type || '未知来源';
}

function formatAmountMinor(amount: number | null | undefined, currency?: string | null): string {
  return formatAmountMinorWithFixedCny(amount, currency);
}

function formatProviderAmount(amount: number | null | undefined, currency?: string | null): string {
  if (amount === null || amount === undefined) return '待官方确认';
  return formatCurrencyAmountWithFixedCny(amount, currency);
}

function formatCreditPoints(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '待结算';
  const rounded = Number.isInteger(amount) ? amount.toFixed(0) : amount.toFixed(2);
  return `${rounded} 点`;
}

function formatLedgerAmount(ledger: OfficialChargeLedger): string {
  if (ledger.amount_micros !== null && ledger.amount_micros !== undefined) {
    return formatAmountMicrosWithFixedCny(ledger.amount_micros, ledger.currency);
  }
  return formatAmountMinor(ledger.amount_minor, ledger.currency);
}

function formatJson(str: string | null): string {
  if (!str) return '{}';
  try {
    return JSON.stringify(JSON.parse(str), null, 2);
  } catch {
    return str;
  }
}

function parseJsonArray(str: string | null): string[] {
  if (!str) return [];
  try {
    return JSON.parse(str);
  } catch {
    return [];
  }
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('zh-CN');
}

function formatRelativeTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '-';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '-';
  const diffSeconds = Math.max(0, Math.floor((now - time) / 1000));

  if (diffSeconds < 60) return '刚刚';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} 分钟前`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} 天前`;

  return new Date(value).toLocaleDateString('zh-CN');
}

function formatTaskTime(value: string | null | undefined) {
  return {
    relative: formatRelativeTime(value),
    absolute: formatDateTime(value),
  };
}

function formatBillingTime(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'number') {
    const millis = value > 10_000_000_000 ? value : value * 1000;
    return new Date(millis).toLocaleString('zh-CN');
  }
  const numeric = Number(value);
  if (Number.isFinite(numeric) && /^\d+(\.\d+)?$/.test(value)) {
    return formatBillingTime(numeric);
  }
  return formatDateTime(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function parseJsonObject(value: string | null | undefined): Record<string, unknown> | null {
  if (!value) return null;
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return null;
  }
}

function pickStringValue(record: Record<string, unknown> | null, keys: string[]): string | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function pickNumberValue(record: Record<string, unknown> | null, keys: string[]): number | null {
  if (!record) return null;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function usageTotalTokensFrom(value: unknown): { total: number | null; completion: number | null } {
  const usage = typeof value === 'string' ? parseJsonObject(value) : asRecord(value);
  return {
    total: pickNumberValue(usage, ['total_tokens', 'totalTokens']),
    completion: pickNumberValue(usage, ['completion_tokens', 'completionTokens']),
  };
}

function extractProviderBilling(task: VideoTask): ProviderBillingMeta {
  const raw = parseJsonObject(task.raw_status_response);
  const rawCandidates = [
    raw,
    asRecord(raw?.data),
    asRecord(raw?.result),
    asRecord(raw?.response),
  ].filter(Boolean) as Record<string, unknown>[];
  const firstWithValue = (keys: string[]) => {
    for (const candidate of rawCandidates) {
      const value = pickStringValue(candidate, keys);
      if (value) return value;
    }
    return null;
  };
  const firstNumberWithValue = (keys: string[]) => {
    for (const candidate of rawCandidates) {
      const value = pickNumberValue(candidate, keys);
      if (value !== null) return value;
    }
    return null;
  };
  const usageSnapshot = parseJsonObject(task.provider_usage_snapshot);
  const usageFromRaw = rawCandidates.map((candidate) => candidate.usage).find((value) => value !== undefined);
  const usage = usageTotalTokensFrom(usageSnapshot || usageFromRaw);

  return {
    actualCost: firstNumberWithValue(['actual_cost', 'actualCost']),
    currency: task.provider_cost_currency || firstWithValue(['currency_or_credit_type', 'currencyOrCreditType', 'currency']),
    billingStatus: task.provider_billing_status || firstWithValue(['billing_status', 'billingStatus']),
    billingTime: task.provider_billing_time || firstNumberWithValue(['billing_time', 'billingTime']) || firstWithValue(['billing_time', 'billingTime']),
    usageTotalTokens: usage.total,
    completionTokens: usage.completion,
    providerTaskId: task.provider_task_id || firstWithValue(['provider_task_id', 'providerTaskId', 'task_id', 'id']),
    clientRequestId: task.provider_client_request_id || firstWithValue(['clientRequestId', 'client_request_id', 'client_requestId']),
  };
}

type H3RuntimeMeta = {
  progressText: string | null;
  estimatedRuntimeText: string | null;
  recommendedTimeoutText: string | null;
  riskText: string | null;
  errorCode: string | null;
};

function formatRuntimeSeconds(value: number | null) {
  if (value === null) return null;
  if (value < 60) return `${Math.round(value)} 秒`;
  return `约 ${Math.round(value / 60)} 分钟`;
}

function h3RiskLabel(flag: string) {
  if (flag === 'long_720p_oom_risk') return '15 秒 720P 显存风险高，建议改用 LightX2V、降低分辨率或缩短秒数';
  if (flag === 'high_vram_margin') return '显存余量偏低';
  if (flag === 'above_benchmark_frame_count') return '帧数超过当前 benchmark 范围';
  return flag;
}

function extractH3RuntimeMeta(task: VideoTask): H3RuntimeMeta | null {
  if (task.provider !== 'h3') return null;
  const raw = parseJsonObject(task.raw_status_response);
  const rawCandidates = [
    raw,
    asRecord(raw?.data),
    asRecord(raw?.result),
    asRecord(raw?.response),
  ].filter(Boolean) as Record<string, unknown>[];
  const firstNumberWithValue = (keys: string[]) => {
    for (const candidate of rawCandidates) {
      const value = pickNumberValue(candidate, keys);
      if (value !== null) return value;
    }
    return null;
  };
  const firstStringWithValue = (keys: string[]) => {
    for (const candidate of rawCandidates) {
      const value = pickStringValue(candidate, keys);
      if (value) return value;
    }
    return null;
  };
  const progressDetail = rawCandidates
    .map((candidate) => asRecord(candidate.progress_detail))
    .find(Boolean) || null;
  const progressRatio = firstNumberWithValue(['progress', 'percent']);
  const progressText = progressDetail
    ? [
        pickStringValue(progressDetail, ['stage', 'phase', 'label']),
        formatRuntimeSeconds(pickNumberValue(progressDetail, ['elapsed_sec', 'elapsed_seconds'])),
      ].filter(Boolean).join(' · ') || null
    : progressRatio !== null ? `${Math.round(progressRatio * 100)}%` : null;
  const riskFlags = rawCandidates
    .flatMap((candidate) => Array.isArray(candidate.risk_flags) ? candidate.risk_flags : [])
    .filter((item): item is string => typeof item === 'string');

  return {
    progressText,
    estimatedRuntimeText: formatRuntimeSeconds(firstNumberWithValue(['estimated_runtime_sec'])),
    recommendedTimeoutText: formatRuntimeSeconds(firstNumberWithValue(['recommended_timeout_sec'])),
    riskText: riskFlags.length > 0 ? riskFlags.map(h3RiskLabel).join('；') : null,
    errorCode: firstStringWithValue(['error_code', 'code']),
  };
}

function normalizeOfficialChargeLedger(value: unknown): OfficialChargeLedger | null {
  const record = asRecord(value);
  if (!record) return null;
  const eventType = pickStringValue(record, ['event_type', 'eventType']);
  if (eventType && eventType !== 'official_charge') return null;
  const id = pickStringValue(record, ['id', 'ledger_id', 'ledgerId']);
  if (!id) return null;
  return {
    id,
    event_type: eventType || 'official_charge',
    amount_minor: pickNumberValue(record, ['amount_minor', 'amountMinor']),
    amount_micros: pickNumberValue(record, ['amount_micros', 'amountMicros']),
    currency: pickStringValue(record, ['currency']),
    provider_task_id: pickStringValue(record, ['provider_task_id', 'providerTaskId']),
    billing_status: pickStringValue(record, ['billing_status', 'billingStatus']),
    billing_time: pickStringValue(record, ['billing_time', 'billingTime']) || pickNumberValue(record, ['billing_time', 'billingTime']),
    usage_total_tokens: pickNumberValue(record, ['usage_total_tokens', 'usageTotalTokens', 'total_tokens', 'totalTokens']),
    usage_quantity: pickNumberValue(record, ['usage_quantity', 'usageQuantity']),
    usage_unit: pickStringValue(record, ['usage_unit', 'usageUnit']),
    official_charge_id: pickStringValue(record, ['official_charge_id', 'officialChargeId']),
    confidence: pickStringValue(record, ['confidence']),
    cost_source: pickStringValue(record, ['cost_source', 'costSource']),
    occurred_at: pickStringValue(record, ['occurred_at', 'occurredAt']),
    created_at: pickStringValue(record, ['created_at', 'createdAt']),
  };
}

function extractEmbeddedOfficialCharges(task: VideoTask): OfficialChargeLedger[] {
  const candidates = [
    task.cost_ledgers,
    task.costLedgers,
    (task as unknown as { official_charge_ledgers?: unknown[] }).official_charge_ledgers,
    (task as unknown as { officialCharges?: unknown[] }).officialCharges,
  ];
  return candidates
    .flatMap((candidate) => Array.isArray(candidate) ? candidate : [])
    .map(normalizeOfficialChargeLedger)
    .filter((ledger): ledger is OfficialChargeLedger => Boolean(ledger));
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];
    if (char === '"' && quoted && next === '"') {
      current += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ',' && !quoted) {
      cells.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function parseCostLedgerCsv(csv: string, taskId: string): OfficialChargeLedger[] {
  const lines = csv.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);

  return lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    return headers.reduce<Record<string, string>>((row, header, index) => {
      row[header] = cells[index] || '';
      return row;
    }, {});
  }).filter((row) => row.task_id === taskId && row.event_type === 'official_charge').map((row) => normalizeOfficialChargeLedger({
    id: row.ledger_id,
    event_type: row.event_type,
    amount_minor: row.amount_minor,
    currency: row.currency,
    provider_task_id: row.provider_task_id,
    usage_quantity: row.usage_quantity,
    usage_unit: row.usage_unit,
    official_charge_id: row.official_charge_id,
    confidence: row.confidence,
    cost_source: row.cost_source,
    occurred_at: row.occurred_at,
    created_at: row.created_at,
  })).filter((ledger): ledger is OfficialChargeLedger => Boolean(ledger));
}

function mergeLedgers(current: OfficialChargeLedger[], incoming: OfficialChargeLedger[]) {
  const map = new Map<string, OfficialChargeLedger>();
  [...current, ...incoming].forEach((ledger) => {
    map.set(ledger.id, { ...map.get(ledger.id), ...ledger });
  });
  return Array.from(map.values()).sort((a, b) => {
    const aTime = new Date(a.occurred_at || a.created_at || 0).getTime();
    const bTime = new Date(b.occurred_at || b.created_at || 0).getTime();
    return bTime - aTime;
  });
}

function shortId(value: string | null | undefined, length = 10): string {
  if (!value) return '-';
  if (value.length <= length) return value;
  return `${value.slice(0, length)}...`;
}

function truncateUrl(value: string, length = 56): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length)}...`;
}

function promptPreview(value: string | null | undefined) {
  if (!value?.trim()) return '无提示词';
  const lines = value.trim().split(/\r?\n/);
  const shortLines = lines.slice(0, 5).join('\n');
  return shortLines.length > 360 ? `${shortLines.slice(0, 360)}...` : shortLines;
}

function TaskDetailContent({ ownerId, isAdmin, isExternal }: { ownerId: string; isAdmin: boolean; isExternal: boolean }) {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const taskId = params.id as string;
  const returnTo = sanitizeReturnTo(searchParams.get('return_to'));
  const returnLabel = taskReturnLabel(returnTo);

  const [task, setTask] = useState<VideoTask | null>(null);
  const activePageRef = useRef(true);
  useEffect(() => { activePageRef.current = true; return () => { activePageRef.current = false; }; }, []);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(true);
  useWorkspaceScroll(ownerId, `task:${taskId}`, !loading && task?.id === taskId);
  const [querying, setQuerying] = useState(false);
  const [autoPoll, setAutoPoll] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const retrySupported = Boolean(task && (!task.provider || ['seedance', 'h3'].includes(task.provider))
    && task.local_status === 'failed' && task.ratio !== SEEDANCE_EXTENSION_RATIO && task.error_code !== undefined
    && !task.error_code?.includes('UNCONFIRMED') && task.frozen_cost === 0);
  const retryPricing = useVideoPricing({ provider: task?.provider === 'h3' ? 'h3' : 'seedance',
    model: task?.model || '', resolution: task?.resolution || '480p', duration: task?.duration || 5, context: { retry_task_id: task?.id } }, retrySupported);
  const retryStorageKey = retryPricing.actorId ? `sd2-video-retry-request-v1:${retryPricing.actorId}:${taskId}` : null;
  const retryScope = JSON.stringify([retryPricing.actorId, taskId]);
  const retryScopeRef = useRef(retryScope); retryScopeRef.current = retryScope;
  const [retryUnconfirmed, setRetryUnconfirmed] = useState(false);
  useEffect(() => {
    try { setRetryUnconfirmed(Boolean(retryStorageKey && sessionStorage.getItem(retryStorageKey))); }
    catch { setRetryUnconfirmed(true); }
  }, [retryStorageKey]);
  const [movingProject, setMovingProject] = useState(false);
  const [targetProjectId, setTargetProjectId] = useState('');
  const [targetVideoCardId, setTargetVideoCardId] = useState('');
  const [targetVideoCards, setTargetVideoCards] = useState<VideoCardOption[]>([]);
  const [loadingTargetVideoCards, setLoadingTargetVideoCards] = useState(false);
  const [moveReason, setMoveReason] = useState('项目成本归属调整');
  const [moveMessage, setMoveMessage] = useState('');
  const [officialCharges, setOfficialCharges] = useState<OfficialChargeLedger[]>([]);
  const [officialChargeStatus, setOfficialChargeStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable' | 'error'>('idle');
  const [taskLoadError, setTaskLoadError] = useState<string | null>(null);

  // 下载状态
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState('');
  const [downloadPhase, setDownloadPhase] = useState<'idle' | 'preparing' | 'ready' | 'failed'>('idle');
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [publicDeliveryPollStartedAt, setPublicDeliveryPollStartedAt] = useState<number | null>(null);

  useEffect(() => {
    if (downloadPhase !== 'preparing' || !task) return;
    if (task.private_api_delivery?.state === 'ready' || task.public_video_url || task.local_video_path) {
      setDownloadPhase('ready');
      setDownloadError(null);
      setDownloadProgress('文件已准备好，可下载到设备');
    } else if (task.private_api_delivery?.state === 'failed' || task.delivery_status === 'failed' || ['failed', 'cancelled'].includes(task.local_status)) {
      setDownloadPhase('failed');
      setDownloadError('文件准备已停止，请刷新任务状态，或重试准备文件');
    }
  }, [task, downloadPhase]);

  // 视频预览错误状态
  const [videoError, setVideoError] = useState(false);
  const { feedback: copyLinkFeedback, setFeedback: setCopyLinkFeedback } = useInlineActionFeedback();
  const [openingVideo, setOpeningVideo] = useState(false);
  const [copyingLink, setCopyingLink] = useState(false);
  const [browserDownloading, setBrowserDownloading] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [showSingleResultPreview, setShowSingleResultPreview] = useState(false);
  const [enhanceSourceTask, setEnhanceSourceTask] = useState<VideoTask | null>(null);
  const [enhanceSourceLoading, setEnhanceSourceLoading] = useState(false);
  const [enhanceSourceLoadError, setEnhanceSourceLoadError] = useState<string | null>(null);
  const sourceCompareVideoRef = useRef<HTMLVideoElement | null>(null);
  const enhancedCompareVideoRef = useRef<HTMLVideoElement | null>(null);
  const singleResultVideoRef = useRef<HTMLVideoElement | null>(null);
  const playbackPosition = useMediaPreviewState(undefined, `video_task:${taskId}`, `/api/video/play/${taskId}`);
  const restoredVideos = useRef(new WeakSet<HTMLVideoElement>());
  const restorePlaybackPosition = (video: HTMLVideoElement | null) => {
    if (!video || !playbackPosition.ready || restoredVideos.current.has(video) || !Number.isFinite(video.duration)) return;
    restoredVideos.current.add(video);
    if (!video.paused) return;
    video.currentTime = Math.min(Math.max(0, playbackPosition.value.currentTime), Math.max(0, video.duration - 0.05));
    video.pause();
  };
  const savePlaybackPosition = (video: HTMLVideoElement) => {
    if (restoredVideos.current.has(video) && playbackPosition.ready) playbackPosition.update({ currentTime: video.currentTime });
  };
  useEffect(() => {
    restorePlaybackPosition(singleResultVideoRef.current);
    restorePlaybackPosition(sourceCompareVideoRef.current);
    restorePlaybackPosition(enhancedCompareVideoRef.current);
  // Saved time changes should not seek a player that is already in use.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackPosition.ready, playbackPosition.key, task?.id, task?.local_status]);
  const compareStageRef = useRef<HTMLDivElement | null>(null);
  const compareSyncingRef = useRef(false);
  const [isCompareFullscreen, setIsCompareFullscreen] = useState(false);
  const [compareFullscreenFallback, setCompareFullscreenFallback] = useState(false);
  const resultLoop = useVideoLoopState(undefined, task ? `video_task:${task.id}` : undefined);
  const synchronizedLoop = useVideoLoopState(undefined, undefined, task ? `video-compare:${task.id}` : undefined);
  const compareRestartingRef = useRef(false);
  const compareCycleRef = useRef(0);

  // 显示原始响应
  const [showCreateResponse, setShowCreateResponse] = useState(false);
  const [showStatusResponse, setShowStatusResponse] = useState(false);

  const currentTaskParams = parseJsonObject(task?.params_json);
  const currentIsEnhanceTask = Boolean(task && (task.generation_mode === 'enhance_video' || task.provider === 'volcengine_mediakit'));
  const currentEnhanceSourceTaskId = currentIsEnhanceTask
    ? pickStringValue(currentTaskParams, ['source_task_id'])
    : null;

  useEffect(() => {
    const source = sourceCompareVideoRef.current;
    const enhanced = enhancedCompareVideoRef.current;
    const single = singleResultVideoRef.current;
    return () => {
      compareCycleRef.current += 1;
      compareRestartingRef.current = false;
      source?.pause();
      enhanced?.pause();
      single?.pause();
    };
  }, [task?.id, task?.local_status, task?.public_video_url, task?.local_video_path, task?.result_video_url, task?.play_url,
    task?.public_video_storage_provider, currentEnhanceSourceTaskId, enhanceSourceTask?.id,
    enhanceSourceTask?.public_video_url, enhanceSourceTask?.local_video_path, enhanceSourceTask?.result_video_url, enhanceSourceTask?.play_url]);

  const fetchTask = useCallback(async (forceProviderRefresh = false, background = false): Promise<VideoTask | null> => {
    if (!activePageRef.current) return null;
    try {
      const refreshQuery = forceProviderRefresh ? '?refresh=true' : '';
      let res = await fetch(`/api/video/status/${taskId}${refreshQuery}`, {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'x-app-session-user': ownerId },
      });
      let data = await res.json().catch(() => ({}));
      if (!activePageRef.current) return null;

      const ordinaryStatusRejectedIpTask = res.status === 400
        && `${data?.error || ''} ${data?.message || ''}`.includes('IP');
      if (!res.ok && ordinaryStatusRejectedIpTask) {
        res = await fetch(`/api/ip/video/status/${taskId}${refreshQuery}`, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'x-app-session-user': ownerId },
        });
        data = await res.json().catch(() => ({}));
        if (!activePageRef.current) return null;
      }

      if (res.ok) {
        const nextTask = data as VideoTask;
        setTask(nextTask);
        setTaskLoadError(null);
        if (!background) {
          setTargetProjectId(nextTask.project_id || '');
          setTargetVideoCardId('');
        }
        setVideoError(false);
        const embeddedLedgers = extractEmbeddedOfficialCharges(nextTask);
        if (embeddedLedgers.length > 0) {
          setOfficialCharges((current) => mergeLedgers(current, embeddedLedgers));
          setOfficialChargeStatus('ready');
        }
        return nextTask;
      }
      const message = typeof data?.message === 'string'
        ? data.message
        : (typeof data?.error === 'string' ? data.error : `HTTP ${res.status}`);
      const unavailable = [401, 403, 404].includes(res.status);
      if (!background || unavailable) setTaskLoadError(message);
      if (unavailable) { setTask(null); setOfficialCharges([]); }
    } catch (error) {
      console.error('Failed to fetch task:', error);
      if (!background) setTaskLoadError(error instanceof Error ? error.message : '任务加载失败');
    } finally {
      if (!background) setLoading(false);
    }
    return null;
  }, [ownerId, taskId]);

  const fetchProjects = useCallback(async () => {
    if (!isAdmin || !activePageRef.current) return;
    try {
      const res = await fetch('/api/projects?include_archived=true&include_all=true', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && activePageRef.current) {
        setProjects((data.projects || []).filter((project: ProjectOption) => (
          project.status === 'active' && project.type !== 'system'
        )));
      }
    } catch (error) {
      console.error('Failed to fetch projects:', error);
    }
  }, [isAdmin]);

  const fetchOfficialCharges = useCallback(async () => {
    if (!isAdmin || !activePageRef.current) { setOfficialChargeStatus('unavailable'); return; }
    setOfficialChargeStatus('loading');
    try {
      const res = await fetch(`/api/admin/costs/export?${new URLSearchParams({ keyword: taskId })}`, { cache: 'no-store' });
      if (!res.ok) {
        setOfficialChargeStatus((current) => current === 'ready' ? current : 'unavailable');
        return;
      }
      const csv = await res.text();
      if (!activePageRef.current) return;
      const ledgers = parseCostLedgerCsv(csv, taskId);
      setOfficialCharges((current) => mergeLedgers(current, ledgers));
      setOfficialChargeStatus('ready');
    } catch (error) {
      console.error('Failed to fetch official charge ledgers:', error);
      setOfficialChargeStatus((current) => current === 'ready' ? current : 'error');
    }
  }, [isAdmin, taskId]);

  useEffect(() => {
    fetchTask();
  }, [fetchTask]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  useEffect(() => {
    if (!targetProjectId || targetProjectId === task?.project_id) {
      setTargetVideoCards([]);
      setTargetVideoCardId('');
      setLoadingTargetVideoCards(false);
      return;
    }

    let cancelled = false;
    setTargetVideoCards([]);
    setTargetVideoCardId('');
    setLoadingTargetVideoCards(true);

    fetch(`/api/projects/${targetProjectId}/video-cards`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || data.message || '目标项目视频卡加载失败');
        }
        const cards = Array.isArray(data.video_cards) ? data.video_cards : [];
        const assignableCards = cards.filter((card: VideoCardOption) => (
          card.status !== 'sealed' && card.status !== 'archived'
        ));
        if (!cancelled) setTargetVideoCards(assignableCards);
      })
      .catch((error) => {
        if (!cancelled) setMoveMessage(error instanceof Error ? error.message : '目标项目视频卡加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoadingTargetVideoCards(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetProjectId, task?.project_id]);

  useEffect(() => {
    fetchOfficialCharges();
  }, [fetchOfficialCharges]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const activeElement = document.fullscreenElement;
      const isStageFullscreen = activeElement === compareStageRef.current;
      setIsCompareFullscreen(isStageFullscreen);
      if (!activeElement) setCompareFullscreenFallback(false);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && compareFullscreenFallback) {
        setCompareFullscreenFallback(false);
        setIsCompareFullscreen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compareFullscreenFallback]);

  useEffect(() => {
    document.body.classList.toggle('compare-fullscreen-open', isCompareFullscreen);
    return () => document.body.classList.remove('compare-fullscreen-open');
  }, [isCompareFullscreen]);

  useEffect(() => {
    const stage = compareStageRef.current;
    if (!stage) return;

    const measureAvailableHeight = () => {
      const viewportHeight = window.visualViewport?.height || window.innerHeight;
      const availableHeight = Math.min(900, viewportHeight, Math.max(360, Math.floor(viewportHeight * 0.72)));
      const value = `${Math.floor(availableHeight)}px`;
      if (stage.style.getPropertyValue('--task-result-available-height') !== value) {
        stage.style.setProperty('--task-result-available-height', value);
      }
    };

    measureAvailableHeight();
    window.addEventListener('resize', measureAvailableHeight);
    window.visualViewport?.addEventListener('resize', measureAvailableHeight);

    return () => {
      window.removeEventListener('resize', measureAvailableHeight);
      window.visualViewport?.removeEventListener('resize', measureAvailableHeight);
    };
  }, [task?.id, isCompareFullscreen]);

  const deliveryPending = task !== null && videoDetailDeliveryPending(task);
  const followEnhance = currentIsEnhanceTask && task !== null && (
    ['submitted', 'queued', 'running', 'processing'].includes(task.local_status) || deliveryPending
  );
  const pollStatus = autoPoll || followEnhance;

  useEffect(() => {
    if (!pollStatus) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (document.visibilityState === 'visible') await fetchTask(false, true);
      if (!stopped) timer = setTimeout(refresh, 5000);
    }
    timer = setTimeout(refresh, 5000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [pollStatus, fetchTask]);

  // Stop polling when task is terminal
  useEffect(() => {
    if (task && ['failed', 'cancelled'].includes(task.local_status)) {
      setAutoPoll(false);
    }
    if (task?.local_status === 'succeeded' && (task.private_api_delivery?.state === 'ready'
      || task.public_video_url || (task.protected_module && task.playable_available && task.play_url))) {
      setAutoPoll(false);
    }
  }, [task]);

  useEffect(() => {
    setPublicDeliveryPollStartedAt(deliveryPending ? Date.now() : null);
  }, [deliveryPending, taskId]);

  useEffect(() => {
    if (publicDeliveryPollStartedAt === null || pollStatus) return;

    const interval = setInterval(() => {
      if (Date.now() - publicDeliveryPollStartedAt > 60_000) {
        setPublicDeliveryPollStartedAt(null);
        return;
      }
      void fetchTask(false, true);
    }, 5000);

    return () => clearInterval(interval);
  }, [fetchTask, pollStatus, publicDeliveryPollStartedAt]);

  useEffect(() => {
    if (!currentEnhanceSourceTaskId || currentEnhanceSourceTaskId === taskId) {
      setEnhanceSourceTask(null);
      setEnhanceSourceLoading(false);
      setEnhanceSourceLoadError(null);
      return;
    }

    let cancelled = false;
    setEnhanceSourceLoading(true);
    setEnhanceSourceLoadError(null);

    fetch(`/api/video/status/${currentEnhanceSourceTaskId}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || data.error || `源任务加载失败：HTTP ${res.status}`);
        }
        if (!cancelled) setEnhanceSourceTask(data as VideoTask);
      })
      .catch((error) => {
        if (!cancelled) {
          setEnhanceSourceTask(null);
          setEnhanceSourceLoadError(error instanceof Error ? error.message : '源任务加载失败');
        }
      })
      .finally(() => {
        if (!cancelled) setEnhanceSourceLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentEnhanceSourceTaskId, taskId]);

  const queryStatus = async () => {
    setQuerying(true);
    await fetchTask(true);
    await fetchOfficialCharges();
    setQuerying(false);
  };

  const handleRetry = async () => {
    if (!retrySupported || retrying || !retryStorageKey) return;
    setRetrying(true);
    try {
      const lookup = await fetch(`/api/tasks/request-status?${new URLSearchParams({ idempotency_key: `video-retry:${taskId}` })}`, { cache: 'no-store',
        headers: { 'x-app-session-user': retryPricing.actorId! } });
      const prior = await lookup.json();
      if (!activePageRef.current || retryScopeRef.current !== retryScope) return;
      if (!lookup.ok) throw new Error(prior.message || prior.error || '原重试请求暂时无法确认');
      if (prior.task?.id) { sessionStorage.removeItem(retryStorageKey); setRetryUnconfirmed(false); router.push(taskDetailHref(prior.task.id, returnTo)); return; }
      if (sessionStorage.getItem(retryStorageKey)) throw new Error('重试提交结果待确认，请继续查询原请求；不会再次生成');
      if (!retryPricing.quote) throw new Error('请先重新获取报价；尚未生成');
      sessionStorage.setItem(retryStorageKey, 'pending'); setRetryUnconfirmed(true);
      const res = await fetch(`/api/video/retry/${taskId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-app-session-user': retryPricing.actorId! },
        body: JSON.stringify({ pricing_revision: retryPricing.quote.pricing_revision, pricing_quote_token: retryPricing.quote.pricing_quote_token, max_estimated_cost: retryPricing.quote.estimatedCost }),
      });
      const data = await res.json();
      if (!activePageRef.current || retryScopeRef.current !== retryScope) return;
      if (res.ok) {
        if (typeof data.id !== 'string' || !data.id) throw new Error('受理结果待确认，请查询原请求');
        sessionStorage.removeItem(retryStorageKey); setRetryUnconfirmed(false);
        router.push(taskDetailHref(data.id, returnTo));
      } else {
        if (res.status < 500 && !(res.status === 409 && String(data.code || '').startsWith('IDEMPOTENCY_'))) {
          sessionStorage.removeItem(retryStorageKey); setRetryUnconfirmed(false);
        }
        if (res.status === 409) retryPricing.refresh();
        setOpenError(`重试失败: ${data.message || data.error || '请稍后重试'}`);
      }
    } catch (error) {
      setOpenError(`重试失败: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setRetrying(false);
    }
  };

  const handleMoveProject = async () => {
    if (!task || !targetProjectId || targetProjectId === task.project_id || !targetVideoCardId) return;
    setMovingProject(true);
    setMoveMessage('');
    try {
      const res = await fetch(`/api/tasks/${task.id}/project`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: targetProjectId,
          video_card_id: targetVideoCardId,
          reason: moveReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMoveMessage(data.error || data.message || '移动项目失败');
        return;
      }
      setTask(data.task);
      setTargetProjectId(data.task.project_id || '');
      setTargetVideoCardId(data.task.video_card_id || '');
      setMoveMessage('任务已移动，成本归属流水已记录');
    } catch (error) {
      setMoveMessage(error instanceof Error ? error.message : '移动项目失败');
    } finally {
      setMovingProject(false);
    }
  };

  const downloadVideoToLocal = async (sourceTask: VideoTask): Promise<string | null> => {
    if (sourceTask.private_api_delivery?.state === 'ready') return sourceTask.private_api_delivery.downloadUrl;
    if (sourceTask.public_video_url) {
      setDownloadPhase('ready');
      setDownloadProgress('文件已准备好，可下载到设备');
      setDownloadError(null);
      return sourceTask.public_video_url;
    }
    if (sourceTask.local_video_path) {
      setDownloadPhase('ready');
      setDownloadProgress('文件已准备好，可下载到设备');
      setDownloadError(null);
      return sourceTask.local_video_path;
    }
    if (!sourceTask.result_video_url && !(sourceTask.source_type === 'customer_api' && sourceTask.local_status === 'succeeded')) {
      const errorMsg = '当前任务没有可用的视频链接';
      setDownloadError(errorMsg);
      setDownloadPhase('failed');
      setDownloadProgress(`下载失败: ${errorMsg}`);
      return null;
    }

    setDownloading(true);
    setDownloadPhase('preparing');
    setDownloadProgress('正在准备稳定下载视频...');
    setDownloadError(null);
    setOpenError(null);

    const startTime = Date.now();

    try {
      const res = await fetch(`/api/video/download/${taskId}`, {
        method: 'POST',
        headers: { 'x-app-session-user': ownerId },
      });
      const data = await res.json();
      if (!activePageRef.current) return null;

      if (res.status === 202) {
        setDownloadProgress(data.message || '视频已生成，正在准备稳定下载文件，请稍后重试。');
        if (sourceTask.source_type === 'customer_api') void fetchTask();
        else setTask((current) => current ? { ...current, delivery_status: 'pending' } : current);
        return null;
      }

      if (res.ok && data.stable_download_ready && sourceTask.source_type === 'customer_api') {
        const refreshed = await fetchTask();
        if (refreshed?.private_api_delivery?.state === 'ready') return refreshed.private_api_delivery.downloadUrl;
      }

      if (res.ok && data.success && data.public_video_url) {
        const publicVideoUrl = data.public_video_url as string;
        setDownloadPhase('ready');
        setDownloadProgress('文件已准备好，可下载到设备');
        setTask((current) => (
          current ? { ...current, public_video_url: publicVideoUrl } : current
        ));
        return publicVideoUrl;
      }

      if (res.ok && data.success && data.local_video_path) {
        const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
        const fileSizeMB = (data.file_size / 1024 / 1024).toFixed(2);

        setDownloadPhase('ready');
        setDownloadProgress(`文件已准备好，可下载到设备；${fileSizeMB} MB，准备耗时 ${elapsed}s`);

        if (data.already_exists) {
          setDownloadProgress(`服务器文件已准备好，可下载到设备；${fileSizeMB} MB`);
        }

        const localVideoPath = data.local_video_path as string;
        setTask((current) => (
          current ? { ...current, local_video_path: localVideoPath } : current
        ));
        return localVideoPath;
      } else {
        const errorMsg = data.message || data.error || '未知错误';
        setDownloadError(errorMsg);
        setDownloadPhase('failed');
        setDownloadProgress(`下载失败: ${errorMsg}`);
        return null;
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      setDownloadError(errorMsg);
      setDownloadPhase('failed');
      setDownloadProgress(`下载失败: ${errorMsg}`);
      return null;
    } finally {
      setDownloading(false);
    }
  };

  // 后端下载视频（支持进度追踪）
  const handleDownloadToLocal = async () => {
    if (!task || downloading) return;
    await downloadVideoToLocal(task);
  };

  const taskPlaybackUrl = (sourceTask: VideoTask) => {
    if (sourceTask.source_type === 'customer_api') {
      return sourceTask.private_api_delivery?.state === 'ready'
        ? new URL(sourceTask.private_api_delivery.playUrl, window.location.origin).toString() : '';
    }
    if (sourceTask.protected_module) {
      return sourceTask.playable_available && sourceTask.play_url
        ? new URL(sourceTask.play_url, window.location.origin).toString() : '';
    }
    return sourceTask.public_video_url || new URL(`/api/video/play/${sourceTask.id}`, window.location.origin).toString();
  };

  const taskVideoSource = (sourceTask: VideoTask | null) => {
    if (!sourceTask) return '';
    if (sourceTask.source_type === 'customer_api') {
      return sourceTask.private_api_delivery?.state === 'ready' ? sourceTask.private_api_delivery.playUrl : '';
    }
    if (sourceTask.protected_module) return sourceTask.playable_available ? sourceTask.play_url || '' : '';
    if (sourceTask.public_video_url) return sourceTask.public_video_url;
    if (sourceTask.local_video_path) return `/api/video/play/${sourceTask.id}`;
    return sourceTask.result_video_url || '';
  };

  // 复制当前最稳的视频入口：对象存储优先，其次同源播放 API。
  const handleCopyUrl = async () => {
    if (!task) return;
    setCopyingLink(true);
    setCopyLinkFeedback(null);
    setOpenError(null);

    try {
      let hasUsableLink = Boolean(taskVideoSource(task));
      if (!hasUsableLink) {
        const localVideoPath = await downloadVideoToLocal(task);
        if (!localVideoPath) {
          setCopyLinkFeedback({ text: '视频链接不可用，请刷新后重试', failed: true });
          return;
        }
        hasUsableLink = true;
      }

      if (!hasUsableLink) {
        setCopyLinkFeedback({ text: '视频链接暂不可用，请刷新后重试', failed: true });
        return;
      }

      if (!activePageRef.current) return;
      await navigator.clipboard.writeText(taskPlaybackUrl(task));
      if (activePageRef.current) setCopyLinkFeedback({ text: '已复制链接' });
    } catch {
      if (activePageRef.current) setCopyLinkFeedback({ text: '复制未完成，请重试', failed: true });
    } finally {
      setCopyingLink(false);
    }
  };

  // 打开同源视频，避免第三方签名外链过期或被内置浏览器拦截
  const handleOpenVideo = async () => {
    if (!task) return;
    setOpeningVideo(true);
    setOpenError(null);

    try {
      if (taskVideoSource(task)) {
        window.location.assign(taskPlaybackUrl(task));
        return;
      }

      if (task.local_status === 'succeeded') {
        setOpenError('外链可能已过期，正在刷新任务状态...');
        const refreshedTask = await fetchTask(true);
        if (!activePageRef.current) return;
        if (refreshedTask) {
          if (taskVideoSource(refreshedTask)) {
            window.location.assign(taskPlaybackUrl(refreshedTask));
            return;
          }
        }
      }

      setOpenError('视频链接暂不可用。请刷新任务状态后重试，或重新生成。');
    } finally {
      setOpeningVideo(false);
    }
  };

  const handleBrowserDownloadVideo = async () => {
    if (!task) return;
    setBrowserDownloading(true);
    setOpenError(null);

    try {
      const attachmentPath = `/api/video/download/${encodeURIComponent(task.id)}`;
      let downloadHref = task.local_video_path ? taskPlaybackUrl(task) : '';
      if (task.source_type === 'customer_api') {
        downloadHref = task.private_api_delivery?.state === 'ready' ? task.private_api_delivery.downloadUrl : '';
      } else if (task.protected_module) {
        downloadHref = taskVideoSource(task) ? task.download_url || task.play_url || '' : '';
      } else if (task.public_video_url || hasVerifiedLocalVideoDelivery(task)) {
        downloadHref = attachmentPath;
      }
      if (!downloadHref) {
        const preparedVideoPath = await downloadVideoToLocal(task);
        if (!preparedVideoPath) {
          setOpenError('文件尚未准备好。请刷新任务状态后重试下载，不需要重新生成。');
          return;
        }
        downloadHref = task.source_type === 'customer_api' ? preparedVideoPath : preparedVideoPath.startsWith('http')
          ? (task.protected_module ? preparedVideoPath : attachmentPath)
          : taskPlaybackUrl({ ...task, local_video_path: preparedVideoPath });
      }

      if (!activePageRef.current) return;
      const anchor = document.createElement('a');
      anchor.href = downloadHref;
      anchor.download = `seedance-${task.id}.mp4`;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      setBrowserDownloading(false);
    }
  };

  // 获取视频播放源
  const getVideoSrc = () => {
    return taskVideoSource(task);
  };

  const compareVideos = (side: CompareSide) => {
    if (side === 'source') {
      return {
        from: sourceCompareVideoRef.current,
        to: enhancedCompareVideoRef.current,
      };
    }
    return {
      from: enhancedCompareVideoRef.current,
      to: sourceCompareVideoRef.current,
    };
  };

  const syncCompareTime = (side: CompareSide) => {
    const { from, to } = compareVideos(side);
    if (!from || !to || compareSyncingRef.current) return;
    compareSyncingRef.current = true;
    try {
      if (Number.isFinite(from.currentTime) && Math.abs(to.currentTime - from.currentTime) > 0.25) {
        to.currentTime = from.currentTime;
      }
    } finally {
      setTimeout(() => {
        compareSyncingRef.current = false;
      }, 0);
    }
  };

  const handleComparePlay = (side: CompareSide) => {
    if (compareRestartingRef.current) return;
    const { from, to } = compareVideos(side);
    // A queued play event may arrive after the user has already paused.
    if (!from || !to || from.paused || from.ended || from.error) return;
    compareCycleRef.current += 1;
    syncCompareTime(side);
    if (to?.paused) {
      void to.play().catch(() => undefined);
    }
  };

  const handleComparePause = (side: CompareSide) => {
    const { from } = compareVideos(side);
    if (!from?.paused) return;
    // An ended follower waits for the source boundary; a user pause stops both.
    if (synchronizedLoop.enabled && from?.ended) return;
    compareCycleRef.current += 1;
    compareRestartingRef.current = false;
    const { to } = compareVideos(side);
    if (to && !to.paused) to.pause();
  };

  const handleCompareSeeked = (side: CompareSide) => {
    if (compareRestartingRef.current) return;
    syncCompareTime(side);
  };

  const handleCompareEnded = (side: CompareSide) => {
    if (!synchronizedLoop.enabled) { handleComparePause(side); return; }
    if (side !== 'source') return;
    const source = sourceCompareVideoRef.current;
    const enhanced = enhancedCompareVideoRef.current;
    if (!source || !enhanced || !source.ended || source.error || enhanced.error || compareRestartingRef.current) return;
    const cycle = ++compareCycleRef.current;
    compareRestartingRef.current = true;
    source.currentTime = 0;
    enhanced.currentTime = 0;
    const currentPair = () => sourceCompareVideoRef.current === source && enhancedCompareVideoRef.current === enhanced
      && source.isConnected && enhanced.isConnected;
    void Promise.all([source.play(), enhanced.play()]).then(() => {
      if (!currentPair()) { source.pause(); enhanced.pause(); return; }
      if (cycle !== compareCycleRef.current) return;
      compareRestartingRef.current = false;
    }).catch(() => {
      if (!currentPair()) { source.pause(); enhanced.pause(); return; }
      if (cycle !== compareCycleRef.current) return;
      compareRestartingRef.current = false;
      source.pause(); enhanced.pause();
      setOpenError('同步循环未能继续，请点击播放重试。');
    });
  };

  const handleToggleCompareFullscreen = async () => {
    const compareStage = compareStageRef.current;
    if (!compareStage) return;
    setOpenError(null);

    if (compareFullscreenFallback) {
      setCompareFullscreenFallback(false);
      setIsCompareFullscreen(false);
      return;
    }

    if (document.fullscreenElement === compareStage) {
      await document.exitFullscreen().catch(() => undefined);
      setIsCompareFullscreen(false);
      return;
    }

    syncCompareTime('enhanced');

    try {
      if (compareStage.requestFullscreen) {
        await compareStage.requestFullscreen();
        setIsCompareFullscreen(true);
        return;
      }
    } catch (error) {
      console.warn('[TaskDetail] Compare fullscreen fallback:', error);
    }

    setCompareFullscreenFallback(true);
    setIsCompareFullscreen(true);
  };

  if (loading) {
    return (
      <div className="card">
        <LoadingSkeleton label="正在读取任务详情" />
      </div>
    );
  }

  if (!task) {
    return (
      <div className="card">
        <p className="text-gray">{taskLoadError || '任务不存在'}</p>
        <Link href={returnTo} className="btn btn-secondary mt-4">
          {returnLabel}
        </Link>
      </div>
    );
  }

  const allReferenceImageUrls = parseJsonArray(task.reference_image_urls);
  const referenceImages = allReferenceImageUrls.filter(url => !url.startsWith('asset://'));
  const referenceImagePosition = (url: string, fallback: number) => allReferenceImageUrls.indexOf(url) >= 0 ? allReferenceImageUrls.indexOf(url) + 1 : fallback;
  const referenceVideos = parseJsonArray(task.reference_video_urls);
  const referenceAudios = parseJsonArray(task.reference_audio_urls);
  const frameImages = parseJsonArray(task.frame_image_urls);
  const videoSrc = getVideoSrc();
  const privateApiTask = task.source_type === 'customer_api';
  const privateApiDeliveryFailed = task.private_api_delivery?.state === 'failed';
  const hasProtectedPlayback = task.private_api_delivery?.state === 'ready'
    || Boolean(task.protected_module && task.playable_available && task.play_url);
  const hasPublicVideo = !!task.public_video_url;
  const hasLocalVideo = !!task.local_video_path;
  const hasVerifiedLocalOriginal = hasVerifiedLocalVideoDelivery(task);
  const hasFallbackVideo = !!(task.local_video_path || task.result_video_url);
  const hasPlayableVideo = !!videoSrc;
  const isVideoPreparing = deliveryPending;
  const isSlowFallbackVideo = !privateApiTask && task.local_status === 'succeeded'
    && !hasPublicVideo
    && !hasVerifiedLocalOriginal
    && hasFallbackVideo
    && Boolean(task.public_video_storage_provider);

  // 从 provider_payload_json 解析 resolved_mode
  const resolvedMode = (() => {
    if (!task.provider_payload_json) return null;
    try {
      const payload = JSON.parse(task.provider_payload_json);
      return payload.resolved_mode || null;
    } catch {
      return null;
    }
  })();

  const referenceAssets: ReferenceAssetMeta[] = (() => {
    if (!task.params_json) return [];
    try {
      const params = JSON.parse(task.params_json);
      if (!Array.isArray(params.referenceAssets)) return [];
      return [...params.referenceAssets].sort((a, b) => a.order - b.order);
    } catch {
      return [];
    }
  })();

  const refImagesDebug: RefImageDebugEntry[] = (() => {
    if (!task.reference_images_json) return [];
    try {
      const parsed = JSON.parse(task.reference_images_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  const providerPayload: ProviderPayloadDebug = (() => {
    if (!task.provider_payload_json) return {};
    try {
      return JSON.parse(task.provider_payload_json);
    } catch {
      return {};
    }
  })();

  const taskParams = currentTaskParams;
  const isEnhanceTask = task.generation_mode === 'enhance_video' || task.provider === 'volcengine_mediakit';
  const enhanceSourceTaskId = pickStringValue(taskParams, ['source_task_id']);
  const enhanceToolVersion = pickStringValue(taskParams, ['tool_version']);
  const enhanceScene = pickStringValue(taskParams, ['scene']);
  const enhanceSourceKind = pickStringValue(taskParams, ['source_video_kind']);
  const enhanceFps = pickNumberValue(taskParams, ['fps']);
  const providerBilling = extractProviderBilling(task);
  const h3RuntimeMeta = extractH3RuntimeMeta(task);
  const hasResultVideo = task.local_status === 'succeeded' && !!videoSrc && !isVideoPreparing;
  const enhanceSourceVideoSrc = taskVideoSource(enhanceSourceTask);
  const showEnhanceCompare = isEnhanceTask && hasResultVideo && Boolean(enhanceSourceVideoSrc);
  const enhanceSourceNotice = isEnhanceTask && hasResultVideo && !enhanceSourceVideoSrc
    ? enhanceSourceLoading
      ? '正在加载源视频，加载完成后会显示左右对比。'
      : (enhanceSourceLoadError || '源视频不可用，暂时只显示超分结果。')
    : '';
  const canUseVideoActions = hasPlayableVideo && !isVideoPreparing;
  const isSubmissionUnknown = isVideoSubmissionUnconfirmed(task) || Boolean(task.error_code?.includes('SUBMISSION_UNCONFIRMED') || task.error_code?.includes('SUBMIT_UNCONFIRMED') || task.local_status === 'unknown');
  const newTaskHref = isExternal ? null
    : pendingVideoNewTaskHref({ submission_unconfirmed: isSubmissionUnknown, provider: task.provider,
      ownerId: task.owner?.id || task.user?.id, retention_status: task.retention_status,
      projectId: task.project?.status === 'archived' ? null : task.project_id }, ownerId);
  const isProcessing = !isSubmissionUnknown && ['submitted', 'running'].includes(task.local_status);
  const modeLabel = TASK_GENERATION_MODE_LABELS[task.generation_mode] || task.generation_mode;
  const resolvedModeLabel = resolvedMode && resolvedMode !== task.generation_mode ? resolvedMode : null;
  const resultStateTitle = isSubmissionUnknown ? '提交结果待确认' : videoPendingStatusLabel(task.local_status) || (task.local_status === 'failed'
    ? (isEnhanceTask ? '超分失败' : '生成失败')
    : isProcessing
      ? (isEnhanceTask ? '超分处理中' : '生成中')
      : isVideoPreparing
        ? '视频准备中'
        : hasResultVideo
          ? (isEnhanceTask ? '超分结果' : '生成结果')
          : '暂无结果');
  const resultDecisionBody = isSubmissionUnknown ? '尚未确认原请求是否受理，请查询原请求。不会自动重新生成。' : task.local_status === 'retry_wait'
    ? '后台等待安全重试，原费用预留和请求保持，可刷新原任务查看进度。'
    : task.local_status === 'retry_submitting' ? '后台正在提交原任务，请刷新状态查看进度。' : task.local_status === 'failed'
    ? (isEnhanceTask ? '这次没有产出可用增强视频，可以回到源任务重新发起。' : '这次没有产出可用视频，可以复用输入重新生成。')
    : isProcessing
      ? (isEnhanceTask ? '超分完成并保存后，下载入口会自动显示。' : '任务还在生成中，可以刷新状态或开启自动轮询。')
      : isVideoPreparing
        ? '生成已完成，正在准备可流畅播放的视频链接。'
        : hasResultVideo
          ? ''
          : '暂时没有可播放链接，可以重新查询结果。';
  const resultStorageText = hasProtectedPlayback ? '视频已就绪' : hasPublicVideo
    ? '对象存储已就绪'
    : hasVerifiedLocalOriginal ? '原片可取件'
    : isVideoPreparing
      ? '视频准备中'
      : isSlowFallbackVideo
        ? '慢速备用播放'
        : hasLocalVideo
          ? '本地备用链接'
          : task.result_video_url
          ? '远程备用链接'
          : privateApiDeliveryFailed ? '原片交付失败' : '没有视频链接';
  const shouldShowRefresh = isSubmissionUnknown || isProcessing
    || (!hasProtectedPlayback && !task.result_video_url)
    || isVideoPreparing
    || task.local_status === 'failed';

  const parameterItems = isEnhanceTask
    ? [
        { label: '模型', value: 'AI MediaKit enhance-video' },
        { label: '模式', value: modeLabel },
        { label: '工具版本', value: enhanceToolVersion === 'professional' ? '专业版' : '标准版' },
        { label: '场景', value: enhanceScene || '-' },
        { label: '时长', value: task.duration ? `${task.duration} 秒` : '-' },
        { label: '目标分辨率', value: task.resolution || '-' },
        { label: '帧率', value: enhanceFps ? `${enhanceFps} fps` : '不插帧' },
        { label: '源任务', value: enhanceSourceTaskId ? shortId(enhanceSourceTaskId, 16) : '外部视频 URL' },
      ]
    : [
        { label: '模型', value: task.model || 'Seedance 2.0' },
        ...(task.is_draft ? [{ label: '任务类型', value: '样片 Draft' }] : []),
        ...(task.source_draft_task_id ? [{ label: '来源 Draft', value: shortId(task.source_draft_task_id, 16) }] : []),
        { label: '模式', value: modeLabel },
        { label: '比例', value: task.ratio === SEEDANCE_EXTENSION_RATIO ? '跟随原视频' : task.ratio || '-' },
        { label: '时长', value: task.duration ? `${task.duration} 秒` : '-' },
        { label: '分辨率', value: task.resolution || '-' },
      ];
  const advancedParameterItems = isEnhanceTask
    ? [
        { label: 'Provider', value: task.provider },
        { label: '源视频类型', value: enhanceSourceKind || '-' },
        { label: 'Client Token', value: task.provider_client_request_id ? shortId(task.provider_client_request_id, 16) : '-' },
      ]
    : [
        { label: '随机种子', value: task.seed === -1 ? '随机' : (task.seed ?? '-') },
        { label: '音频', value: task.generate_audio ? '开启' : '关闭' },
        { label: '尾帧', value: task.return_last_frame ? '返回' : '不返回' },
        { label: '水印', value: task.watermark ? '开启' : '关闭' },
        ...(task.draft_upgrade_mode ? [{ label: 'Draft 流程', value: task.draft_upgrade_mode === 'draft_upgrade' ? '沿用样片生成 1080p' : '样片创建' }] : []),
        ...(resolvedModeLabel ? [{ label: 'Resolved 模式', value: resolvedModeLabel }] : []),
      ];

  const officialCostMicros = task.provider_final_amount_micros ?? task.provider_official_amount_micros;
  const officialCostMinor = task.provider_final_amount_minor ?? task.provider_official_amount_minor;
  const officialCostText = officialCostMicros !== null && officialCostMicros !== undefined
    ? formatProviderAmount(officialCostMicros / 1_000_000, task.provider_cost_currency)
    : officialCostMinor !== null && officialCostMinor !== undefined
      ? formatAmountMinor(officialCostMinor, task.provider_cost_currency)
      : formatProviderAmount(providerBilling.actualCost, providerBilling.currency);
  const officialBillingTime = providerBilling.billingTime || task.provider_cost_confirmed_at;
  const confirmedCurrency = (task.provider_cost_currency || providerBilling.currency || '').toUpperCase();
  const hasConfirmedCash = ['official_confirmed', 'reconciled'].includes(task.provider_cost_status)
    && ['CNY', 'RMB', 'USD'].includes(confirmedCurrency)
    && (officialCostMicros != null || officialCostMinor != null || providerBilling.actualCost != null);
  const resultChargeBadgeText = hasConfirmedCash ? officialCostText : null;
  const taskCompletedTime = formatTaskTime(task.completed_at || task.updated_at);
  const taskCompletedTimePrefix = task.completed_at ? '生成于' : '更新于';
  const taskActionHref = isEnhanceTask
    ? enhanceWorkspaceHref(returnTo, enhanceSourceTaskId)
    : taskReuseHref(task, returnTo);
  const taskActionLabel = isEnhanceTask
    ? (enhanceSourceTaskId ? '查找原来源视频' : '选择源视频')
    : '复用输入';
  const handleTaskReuseClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (isEnhanceTask) return;
    event.preventDefault();
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      setOpenError('复用输入需在当前标签页打开。');
      return;
    }
    const authorizedHref = taskActionHref ? authorizeTaskReuseHref(taskActionHref, ownerId) : null;
    if (!authorizedHref) {
      setOpenError('复用入口准备失败，浏览器未能保存本次操作。当前页面未改变，请重试。');
      return;
    }
    setOpenError(null);
    router.push(authorizedHref);
  };
  const taskCreditText = task.actual_cost !== null && task.actual_cost !== undefined
    ? formatCreditPoints(task.actual_cost)
    : task.frozen_cost !== null && task.frozen_cost !== undefined
      ? `冻结 ${formatCreditPoints(task.frozen_cost)}`
      : '待结算';
  const inputChips = isEnhanceTask
    ? [
        modeLabel,
        enhanceToolVersion === 'professional' ? '专业版' : '标准版',
        task.resolution,
        enhanceFps ? `${enhanceFps}fps` : null,
        task.duration ? `${task.duration}s` : null,
      ].filter(Boolean)
    : [
        modeLabel,
        task.ratio === SEEDANCE_EXTENSION_RATIO ? '跟随原视频' : task.ratio,
        task.duration ? `${task.duration}s` : null,
        task.resolution,
        referenceImages.length > 0 ? `${referenceImages.length} 张参考图` : null,
      ].filter(Boolean);
  const referenceSummaryItems = isEnhanceTask
    ? [
        enhanceSourceTaskId ? `源任务 ${shortId(enhanceSourceTaskId, 16)}` : '外部视频 URL',
        enhanceSourceKind ? `源类型 ${enhanceSourceKind}` : null,
      ].filter(Boolean)
    : [
        referenceImages.length > 0 ? `参考图 ${referenceImages.length}` : null,
        frameImages.length > 0 ? `多帧 ${frameImages.length}` : null,
        task.first_frame_url ? '首帧' : null,
        task.last_frame_url ? '尾帧' : null,
        referenceVideos.length > 0 ? `参考视频 ${referenceVideos.length}` : null,
        referenceAudios.length > 0 ? `参考音频 ${referenceAudios.length}` : null,
      ].filter(Boolean);
  const taskOwner = task.owner || task.submitted_user || task.user || null;
  const taskSourceText = taskSourceLabel(task);
  const templateLabel = task.generation_template
    ? `${task.generation_template.name} · ${task.generation_template.version}`
    : task.template_id
      ? shortId(task.template_id, 16)
      : null;
  const agentRunHref = isAdmin && task.agent_run_id ? `/admin/agent-runs/${task.agent_run_id}` : null;

  return (
    <div className={`task-detail-page exp-detail ${resultStyles.page}`}>
      <SafeRetryStatus kind="video" id={task.id} />
      {taskLoadError && <div className="alert alert-warning" role="alert">最新状态读取失败：{taskLoadError}。可以重新刷新状态，现有结果仍保留。</div>}
      {openError && <div className="alert alert-warning" role="alert">{openError}</div>}
      <div className="task-result-topbar">
        <Link href={returnTo} className="task-detail-back">
          <ArrowLeft size={16} aria-hidden="true" />
          {returnLabel}
        </Link>
        <div className="task-result-topbar-actions">
          <span className={`status-badge ${getStatusClass(task.local_status)}`}>
            {isSubmissionUnknown ? '提交结果待确认' : getStatusText(task.local_status)}
          </span>
          {task.retention_status && task.retention_status !== 'active' && (
            <span className={`status-badge ${getRetentionClass(task.retention_status)}`}>
              {getRetentionText(task.retention_status)}
            </span>
          )}
          <Link href="/generate" className="btn btn-secondary">
            <PlayCircle size={16} aria-hidden="true" />
            新任务
          </Link>
        </div>
      </div>

      {task.retention_status && task.retention_status !== 'active' && (
        <div className="alert alert-warning">
          当前任务处于「{getRetentionText(task.retention_status)}」状态。管理员可审计和恢复，普通用户入口默认不可见。
        </div>
      )}

      <div className="task-detail-layout">
        <main className="task-detail-main">
          <div className="task-result-workspace">
            <section className={`task-detail-card task-result-panel ${resultStyles.resultPanel}`}>
              <div className="task-card-head task-result-head">
                <div className="task-result-copy">
                  <h1 className="task-result-title">{resultStateTitle}</h1>
                  {resultDecisionBody && <p>{resultDecisionBody}</p>}
                </div>
              </div>
              {isEnhanceTask && (
                <p className="task-action-help">
                  {enhanceSourceTaskId
                    ? '进入后会在最近 24 条任务中查找原来源；若未找到或当前不可用，请手动选择。仍需核对参数并手动提交。'
                    : '此任务没有可恢复的原来源编号；请在工作台手动选择可用源视频并核对参数后提交。'}
                  {' '}不会自动创建任务。
                </p>
              )}

              <div
                ref={compareStageRef}
                className={`task-result-stage ${showEnhanceCompare ? `task-result-compare-stage ${loopStyles.compareStage}` : ''} ${!showEnhanceCompare ? 'is-single-media' : ''} ${isCompareFullscreen ? 'is-compare-fullscreen' : ''}`}
              >
                {hasResultVideo ? (
                  showEnhanceCompare ? (
                    <>
                      <div className={`${loopStyles.compareToolbar} exp-actions`} role="group" aria-label="超分对比操作">
                      <VideoLoopButton synchronized enabled={synchronizedLoop.enabled} onToggle={synchronizedLoop.toggle} disabled={!synchronizedLoop.ready} storageUnavailable={synchronizedLoop.storageUnavailable} />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleToggleCompareFullscreen}
                        aria-label={isCompareFullscreen ? '退出全屏对比' : '全屏对比播放'}
                        aria-pressed={isCompareFullscreen}
                      >
                        {isCompareFullscreen ? (
                          <Minimize2 size={15} aria-hidden="true" />
                        ) : (
                          <Maximize2 size={15} aria-hidden="true" />
                        )}
                        {isCompareFullscreen ? '退出全屏' : '全屏对比'}
                      </button>
                      </div>
                      <div className="task-compare-video-panel">
                        <span className="task-compare-badge">原视频</span>
                        <video
                          key={enhanceSourceVideoSrc}
                          ref={sourceCompareVideoRef}
                          controls
                          playsInline
                          muted
                          preload="metadata"
                          src={enhanceSourceVideoSrc}
                          onLoadedMetadata={(event) => restorePlaybackPosition(event.currentTarget)}
                          onTimeUpdate={(event) => savePlaybackPosition(event.currentTarget)}
                          onError={() => { setVideoError(true); sourceCompareVideoRef.current?.pause(); enhancedCompareVideoRef.current?.pause(); }}
                          onPlay={() => handleComparePlay('source')}
                          onPause={() => handleComparePause('source')}
                          onSeeked={() => handleCompareSeeked('source')}
                          onEnded={() => handleCompareEnded('source')}
                        >
                          您的浏览器不支持视频播放
                        </video>
                      </div>
                      <div className="task-compare-video-panel">
                        <span className="task-compare-badge task-compare-badge-enhance">
                          <Sparkles size={13} aria-hidden="true" />
                          超分视频
                        </span>
                        <video
                          key={videoSrc}
                          ref={enhancedCompareVideoRef}
                          controls
                          playsInline
                          preload="metadata"
                          src={videoSrc}
                          onLoadedMetadata={(event) => restorePlaybackPosition(event.currentTarget)}
                          onTimeUpdate={(event) => savePlaybackPosition(event.currentTarget)}
                          onError={() => { setVideoError(true); sourceCompareVideoRef.current?.pause(); enhancedCompareVideoRef.current?.pause(); }}
                          onCanPlay={() => setVideoError(false)}
                          onPlay={() => handleComparePlay('enhanced')}
                          onPause={() => handleComparePause('enhanced')}
                          onSeeked={() => handleCompareSeeked('enhanced')}
                          onEnded={() => handleCompareEnded('enhanced')}
                        >
                          您的浏览器不支持视频播放
                        </video>
                      </div>
                    </>
                  ) : (
                    <video
                      ref={singleResultVideoRef}
                      key={videoSrc}
                      controls
                      loop={resultLoop.enabled}
                      playsInline
                      preload="metadata"
                      src={videoSrc}
                      poster={task.result_last_frame_url || undefined}
                      onLoadedMetadata={(event) => restorePlaybackPosition(event.currentTarget)}
                      onTimeUpdate={(event) => savePlaybackPosition(event.currentTarget)}
                      onError={() => setVideoError(true)}
                      onCanPlay={() => setVideoError(false)}
                    >
                      您的浏览器不支持视频播放
                    </video>
                  )
                ) : (
                  <div className={`task-result-empty task-result-empty-${task.local_status}`}>
                    <strong>{resultStateTitle}</strong>
                    <span>
                      {isSubmissionUnknown ? resultDecisionBody : task.local_status === 'failed'
                        ? '生成未完成，可展开下方原因，或复用输入后主动重新生成。'
                        : isProcessing
                          ? '生成中，可刷新结果或开启自动轮询。'
                          : resultDecisionBody}
                    </span>
                  </div>
                )}
                {hasResultVideo && !showEnhanceCompare && (
                  <button
                    type="button"
                    className="task-compare-fullscreen-button task-single-preview-button"
                    onClick={() => {
                      singleResultVideoRef.current?.pause();
                      setShowSingleResultPreview(true);
                    }}
                    aria-label="全屏预览任务结果"
                  >
                    <Maximize2 size={15} aria-hidden="true" />
                    全屏预览
                  </button>
                )}
              </div>
              {hasResultVideo && !showEnhanceCompare && <div className={loopStyles.singleToolbar}>
                <VideoLoopButton enabled={resultLoop.enabled} onToggle={resultLoop.toggle} disabled={!resultLoop.ready} storageUnavailable={resultLoop.storageUnavailable} />
              </div>}

              {showSingleResultPreview && hasResultVideo && !showEnhanceCompare && (
                <MediaPreview
                  src={videoSrc}
                  type="video"
                  title="任务生成视频"
                  contentKey={`video_task:${task.id}`}
                  previewKey={`video_task:${task.id}`}
                  onClose={() => setShowSingleResultPreview(false)}
                />
              )}

              {enhanceSourceNotice && (
                <div className="task-result-storage-row task-result-compare-notice">
                  <span>{enhanceSourceNotice}</span>
                </div>
              )}

              <div className="task-result-storage-row">
                <span>{resultStorageText}</span>
                {hasPublicVideo && <strong>可流畅播放</strong>}
                {isVideoPreparing && <strong>正在转存</strong>}
                {isSlowFallbackVideo && <strong>对象存储未配置，使用备用链路</strong>}
                {!privateApiTask && !hasPublicVideo && !isVideoPreparing && !isSlowFallbackVideo && hasFallbackVideo && <strong>备用链接可用</strong>}
              </div>

              {videoError && (
                <div className="alert alert-warning task-action-guidance">
                  <strong>视频预览失败。</strong>
                  <span>请先刷新结果；如果对象存储未配置，系统会继续提供慢速备用链接。</span>
                </div>
              )}
              {task.result_last_frame_url && (
                <details className="task-inline-details task-last-frame-details">
                  <summary>查看尾帧图片</summary>
                  <div className="task-last-frame">
                    <img
                      src={task.result_last_frame_url}
                      alt="Last Frame"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  </div>
                </details>
              )}

              <ExperienceActions label="继续使用结果" className="task-result-actions">
                {hasResultVideo && <MultiviewEntry contentKey={`video_task:${task.id}`} />}
                {isSubmissionUnknown ? <OperationReceipt status="提交结果待确认" busy={querying}
                  actions={<><button type="button" className="btn btn-secondary" onClick={queryStatus} disabled={querying}>
                    <RefreshCcw size={16} aria-hidden="true" />{querying ? '查询中…' : '查询原请求'}
                  </button>
                    {newTaskHref && <Link className="btn btn-secondary" href={newTaskHref}
                      prefetch={false} target="_blank" rel="noopener noreferrer">另开视频任务</Link>}
                  </>} /> : shouldShowRefresh && (
                  <button type="button" className="btn btn-secondary" onClick={queryStatus} disabled={querying}>
                    <RefreshCcw size={16} aria-hidden="true" />{querying ? '查询中…' : '刷新结果'}
                  </button>
                )}
                {canUseVideoActions && <details className={resultStyles.more}>
                  <summary>更多操作</summary>
                  <div>
                    <button className="btn btn-secondary" type="button" onClick={() => {
                      for (const video of [singleResultVideoRef.current, sourceCompareVideoRef.current, enhancedCompareVideoRef.current]) {
                        if (video) { video.pause(); video.currentTime = 0; }
                      }
                      playbackPosition.reset();
                    }}><RotateCcw size={16} aria-hidden="true" />回到开头</button>
                {canUseVideoActions && (
                  <button className="btn btn-secondary" onClick={handleOpenVideo} disabled={openingVideo || downloading}>
                    <ExternalLink size={16} aria-hidden="true" />
                    {openingVideo ? '打开中...' : '打开视频'}
                  </button>
                )}
                {canUseVideoActions && (
                  <InlineActionFeedback feedback={copyLinkFeedback}>
                    <button className="btn btn-secondary" onClick={() => void handleCopyUrl()} disabled={copyingLink || downloading} aria-busy={copyingLink}>
                      <Copy size={16} aria-hidden="true" />
                      {hasPublicVideo || hasProtectedPlayback ? '复制播放链接' : '复制备用链接'}
                    </button>
                  </InlineActionFeedback>
                )}
                  </div>
                </details>}
                {!isSubmissionUnknown && (
                  taskActionHref ? <Link href={taskActionHref} className="btn btn-secondary" onClick={isEnhanceTask ? undefined : handleTaskReuseClick}>
                    <RotateCcw size={16} aria-hidden="true" />
                    {taskActionLabel}
                  </Link> : <button type="button" className="btn btn-secondary" disabled title="此类型任务暂不支持直接复用输入">
                    暂不能复用
                  </button>
                )}
                {canUseVideoActions && (
                  <button
                    className={`btn btn-primary ${resultStyles.download}`}
                    onClick={handleBrowserDownloadVideo}
                    disabled={browserDownloading || downloading}
                    title={hasProtectedPlayback ? '下载视频文件' : hasPublicVideo ? '从对象存储下载视频' : '下载备用视频文件'}
                  >
                    <Download size={16} aria-hidden="true" />
                    {browserDownloading || downloading ? '准备中...' : '下载视频'}
                  </button>
                )}
                {(!privateApiTask && isVideoPreparing || privateApiDeliveryFailed) && (
                  <button className="btn btn-secondary" onClick={handleDownloadToLocal} disabled={downloading}>
                    <Download size={16} aria-hidden="true" />
                    {downloading ? '准备中...' : privateApiDeliveryFailed ? '重试准备原片' : '准备稳定下载'}
                  </button>
                )}
                {retrySupported && (
                  <button className="btn btn-primary" onClick={handleRetry} disabled={retrying || !retryPricing.quote && !retryUnconfirmed} title={retryPricing.error || undefined}>
                    <RotateCcw size={16} aria-hidden="true" />
                    {retrying ? '正在核对...' : retryUnconfirmed ? '查询原请求' : retryPricing.quote ? `重新生成 · ${retryPricing.quote.estimatedCost}点` : '报价待确认'}
                  </button>
                )}
                {downloadError && task.result_video_url && (
                  <button className="btn btn-secondary" onClick={handleDownloadToLocal} disabled={downloading}>
                    <Download size={16} aria-hidden="true" />
                    {downloading ? '准备中...' : '重试准备文件'}
                  </button>
                )}
                {isProcessing && !isEnhanceTask && (
                  <label className="task-poll-toggle">
                    <span>自动轮询</span>
                    <div className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={autoPoll}
                        onChange={(e) => setAutoPoll(e.target.checked)}
                      />
                      <span className="toggle-slider"></span>
                    </div>
                  </label>
                )}
              </ExperienceActions>

              {(downloading || downloadProgress) && (
                <div className="task-download-state sd2-loading-surface" data-busy={downloadPhase === 'preparing' && (downloading || querying || autoPoll || publicDeliveryPollStartedAt !== null)} role="status">
                  <div className="task-download-meta">
                    <span>下载文件</span>
                    <span>{downloadError || downloadPhase === 'failed' ? '准备停止' : downloadPhase === 'preparing' ? '正在准备' : downloadPhase === 'ready' ? '可下载' : '待准备'}</span>
                  </div>
                  <p className={downloadError ? 'task-download-error' : ''}>{downloadProgress}</p>
                  {(downloadPhase === 'preparing' || downloadPhase === 'failed') && <button type="button" className="btn btn-secondary" disabled={querying} onClick={() => void queryStatus()}>{querying ? '读取中…' : '刷新任务状态'}</button>}
                </div>
              )}

              {task.is_draft && <DraftUpgradeAction task={task} ownerId={ownerId} />}
              <VideoFeishuStatus key={`${ownerId}:${task.id}`} owner={ownerId} taskId={task.id} />
              <VideoCreationHistory taskId={task.id} ownerId={ownerId} projectId={task.project_id} videoCardId={task.video_card_id} reuseHref={!isEnhanceTask ? taskActionHref : null} />
              {isAdmin && <EnhanceVideoAction task={task} />}
            </section>

            <aside className="task-detail-card task-decision-panel">
              <div className="task-decision-head">
                <UserIdentityBadge user={taskOwner} subtitle="生成者" />
              </div>
              <div className="task-decision-price">
                <span>已确认实际消耗</span>
                <strong>{resultChargeBadgeText || '实际费用待核'}</strong>
                {resultChargeBadgeText && confirmedCurrency === 'USD' && <small>人民币折算 · 1 USD = 7 CNY</small>}
                <small title={taskCompletedTime.absolute}>
                  {taskCompletedTimePrefix} <RelativeTime value={task.completed_at || task.updated_at} />
                </small>
              </div>
              {isAdmin && isSubmissionUnknown && <AdminVideoSubmissionResolution taskId={task.id} refresh={() => void queryStatus()} />}
              <div className="task-decision-list">
                <div>
                  <span>任务编号</span>
                  <strong className={resultStyles.taskIdValue}>
                    <code className={resultStyles.taskIdText}>{task.id}</code>
                    <CopyTextButton key={task.id} text={task.id} label="复制任务编号" iconOnly
                      className={`btn btn-secondary ${resultStyles.taskIdCopy}`} errorMessage="复制失败，可选中编号复制" />
                  </strong>
                </div>
                <div><span>模型</span><strong>{task.model || task.provider}</strong></div>
                <div><span>视频规格</span><strong>{[task.duration ? `${task.duration}秒` : null, task.ratio === SEEDANCE_EXTENSION_RATIO ? '跟随原视频' : task.ratio, task.resolution].filter(Boolean).join(' · ') || '待同步'}</strong></div>
                <div><span>点数扣除</span><strong>{taskCreditText}</strong></div>
                <div><span>视频保存</span><strong>{resultStorageText}</strong></div>
                <div><span>项目</span><strong>{task.project?.name || '未归属'}</strong></div>
                {showVideoCardManagementUi && (
                  <div>
                    <span>视频卡</span>
                    <strong>
                      {task.video_card ? (
                        <Link className="link" href={`/projects/${task.video_card.project_id}/video-cards/${task.video_card.id}`}>{task.video_card.title}</Link>
                      ) : '历史未归档'}
                    </strong>
                  </div>
                )}
                {isEnhanceTask && (
                  <div>
                    <span>源任务</span>
                    <strong>{enhanceSourceTaskId ? shortId(enhanceSourceTaskId, 16) : '外部视频 URL'}</strong>
                  </div>
                )}
              </div>
              {(isSubmissionUnknown || task.local_status === 'failed') && <div className="task-decision-note">
                {isSubmissionUnknown ? '原提交还未确认，只查询原请求。' : '这次任务未产出可用视频，优先复用输入调整。'}
              </div>}
            </aside>
          </div>

          {task.error_message && (
            <details className={`task-detail-card ${resultStyles.disclosure}`}>
              <summary>{isSubmissionUnknown ? '原请求说明' : '查看详细原因'}</summary>
              <p>{task.error_message}</p>
            </details>
          )}

          <details className={`task-detail-card task-input-review ${resultStyles.disclosure}`}>
            <summary>输入与提示词</summary>
            <div className="task-card-head">
              <div>
                <p>{inputChips.join(' · ') || '无参数记录'}{referenceSummaryItems.length > 0 ? ` · ${referenceSummaryItems.join(' · ')}` : ''}</p>
              </div>
              <div className="task-action-row">
                {task.local_status === 'succeeded' && <ContentReactions contentKey={`video_task:${task.id}`} />}
                {task.prompt && (
                  <CopyTextButton key={task.id} text={task.prompt} className="btn btn-secondary"
                    label={task.video_prompt_groups?.length ? '复制个人描述' : '复制提示词'} />
                )}
                {task.character_asset_references?.length ? <CopyTextButton text={JSON.stringify({ provider: 'volcengine_ip', model: task.model, prompt: task.prompt, generation_mode: task.generation_mode, ratio: task.ratio, duration: task.duration, resolution: task.resolution, seed: task.seed, generate_audio: task.generate_audio, return_last_frame: task.return_last_frame, watermark: task.watermark, reference_image_inputs: task.reference_image_inputs, character_asset_references: task.character_asset_references }, null, 2)} className="btn btn-secondary" label="复制生成设置" /> : null}
                {taskActionHref ? <Link href={taskActionHref} className="btn btn-secondary" onClick={isEnhanceTask ? undefined : handleTaskReuseClick}>
                  <RotateCcw size={16} aria-hidden="true" />
                  {taskActionLabel}
                </Link> : <button type="button" className="btn btn-secondary" disabled title="此类型任务暂不支持直接复用输入">
                  暂不能复用
                </button>}
              </div>
            </div>

            <div className="task-input-chips">
              {inputChips.map((item) => (
                <span key={String(item)}>{item}</span>
              ))}
            </div>

            <div className="task-prompt-preview">
              <span>{task.video_prompt_groups?.length ? '个人描述' : '提示词'}</span>
              <p>{promptPreview(task.prompt)}</p>
            </div>

            {task.video_prompt_groups?.length ? <PromptGroupHistory refs={task.video_prompt_groups} /> : null}
            <TaskOptimizationFeedback taskId={task.id} />

            <details className="task-inline-details">
              <summary>查看完整提示词和参数</summary>
              <div className="task-prompt-box">{task.prompt || '无提示词'}</div>
              {task.character_asset_references?.length ? <div className="task-reference-list">
                <div className="task-muted-label">本次角色引用（提交时版本）</div>
                {task.character_asset_references.map(reference => <div key={reference.characterAssetId}>
                  <strong>图片{reference.position} · {reference.name}</strong> · 版本 {reference.revision} · <code>{reference.assetId}</code>
                  <CopyTextButton text={reference.assetId} label="复制 Asset ID" className="btn btn-ghost btn-sm" />
                </div>)}
              </div> : null}
              <div className="task-param-grid">
                {[...parameterItems, ...advancedParameterItems].map((item) => (
                  <div key={item.label} className="task-param-item">
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </details>

            {(referenceImages.length > 0 || referenceVideos.length > 0 || referenceAudios.length > 0 || frameImages.length > 0 || task.first_frame_url || task.last_frame_url) ? (
              <div className="task-reference-section">
                {referenceImages.length > 0 && (
                  <div>
                    <div className="task-muted-label">参考图片 ({referenceImages.length})</div>
                    <div className="task-reference-grid">
                      {referenceImages.slice(0, 6).map((url, i) => (
                        <a key={url + i} className="task-reference-thumb" href={url} target="_blank" rel="noopener noreferrer" title={url}>
                          <img src={url} alt={`参考图片 ${referenceImagePosition(url, i + 1)}`} />
                          <span>图 {referenceImagePosition(url, i + 1)}</span>
                        </a>
                      ))}
                    </div>
                    {referenceImages.length > 6 && (
                      <details className="task-inline-details task-reference-more">
                        <summary>查看全部参考图片</summary>
                        <div className="task-reference-list">
                          {referenceImages.slice(6).map((url, i) => (
                            <a key={url + i} href={url} target="_blank" rel="noopener noreferrer">
                              图 {referenceImagePosition(url, i + 7)} · {truncateUrl(url)}
                            </a>
                          ))}
                        </div>
                      </details>
                    )}
                  </div>
                )}

                {frameImages.length > 0 && (
                  <div>
                    <div className="task-muted-label">多帧图片 ({frameImages.length})</div>
                    <div className="task-reference-list">
                      {frameImages.map((url, i) => (
                        <a key={url + i} href={url} target="_blank" rel="noopener noreferrer">
                          第 {i + 1} 帧 · {truncateUrl(url)}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {(task.first_frame_url || task.last_frame_url) && (
                  <div>
                    <div className="task-muted-label">首尾帧</div>
                    <div className="task-reference-list">
                      {task.first_frame_url && (
                        <a href={task.first_frame_url} target="_blank" rel="noopener noreferrer">
                          首帧 · {truncateUrl(task.first_frame_url)}
                        </a>
                      )}
                      {task.last_frame_url && (
                        <a href={task.last_frame_url} target="_blank" rel="noopener noreferrer">
                          尾帧 · {truncateUrl(task.last_frame_url)}
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {referenceVideos.length > 0 && (
                  <div>
                    <div className="task-muted-label">参考视频 ({referenceVideos.length})</div>
                    <div className="task-reference-list">
                      {referenceVideos.map((url, i) => (
                        <a key={url + i} href={url} target="_blank" rel="noopener noreferrer">
                          视频 {i + 1} · {truncateUrl(url)}
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {referenceAudios.length > 0 && (
                  <div>
                    <div className="task-muted-label">参考音频 ({referenceAudios.length})</div>
                    <div className="task-reference-list">
                      {referenceAudios.map((url, i) => (
                        <a key={url + i} href={url} target="_blank" rel="noopener noreferrer">
                          音频 {i + 1} · {truncateUrl(url)}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="task-empty-line">本任务没有参考素材。</div>
            )}

            {referenceAssets.length > 0 && (
              <div className="task-reference-assets">
                <div className="task-section-subhead">
                  <span>Workspace 参考图</span>
                  <strong>{referenceAssets.length} 张，按提交顺序</strong>
                </div>
              <div className="task-asset-grid">
                {referenceAssets.map((asset, i) => {
                  const imgUrl = asset.providerPreviewUrl || asset.originalUrl;
                  return (
                    <div key={asset.localAssetId} className="task-asset-thumb">
                      <div className="task-asset-image">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={asset.name}
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : null}
                        <span>{i + 1}</span>
                      </div>
                      <strong title={asset.name}>{asset.name}</strong>
                      <small title={asset.providerAssetId}>{shortId(asset.providerAssetId, 12)}</small>
                    </div>
                  );
                })}
              </div>
              </div>
            )}
          </details>

          <details className="task-detail-card task-ops-panel">
            <summary>账务与排障</summary>
            <div className="task-card-head task-details-head">
              <div>
                <h2>高级信息</h2>
                <p>普通查看结果时不用展开。查扣费、排查失败、修正项目归属时使用。</p>
              </div>
            </div>

            <div className="task-ops-summary">
              <div><span>来源</span><strong>{taskSourceText}</strong></div>
              {task.source_request_id && <div><span>原请求</span><strong>{shortId(task.source_request_id, 18)}</strong></div>}
              {typeof task.prompt_user_edited === 'boolean' && <div><span>提示词</span><strong>{task.prompt_user_edited ? '用户修改过' : '沿用原方案'}</strong></div>}
              <div><span>任务 ID</span><strong title={task.id}>{shortId(task.id, 16)}</strong></div>
              <div><span>Provider ID</span><strong title={task.provider_task_id || ''}>{shortId(task.provider_task_id, 16)}</strong></div>
              <div><span>Provider 状态</span><strong>{task.provider_status || '-'}</strong></div>
              <div><span>完成时间</span><strong>{task.completed_at ? <RelativeTime value={task.completed_at} /> : '时间待同步'}</strong></div>
              <div><span>视频来源</span><strong>{resultStorageText}</strong></div>
              <div><span>项目</span><strong>{task.project?.name || '未归属'}</strong></div>
              {templateLabel && <div><span>模板</span><strong>{templateLabel}</strong></div>}
              {task.selected_agent_plan_key && <div><span>Agent 方案</span><strong>{task.selected_agent_plan_key}</strong></div>}
              {agentRunHref && (
                <div>
                  <span>Agent 链路</span>
                  <strong><Link className="link" href={agentRunHref}>查看链路</Link></strong>
                </div>
              )}
              {showVideoCardManagementUi && (
                <div>
                  <span>视频卡</span>
                  <strong>
                    {task.video_card ? (
                      <Link className="link" href={`/projects/${task.video_card.project_id}/video-cards/${task.video_card.id}`}>{task.video_card.title}</Link>
                    ) : '历史未归档'}
                  </strong>
                </div>
              )}
            </div>

            {h3RuntimeMeta && (
              <div className="task-param-grid task-billing-grid">
                <div className="task-param-item">
                  <span>H3 进度说明</span>
                  <strong>{h3RuntimeMeta.progressText || '等待 H3 返回'}</strong>
                </div>
                <div className="task-param-item">
                  <span>预计耗时</span>
                  <strong>{h3RuntimeMeta.estimatedRuntimeText || '待 H3 返回'}</strong>
                </div>
                <div className="task-param-item">
                  <span>建议等待</span>
                  <strong>{h3RuntimeMeta.recommendedTimeoutText || '待 H3 返回'}</strong>
                </div>
                <div className="task-param-item">
                  <span>风险标记</span>
                  <strong>{h3RuntimeMeta.riskText || '未返回高风险标记'}</strong>
                </div>
                <div className="task-param-item">
                  <span>H3 错误码</span>
                  <strong>{h3RuntimeMeta.errorCode || '-'}</strong>
                </div>
              </div>
            )}

            <div className="task-param-grid task-billing-grid">
              <div className="task-param-item">
                <span>官方成本状态</span>
                <strong>{costStatusLabel(task.provider_cost_status)}</strong>
              </div>
              <div className="task-param-item">
                <span>官方真实成本</span>
                <strong>{officialCostText}</strong>
              </div>
              <div className="task-param-item">
                <span>Provider 返回扣费</span>
                <strong>{formatProviderAmount(providerBilling.actualCost, providerBilling.currency)}</strong>
              </div>
              <div className="task-param-item">
                <span>billing_status</span>
                <strong>{providerBilling.billingStatus || '待官方确认'}</strong>
              </div>
              <div className="task-param-item">
                <span>billing_time</span>
                <strong>{formatBillingTime(officialBillingTime)}</strong>
              </div>
              <div className="task-param-item">
                <span>usage total_tokens</span>
                <strong>{providerBilling.usageTotalTokens ?? '待官方确认'}</strong>
              </div>
              <div className="task-param-item">
                <span>provider_task_id</span>
                <strong title={providerBilling.providerTaskId || ''}>{shortId(providerBilling.providerTaskId, 16)}</strong>
              </div>
              <div className="task-param-item">
                <span>clientRequestId</span>
                <strong title={providerBilling.clientRequestId || ''}>{shortId(providerBilling.clientRequestId, 16)}</strong>
              </div>
            </div>

            {officialChargeStatus === 'loading' && officialCharges.length === 0 && (
              <div className="task-empty-line">正在读取 official_charge 账本...</div>
            )}

            {officialCharges.length > 0 ? (
              <div className="task-reference-list">
                {officialCharges.map((ledger) => {
                  const ledgerBillingTime = ledger.billing_time || officialBillingTime || ledger.occurred_at;
                  const ledgerUsageTokens = ledger.usage_total_tokens ?? providerBilling.usageTotalTokens;
                  return (
                    <div key={ledger.id} className="task-empty-line">
                      <div className="task-param-grid" style={{ marginBottom: 0 }}>
                        <div className="task-param-item">
                          <span>ledger_id</span>
                          <strong title={ledger.id}>{shortId(ledger.id, 18)}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>金额</span>
                          <strong>{formatLedgerAmount(ledger)}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>币种</span>
                          <strong>{ledger.currency || providerBilling.currency || '-'}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>billing_status</span>
                          <strong>{ledger.billing_status || providerBilling.billingStatus || '待官方确认'}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>billing_time / occurred_at</span>
                          <strong>{formatBillingTime(ledgerBillingTime)}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>usage total_tokens</span>
                          <strong>{ledgerUsageTokens ?? '待官方确认'}</strong>
                        </div>
                        <div className="task-param-item">
                          <span>provider_task_id</span>
                          <strong title={ledger.provider_task_id || providerBilling.providerTaskId || ''}>
                            {shortId(ledger.provider_task_id || providerBilling.providerTaskId, 16)}
                          </strong>
                        </div>
                        <div className="task-param-item">
                          <span>official_charge_id</span>
                          <strong title={ledger.official_charge_id || ''}>{shortId(ledger.official_charge_id, 16)}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : officialChargeStatus !== 'loading' ? (
              <div className="task-empty-line">
                暂无该任务的 official_charge 账本记录。
                {officialChargeStatus === 'unavailable'
                  ? ' 当前账号可能没有读取总账权限，已显示任务和 Provider 返回字段作为兜底。'
                  : ' 等 Seedance 返回 actual_cost 并完成入账后，这里会出现对应账本行。'}
              </div>
            ) : null}
            <details className="task-subdetails task-manage-panel">
            <summary>管理操作：项目归属调整</summary>
            <div className="project-move-panel task-project-move">
              <div>
                <div className="info-label">移动到其他项目</div>
                <p className="text-gray text-sm">用于修正选错项目后的成本归属，旧账本不会被覆盖，会追加转移记录。</p>
              </div>
              <ProjectSelector onCatalogChange={() => void fetchProjects()}
                className="input"
                value={targetProjectId}
                onChange={(event) => {
                  setTargetProjectId(event.target.value);
                  setTargetVideoCardId('');
                  setMoveMessage('');
                }}
              >
                <option value="">选择目标项目</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}{project.type === 'personal' ? ' · 个人' : ''}
                  </option>
                ))}
              </ProjectSelector>
              <select
                className="input"
                value={targetVideoCardId}
                onChange={(event) => setTargetVideoCardId(event.target.value)}
                disabled={!targetProjectId || targetProjectId === task.project_id || loadingTargetVideoCards}
              >
                <option value="">
                  {loadingTargetVideoCards ? '加载目标视频卡...' : '选择目标视频卡'}
                </option>
                {targetVideoCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.title} · {videoCardStatusLabel(card.status)}
                  </option>
                ))}
              </select>
              {targetProjectId && targetProjectId !== task.project_id && !loadingTargetVideoCards && targetVideoCards.length === 0 && (
                <p className="text-gray text-sm">目标项目没有可用视频卡，请先在目标项目中创建视频卡。</p>
              )}
              <input
                className="input"
                value={moveReason}
                onChange={(event) => setMoveReason(event.target.value)}
                placeholder="移动原因"
              />
              <button
                className="btn btn-secondary"
                type="button"
                onClick={handleMoveProject}
                disabled={movingProject || !targetProjectId || targetProjectId === task.project_id || !targetVideoCardId}
              >
                {movingProject ? '移动中...' : '移动项目'}
              </button>
              {moveMessage && <p className="task-move-message">{moveMessage}</p>}
            </div>
            </details>

            <details className="task-subdetails task-technical-panel">
            <summary>技术调试与原始响应</summary>
            <ReferenceImageDebug
              task={task}
              refImagesDebug={refImagesDebug}
              providerPayload={providerPayload}
            />

            <div className="task-raw-grid">
              <div className="collapsible">
                <div
                  className="collapsible-header"
                  onClick={() => setShowCreateResponse(!showCreateResponse)}
                >
                  <span>创建任务响应</span>
                  <span>{showCreateResponse ? '收起' : '展开'}</span>
                </div>
                {showCreateResponse && (
                  <div className="collapsible-content">
                    <div className="json-viewer">
                      {formatJson(task.raw_create_response)}
                    </div>
                  </div>
                )}
              </div>

              <div className="collapsible">
                <div
                  className="collapsible-header"
                  onClick={() => setShowStatusResponse(!showStatusResponse)}
                >
                  <span>状态查询响应</span>
                  <span>{showStatusResponse ? '收起' : '展开'}</span>
                </div>
                {showStatusResponse && (
                  <div className="collapsible-content">
                    <div className="json-viewer">
                      {formatJson(task.raw_status_response)}
                    </div>
                  </div>
                )}
              </div>
            </div>
            </details>
          </details>
        </main>
      </div>
    </div>
  );
}

export default function TaskDetailPage() {
  const { user, hasLoadedUser, loadingUser, refreshUser } = useAppSession();
  const params = useParams();
  useEffect(() => { if (!hasLoadedUser && !loadingUser) void refreshUser(); }, [hasLoadedUser, loadingUser, refreshUser]);
  if (!hasLoadedUser || loadingUser) return <LoadingSkeleton label="正在确认账号" />;
  if (!user) return <p>登录后查看任务。<Link className="link" href={`/login?return_to=${encodeURIComponent(`/tasks/${String(params.id)}`)}`}>前往登录</Link></p>;
  return <TaskDetailContent key={`${user.id}:${user.role}:${String(params.id)}`} ownerId={user.id} isAdmin={user.role === 'admin'} isExternal={isExternalUser(user)} />;
}
