import {openAsBlob} from 'node:fs';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {viewer} from '@/lib/loop/api';
import {directory} from '@/lib/loop/media';
import {loadRequest} from '@/lib/loop/store';

export const dynamic = 'force-dynamic';
export async function GET(request: Request, {params}: {params:{id:string;file:string}}) {
  try {
    await viewer();
    const req = await loadRequest(db,params.id);
    const name = params.file;
    const type = name === 'video' && req.video ? 'video/mp4'
      : /^[0-7]$/.test(name) && req.images[Number(name)] ? 'image/' + req.images[Number(name)] : null;
    if (!type) return new Response(null,{status:404});
    const blob = await openAsBlob(directory(req.id) + '/' + name,{type});
    const headers = new Headers({'Content-Type':type,'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff','Accept-Ranges':'bytes','Content-Length':String(blob.size)});
    const range = request.headers.get('range');
    if (!range) return new Response(blob,{headers});
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0,blob.size - Number(match?.[2]));
    const end = match?.[2] && match[1] ? Math.min(blob.size-1,Number(match[2])) : blob.size-1;
    if (!match || start > end) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size}});
    headers.set('Content-Length',String(end-start+1));
    headers.set('Content-Range','bytes '+start+'-'+end+'/'+blob.size);
    return new Response(blob.slice(start,end+1,type),{status:206,headers});
  } catch (error) {
    return new Response(null,{status:error instanceof FeedbackFlowError ? error.status : 503});
  }
}
