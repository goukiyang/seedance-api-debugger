import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ApiRequest, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { inspectUpload, uploadFileHash, uploadFileVersion } from '@/lib/assets/verified-upload';
import { apiMediaRoot, privateMediaPath, publishPrivateMedia } from './private-media';
import { apiError, CustomerApiError, digest } from './auth';
import { commitVideoSaveTask } from '@/lib/video/save-lock';
import { privateApiVideoDeliveryForTask, type VideoDeliveryStageTask } from '@/lib/video/delivery-status';
import { privateFileResponse } from './file-response';

type OutputDb = Pick<Prisma.TransactionClient, 'apiRequest' | 'videoTask'>;
type OriginalReceipt = Pick<ApiRequest, 'output_bytes' | 'output_sha256' | 'output_version'>;
type OriginalTask = {
  id: string;
  source_type: string;
  user_id: string | null;
  local_video_path: string | null;
};

export async function webApiVideoResponse(request: Request, taskId: string, filename?: string) {
  try {
    const output = await apiOutputFile(taskId);
    if (!output) throw new CustomerApiError('CONTENT_UNAVAILABLE', '原视频文件暂不可用。', 409);
    return await privateFileResponse(request, output.file, output.bytes, 'video/mp4', filename, 'Cookie');
  } catch (error) {
    return apiError(error);
  }
}

export async function apiOutputFile(taskId: string, db: OutputDb = prisma) {
  const receipt = await db.apiRequest.findUnique({ where: { task_id: taskId } });
  if (!receipt?.output_bytes || !receipt.output_sha256 || !receipt.output_version) return null;
  const task = await db.videoTask.findUnique({ where: { id: taskId }, select: { id: true, local_video_path: true, user_id: true, source_type: true } });
  return task && verifyPrivateApiOriginal(task, receipt);
}

async function verifyPrivateApiOriginal(task: OriginalTask, receipt?: OriginalReceipt) {
  if (!receipt?.output_bytes || !receipt.output_sha256 || !receipt.output_version
    || !task.local_video_path || task.source_type !== 'customer_api' || !task.user_id) return null;
  const file = await privateMediaPath(task.local_video_path, digest(task.user_id));
  if (!file || await uploadFileVersion(file) !== receipt.output_version || BigInt((await fs.stat(file)).size) !== receipt.output_bytes) return null;
  return { file, bytes: Number(receipt.output_bytes), sha256: receipt.output_sha256, url: task.local_video_path };
}

export async function readPrivateApiVideoDelivery(
  task: { id: string } & Partial<Pick<VideoDeliveryStageTask, 'source_type' | 'local_status' | 'delivery_status'>>,
  db: OutputDb = prisma,
) {
  if (task.source_type !== 'customer_api') return undefined;
  const verified = task.local_status === 'succeeded' && Boolean(await apiOutputFile(task.id, db).catch(() => null));
  return privateApiVideoDeliveryForTask({ ...task, local_status: task.local_status ?? null }, verified);
}

export async function readPrivateApiVideoDeliveryPage(
  tasks: (OriginalTask & Pick<VideoDeliveryStageTask, 'local_status' | 'delivery_status'>)[],
  db: OutputDb = prisma,
) {
  const privateTasks = tasks.filter(task => task.source_type === 'customer_api');
  const readyCandidates = privateTasks.filter(task => task.local_status === 'succeeded' && task.local_video_path);
  const receipts = readyCandidates.length ? await db.apiRequest.findMany({
    where: { task_id: { in: readyCandidates.map(task => task.id) } },
    select: { task_id: true, output_bytes: true, output_sha256: true, output_version: true },
  }) : [];
  const receiptsByTask = new Map(receipts.map(receipt => [receipt.task_id, receipt]));
  const verified = new Set<string>();
  for (let start = 0; start < readyCandidates.length; start += 4) {
    await Promise.all(readyCandidates.slice(start, start + 4).map(async task => {
      const original = await verifyPrivateApiOriginal(task, receiptsByTask.get(task.id)).catch(() => null);
      if (original) verified.add(task.id);
    }));
  }
  return new Map(privateTasks.map(task => [task.id, privateApiVideoDeliveryForTask(task, verified.has(task.id))]));
}

export async function preparePrivateApiOutput(taskId: string) {
  const task = await prisma.videoTask.findUnique({ where: { id: taskId }, select: { source_type: true, user_id: true } });
  if (task?.source_type !== 'customer_api') return null;
  const receipt = await prisma.apiRequest.findUnique({ where: { task_id: taskId } });
  if (!receipt || !task.user_id || receipt.output_reserved_bytes <= BigInt(0)
    || receipt.output_reserved_bytes > BigInt(200 * 1024 * 1024)) throw new Error('API output reservation unavailable');
  return { receipt, ownerId: task.user_id, existing: await apiOutputFile(taskId),
    target: path.join(await apiMediaRoot(), `.${randomUUID()}.download`), maxBytes: Number(receipt.output_reserved_bytes) };
}

export async function finishPrivateApiOutput(task: Parameters<typeof commitVideoSaveTask>[0], ownerId: string, file: string, bytes: number) {
  const proof = await inspectUpload(file, 'video/mp4', await uploadFileHash(file), bytes);
  const saved = await publishPrivateMedia(proof, digest(ownerId), 'videos');
  await commitVideoSaveTask(task, { local_video_path: saved.url }, async tx => {
    const receipt = await tx.apiRequest.findUnique({ where: { task_id: task.id } });
    if (!receipt || receipt.output_reserved_bytes < BigInt(bytes)) throw new Error('API output exceeds reservation');
    if (receipt.output_sha256 && receipt.output_sha256 !== proof.hash) throw new Error('API original output changed');
    await tx.apiRequest.update({ where: { id: receipt.id }, data: { output_bytes: BigInt(bytes), output_sha256: proof.hash, output_version: saved.version } });
  });
  return saved.url;
}
