import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir, writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {FeedbackFlowError} from '@/lib/feedback/flow-state';
import {videoFeishuProbe} from '@/lib/video/feishu-source';
import {VIDEO_FEISHU_MAX_BYTES} from '@/lib/video/feishu-contract';
import type {LoopRequest} from './store';

export function directory(id: string) {
  return '/data/video-api-debugger/loop/' + id;
}

export async function storeMedia(req: LoopRequest, images: FormDataEntryValue[], video: FormDataEntryValue | null) {
  if (!images.length && video === null) return;
  if (images.length > 8) throw new FeedbackFlowError('最多上传 8 张图片', 400);
  const root = directory(req.id);
  await mkdir(root, {mode: 0o700});
  for (const item of images) {
    if (typeof item === 'string' || !item.size || item.size > 10000000) throw new FeedbackFlowError('图片须小于 10 MB', 400);
    const data = Buffer.from(await item.arrayBuffer());
    const metadata = await sharp(data).metadata().catch(() => null);
    if (!metadata || !['png','jpeg','webp'].includes(metadata.format)) throw new FeedbackFlowError('请上传 PNG、JPEG 或 WebP', 400);
    await writeFile(root + '/' + req.images.length, data, {mode: 0o600, flag:'wx'});
    req.images.push(metadata.format);
  }
  if (video === null) return;
  if (typeof video === 'string' || !video.size || video.size > VIDEO_FEISHU_MAX_BYTES)
    throw new FeedbackFlowError('视频须为 30 MB 以内的 MP4', 400);
  const file = root + '/video';
  await writeFile(file, Buffer.from(await video.arrayBuffer()), {mode:0o600, flag:'wx'});
  try {
    const {stdout} = await promisify(execFile)('ffprobe', ['-v','error','-protocol_whitelist','file,pipe','-f','mov',
      '-select_streams','v:0','-show_entries','format=format_name,duration:stream=codec_type,avg_frame_rate','-of','json',file],
      {timeout:15000,maxBuffer:65536});
    const info = JSON.parse(stdout);
    const probe = videoFeishuProbe(info);
    const [num,den] = info.streams[0].avg_frame_rate.split('/').map(Number);
    const fps = num / den;
    if (!probe.supported || !Number.isFinite(fps) || fps <= 0) throw new Error();
    req.video = {durationMs: probe.durationMs, fps};
  } catch { throw new FeedbackFlowError('无法读取 MP4 视频', 400); }
}
