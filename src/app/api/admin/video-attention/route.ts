import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAdminUser, errorJson } from '@/lib/auth/api-helpers';
import { VIDEO_ENDED_WITH_LATE_RECEIPT, VIDEO_SUBMISSION_ENDED } from '@/lib/video/reconciliation-policy';

export async function GET(request: NextRequest) {
  try { await getAdminUser(request); } catch { return errorJson('权限不足', 403); }
  const page = Math.max(1, Math.floor(Number(request.nextUrl.searchParams.get('page')) || 1));
  const where = { OR: [
    { local_status: 'submission_unknown' },
    { error_code: 'IP_SUBMISSION_UNCONFIRMED', local_status: { notIn: ['succeeded', 'failed', 'cancelled'] } },
    { local_status: 'succeeded', delivery_status: 'failed' },
    { local_status: 'failed', error_code: VIDEO_SUBMISSION_ENDED, error_message: VIDEO_ENDED_WITH_LATE_RECEIPT },
    { video_delivery_jobs: { some: { status: 'failed', attempts: { gte: prisma.videoDeliveryJob.fields.max_attempts } } } },
  ] };
  const [items, total] = await Promise.all([
    prisma.videoTask.findMany({ where, orderBy: [{ updated_at: 'desc' }, { id: 'desc' }], skip: (page - 1) * 30, take: 30,
      select: { id: true, provider: true, local_status: true, error_code: true, error_message: true,
        delivery_error: true, delivery_status: true, created_at: true, frozen_cost: true,
        user: { select: { name: true, username: true } }, video_delivery_jobs: { select: { id: true, status: true, attempts: true, max_attempts: true } } } }),
    prisma.videoTask.count({ where }),
  ]);
  return NextResponse.json({ items, total, page }, { headers: { 'Cache-Control': 'private, no-store' } });
}
