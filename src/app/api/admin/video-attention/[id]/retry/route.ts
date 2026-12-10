import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser, errorJson } from '@/lib/auth/api-helpers';
import { retryExhaustedVideoDelivery } from '@/lib/video/task-attention';

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  let admin;
  try { admin = await getAdminUser(request); } catch { return errorJson('权限不足', 403); }
  const body = await request.json();
  if (!Number.isSafeInteger(body.attempts) || !Number.isSafeInteger(body.maxAttempts) || body.attempts < body.maxAttempts) return errorJson('请重新读取原交付状态', 400);
  const result = await retryExhaustedVideoDelivery(params.id, admin.id, body.attempts, body.maxAttempts);
  return result.queued ? NextResponse.json(result) : errorJson('交付状态已变化或原文件尚不可用，请打开原任务核对', 409);
}
