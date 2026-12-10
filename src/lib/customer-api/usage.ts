import { Prisma, type ApiCustomer } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { readCreditSummary } from '@/lib/credits/policy';
import { budgetPeriod } from './contracts';
import type { ApiTx } from './auth';
import { archivedApiVideoCharge, readArchivedApiVideoCharges } from './tasks';
import { model3dSchemaReady } from '@/lib/model3d/schema';
import { isVideoDeliveryJobExhausted } from '@/lib/video/delivery-queue';

type Client = ApiTx | typeof prisma;
export async function reservationUsage(client: Client, customerId: string, day: string, month: string) {
  const rows = await client.$queryRaw<Array<{ day_points: number; month_points: number; active: number | bigint; global_active: number | bigint }>>(Prisma.sql`
    SELECT COALESCE(SUM(CASE WHEN r.customer_id = ${customerId} AND r.day_key = ${day} THEN
      CASE WHEN s.type = 'task_failed_refund' THEN 0 WHEN s.type = 'task_success_deduct' THEN ABS(s.amount) ELSE r.reserved_points END ELSE 0 END), 0) AS day_points,
      COALESCE(SUM(CASE WHEN r.customer_id = ${customerId} AND r.month_key = ${month} THEN
      CASE WHEN s.type = 'task_failed_refund' THEN 0 WHEN s.type = 'task_success_deduct' THEN ABS(s.amount) ELSE r.reserved_points END ELSE 0 END), 0) AS month_points,
      COALESCE(SUM(CASE WHEN r.customer_id = ${customerId} AND s.type IS NULL
        AND (${archivedApiVideoCharge}) IS NULL THEN 1 ELSE 0 END), 0) AS active,
      COALESCE(SUM(CASE WHEN s.type IS NULL AND (${archivedApiVideoCharge}) IS NULL AND EXISTS (
        SELECT 1 FROM ApiCustomer c JOIN User u ON u.id = c.user_id
        WHERE c.id = r.customer_id AND u.account_type = 'external'
      ) THEN 1 ELSE 0 END), 0) AS global_active
    FROM ApiRequest r JOIN VideoTask t ON t.id = r.task_id
    LEFT JOIN CreditLedger s ON s.related_task_id = r.task_id
      AND s.type IN ('task_success_deduct', 'task_failed_refund')`);
  return { day: Number(rows[0].day_points), month: Number(rows[0].month_points), active: Number(rows[0].active), globalActive: Number(rows[0].global_active) };
}

export async function storageUsage(client: Client, customerId?: string) {
  const filter = customerId ? Prisma.sql`customer_id = ${customerId}` : Prisma.sql`customer_id IN (
    SELECT c.id FROM ApiCustomer c JOIN User u ON u.id = c.user_id WHERE u.account_type = 'external'
  )`;
  const rows = await client.$queryRaw<Array<{ total: bigint | number }>>(Prisma.sql`
    SELECT COALESCE(SUM(bytes),0) AS total FROM (
      SELECT size_bytes AS bytes FROM ApiAsset WHERE ${filter}
      UNION ALL SELECT size_bytes AS bytes FROM ApiUpload WHERE asset_id IS NULL AND released_at IS NULL AND ${filter}
      UNION ALL SELECT COALESCE(r.output_bytes, r.output_reserved_bytes) AS bytes FROM ApiRequest r
      WHERE (r.output_bytes IS NOT NULL OR NOT EXISTS (SELECT 1 FROM CreditLedger l WHERE l.related_task_id = r.task_id AND l.type = 'task_failed_refund')) AND ${filter}
    )`);
  return BigInt(rows[0].total);
}

