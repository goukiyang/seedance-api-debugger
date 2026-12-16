import {feedbackActionJson} from '@/lib/feedback/action-request';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {respond,viewer} from '@/lib/loop/api';
import {loadRequest,replyToLoop} from '@/lib/loop/store';

export const dynamic = 'force-dynamic';
type Context = {params: {id:string}};

export function GET(_: Request, {params}: Context) {
  return respond(async () => {
    await viewer();
    return loadRequest(db,params.id);
  });
}

export function POST(request: Request, {params}: Context) {
  return respond(async () => {
    await viewer();
    if (!request.headers.get('content-type')?.startsWith('application/json') || request.headers.get('sec-fetch-site') === 'cross-site')
      throw new FeedbackFlowError('请在原页面提交',403);
    const input = await feedbackActionJson(request);
    return db.$transaction(tx => replyToLoop(tx,params.id,input));
  });
}
