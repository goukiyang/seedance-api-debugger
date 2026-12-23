import {digestText} from './heading';
import { feedbackPrisma as db } from '@/lib/feedback/notification';
import { HEARTBEAT, REQUEST, done, enqueue, key, loadRequest, loopScope, saveRequest, uid, type LoopRequest, type Tx } from './store';

const hour = 3600000;
const day = 24 * hour;

function notice(project: string, stopped: boolean, version = '版本未记录'): LoopRequest {
  return {id: uid(), project, kind: stopped ? 'hands' : 'fyi',
    title: [project, '运行状态', version].join(' · '),
    body: stopped ? '一小时没收到推进程序的消息。\n请看一下 Mac 是否在线。' : '推进程序恢复了。\n无需你动手。',
    images: [], options: stopped ? [done] : []};
}

export async function heartbeat(tx: Tx, project: string, version?: string) {
  const id = key('heartbeat:' + project);
  const previous = await tx.notification.findFirst({where: {...loopScope(), type: HEARTBEAT, id}});
  const now = new Date();
  const metadata_json = JSON.stringify({version});
  await tx.notification.upsert({where: {id}, create: {...loopScope(), type: HEARTBEAT, title: project, id,
    status: 'running', updated_at: now, metadata_json}, update: {status: 'running', updated_at: now, metadata_json}});
  if (previous?.status === 'stopped') await saveRequest(tx, notice(project, false, version), 'recovery');
  return {project, time: now.toISOString(), recovered: previous?.status === 'stopped'};
}

export async function schedule(now = Date.now()) {
  const { flagStalledWork } = await import('@/lib/feedback/cx-work');
  await flagStalledWork(db,now);
  const midnight = Math.floor((now + 8 * hour) / day) * day - 8 * hour;
  const stale = {...loopScope(), type: HEARTBEAT, status: 'running', updated_at: {lt: new Date(now - hour)}};
  const stopped = await db.notification.findMany({where: stale, take: 20});
  for (const row of stopped) await db.$transaction(async tx => {
    const claim = await tx.notification.updateMany({where: {...stale, id: row.id}, data: {status: 'stopped'}});
    if (claim.count) await saveRequest(tx, notice(row.title, true, JSON.parse(row.metadata_json || '{}').version));
  });

  const waiting = {...loopScope(), type: REQUEST, status: 'awaiting', read_at: null,
    created_at: {lt: new Date(now >= midnight + 9 * hour ? midnight : midnight - day)}};
  const reminders = await db.notification.findMany({where: waiting, select: {id:true}, take: 20});
  for (const row of reminders) await db.$transaction(async tx => {
    const claim = await tx.notification.updateMany({where: {...waiting, id: row.id}, data: {status: 'reminded'}});
    if (claim.count) await enqueue(tx, await loadRequest(tx, row.id), 'remind');
  });

  if (now < midnight + 18 * hour) return;
  const id = key('digest:' + midnight);
  if (await db.notification.findUnique({where: {id}, select: {id:true}})) return;
  const due = {...loopScope(), type: REQUEST, status: 'digest', created_at: {lt: new Date(midnight + 18 * hour)}};
  const rows = await db.notification.findMany({where: due, orderBy: {created_at: 'asc'}});
  if (!rows.length) return;
  const date = new Date(midnight + 8 * hour).toISOString().slice(0, 10);
  const summary = digestText(rows.map(row => JSON.parse(row.metadata_json!)), date);
  await db.$transaction(async tx => {
    const changed = await tx.notification.updateMany({where: due, data: {status: 'stored'}});
    if (changed.count !== rows.length) throw new Error('digest_changed');
    await saveRequest(tx, {id, ...summary, kind: 'fyi', images: [], options: []}, 'digest');
  });
}
