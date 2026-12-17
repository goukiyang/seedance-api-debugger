import { settleVideoCreationBatch } from '@/lib/creation/settlement';
import { recordVideoRefundNotice } from './refund-notice';
import { handleVideoRetryFailure } from '@/lib/generation-retry/video';
import { retryFailure } from '@/lib/generation-retry/contracts';
import { readRetry, finishRetry } from '@/lib/generation-retry/store';
import type { Prisma, VideoTask } from '@prisma/client';
import { prisma } from '../prisma';
import { isFailedSeedanceVideoExtensionRatioTask, normalizeProviderErrorMessage, providerFailureUserMessage,
  VIDEO_EXTENSION_RATIO_REQUIRED } from '../provider/error-message';
import { H3RequestError, H3_VIDEO_PROVIDER, isH3InternalOutputUrl } from '../provider/h3';
import { buildH3DiagnosticSnapshot } from '../provider/h3-diagnostics';
import { getProviderTaskStatus } from '../provider/video-task-status';
import { recordProviderReportedCharge, recordTaskCostSettlement } from '../costs/ledger';
import { settleTaskCredits } from '../credits/policy';
import { settleProjectTaskBudget } from '../projects/budget';
import { cacheTaskVideoToLocal, type LocalVideoCacheResult } from './local-cache';
import { ensureTaskThumbnail, type EnsureTaskThumbnailResult } from './thumbnail';
import { ensurePublicVideoDelivery, type PublicVideoDeliveryResult } from './public-delivery';
import { enqueueVideoDeliveryJob } from './delivery-queue';

const TERMINAL_LOCAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);
const FINAL_PROVIDER_COST_STATUSES = new Set(['official_confirmed', 'reconciled', 'failed_no_charge']);
const MAX_LOCAL_CACHE_CONCURRENCY = 3;
const VIDEO_TASK_UPDATE_KEYS = [
  'provider_status',
  'local_status',
  'raw_status_response',
  'result_video_url',
  'result_last_frame_url',
  'model',
  'seed',
  'resolution',
  'ratio',
  'duration',
  'error_message',
  'error_code',
  'completed_at',
  'provider_usage_snapshot',
  'provider_billing_status',
  'provider_billing_time',
  'provider_client_request_id',
  'provider_cost_currency',
  'provider_official_amount_micros',
  'provider_final_amount_micros',
] as const;

let activeLocalCacheJobs = 0;
const localCacheWaiters: Array<() => void> = [];

type ProviderCostCacheableTask = {
  local_status: string | null;
  provider_cost_status: string | null;
  provider_cost_currency: string | null;
  provider_official_amount_minor: number | null;
  provider_final_amount_minor: number | null;
  provider_official_amount_micros: number | null;
  provider_final_amount_micros: number | null;
};

type ProviderBillingStatus = {
  provider_task_id?: string | null;
  usage?: unknown;
  actual_cost?: number | string | null;
  currency_or_credit_type?: string | null;
  billing_status?: string | null;
  billing_time?: number | string | null;
  client_request_id?: string | null;
  raw?: unknown;
};

export type FinalizeVideoTaskOptions = {
  providerSignal?: AbortSignal;
  forceProviderRefresh?: boolean;
  cacheOnSuccess?: boolean;
  generateThumbnail?: boolean;
  cacheTimeoutMs?: number;
  createdBy?: string | null;
  delivery?: { source: string; priority: number };
};

export type FinalizeVideoTaskResult = {
  task: VideoTask | null;
  statusRefreshed: boolean;
  terminal: boolean;
  cacheResult?: LocalVideoCacheResult;
  thumbnailResult?: EnsureTaskThumbnailResult;
  publicDeliveryResult?: PublicVideoDeliveryResult;
  providerError?: string;
  retryAfterMs?: number;
  skippedReason?: string;
};

export function isTerminalLocalStatus(status: string | null) {
  return TERMINAL_LOCAL_STATUSES.has(status || '');
}

function hasPersistedProviderCharge(task: ProviderCostCacheableTask) {
  if (!task.provider_cost_currency) return false;
  return (
    task.provider_official_amount_minor !== null ||
    task.provider_final_amount_minor !== null ||
    task.provider_official_amount_micros !== null ||
    task.provider_final_amount_micros !== null
  );
}

function shouldReadLocalFinalCost(task: ProviderCostCacheableTask, forceProviderRefresh: boolean) {
  if (forceProviderRefresh) return false;
  if (!isTerminalLocalStatus(task.local_status)) return false;
  if (FINAL_PROVIDER_COST_STATUSES.has(task.provider_cost_status || '')) return true;
  return hasPersistedProviderCharge(task);
}

function normalizeCurrency(value: unknown) {
  if (typeof value !== 'string') return null;
  const currency = value.trim().toUpperCase();
  if (!currency) return null;
  if (!/^[A-Z0-9_-]{2,32}$/.test(currency)) return null;
  return currency;
}

