import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { field, respond } from '@/lib/loop/api';
import { owner, type Tx } from '@/lib/loop/store';
import { feedbackActionJson } from '@/lib/feedback/action-request';
import { attachmentSelect, feedbackAttachmentStillValid, readFeedbackImage } from '@/lib/feedback/attachments';
import { adminLink, change, notice, readWork, scope, thread, type Work } from '@/lib/feedback/cx-work';
import { FeedbackFlowError, feedbackRoundKey, parseFeedbackRound, readFeedbackFlow } from '@/lib/feedback/flow-state';
import { markFeedbackFixed } from '@/lib/feedback/lifecycle';
import { cxEnabled, feedbackConfig, feedbackPrisma as db, parseFeedbackDelivery, safeFeedbackPath } from '@/lib/feedback/notification';
import { release } from '@/lib/release';

export const dynamic = 'force-dynamic';
const active = ['sending','delivered','queued','unknown','analyzing','fixing'];
function authenticate(request: Request) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!token || !cxEnabled() || !timingSafeEqual(createHash('sha256').update(token).digest(),
    Buffer.from(process.env.SD2_FEEDBACK_CX_SHA256!, 'hex'))) throw new FeedbackFlowError('未授权',401);
}
async function context(tx:Tx, work:Work) {
  const {flow} = await readFeedbackFlow(tx,work.feedbackId);
  const ack = flow.acknowledgment;
  const feedback = await tx.feedback.findUniqueOrThrow({where:{id:work.feedbackId}});
  if (!ack || work.identity !== feedbackConfig().identity || ack.identity !== work.identity ||
      feedback.status === 'archived' || feedback.status === 'resolved' || flow.currentRound !== work.base)
    return null;
  return {feedback,flow,ack};
}
async function materials(tx:Tx, work:Work, source:NonNullable<Awaited<ReturnType<typeof context>>>) {
  const {feedback,ack} = source;
  const row = await tx.notification.findUniqueOrThrow({where:{id:ack.notificationId}});
  const meta = parseFeedbackDelivery(row.metadata_json);
  if (!meta || meta.feedbackId !== feedback.id || meta.identity !== work.identity || row.status !== 'sent')
    throw new FeedbackFlowError('原通知待核对');
  const originalItems = meta.preparation?.attachments.items || [];
  const items = [...originalItems,...(work.reviewImages || [])];
  const missing = meta.preparation?.attachments.total ?? JSON.parse(feedback.image_urls_json || '[]').length;
  const review = work.base ? parseFeedbackRound((await tx.platformSetting.findUniqueOrThrow({
    where:{key:feedbackRoundKey(feedback.id,work.base)}})).value_json,feedback.id,work.base).review : null;
  return {items,brief:{id:feedback.id,run:work.run,thread,link:adminLink(feedback.id),
    page:safeFeedbackPath(feedback.pathname),task:feedback.task_id,time:feedback.created_at,
    original:feedback.content,images:items.length,originalImages:originalItems.length,unavailable:Math.max(0,missing-originalItems.length),
    review:review && {note:review.note,images:review.imageUrls.length},
    previous:work.previous,plan:work.report,decision:work.decision,reply:work.reply,approved:work.approved === true}};
}
async function next(tx:Tx, userId:string) {
  const where = {...scope,target_user_id:userId};
  const busy = await tx.notification.findFirst({where:{...where,status:{in:active}}});
  const row = busy || await tx.notification.findFirst({where:{...where,status:'pending'},orderBy:{updated_at:'asc'}});
  if (!row) return {idle:true};
  const current = (await readWork(tx,row.title))!;
  const {work} = current;
  const source = await context(tx,work);
  if (!source) {
    await change(tx,current,'stopped');
    return {idle:true};
  }
  if (busy) return {busy:true,id:work.feedbackId,run:work.run,state:work.state,updated:current.row.updated_at.getTime()};
  const {brief} = await materials(tx,work,source);
  await change(tx,current,'sending');
  return {brief};
}
async function perform(tx:Tx, input:Record<string,unknown>) {
  const actor = await owner(tx);
  if (input.thread !== thread) throw new FeedbackFlowError('目标对话不匹配',403);
  if (input.action === 'health') return {thread,version:release.version,enabled:cxEnabled()};
  if (input.action === 'next') return next(tx,actor.id);
  const id = field(input.id,80,'id');
  const current = await readWork(tx,id);
  if (!current || current.row.target_user_id !== actor.id || current.work.run !== input.run)
    throw new FeedbackFlowError('执行编号已失效');
  const {work} = current;
  if (input.action === 'status') return {state:work.state,run:work.run};
  if (input.action === 'publish' && work.state === 'retest' && work.published && work.receipt === input.build)
    return {state:work.state};
  const source = await context(tx,work);
  if (!source || !active.includes(work.state)) throw new FeedbackFlowError('原反馈或执行状态已变化，请核对原单');
  if (input.action === 'delivery') {
    if (!['sending','unknown','queued'].includes(work.state)) return {state:work.state};
    const receipt = typeof input.receipt === 'string' ? input.receipt.slice(0,128) : '';
    const state = input.state === 'blocked' ? 'blocked' :
      receipt && (input.state === 'queued' || input.state === 'delivered') ? input.state : 'unknown';
    if (state === work.state || work.state === 'queued' && state === 'unknown') return {state:work.state};
    await change(tx,current,state,{receipt});
    if (state === 'blocked') await notice(tx,work,'转交受阻','CX 明确拒绝接收，请核对后从原单继续。');
    return {state};
  }
  if (input.action === 'interrupted' && ['analyzing','fixing','delivered'].includes(work.state)) {
    const report = '原对话本轮已结束，未收到完成记录。请核实修改与发布结果后继续原单。';
    await change(tx,current,'blocked',{report});
    await notice(tx,work,'需要核对原执行',report);
    return {state:'blocked'};
  }
  if (input.action === 'start') {
    const {brief} = await materials(tx,work,source);
    if (work.state !== 'analyzing' && work.state !== 'fixing') await change(tx,current,'analyzing',{alerted:false});
    return {brief,state:work.state === 'fixing' ? 'fixing':'analyzing'};
  }
  if (!['analyzing','fixing'].includes(work.state)) throw new FeedbackFlowError('请先核对原单并开始分析');
  if (input.action === 'image') {
    const {items} = await materials(tx,work,source);
    const item = items[Number(input.index)];
    if (!item || !item.assetId || item.ownerId !== source.feedback.user_id ||
      !feedbackAttachmentStillValid(await tx.asset.findUnique({where:{id:item.assetId},select:attachmentSelect}),item))
      throw new FeedbackFlowError('原图不可用',403);
    return {item};
  }
  if (input.action === 'check') return {state:work.state,approved:work.approved === true};
  const report = field(input.report,3000,'处理说明');
  if (input.action === 'decide' || input.action === 'blocked') {
    const decide = input.action === 'decide';
    const decision = await notice(tx,work,decide ? '需要你决定':'处理受阻',report,
      decide ? [{id:'approve',label:'按建议修改'},{id:'pause',label:'暂缓'}]:[]);
    const state = decide ? 'deciding':'blocked';
    await change(tx,current,state,{decision,report,approved:false});
    return {state};
  }
  if (input.action === 'fix' && work.state === 'analyzing') {
    if (work.approved ? !work.decision || input.plan !== work.decision : input.risk !== 'local' || work.decision)
      throw new FeedbackFlowError('仅允许已确认的小修或当前明确批准的方案');
    await change(tx,current,'fixing',{alerted:false,report:work.approved ? work.report : report});
    return {state:'fixing'};
  }
  if (input.action === 'publish' && work.state === 'fixing') {
    if (report.length > 300 || /password|bearer|secret|token|密钥|密码|https?:\/\//i.test(report))
      throw new FeedbackFlowError('请提供简短公开说明');
    const [commit,build] = await Promise.all([readFile('.deployed-commit','utf8'),readFile('.next-prod/BUILD_ID','utf8')]);
    if (commit.trim() !== input.commit || build.trim() !== input.build || !/^[0-9a-f]{40}$/.test(commit.trim()))
      throw new FeedbackFlowError('正式运行版本不匹配');
    const summary = 'v' + release.version + ' · ' + report;
    await markFeedbackFixed(tx,actor.id,id,{operationId:work.run,revision:source.flow.revision,summary});
    const saved = (await readWork(tx,id))!;
    await change(tx,saved,'retest',{receipt:build.trim()});
    return {state:'retest'};
  }
  throw new FeedbackFlowError('当前阶段不能执行该操作');
}
export async function POST(request: Request) {
  let image:Parameters<typeof readFeedbackImage>[0] | undefined;
  const result = await respond(async () => {
    authenticate(request);
    const input = await feedbackActionJson(request);
    const output = await db.$transaction(tx => perform(tx,input));
    if ('item' in output) { image = output.item; return {}; }
    return output;
  });
  if (!image || !result.ok) return result;
  try {
    const buffer = await readFeedbackImage(image);
    return new NextResponse(new Uint8Array(buffer),{headers:{'Content-Type':image.mime,'Cache-Control':'no-store'}});
  } catch { return NextResponse.json({error:'原图读取失败'},{status:409}); }
}
