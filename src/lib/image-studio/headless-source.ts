import type { Prisma } from '@prisma/client';
import type { KvTaskSource } from '@/lib/zaojing-kv/task-source';
import type { UiTaskSource } from '@/lib/ui-design/task-source';
import { loadApiContext } from '@/lib/customer-api/auth';
import { StudioError } from './tasks';

/**
 * Entries that generate images without a template page: no module, template, global context, skills or styles
 * are inherited, every reference is a primary reference, and the source is written into the task snapshot.
 * Each kind proves its own origin inside the admission transaction.
 */
export type StudioHeadlessSource =
  | { kind: 'youdooart'; requestId: string }
  | { kind: 'formlab'; ownerId: string; requestId: string; inputHash: string }
  | { kind: 'ui_design'; source: UiTaskSource }
  | { kind: 'zaojing_kv'; source: KvTaskSource }
  | { kind: 'customer_api'; ownerId: string; requestId: string; customerId: string; keyId: string; agentId: string;
      onAccepted(tx: Prisma.TransactionClient, batchId: string): Promise<void> };

export function headlessFingerprint(source: StudioHeadlessSource | undefined) {
  if (!source) return {};
  if (source.kind === 'youdooart') return { youdooart: { requestId: source.requestId } };
  if (source.kind === 'formlab') return { formlab: { version: 1, requestId: source.requestId, inputHash: source.inputHash } };
  if (source.kind === 'zaojing_kv') return { zaojingKv: { requestId: source.source.requestId } };
  return source.kind === 'ui_design'
    ? { uiDesign: { requestId: source.source.requestId } }
    : { customerApi: { requestId: source.requestId } };
}

export function matchesFormLabSource(snapshot: string | null, requestId: string, inputHash?: string) {
  let value;
  try { value = JSON.parse(snapshot || '{}').formlab; } catch { return false; }
  return value?.version === 1 && value.requestId === requestId && typeof value.inputHash === 'string'
    && /^[a-f0-9]{64}$/.test(value.inputHash) && (inputHash === undefined || value.inputHash === inputHash);
}

/** The image API key and every reference must still belong to the owner when the task is accepted. */
export async function resolveCustomerApiStudioSource(source: Extract<StudioHeadlessSource, { kind: 'customer_api' }>,
  ownerId: string, body: Record<string, unknown>, tx: Prisma.TransactionClient) {
  if (source.ownerId !== ownerId || source.requestId !== body.requestId) throw new StudioError('API 来源与本次提交不匹配', 403);
  const context = await loadApiContext(tx, source.keyId, 'image:write', ['image']);
  if (context.customer.id !== source.customerId || context.user.id !== ownerId) throw new StudioError('API 来源与本次提交不匹配', 403);
  const ids = Array.isArray(body.referenceIds) ? body.referenceIds as string[] : [];
  if (ids.length) {
    const owned = await tx.asset.count({ where: { id: { in: ids }, owner_id: ownerId, status: 'active', type: 'image' } });
    if (owned !== new Set(ids).size) throw new StudioError('参考图不存在或当前不可使用', 404);
  }
  return { snapshot: { version: 1, requestId: source.requestId, customerId: source.customerId, keyId: source.keyId, agentId: source.agentId } };
}
