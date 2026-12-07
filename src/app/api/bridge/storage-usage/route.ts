import { NextRequest, NextResponse } from 'next/server';
import { getBridgeUser } from '@/lib/bridge/panel-token';
import { readBridgeStorageUsage } from '@/lib/bridge/storage-usage';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' };
export async function GET(request: NextRequest) {
  try {
    const user = await getBridgeUser(request);
    if (!user) return NextResponse.json({ ok: false, error: '请先登录 SD2' }, { status: 401, headers });
    if (request.headers.get('x-sd2-user-id') !== user.id) return NextResponse.json({ ok: false, error: '账号已切换，请重新读取' }, { status: 409, headers });
    const usage = await readBridgeStorageUsage(user.id);
    if (request.nextUrl.searchParams.get('schema') === '2') return NextResponse.json({ ok: true, ...usage }, { headers });
    const reviews = usage.categories.find(row => row.kind === 'reviews');
    const categories = usage.categories.filter(row => row.kind !== 'covers' && row.kind !== 'reviews').map(row =>
      row.kind === 'settings' && reviews
        ? { ...row, bytes: row.bytes + reviews.bytes, records: row.records + reviews.records }
        : row);
    return NextResponse.json({ ok: true, ...usage, categories, totalBytes: categories.reduce((sum, row) => sum + row.bytes, 0) }, { headers });
  } catch {
    return NextResponse.json({ ok: false, error: '暂时无法统计，请稍后重试' }, { status: 503, headers });
  }
}
