import {rm} from 'node:fs/promises';
import {feedbackActionJson} from '@/lib/feedback/action-request';
import {feedbackPrisma as db} from '@/lib/feedback/notification';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {machine, field, respond} from '@/lib/loop/api';
import {directory, storeMedia} from '@/lib/loop/media';
import {done, key, loadRequest, owner, saveRequest, uid, type LoopRequest} from '@/lib/loop/store';

function parseOptions(value: unknown) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { throw new FeedbackFlowError('options 需要 JSON 数组',400); }
  }
  if (!Array.isArray(value) || value.length > 8) throw new FeedbackFlowError('最多 8 个选项',400);
  const options = value.map(item => ({id:field(item?.id,64,'id'),label:field(item?.label,48,'label')}));
  if (new Set(options.map(item => item.id)).size !== options.length) throw new FeedbackFlowError('选项 ID 重复',400);
  return options;
}

export function POST(request: Request) {
  return respond(async () => {
    machine(request);
    const dedup = request.headers.get('idempotency-key');
    const id = dedup ? key('request:' + field(dedup,128,'Idempotency-Key')) : uid();
    await owner(db);
    if (dedup && await db.notification.findUnique({where:{id}, select:{id:true}})) {
      await loadRequest(db,id);
      return {id, duplicate:true};
    }
    let form: FormData | undefined;
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      const size = Number(request.headers.get('content-length'));
      if (!size || size > 64000000) throw new FeedbackFlowError('需要 Content-Length，整单最多 64 MB',413);
      form = await request.formData().catch(() => {throw new FeedbackFlowError('表单无效',400);});
    }
    const data: Record<string,unknown> = form ? Object.fromEntries(form) : await feedbackActionJson(request);
    const {kind} = data;
    if (kind !== 'decision' && kind !== 'hands' && kind !== 'fyi') throw new FeedbackFlowError('kind 无效',400);
    const options = parseOptions(data.options ?? []);
    if (kind === 'hands') {
      if (options.some(item => item.id === done.id && item.label !== done.label)) throw new FeedbackFlowError('done 保留给「好了」',400);
      if (!options.some(item => item.id === done.id)) options.unshift(done);
    }
    const recommended = data.recommended ? field(data.recommended,64,'recommended') : undefined;
    if (recommended && !options.some(item => item.id === recommended)) throw new FeedbackFlowError('推荐项不存在',400);
    const req: LoopRequest = {id, kind, project:field(data.project,80,'project'), title:field(data.title,160,'title'),
      body:data.body ? field(data.body,8000,'body') : '', options, recommended, images:[]};
    if (!form && (data.images || data.video)) throw new FeedbackFlowError('媒体需用 multipart 上传',400);
    if (form) {
      const images = [...form.getAll('images'),...form.getAll('images[]')];
      if (form.getAll('video').length > 1) throw new FeedbackFlowError('只支持一个视频',400);
      try { await storeMedia(req, images, form.get('video')); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new FeedbackFlowError('相同请求处理中',409);
        if (error instanceof FeedbackFlowError && images.length <= 8)
          await rm(directory(id), {recursive:true,force:true});
        throw error;
      }
    }
    await db.$transaction(tx => saveRequest(tx,req));
    return {id, queued:true};
  });
}
