import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {machine, respond} from '@/lib/loop/api';
import {REQUEST,loopScope,owner,type LoopRequest} from '@/lib/loop/store';

export const dynamic = 'force-dynamic';
export function GET(request: Request) {
  return respond(async () => {
    machine(request);
    const since = new URL(request.url).searchParams.get('since') || '0';
    const after = new Date(/^\d+$/.test(since) ? Number(since) : since);
    if (!Number.isFinite(after.getTime())) throw new FeedbackFlowError('since 须为 ISO 时间或毫秒时间戳',400);
    await owner(db);
    const rows = await db.notification.findMany({where:{...loopScope(), type:REQUEST, status:'answered', read_at:{gt:after}},
      orderBy:[{read_at:'asc'},{id:'asc'}],select:{metadata_json:true}});
    const replies = rows.map(row => {
      const req: LoopRequest = JSON.parse(row.metadata_json!);
      return {id:req.id, project:req.project, kind:req.kind, ...req.reply};
    });
    return {replies, since:replies.at(-1)?.time ?? after.toISOString()};
  });
}
