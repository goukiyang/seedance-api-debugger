import type { Prisma } from '@prisma/client';
import type { UiTaskSource } from '@/lib/ui-design/task-source';
import { StudioError } from './tasks';

/**
 * Entries that generate images without a template page: no module, template, global context, skills or styles
 * are inherited, every reference is a primary reference, and the source is written into the task snapshot.
 * Each kind proves its own origin inside the admission transaction.
 */
export type StudioHeadlessSource =
  | { kind: 'ui_design'; source: UiTaskSource }
  | { kind: 'customer_api'; ownerId: string; requestId: string; customerId: string; keyId: string; agentId: string;
      onAccepted(tx: Prisma.TransactionClient, batchId: string): Promise<void> };

export function headlessFingerprint(source: StudioHeadlessSource | undefined) {
  if (!source) return {};
  return source.kind === 'ui_design'
    ? { uiDesign: { requestId: source.source.requestId } }
    : { customerApi: { requestId: source.requestId } };
}

/** The image API key and every reference must still belong to the owner when the task is accepted. */
export async function resolveCustomerApiStudioSource(source: Extract<StudioHeadlessSource, { kind: 'customer_api' }>,
  ownerId: string, body: Record<string, unknown>, tx: Prisma.TransactionClient) {
  if (source.ownerId !== ownerId || source.requestId !== body.requestId) throw new StudioError('API 来源与本次提交不匹配', 403);
  const key = await tx.apiKey.findUnique({ where: { id: source.keyId }, include: { customer: true } });
  if (!key || !key.active || key.product !== 'image' || key.expires_at <= new Date() || key.customer_id !== source.customerId
    || key.customer.user_id !== ownerId || !key.customer.read_enabled) throw new StudioError('图片 API Key 已失效，本次未受理', 403);
  const ids = Array.isArray(body.referenceIds) ? body.referenceIds as string[] : [];
  if (ids.length) {
    const owned = await tx.asset.count({ where: { id: { in: ids }, owner_id: ownerId, status: 'active', type: 'image' } });
    if (owned !== new Set(ids).size) throw new StudioError('参考图不存在或当前不可使用', 404);
  }
  return { snapshot: { version: 1, requestId: source.requestId, customerId: source.customerId, keyId: source.keyId, agentId: source.agentId } };
}