function parseJsonRecord(value: string | null | undefined) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function normalizeActualCost(value: unknown) {
  const amount = typeof value === 'number'
    ? value
    : (typeof value === 'string' && value.trim() ? Number(value) : NaN);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return amount;
}

function toAmountMicros(actualCost: number) {
  return Math.round(actualCost * 1_000_000);
}

function normalizeBillingTime(value: unknown) {
  const numericValue = typeof value === 'number'
    ? value
    : (typeof value === 'string' && value.trim() ? Number(value.trim()) : NaN);
  if (!Number.isFinite(numericValue) || numericValue <= 0) return null;
  return Math.floor(numericValue);
}

function billingTimeToDate(value: number | null) {
  if (!value) return null;
  const date = new Date(value * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

function stringifySnapshot(value: unknown) {
  if (value === undefined) return undefined;
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function addProviderBillingUpdate(
  updateData: Prisma.VideoTaskUncheckedUpdateInput,
  statusResult: ProviderBillingStatus,
) {
  const currency = normalizeCurrency(statusResult.currency_or_credit_type);
  const actualCost = normalizeActualCost(statusResult.actual_cost);
  const billingTime = normalizeBillingTime(statusResult.billing_time);
  const amountMicros = actualCost === null ? null : toAmountMicros(actualCost);

  if (statusResult.usage !== undefined) {
    updateData.provider_usage_snapshot = stringifySnapshot(statusResult.usage);
  }
  if (statusResult.billing_status) {
    updateData.provider_billing_status = statusResult.billing_status;
  }
  if (billingTime !== null) {
    updateData.provider_billing_time = billingTimeToDate(billingTime);
  }
  if (statusResult.client_request_id) {
    updateData.provider_client_request_id = statusResult.client_request_id;
  }
  if (currency) {
    updateData.provider_cost_currency = currency;
  }
  if (amountMicros !== null) {
    updateData.provider_official_amount_micros = amountMicros;
    updateData.provider_final_amount_micros = amountMicros;
  }
}

function comparableValue(value: unknown) {
  if (value instanceof Date) return value.getTime();
  return value ?? null;
}

function hasVideoTaskUpdateChanges(
  task: VideoTask,
  updateData: Prisma.VideoTaskUncheckedUpdateInput,
) {
  const taskRecord = task as unknown as Record<string, unknown>;
  const updateRecord = updateData as Record<string, unknown>;

  return VIDEO_TASK_UPDATE_KEYS.some((key) => {
    if (!Object.prototype.hasOwnProperty.call(updateRecord, key)) return false;
    const nextValue = updateRecord[key];
    if (nextValue === undefined) return false;
    return comparableValue(taskRecord[key]) !== comparableValue(nextValue);
  });
}

function buildProviderReportedCharge(statusResult: ProviderBillingStatus) {
  const actualCost = normalizeActualCost(statusResult.actual_cost);
  const currency = normalizeCurrency(statusResult.currency_or_credit_type);
  if (actualCost === null || !currency) return null;

  const billingStatus = typeof statusResult.billing_status === 'string'
    ? statusResult.billing_status
    : null;
  const billingTime = normalizeBillingTime(statusResult.billing_time);
  const clientRequestId = typeof statusResult.client_request_id === 'string'
    ? statusResult.client_request_id
    : null;
  const providerTaskId = typeof statusResult.provider_task_id === 'string'
    ? statusResult.provider_task_id
    : null;
  const billingDate = billingTimeToDate(billingTime);

  return {
    actualCost,
    currency,
    billingStatus,
    billingTime: billingDate ?? billingTime,
    usage: statusResult.usage,
    clientRequestId,
    providerTaskId,
    raw: statusResult.raw,
  };
}

async function recordOfficialProviderCharge(
  taskId: string,
  createdBy: string | null | undefined,
  statusResult: ProviderBillingStatus,
) {
  const charge = buildProviderReportedCharge(statusResult);
  if (!charge) return;

  await prisma.$transaction(async (tx) => {
    const freshTask = await tx.videoTask.findUnique({ where: { id: taskId } });
    if (!freshTask) return;
    await recordProviderReportedCharge(tx, freshTask, charge, createdBy || null);
  });
}

export async function settleTask(
  taskId: string,
  userId: string,
  frozenAmount: number,
  terminalStatus: string,
  transaction?: Prisma.TransactionClient,
) {
  const settle = async (tx: Prisma.TransactionClient) => {
    const freshTask = await tx.videoTask.findUnique({ where: { id: taskId } });
    if (!freshTask) return;
    if (await readRetry('video', taskId, tx) && (freshTask.local_status !== terminalStatus || !isTerminalLocalStatus(terminalStatus)
      || freshTask.actual_cost !== null || freshTask.refund_amount !== null)) return;
    if (freshTask.provider === 'volcengine_ark'
      && (freshTask.local_status !== terminalStatus || (freshTask.frozen_cost ?? 0) <= 0)) return;

    const effectiveFrozenAmount = Math.max(0, Number(freshTask.frozen_cost ?? frozenAmount ?? 0));
    if (effectiveFrozenAmount <= 0) {
      // Nothing frozen and already settled: a repeated finalizer must not reset the recorded cost.
      if (freshTask.actual_cost !== null || freshTask.refund_amount !== null) return;
      const settledTask = await tx.videoTask.update({
        where: { id: taskId },
        data: terminalStatus === 'succeeded'
          ? { frozen_cost: 0, actual_cost: 0 }
          : { frozen_cost: 0, actual_cost: 0, refund_amount: 0 },
      });

      await recordTaskCostSettlement(tx, settledTask, terminalStatus, userId);
      return;
    }

    if (freshTask.billing_scope === 'project' && freshTask.project_id) {
      const existingProjectSettlement = await tx.projectBudgetLedger.findUnique({
        where: { idempotency_key: `project_budget_settle:${taskId}` },
      });
      if (existingProjectSettlement) return;

      const settlement = await settleProjectTaskBudget(tx, {
        projectId: freshTask.project_id,
        taskId,
        terminalStatus,
        frozenAmount: effectiveFrozenAmount,
        freezeSnapshot: freshTask.credit_freeze_snapshot,
        operatorId: userId,
      });

      const settledTask = await tx.videoTask.update({
        where: { id: taskId },
        data: terminalStatus === 'succeeded'
          ? { frozen_cost: 0, actual_cost: settlement.actualCost }
          : { frozen_cost: 0, actual_cost: 0, refund_amount: settlement.refundedAmount },
      });

      await recordTaskCostSettlement(tx, settledTask, terminalStatus, userId);
      return;
    }

    const existingSettlement = await tx.creditLedger.findFirst({
      where: {
        related_task_id: taskId,
        type: { in: ['task_success_deduct', 'task_failed_refund'] },
      },
    });
    if (existingSettlement) return;

    const settlement = await settleTaskCredits(tx, {
      taskId,
      userId,
      terminalStatus,
      frozenAmount: effectiveFrozenAmount,
      freezeSnapshot: freshTask.credit_freeze_snapshot,
    });

    if (terminalStatus === 'succeeded') {
      const settledTask = await tx.videoTask.update({
        where: { id: taskId },
        data: { frozen_cost: 0, actual_cost: settlement.actualCost },
      });

      await tx.creditLedger.create({
        data: {
          user_id: userId,
          type: 'task_success_deduct',
          amount: -settlement.actualCost,
          balance_before: settlement.balanceBefore,
          balance_after: settlement.balanceAfter,
          frozen_before: settlement.frozenBefore,
          frozen_after: settlement.frozenAfter,
          related_task_id: taskId,
          reason: `任务成功，扣除 ${settlement.actualCost} 点`,
          metadata_json: JSON.stringify({
            allocations: settlement.allocations,
            source_metadata: parseJsonRecord(freshTask.source_metadata_json),
          }),
        },
      });

      await recordTaskCostSettlement(tx, settledTask, terminalStatus, userId);
    } else {
      const settledTask = await tx.videoTask.update({
        where: { id: taskId },
        data: { frozen_cost: 0, actual_cost: 0, refund_amount: settlement.refundedAmount },
      });

      await tx.creditLedger.create({
        data: {
          user_id: userId,
          type: 'task_failed_refund',
          amount: settlement.refundedAmount,
          balance_before: settlement.balanceBefore,
          balance_after: settlement.balanceAfter,
          frozen_before: settlement.frozenBefore,
          frozen_after: settlement.frozenAfter,
          related_task_id: taskId,
          reason: `任务${terminalStatus === 'failed' ? '失败' : '取消'}，返还冻结 ${settlement.refundedAmount} 点`,
          metadata_json: JSON.stringify({
            allocations: settlement.allocations,
            expired_closed: settlement.expiredClosedAmount,
            source_metadata: parseJsonRecord(freshTask.source_metadata_json),
          }),
        },
      });

      await recordTaskCostSettlement(tx, settledTask, terminalStatus, userId);
      if (terminalStatus === 'failed') await recordVideoRefundNotice(tx, settledTask, userId, settlement.refundedAmount, settlement.balanceAfter);
    }
  };
  if (transaction) await settle(transaction);
  else await prisma.$transaction(settle);
}

async function withLocalCacheSlot<T>(callback: () => Promise<T>) {
  if (activeLocalCacheJobs >= MAX_LOCAL_CACHE_CONCURRENCY) {
    await new Promise<void>((resolve) => {
      localCacheWaiters.push(resolve);
    });
  }

  activeLocalCacheJobs += 1;
  try {
    return await callback();
  } finally {
    activeLocalCacheJobs -= 1;
    const nextWaiter = localCacheWaiters.shift();
    if (nextWaiter) nextWaiter();
  }
}

async function cacheAndMaybeThumbnail(
  task: VideoTask,
  options: Required<Pick<FinalizeVideoTaskOptions, 'cacheOnSuccess' | 'generateThumbnail'>>
    & Pick<FinalizeVideoTaskOptions, 'cacheTimeoutMs'>,
) {
  let cacheResult: LocalVideoCacheResult | undefined;
  let thumbnailResult: EnsureTaskThumbnailResult | undefined;
  let publicDeliveryResult: PublicVideoDeliveryResult | undefined;
  let taskForThumbnail = task;

  if (task.source_type === 'customer_api') {
    return { cacheResult, thumbnailResult, publicDeliveryResult };
  }
  if (['pending', 'running'].includes(task.delivery_status || '')
    && await prisma.videoDeliveryJob.findUnique({ where: { task_id: task.id }, select: { id: true } })) {
    return { cacheResult, thumbnailResult, publicDeliveryResult };
  }

  if (options.cacheOnSuccess && task.local_status === 'succeeded' && (task.result_video_url || task.local_video_path)) {
    const trackDelivery = !task.public_video_url && task.provider === 'volcengine_ark';
    if (trackDelivery) {
      const claimed = await prisma.videoTask.updateMany({ where: {
        id: task.id,
        public_video_url: null,
        AND: [
          { OR: [{ delivery_attempts: null }, { delivery_attempts: { lt: 6 } }] },
          { OR: [{ delivery_status: null }, { delivery_status: { not: 'running' } }, { delivery_started_at: { lt: new Date(Date.now() - 10 * 60_000) } }] },
          { OR: [{ delivery_started_at: null }, { delivery_started_at: { lt: new Date(Date.now() - 30_000) } }] },
        ],
      }, data: {
        delivery_status: 'running', delivery_started_at: new Date(), delivery_error: null,
        delivery_attempts: (task.delivery_attempts || 0) + 1,
      } });
      if (!claimed.count) return { cacheResult, thumbnailResult, publicDeliveryResult };
    }
    try {
    cacheResult = await withLocalCacheSlot(() => cacheTaskVideoToLocal({
      id: task.id,
      provider: task.provider,
      model: task.model,
      local_status: task.local_status,
      provider_task_id: task.provider_task_id,
      result_video_url: task.result_video_url,
      result_last_frame_url: task.result_last_frame_url,
      local_video_path: task.local_video_path,
    }, { timeoutMs: task.model === 'doubao-seedance-2-5-260628' ? Math.max(options.cacheTimeoutMs || 0, 180_000) : options.cacheTimeoutMs }));

    if (cacheResult.success && cacheResult.local_video_path) {
      taskForThumbnail = {
        ...task,
        local_video_path: cacheResult.local_video_path,
        result_video_url: cacheResult.result_video_url || task.result_video_url,
        result_last_frame_url: cacheResult.result_last_frame_url || task.result_last_frame_url,
      };

      publicDeliveryResult = await ensurePublicVideoDelivery({
        ...taskForThumbnail,
        public_video_url: task.public_video_url,
        public_video_storage_provider: task.public_video_storage_provider,
        public_video_storage_key: task.public_video_storage_key,
        public_video_file_size: task.public_video_file_size,
        public_video_cached_at: task.public_video_cached_at,
      });
      if (publicDeliveryResult && !publicDeliveryResult.success) {
        console.warn('[VideoFinalizer] Public video delivery not ready:', {
          taskId: task.id,
          storageProvider: publicDeliveryResult.storage_provider,
          fallback: publicDeliveryResult.fallback ?? false,
          skipped: publicDeliveryResult.skipped ?? false,
          error: publicDeliveryResult.error,
          message: publicDeliveryResult.message,
        });
      }
    } else {
      console.warn('[VideoFinalizer] Local cache skipped:', {
        taskId: task.id,
        error: cacheResult.error,
        status: cacheResult.status,
      });
    }
    if (trackDelivery) {
      const ready = publicDeliveryResult?.success === true;
      await prisma.videoTask.update({ where: { id: task.id }, data: {
        delivery_status: ready ? 'succeeded' : 'failed',
        delivery_completed_at: ready ? new Date() : null,
        delivery_error: ready ? null : '视频已生成，但保存未完成。可重试保存，不会重新生成或再次扣点。',
      } });
    }
    } catch (error) {
      if (trackDelivery) {
        await prisma.videoTask.update({ where: { id: task.id }, data: {
          delivery_status: 'failed', delivery_error: '视频保存遇到问题，可重试保存，不会重新生成或再次扣点。',
        } });
      }
      throw error;
    }
  }

  if (options.generateThumbnail && taskForThumbnail.local_status === 'succeeded' && taskForThumbnail.source_type !== 'customer_api') {
    thumbnailResult = await ensureTaskThumbnail(taskForThumbnail, { allowRemoteFallback: true });
    if (!thumbnailResult.success) {
      console.warn('[VideoFinalizer] Thumbnail skipped:', {
        taskId: task.id,
        error: thumbnailResult.error,
      });
    }
  }

  return { cacheResult, thumbnailResult, publicDeliveryResult };
}

function h3OutputFailureRaw(task: VideoTask, cacheResult: LocalVideoCacheResult | undefined) {
  const raw = parseJsonRecord(task.raw_status_response) || {};
  return JSON.stringify({
    ...raw,
    code: 'output_download_failed',
    h3_output_cache: {
      success: false,
      error: cacheResult?.error || 'H3 output download failed',
      message: cacheResult?.message || 'H3 输出下载失败',
      status: cacheResult?.status ?? null,
    },
  });
}

function shouldSettleTerminalCosts(task: VideoTask) {
  return Boolean(task.user_id && ((task.frozen_cost ?? 0) > 0 || task.provider === H3_VIDEO_PROVIDER));
}

async function markH3OutputDownloadFailed(
  task: VideoTask,
  cacheResult: LocalVideoCacheResult | undefined,
) {
  return prisma.videoTask.update({
    where: { id: task.id },
    data: {
      provider_status: task.provider_status || 'done',
      local_status: 'failed',
      error_code: 'output_download_failed',
      error_message: cacheResult?.message || 'H3 输出下载失败，无法生成可播放视频文件。',
      raw_status_response: h3OutputFailureRaw(task, cacheResult),
      result_video_url: null,
      completed_at: task.completed_at || new Date(),
    },
  });
}

async function persistProviderStatusError(taskId: string, task: VideoTask, error: unknown) {
  const errorMessage = error instanceof Error ? error.message : String(error);
  const latestTask = await prisma.videoTask.findUnique({ where: { id: taskId } });
  if (!latestTask) return task;

  // 任务一旦已经进入终态，后续成本记录、缓存或缩略图失败不能再把它打回 running。
  if (isTerminalLocalStatus(latestTask.local_status)) {
    return latestTask;
  }

  if (latestTask.provider === 'volcengine_ark') {
    await prisma.videoTask.updateMany({
      where: { id: taskId, local_status: latestTask.local_status, updated_at: latestTask.updated_at },
      data: {
        provider_status: 'unknown',
        raw_status_response: JSON.stringify({ error: errorMessage }),
      },
    });
    return await prisma.videoTask.findUnique({ where: { id: taskId } }) || latestTask;
  }

  return prisma.videoTask.update({
    where: { id: taskId },
    data: {
      provider_status: 'unknown',
      local_status: 'running',
      raw_status_response: JSON.stringify({
        error: errorMessage,
        code: error instanceof H3RequestError ? 'h3_request_failed' : undefined,
        retryAfterSeconds: error instanceof H3RequestError ? error.retryAfterSeconds ?? null : undefined,
        retry_after_ms: error instanceof H3RequestError && error.retryAfterSeconds !== undefined
          ? Math.max(1000, Math.ceil(error.retryAfterSeconds * 1000))
          : undefined,
        h3_diagnostic: task.provider === H3_VIDEO_PROVIDER
          ? buildH3DiagnosticSnapshot({
              phase: 'status_poll_failed',
              taskId,
              jobId: task.provider_task_id || null,
              presetId: task.model || null,
              durationSec: typeof task.duration === 'number' ? task.duration : null,
              aspectRatio: task.ratio || null,
              providerStatus: 'unknown',
              localStatus: 'running',
              errorCode: error instanceof H3RequestError ? 'h3_request_failed' : 'provider_status_error',
              errorMessage,
              httpStatus: error instanceof H3RequestError ? error.statusCode ?? null : null,
              retryAfterSeconds: error instanceof H3RequestError ? error.retryAfterSeconds ?? null : null,
              raw: error instanceof H3RequestError ? error.raw : null,
            })
          : undefined,
      }),
    },
  });
}

export async function finalizeVideoTaskStatus(
  taskId: string,
  options: FinalizeVideoTaskOptions = {},
): Promise<FinalizeVideoTaskResult> {
  const forceProviderRefresh = options.forceProviderRefresh === true;
  const cacheOnSuccess = options.cacheOnSuccess !== false;
  const generateThumbnail = options.generateThumbnail !== false;
  const cacheTimeoutMs = options.cacheTimeoutMs;
  const task = await prisma.videoTask.findUnique({ where: { id: taskId } });

  if (!task) {
    return {
      task: null,
      statusRefreshed: false,
      terminal: false,
      skippedReason: 'task_not_found',
    };
  }

  if (task.local_status === 'submission_unknown' || task.error_code === 'IP_SUBMISSION_UNCONFIRMED') {
    return { task, statusRefreshed: false, terminal: false, skippedReason: 'video_submission_reconciliation_owned' };
  }
  if (['retry_wait', 'retry_submitting'].includes(task.local_status)) {
    return { task, statusRefreshed: false, terminal: false, skippedReason: 'safe_retry_background_owned' };
  }
  if (!forceProviderRefresh && task.local_status === 'succeeded' && task.delivery_status
    && await prisma.videoDeliveryJob.findUnique({ where: { task_id: taskId }, select: { id: true } })) {
    return { task, statusRefreshed: false, terminal: true, skippedReason: 'durable_video_delivery_owned' };
  }

  if (!task.provider_task_id) {
    return {
      task,
      statusRefreshed: false,
      terminal: isTerminalLocalStatus(task.local_status),
      skippedReason: 'missing_provider_task_id',
    };
  }

  if (shouldReadLocalFinalCost(task, forceProviderRefresh)) {
    const localResult = await cacheAndMaybeThumbnail(task, { cacheOnSuccess, generateThumbnail, cacheTimeoutMs });
    const refreshedTask = await prisma.videoTask.findUnique({ where: { id: taskId } });
    return {
      task: refreshedTask || task,
      statusRefreshed: false,
      terminal: isTerminalLocalStatus((refreshedTask || task).local_status),
      cacheResult: localResult.cacheResult,
      thumbnailResult: localResult.thumbnailResult,
      publicDeliveryResult: localResult.publicDeliveryResult,
    };
  }

  try {
    const statusResult = await getProviderTaskStatus(task, options.providerSignal ? { signal: options.providerSignal } : {});
    if (isTerminalLocalStatus(task.local_status) && statusResult.local_status !== task.local_status) {
      return { task, statusRefreshed: false, terminal: true, skippedReason: 'terminal_status_preserved' };
    }
    const extensionRatioFailure = isFailedSeedanceVideoExtensionRatioTask({
      provider: task.provider, local_status: statusResult.local_status,
    }, statusResult.raw);
    const retry = await readRetry('video', task.id);
    if (retry && statusResult.local_status === 'failed' && !extensionRatioFailure) {
      const failure = { ...retryFailure(statusResult.raw, 200, 'status'), providerTaskId: task.provider_task_id! };
      if (await handleVideoRetryFailure(task, failure)) {
        return { task: await prisma.videoTask.findUnique({ where: { id: task.id } }), statusRefreshed: true, terminal: false };
      }
    }
    // Success is only charged for a result we can still fetch: a provider "succeeded" whose file has already expired
    // (late recovery, long outage) becomes a refunded failure instead of a charge for nothing.
    let resultFileUnavailable = false;
    if (statusResult.local_status === 'succeeded' && task.local_status !== 'succeeded'
      && /^https?:\/\//i.test(statusResult.result_video_url || '')
      && !(task.provider === H3_VIDEO_PROVIDER && isH3InternalOutputUrl(statusResult.result_video_url))) {
      const availability = await probeResultFile(statusResult.result_video_url!);
      if (availability === 'unknown') {
        return { task, statusRefreshed: false, terminal: false, skippedReason: 'result_file_probe_deferred' };
      }
      if (availability === 'gone') {
        resultFileUnavailable = true;
        statusResult.local_status = 'failed';
      }
    }

    const updateData: Prisma.VideoTaskUncheckedUpdateInput = {
      provider_status: statusResult.provider_status,
      local_status: statusResult.local_status,
      raw_status_response: JSON.stringify(statusResult.raw),
    };
    addProviderBillingUpdate(updateData, statusResult);

    if (statusResult.result_video_url) {
      updateData.result_video_url = statusResult.result_video_url;
    } else if (task.provider === H3_VIDEO_PROVIDER && statusResult.local_status !== 'succeeded') {
      updateData.result_video_url = null;
    }
    if (statusResult.result_last_frame_url) {
      updateData.result_last_frame_url = statusResult.result_last_frame_url;
    }
    if (statusResult.provider_model && !retry) {
      updateData.model = statusResult.provider_model;
    }
    if (statusResult.seed !== undefined && !retry) {
      updateData.seed = statusResult.seed;
    }
    if (statusResult.resolution && !retry) {
      updateData.resolution = statusResult.resolution;
    }
    if (statusResult.ratio && !retry) {
      updateData.ratio = statusResult.ratio;
    }
    if (statusResult.duration !== undefined && !retry) {
      updateData.duration = statusResult.duration;
    }
    const errorMessage = extensionRatioFailure ? VIDEO_EXTENSION_RATIO_REQUIRED : normalizeProviderErrorMessage(statusResult.error_message);
    if (errorMessage) {
      const userFacingError = providerFailureUserMessage(errorMessage, {
        includeRefundText: shouldSettleTerminalCosts(task) && statusResult.local_status === 'failed',
        fallbackCode: 'PROVIDER_TASK_FAILED',
      });
      updateData.error_message = userFacingError.message;
      updateData.error_code = userFacingError.code;
    } else if (statusResult.local_status === 'succeeded'
      || (task.provider === 'volcengine_ark' && (task.error_code === 'IP_SUBMISSION_UNCONFIRMED'
        || (task.error_code === 'IP_CANCEL_UNCONFIRMED' && isTerminalLocalStatus(statusResult.local_status))))) {
      updateData.error_message = null;
      updateData.error_code = null;
    }

    if (resultFileUnavailable) {
      updateData.error_code = 'RESULT_FILE_UNAVAILABLE';
      updateData.error_message = '服务商的视频文件已过期，未能取回；预留点数已退回。';
    }
    const isTerminal = isTerminalLocalStatus(statusResult.local_status);
    if (isTerminal && !task.completed_at) {
      updateData.completed_at = new Date();
    }
    const shouldDeferH3Settlement = task.provider === H3_VIDEO_PROVIDER
      && statusResult.local_status === 'succeeded'
      && isH3InternalOutputUrl(statusResult.result_video_url);

    if (!hasVideoTaskUpdateChanges(task, updateData)) {
      if (isTerminal && !shouldDeferH3Settlement) await prisma.$transaction(tx => settleVideoCreationBatch(tx, taskId));
      if (retry && isTerminal && !shouldDeferH3Settlement) {
        if (shouldSettleTerminalCosts(task)) await settleTask(taskId, task.user_id!, task.frozen_cost || 0, task.local_status);
        await finishRetry('video', taskId, task.local_status === 'succeeded' ? 'succeeded' : 'failed');
      }
      if (!retry && task.provider !== 'volcengine_ark' && isTerminal && !shouldDeferH3Settlement
        && task.user_id && (task.frozen_cost ?? 0) > 0) {
        // Terminal but still frozen: settlement was interrupted before it committed.
        await settleTask(taskId, task.user_id, task.frozen_cost ?? 0, task.local_status);
      }
      if (task.provider === 'volcengine_ark' && isTerminalLocalStatus(task.local_status)) {
        if (shouldSettleTerminalCosts(task)) {
          await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, task.local_status);
        }
        const localResult = await cacheAndMaybeThumbnail(task, { cacheOnSuccess, generateThumbnail, cacheTimeoutMs });
        return { task: await prisma.videoTask.findUnique({ where: { id: taskId } }) || task,
          statusRefreshed: true, terminal: true, ...localResult };
      }
      if (shouldDeferH3Settlement) {
        const localResult = await cacheAndMaybeThumbnail(task, { cacheOnSuccess, generateThumbnail, cacheTimeoutMs });
        if (localResult.cacheResult?.success !== true) {
          const failedTask = await markH3OutputDownloadFailed(task, localResult.cacheResult);
          if (shouldSettleTerminalCosts(task)) {
            await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, 'failed');
          }
          return {
            task: failedTask,
            statusRefreshed: true,
            terminal: true,
            cacheResult: localResult.cacheResult,
            thumbnailResult: localResult.thumbnailResult,
            publicDeliveryResult: localResult.publicDeliveryResult,
          };
        }
        if (shouldSettleTerminalCosts(task)) {
          await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, 'succeeded');
        }
        return {
          task: await prisma.videoTask.findUnique({ where: { id: taskId } }) || task,
          statusRefreshed: true,
          terminal: true,
          cacheResult: localResult.cacheResult,
          thumbnailResult: localResult.thumbnailResult,
          publicDeliveryResult: localResult.publicDeliveryResult,
        };
      }
      return {
        task,
        statusRefreshed: true,
        terminal: isTerminalLocalStatus(task.local_status),
        skippedReason: 'unchanged_provider_status',
      };
    }

    // One guarded write for every provider: the status change and its settlement
    // commit together, and only the finalizer that observed the current row wins.
    // Callback, polling, localization and the sweeper can all arrive at once.
    const changed = await prisma.$transaction(async tx => {
      const result = await tx.videoTask.updateMany({ where: { id: taskId, local_status: task.local_status, provider_task_id: task.provider_task_id, updated_at: task.updated_at }, data: updateData });
      if (result.count && statusResult.local_status === 'succeeded') {
        await enqueueVideoDeliveryJob(taskId, {
          priority: options.delivery?.priority ?? (task.source_type === 'customer_api' ? 5 : 0),
          fromReconciliation: true, payload: { source: options.delivery?.source || 'provider_success' },
        }, tx);
      }
      if (result.count && isTerminal && !shouldDeferH3Settlement) {
        await settleVideoCreationBatch(tx, taskId);
        if (shouldSettleTerminalCosts(task)) await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, statusResult.local_status, tx);
      }
      return result;
    });
    if (!changed.count) {
      const current = await prisma.videoTask.findUnique({ where: { id: taskId } });
      return { task: current, statusRefreshed: false, terminal: isTerminalLocalStatus(current?.local_status || null), skippedReason: 'concurrent_status_change' };
    }
    if (retry && isTerminal) await finishRetry('video', task.id, statusResult.local_status === 'succeeded' ? 'succeeded' : 'failed');

    const createdBy = options.createdBy || task.user_id || task.owner_user_id || null;
    try {
      await recordOfficialProviderCharge(taskId, createdBy, statusResult);
    } catch (error) {
      console.warn('[VideoFinalizer] Provider charge record skipped:', {
        taskId,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    const updatedTask = await prisma.videoTask.findUnique({ where: { id: taskId } });
    let cacheResult: LocalVideoCacheResult | undefined;
    let thumbnailResult: EnsureTaskThumbnailResult | undefined;
    if (updatedTask && updatedTask.local_status === 'succeeded') {
      if (['pending', 'running'].includes(updatedTask.delivery_status || '')) {
        return { task: updatedTask, statusRefreshed: true, terminal: true };
      }
      const localResult = await cacheAndMaybeThumbnail(updatedTask, { cacheOnSuccess, generateThumbnail, cacheTimeoutMs });
      cacheResult = localResult.cacheResult;
      thumbnailResult = localResult.thumbnailResult;
      const publicDeliveryResult = localResult.publicDeliveryResult;
      if (shouldDeferH3Settlement && cacheResult?.success !== true) {
        const failedTask = await markH3OutputDownloadFailed(updatedTask, cacheResult);
        if (shouldSettleTerminalCosts(task)) {
          await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, 'failed');
        }
        return {
          task: failedTask,
          statusRefreshed: true,
          terminal: true,
          cacheResult,
          thumbnailResult,
          publicDeliveryResult,
        };
      }
      if (shouldDeferH3Settlement) {
        if (shouldSettleTerminalCosts(task)) {
          await settleTask(taskId, task.user_id as string, task.frozen_cost ?? 0, 'succeeded');
        }
        try {
          await recordOfficialProviderCharge(taskId, createdBy, statusResult);
        } catch (error) {
          console.warn('[VideoFinalizer] Provider charge record skipped:', {
            taskId,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
      const finalTask = await prisma.videoTask.findUnique({ where: { id: taskId } });
      return {
        task: finalTask || updatedTask || task,
        statusRefreshed: true,
        terminal: isTerminalLocalStatus((finalTask || updatedTask || task).local_status),
        cacheResult,
        thumbnailResult,
        publicDeliveryResult,
      };
    }

    const finalTask = await prisma.videoTask.findUnique({ where: { id: taskId } });
    return {
      task: finalTask || updatedTask || task,
      statusRefreshed: true,
      terminal: isTerminalLocalStatus((finalTask || updatedTask || task).local_status),
      cacheResult,
      thumbnailResult,
    };
  } catch (error) {
    console.error('[VideoFinalizer] Provider status query error:', {
      taskId,
      error: error instanceof Error ? error.message : String(error),
    });

    const retryAfterMs = error instanceof H3RequestError && error.retryAfterSeconds !== undefined
      ? Math.max(1000, Math.ceil(error.retryAfterSeconds * 1000))
      : undefined;
    const updatedTask = await persistProviderStatusError(taskId, task, error);
    return {
      task: updatedTask || task,
      statusRefreshed: false,
      terminal: isTerminalLocalStatus((updatedTask || task).local_status),
      providerError: error instanceof Error ? error.message : String(error),
      retryAfterMs,
    };
  }
}

const RESULT_FILE_PROBE_RECHECK_MS = Number(process.env.RESULT_FILE_PROBE_RECHECK_MS || 2000);
type ResultFileAvailability = 'available' | 'gone' | 'unknown';
// A 1-byte ranged GET: presigned result URLs are signed for GET, so HEAD can be refused even while the file is
// live. Only 403/404/410 twice in a row count as gone (an expired signature answers 403 "Request has expired").
async function probeResultFile(url: string): Promise<ResultFileAvailability> {
  const once = async (): Promise<ResultFileAvailability> => {
    try {
      const response = await fetch(url, { headers: { Range: 'bytes=0-0' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      await response.body?.cancel();
      if (response.ok) return 'available';
      return [403, 404, 410].includes(response.status) ? 'gone' : 'unknown';
    } catch {
      return 'unknown';
    }
  };
  const first = await once();
  if (first !== 'gone') return first;
  await new Promise(resolve => setTimeout(resolve, RESULT_FILE_PROBE_RECHECK_MS));
  return once();
}
