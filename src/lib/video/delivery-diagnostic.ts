export type VideoDeliveryDiagnostic = {
  stage: 'local-original' | 'object-upload' | 'record-delivery';
  code: string;
  httpStatus?: number;
  requestId?: string;
  elapsedMs: number;
};

export function videoDeliveryDiagnostic(stage: VideoDeliveryDiagnostic['stage'], error: unknown, startedAt: number): VideoDeliveryDiagnostic {
  const cause = error as {
    name?: unknown; message?: unknown; code?: unknown; cause?: { code?: unknown };
    $metadata?: { httpStatusCode?: number; requestId?: unknown };
  } | null;
  const messageCode = typeof cause?.message === 'string' && /^VIDEO_[A-Z0-9_]{1,70}$/.test(cause.message) ? cause.message : undefined;
  const candidates = [messageCode, cause?.code, cause?.cause?.code, cause?.name];
  const code = candidates.find((value): value is string =>
    typeof value === 'string' && /^(?:[A-Z][A-Z0-9_]{2,79}|[A-Z][A-Za-z0-9]{2,79}Error|AccessDenied|NoSuchBucket|SlowDown|InvalidAccessKeyId|SignatureDoesNotMatch)$/.test(value)
  );
  const id = cause?.$metadata?.requestId;
  return {
    stage, code: code || 'VIDEO_DELIVERY_ERROR', httpStatus: cause?.$metadata?.httpStatusCode,
    requestId: typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : undefined,
    elapsedMs: Date.now() - startedAt,
  };
}
