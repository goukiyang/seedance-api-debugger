const minute = 60_000;

function positiveInteger(name: string, fallback: number, maximum: number) {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, maximum) : fallback;
}

export function videoReconciliationPolicy() {
  return {
    deliveryTimeoutMs: positiveInteger('VIDEO_DELIVERY_TIMEOUT_MINUTES', 60, 7 * 24 * 60) * minute,
    intervalMs: positiveInteger('VIDEO_RECONCILE_INTERVAL_MINUTES', 5, 60) * minute,
    limit: positiveInteger('VIDEO_RECONCILE_BATCH_LIMIT', 50, 200),
    concurrency: positiveInteger('VIDEO_RECONCILE_CONCURRENCY', 2, 8),
    submissionTimeoutMs: positiveInteger('VIDEO_SUBMISSION_CHECK_MINUTES', 60, 48 * 60) * minute,
    submissionEscalationMs: positiveInteger('VIDEO_SUBMISSION_ESCALATE_HOURS', 48, 14 * 24) * 60 * minute,
  };
}

export const VIDEO_SUBMISSION_NEEDS_REVIEW = 'VIDEO_SUBMISSION_NEEDS_REVIEW';
export const VIDEO_SUBMISSION_ENDED = 'VIDEO_SUBMISSION_ENDED';
export const VIDEO_ENDED_WITH_LATE_RECEIPT = '原号已结束，但收到服务商迟到回执。请核对原号和结算凭证。';
export const VIDEO_WAITING_FOR_ORIGINAL = '已生成，但暂无可验证的原片。已交由值班核对。';
