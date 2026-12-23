import type { FeedbackAttachment } from './attachments';
import { randomUUID } from 'node:crypto';
import { key, owner, saveRequest, uid, type LoopRequest, type Tx } from '@/lib/loop/store';
import { FeedbackFlowError, feedbackRoundKey, parseFeedbackRound, readFeedbackFlow } from './flow-state';
import { feedbackConfig, FEEDBACK_SITE } from './notification';

export const thread = '01a1c79d-3619-72f2-8167-e906f150efd5';
export const scope = {channel:'feedback_cx', type:'feedback_cx_v1'};
export const labels = {
  pending:'等待 Mac 领取', sending:'正在转交', queued:'已在对话排队', delivered:'已送达对话',
  unknown:'送达待核对，请勿重发', analyzing:'正在分析', deciding:'等你决定', paused:'已暂缓',
  blocked:'需要补充或处理', fixing:'正在修改', retest:'已修复，待反馈人回测',
  returned:'回测仍有问题', passed:'反馈人已通过', stopped:'已停止',
};
export type State = keyof typeof labels;
export type Work = {
  feedbackId:string; run:string; identity:string; base:number; state:State;
  receipt?:string; report?:string; decision?:string; reply?:string; approved?:boolean;
  published?:string; alerted?:boolean; previous?:string; reviewImages?:FeedbackAttachment[];
};
const workKey = (id:string) => key('sd2-feedback-cx:' + id);
export const adminLink = (id:string) => FEEDBACK_SITE + '/admin/feedback?feedbackId=' + encodeURIComponent(id);
export async function readWork(tx:Tx, id:string) {
  const row = await tx.notification.findUnique({where:{id:workKey(id)}});
  if (!row || row.channel !== scope.channel || row.type !== scope.type) return null;
  const work:Work = JSON.parse(row.metadata_json!);
  return {row,work};
}
type Current = NonNullable<Awaited<ReturnType<typeof readWork>>>;
export async function change(tx:Tx, current:Current, state:State, patch:Partial<Work> = {}) {
  const next = {...current.work,...patch,state};
  const result = await tx.notification.updateMany({
    where:{id:current.row.id,metadata_json:current.row.metadata_json,status:current.row.status},
    data:{status:state,metadata_json:JSON.stringify(next)},
  });
  if (!result.count) throw new FeedbackFlowError('工单已更新，请查看原单');
  return next;
}
export async function notice(tx:Tx, work:Work, title:string, body:string, options:LoopRequest['options'] = []) {
  const id = uid();
  const req:LoopRequest = {
    id,project:'SD2',title:'SD2 · ' + title + ' · ' + work.feedbackId.slice(-8),
    body:body + '\n原反馈 ' + adminLink(work.feedbackId),kind:options.length ? 'decision':'fyi',
    images:[],options,feedbackRun:options.length ? {id:work.feedbackId,run:work.run}:undefined,
  };
  // Results go immediately through the existing non-digest path.
  await saveRequest(tx,req,options.length ? 'initial':'recovery');
  return id;
}
export async function reserve(tx:Tx,id:string,resume?:string) {
  const actor = await owner(tx);
  const current = await readWork(tx,id);
  if (current && current.work.identity !== feedbackConfig().identity) throw new FeedbackFlowError('原处理人绑定已变化');
  if (current && !resume) return current.work;
  if (resume && (!current || current.work.run !== resume || !['paused','blocked','returned'].includes(current.work.state)))
    throw new FeedbackFlowError('请核对最新处理记录');
  const feedback = await tx.feedback.findUniqueOrThrow({where:{id}});
  const {flow} = await readFeedbackFlow(tx,id);
  if (feedback.status === 'archived' || feedback.status === 'resolved') throw new FeedbackFlowError('该反馈已处理或归档');
  if (flow.currentRound) {
    const round = await tx.platformSetting.findUniqueOrThrow({where:{key:feedbackRoundKey(id,flow.currentRound)}});
    if (parseFeedbackRound(round.value_json,id,flow.currentRound).review?.result !== 'needs_work')
      throw new FeedbackFlowError('已有修复轮次，请查看回测结果');
  }
  const work:Work = {feedbackId:id,run:randomUUID(),identity:feedbackConfig().identity,base:flow.currentRound,state:'pending'};
  if (current) {
    await tx.notification.create({data:{...scope,type:'feedback_cx_history',target_user_id:actor.id,title:id,
      status:current.work.state,metadata_json:current.row.metadata_json}});
    work.previous = current.work.report;
    await change(tx,current,'pending',{...work,approved:false,reply:undefined,decision:undefined,
      report:undefined,alerted:false,receipt:undefined,published:undefined});
  } else {
    await tx.notification.create({data:{...scope,id:workKey(id),target_user_id:actor.id,title:id,
      status:'pending',metadata_json:JSON.stringify(work)}});
  }
  return work;
}
export async function applyDecision(tx:Tx, req:LoopRequest) {
  const ref = req.feedbackRun;
  if (!ref || !req.reply) return;
  const current = await readWork(tx,ref.id);
  if (!current || current.work.run !== ref.run || current.work.state !== 'deciding' ||
      current.work.decision !== req.id || current.work.identity !== feedbackConfig().identity)
    throw new FeedbackFlowError('该方案已失效，请查看原工单');
  const {option,text} = req.reply;
  await change(tx,current,option === 'pause' ? 'paused':'pending',{
    run:randomUUID(),approved:option === 'approve',reply:option || text,receipt:undefined,alerted:false,
  });
}
export async function finishWork(tx:Tx,id:string,round:number,operation:string,summary:string) {
  const current = await readWork(tx,id);
  if (!current || current.work.base >= round) return;
  const {work} = current;
  if (work.decision && work.state === 'deciding') {
    await tx.notification.updateMany({where:{id:work.decision,channel:'loop',status:{in:['awaiting','reminded']}},data:{status:'superseded'}});
  }
  await change(tx,current,'retest',{published:summary,reviewImages:[],alerted:false});
  if (operation === work.run) await notice(tx,work,'已部署，待回测',summary);
}
export async function feedbackWorkView(tx:Tx,id:string,admin:boolean) {
  const current = await readWork(tx,id);
  if (!current) return null;
  const {work} = current;
  return admin ? {label:labels[work.state],report:work.report,
    inspect:work.alerted && ['queued','delivered','unknown','analyzing','fixing'].includes(work.state) ? work.run:null,
    resume:['paused','blocked','returned'].includes(work.state) ? work.run:null} :
    {label:['passed','returned','retest'].includes(work.state) ? labels[work.state] : '已登记处理'};
}

// The server still sees stalled work when the Mac is offline. Never renew or reissue an uncertain send.
export async function flagStalledWork(db:typeof import('./notification').feedbackPrisma,now:number) {
  const stale = await db.notification.findFirst({where:{...scope,target_user_id:feedbackConfig().recipientId,
    status:{in:['pending','sending','unknown','queued','delivered','analyzing','fixing']},
    updated_at:{lt:new Date(now - 3600000)},NOT:{metadata_json:{contains:'"alerted":true'}}},
    orderBy:{updated_at:'asc'}});
  if (!stale) return;
  await db.$transaction(async tx => {
    const current = await readWork(tx,stale.title);
    if (!current || current.row.metadata_json !== stale.metadata_json || current.work.identity !== feedbackConfig().identity) return;
    const state = current.work.state === 'sending' ? 'unknown' : current.work.state;
    await change(tx,current,state,{alerted:true});
    await notice(tx,current.work,'处理进度待核对',labels[state] + '，一小时未更新。请核对原对话和 Mac 在线状态，勿重复派发。');
  });
}