export async function publicUsage(context: { customer: ApiCustomer; user: { id: string; account_type: string } }, cursor?: string, agentId?: string) {
  const period = budgetPeriod(context.customer.timezone);
  const usage = await reservationUsage(prisma, context.customer.id, period.day, period.month);
  const internal = context.user.account_type === 'internal';
  const creditSummary = internal ? await readCreditSummary(prisma, context.user.id) : null;
  const account = creditSummary?.account ?? await prisma.creditAccount.findUnique({ where: { user_id: context.user.id } });
  const records = await prisma.apiRequest.findMany({ where: { customer_id: context.customer.id, ...(cursor ? { id: { lt: cursor } } : {}), ...(agentId ? { agent_id: agentId } : {}) },
    orderBy: { id: 'desc' }, take: 51, include: { task: { select: { local_status: true, delivery_status: true,
      video_delivery_jobs: { select: { status: true, attempts: true, max_attempts: true }, take: 1 },
      provider_task_id: true, error_code: true } } } });
  const settlements = await prisma.creditLedger.findMany({ where: { related_task_id: { in: records.map(r => r.task_id) }, type: { in: ['task_success_deduct', 'task_failed_refund'] } }, select: { related_task_id: true, type: true, amount: true } });
  const settledTaskIds = new Set(settlements.map(ledger => ledger.related_task_id));
  const archivedCharges = await readArchivedApiVideoCharges(records
    .filter(record => record.task.local_status === 'succeeded' && !settledTaskIds.has(record.task_id)).map(record => record.id));
  return { balance_points: account?.balance ?? 0, frozen_points: creditSummary?.frozen_credits ?? account?.frozen_credits ?? 0,
    available_points: creditSummary?.available ?? Math.max(0, (account?.balance ?? 0) - (account?.frozen_credits ?? 0)), timezone: context.customer.timezone,
    day: period.day, month: period.month, day_used_points: usage.day, month_used_points: usage.month,
    day_remaining_points: internal || context.customer.daily_points == null ? null : Math.max(0, context.customer.daily_points - usage.day),
    month_remaining_points: internal || context.customer.monthly_points == null ? null : Math.max(0, context.customer.monthly_points - usage.month),
    active_requests: usage.active, storage_bytes: String(await storageUsage(prisma, context.customer.id)),
    records: records.slice(0, 50).map(r => {
      const s = settlements.find(l => l.related_task_id === r.task_id);
      const archivedCharge = archivedCharges.get(r.id);
      return {
      id: r.id, request_id: r.request_id, agent_id: r.agent_id, key_id: r.key_id,
      status: r.task.local_status === 'submitted' && !r.task.provider_task_id ? 'submission_unconfirmed' : r.task.local_status,
      delivery_status: r.output_bytes ? 'succeeded' : r.task.video_delivery_jobs[0]?.status ?? r.task.delivery_status,
      review_required: r.task.local_status === 'submitted' && !r.task.provider_task_id
        && (r.task.error_code === 'IP_SUBMISSION_UNCONFIRMED' || Date.now() - r.created_at.getTime() >= 5 * 60_000)
        || !r.output_bytes && isVideoDeliveryJobExhausted(r.task.video_delivery_jobs[0]),
      reserved_points: r.reserved_points,
      charged_points: s?.type === 'task_success_deduct' ? Math.abs(s.amount) : archivedCharge ?? 0,
      fee_status: s ? s.type === 'task_success_deduct' ? 'charged' : 'refunded' : archivedCharge !== undefined ? 'charged' : 'reserved',
      ...(archivedCharge !== undefined ? { settlement_source: 'archived_test_receipt' } : {}),
      created_at: r.created_at.toISOString() }; }),
    next_cursor: records.length > 50 ? records[49].id : null,
    image_records: await imageUsageRecords(context.customer.id, context.user.id, agentId),
    model3d_records: await model3dUsageRecords(context.customer.id, context.user.id, agentId) };
}

/** Image requests share the customer's account; each record is one site image batch. */
async function imageUsageRecords(customerId: string, userId: string, agentId?: string) {
  const rows = await prisma.apiImageRequest.findMany({ where: { customer_id: customerId, ...(agentId ? { agent_id: agentId } : {}) },
    orderBy: { id: 'desc' }, take: 50 });
  const tasks = rows.length ? await prisma.imageStudioTask.findMany({ where: { batch_id: { in: rows.map(r => r.batch_id) }, owner_id: userId },
    select: { id: true, batch_id: true } }) : [];
  const ledgers = tasks.length ? await prisma.creditLedger.findMany({ where: { related_task_id: { in: tasks.map(t => t.id) }, user_id: userId,
    type: 'task_success_deduct' }, select: { related_task_id: true, amount: true } }) : [];
  return rows.map(r => {
    const ids = new Set(tasks.filter(t => t.batch_id === r.batch_id).map(t => t.id));
    return { id: r.id, request_id: r.request_id, agent_id: r.agent_id, key_id: r.key_id, count: r.count, reserved_points: r.reserved_points,
      charged_points: ledgers.filter(l => l.related_task_id && ids.has(l.related_task_id)).reduce((sum, l) => sum + Math.abs(l.amount), 0),
      created_at: r.created_at.toISOString() };
  });
}

async function model3dUsageRecords(customerId: string, userId: string, agentId?: string) {
  if (!await model3dSchemaReady()) return [];
  const keys = agentId ? await prisma.apiKey.findMany({ where: { customer_id: customerId, agent_id: agentId }, select: { id: true } }) : null;
  const rows = await prisma.model3DTask.findMany({ where: { user_id: userId, ...(keys ? { key_id: { in: keys.map(key => key.id) } } : {}) },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }], take: 50 });
  return rows.map(task => ({ id: task.id, request_id: task.request_id, key_id: task.key_id, status: task.status,
    reserved_points: task.frozen_cost, charged_points: task.actual_cost ?? 0, refunded_points: task.refund_amount,
    tripo_credits: task.tripo_credits, review_required: task.review_required, dry_run: task.dry_run, created_at: task.created_at.toISOString() }));
}
