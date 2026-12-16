import {openAsBlob} from 'node:fs';
import {feedbackConfig,feedbackPrisma as db} from '@/lib/feedback/notification';
import {DeliveryError} from '@/lib/feedback/delivery';
import {FEEDBACK_CARD_SOURCE} from '@/lib/feishu/feedback-relay';
import {processFeishuNotifications,readFeishuNotification} from '@/lib/feishu/notification-delivery';
import {prepareFeishuVideoMessage} from '@/lib/video/feishu-delivery';
import {uploadImageFeishuOriginal} from '@/lib/video/feishu-transport';
import {ACTION,CARD,VIDEO,key,loadRequest,owner,type LoopRequest,type Job} from './store';
import {directory} from './media';
import {cardText} from './heading';
import {schedule} from './schedule';

function card(req: LoopRequest, meta: Job, images: string[]) {
  const plain = (content: string) => ({tag:'plain_text',content});
  const buttons = req.options.map(option => ({
    tag:'button', type:req.recommended === option.id ? 'primary' : 'default',
    text:plain(option.label + (req.recommended === option.id ? ' · 推荐' : '')),
    value:{source:FEEDBACK_CARD_SOURCE,action:ACTION,jobId:meta.uuid,nonce:meta.nonce,option:option.id},
  }));
  const actions = [];
  for (let i = 0; i < buttons.length; i += 3) actions.push({tag:'action',actions:buttons.slice(i,i+3)});
  if (req.kind !== 'fyi') {
    actions.push({
      tag: 'form', name: 'loop_response',
      elements: [
        {tag: 'input', name: 'reply', required: true, placeholder: plain('也可以直接写一句回复')},
        {tag: 'action', actions: [{
          tag: 'button', name: 'send_reply', action_type: 'form_submit', text: plain('发送回复'),
          value: {source: FEEDBACK_CARD_SOURCE, action: ACTION, jobId: meta.uuid, nonce: meta.nonce, mode: 'text'},
        }]},
      ],
    });
  }
  const {title, body} = cardText(req);
  const content = meta.purpose === 'remind' ? '这件事还没收到你的答复。\n请在卡片上回复。\n' + body : body;
  return JSON.stringify({
    header:{title:plain(title),template:req.kind === 'hands' ? 'orange' : 'blue'},
    elements:[
      {tag:'div',text:plain(content.slice(0,4000))},
      ...images.map((img_key,i) => ({tag:'img',img_key,preview:true,alt:plain(images.length === 1 ? '截图' : i ? '改后' : '改前'),mode:'fit_horizontal'})),
      ...actions,
    ],
  });
}

async function prepare(meta: Job, token: string): Promise<Job> {
  if (meta.prepared) return meta;
  const req = await loadRequest(db,meta.requestId);
  const root = directory(req.id);
  if (meta.purpose === 'video') {
    const file = await openAsBlob(root + '/video',{type:'video/mp4'});
    const message = await prepareFeishuVideoMessage(token,req.id,file,req.video!.durationMs);
    return {...meta,prepared:true,message:{msgType:'media',content:JSON.stringify(message)}};
  }
  const images = await Promise.all(req.images.slice(0, 2).map(async (format, index) => {
    const image = await openAsBlob(root + '/' + index, {type: 'image/' + format});
    return uploadImageFeishuOriginal(token, image, format);
  }));
  return {...meta,prepared:true,message:{msgType:'interactive',content:card(req,meta,images)}};
}

function deliver(type: string) {
  return processFeishuNotifications<Job>({
    type, errorPrefix:type, limit: 1,
    parse(raw) {
      const meta = readFeishuNotification<Job>(raw, type === VIDEO ? 'media' : 'interactive');
      return meta && meta.uuid === key(meta.requestId + ':' + meta.purpose) ? meta : null;
    },
    prepare,
    async recipient(job,meta) {
      const user = await owner(db);
      if (user.id !== job.target_user_id || meta.identity !== feedbackConfig().identity)
        throw new DeliveryError('loop_recipient_changed',false,false);
      if (meta.purpose === 'remind' && (await loadRequest(db,meta.requestId)).reply)
        throw new DeliveryError('loop_already_answered',false,false);
      return user;
    },
  });
}

export async function processLoopDeliveries() {
  await schedule();
  const [cards,videos] = await Promise.all([deliver(CARD),deliver(VIDEO)]);
  return {cards,videos};
}
