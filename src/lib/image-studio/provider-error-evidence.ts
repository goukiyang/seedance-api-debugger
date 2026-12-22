import { publicPricingTaskState, studioTaskStates } from './pricing-state';
import { pendingImageResult, transportReason, imageIssue, imageReasonMessage, localImageReason, upstreamFailure } from './image-issue.cjs';
import { prisma } from '@/lib/prisma';
import type { ImageStudioTask, Prisma } from '@prisma/client';
import { readStudioAsyncReceipt, readStudioRequestReceipt } from './delivery';
import { MAX_PROVIDER_ERROR_BYTES, mergeStudioProviderErrorDiagnostics, parseStudioProviderErrorDiagnostics,
  providerErrorId, providerErrorObject, sameStudioProviderErrorBinding, sanitizeStudioProviderErrorFrozen,
  type StudioProviderErrorBinding, type StudioProviderErrorFrozen, type StudioProviderErrorObservation,
  type StudioProviderErrorReadResult } from './provider-error-diagnostics';

const PREFIX = 'image_provider_error_v1:';
type Client = Pick<Prisma.TransactionClient, 'platformSetting' | 'imageStudioTask'>;
function snapshotFor(task: ImageStudioTask): Record<string, unknown> {
  const snapshot: unknown = JSON.parse(task.snapshot_json || '{}');
  if (!providerErrorObject(snapshot)) throw new Error('provider_error_identity_invalid');
  return snapshot;
}
/** All identity comes from an independently loaded original task and its durable receipts. */
async function identityFor(task: ImageStudioTask): Promise<{ binding: StudioProviderErrorBinding; frozen: StudioProviderErrorFrozen; responseStatus?: number }> {
  const snapshot = snapshotFor(task), channel = providerErrorObject(snapshot.imageChannel) ? snapshot.imageChannel : null;
  if (!providerErrorId(task.id) || !providerErrorId(task.owner_id) || !/^[a-f0-9]{64}$/.test(task.fingerprint)) throw new Error('provider_error_identity_invalid');
  const channelId = channel ? providerErrorId(channel.channelId) : null, configRevision = channel ? providerErrorId(channel.configRevision) : null;
  if (channel && (!channelId || !configRevision)) throw new Error('provider_error_identity_invalid');
  const receipt = await readStudioRequestReceipt(task);
  if (receipt && (receipt.taskId !== task.id || receipt.ownerId !== task.owner_id || receipt.batchId !== task.batch_id
    || receipt.fingerprint !== task.fingerprint || receipt.localRequestId !== (snapshot.requestId || task.batch_id)
    || (receipt.channelId || null) !== channelId || (receipt.configRevision || null) !== configRevision
    || !providerErrorId(receipt.localRequestId))) throw new Error('provider_error_identity_invalid');
  const asyncReceipt = channel ? await readStudioAsyncReceipt(task) : null;
  return { responseStatus: receipt?.dispatchState === 'attempted' && receipt.returnedAt ? receipt.status : undefined,
    binding: { taskId: task.id, ownerId: task.owner_id, fingerprint: task.fingerprint, channelId, configRevision,
    localRequestId: receipt ? receipt.localRequestId : null, providerTaskId: asyncReceipt?.providerTaskId || null },
    frozen: sanitizeStudioProviderErrorFrozen({ model: task.model, resolution: snapshot.resolution,
      requestedRatio: task.aspect_ratio, resolvedRatio: snapshot.resolvedAspectRatio, expectedSize: task.output_size }) };
}
function sameTask(a: ImageStudioTask, b: ImageStudioTask) {
  return a.id === b.id && a.owner_id === b.owner_id && a.fingerprint === b.fingerprint && a.snapshot_json === b.snapshot_json
    && a.batch_id === b.batch_id && a.model === b.model && a.output_size === b.output_size && a.aspect_ratio === b.aspect_ratio;
}
/** Short independent CAS only. No business row is written and no ledger transaction waits on logging. */
export async function recordStudioProviderErrorDiagnostics(task: ImageStudioTask, observation: StudioProviderErrorObservation) {
  const original = await prisma.imageStudioTask.findUnique({ where: { id: task.id } });
  if (!original || !sameTask(original, task) || !task.lease_token || original.lease_token !== task.lease_token
    || original.status !== task.status || !original.lease_until || original.lease_until <= new Date()) throw new Error('provider_error_writer_stale');
  const identity = await identityFor(original);
  const key = `${PREFIX}${task.id}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const saved = await prisma.$transaction(async (tx: Client) => {
        const held = await tx.imageStudioTask.findFirst({ where: { id: original.id, owner_id: original.owner_id,
          fingerprint: original.fingerprint, snapshot_json: original.snapshot_json, status: original.status,
          lease_token: task.lease_token, lease_until: { gt: new Date() } }, select: { id: true } });
        if (!held) throw new Error('provider_error_writer_stale');
        const row = await tx.platformSetting.findUnique({ where: { key }, select: { id: true, value_json: true } });
        if (!row && observation.onlyIfRecorded) return true;
        const current = row ? parseStudioProviderErrorDiagnostics(row.value_json, identity.binding) : null;
        // Never overwrite an unreadable record: it may be an incompatible or differently bound writer.
        if (row && !current) throw new Error('provider_error_record_invalid');
        const value_json = JSON.stringify(mergeStudioProviderErrorDiagnostics(current, identity.binding, identity.frozen, observation));
        if (Buffer.byteLength(value_json) > MAX_PROVIDER_ERROR_BYTES) throw new Error('provider_error_record_oversize');
        if (!row) { await tx.platformSetting.create({ data: { key, value_json, updated_by: original.owner_id } }); return true; }
        return (await tx.platformSetting.updateMany({ where: { id: row.id, value_json: row.value_json }, data: { value_json } })).count === 1;
      }, { maxWait: 1000, timeout: 2000 });
      if (saved) return;
    } catch (error) {
      if ((error as { code?: string })?.code !== 'P2002' || attempt === 1) throw error;
    }
  }
  throw new Error('provider_error_cas_conflict');
}
/** Shared by all worker paths; diagnostics failure is isolated from original response/settlement durability. */
export function createStudioProviderErrorRecorder(task: ImageStudioTask) {
  let serial: Promise<void> = Promise.resolve();
  return (observation: StudioProviderErrorObservation): Promise<void> => {
    serial = serial.then(() => recordStudioProviderErrorDiagnostics(task, observation)).catch(() => {
      console.warn('[image-provider-error]', JSON.stringify({ taskId: task.id, code: 'capture_unavailable' }));
    });
    return serial;
  };
}
// Resolve missing public reasons on authorized rows only. Never change task or billing state.
export async function withLegacyImageReasons<T extends { id: string; status: string; error: string | null }>(rows: T[]): Promise<T[]> {
  const missing = rows.filter(row => {
    const issue = imageIssue(publicPricingTaskState(row.status), row.error);
    return issue?.message === pendingImageResult || (issue?.code === 'UNKNOWN' && row.error !== upstreamFailure);
  });
  const states = new Map(missing.map(row => [row.id, publicPricingTaskState(row.status)]));
  const ids = Array.from(states.keys());
  if (!ids.length) return rows;
  const [tasks, records] = await Promise.all([
    prisma.imageStudioTask.findMany({ where: { id: { in: ids }, status: { in: studioTaskStates(['failed', 'uncertain']) } } }),
    prisma.platformSetting.findMany({ where: { key: { in: ids.map(id => PREFIX + id) } }, select: { key: true, value_json: true } }),
  ]);
  const byKey = new Map(records.map(record => [record.key, record.value_json]));
  const reasons = new Map<string, string>();
  await Promise.all(tasks.map(async task => {
    const raw = byKey.get(PREFIX + task.id);
    const state = publicPricingTaskState(task.status);
    if (states.get(task.id) !== state) return;
    const identity = await identityFor(task).catch(() => null);
    if (!identity) return;
    const diagnostic = raw ? parseStudioProviderErrorDiagnostics(raw, identity.binding) : null;
    if (raw && (!diagnostic || diagnostic.binding.providerTaskId !== identity.binding.providerTaskId)) return;
    const last = diagnostic?.events.find(event => event.lastObservedAt === diagnostic.lastObservedAt) ?? diagnostic?.events.at(-1);
    if (last?.identityEvidence === 'conflict') return;
    if (!identity.binding.providerTaskId && identity.binding.localRequestId && (!last || last.phase === 'initial_request')) {
      if (last?.transportHttpStatus && identity.responseStatus && last.transportHttpStatus !== identity.responseStatus) return;
      const cause = imageReasonMessage(last?.providerReasonCode) ??
        imageReasonMessage(transportReason(identity.responseStatus ?? last?.transportHttpStatus)) ??
        localImageReason(last?.localCode);
      if (cause) reasons.set(task.id, imageIssue(state, cause)!.message);
      return;
    }
    if (!diagnostic) return;
    if (state === 'uncertain' && identity.binding.providerTaskId && last?.phase === 'summary'
      && last.localCode === 'async_query_interrupted' && [408, 504, 524].includes(last.transportHttpStatus ?? 0)) {
      reasons.set(task.id, localImageReason('query_timeout')!);
      return;
    }
    if (last?.phase === 'download' || last?.phase === 'validation') {
      const message = localImageReason(last.localCode);
      if (message) reasons.set(task.id, message);
      return;
    }
    if (state !== 'failed') return;
    const failure = diagnostic.events.filter(event => event.localCode === 'async_failed').at(-1);
    if (!identity.binding.providerTaskId || failure?.identityEvidence !== 'verified'
      || failure.phase !== 'summary' || failure.providerStatus !== 'failed') return;
    reasons.set(task.id, imageReasonMessage(failure.providerReasonCode) ?? upstreamFailure);
  }));
  return rows.map(row => reasons.has(row.id) ? { ...row, error: reasons.get(row.id)! } : row);
}

/** Caller performs admin authorization first. */
export async function readStudioProviderErrorDiagnostics(taskId: string): Promise<StudioProviderErrorReadResult> {
  try {
    if (!providerErrorId(taskId)) return { state: 'unavailable', diagnostics: null };
    const task = await prisma.imageStudioTask.findUnique({ where: { id: taskId } });
    if (!task) return { state: 'not_collected', diagnostics: null };
    const row = await prisma.platformSetting.findUnique({ where: { key: `${PREFIX}${task.id}` }, select: { value_json: true } });
    if (!row) return { state: 'not_collected', diagnostics: null };
    const identity = await identityFor(task);
    const diagnostics = parseStudioProviderErrorDiagnostics(row.value_json, identity.binding);
    if (!diagnostics || !sameStudioProviderErrorBinding(diagnostics.binding, identity.binding)) return { state: 'unavailable', diagnostics: null };
    // A receipt that became available later can strengthen, but never replace, the original identity.
    if (diagnostics.binding.providerTaskId !== null && diagnostics.binding.providerTaskId !== identity.binding.providerTaskId) return { state: 'unavailable', diagnostics: null };
    diagnostics.frozen = identity.frozen;
    return { state: 'recorded', diagnostics };
  } catch { return { state: 'unavailable', diagnostics: null }; }
}
