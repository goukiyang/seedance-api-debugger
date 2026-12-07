import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { getBridgeUser, isAllowedShellOrigin } from '@/lib/bridge/panel-token';
import { DirectoryError } from '@/lib/bridge/gpt-directory';
import { readGptCovers, updateGptCovers } from '@/lib/bridge/gpt-covers';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization, X-SD2-Cover-Device' };
const limit = 155 * 1024;

async function handle(request: NextRequest, write: boolean) {
  try {
    if (process.env.SD2_GPT_COVER_SYNC !== '1') throw new DirectoryError('封面同步尚未启用', 404);
    const user = await getBridgeUser(request);
    if (!user) throw new DirectoryError('请先登录 SD2', 401);
    if (request.headers.get('x-sd2-user-id') !== user.id) throw new DirectoryError('账号已切换', 409);
    const query = request.nextUrl.searchParams;
    const scope = query.get('scope') || '';
    if (!/^[a-f0-9]{64}$/.test(scope)) throw new DirectoryError('无法确认 GPT 工作区');
    const secret = request.headers.get('x-sd2-cover-device') || '';
    if (!/^[a-f0-9]{64}$/.test(secret)) throw new DirectoryError('请先为这台设备授权当前封面库', 403);
    const deviceHash = createHash('sha256').update(secret).digest('hex');
    if (!write) {
      const payload = await readGptCovers(user.id, scope, query.getAll('id'), query.getAll('revision'), deviceHash);
      return NextResponse.json({ ok: true, userId: user.id, scope, ...payload }, { headers });
    }
    const origin = request.headers.get('origin');
    if (!origin || !isAllowedShellOrigin(origin) && origin !== request.nextUrl.origin) throw new DirectoryError('来源不允许', 403);
    if (Number(request.headers.get('content-length')) > limit || !request.body) throw new DirectoryError('封面过大', 413);
    const reader = request.body.getReader(), chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const item = await reader.read();
        if (item.done) break;
        bytes += item.value.byteLength;
        if (bytes > limit) throw new DirectoryError('封面过大', 413);
        chunks.push(item.value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new DirectoryError('封面请求无效'); }
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new DirectoryError('封面请求无效');
    return NextResponse.json({ ok: true, userId: user.id, scope, ...await updateGptCovers(user.id, scope, body, deviceHash) }, { headers });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof DirectoryError ? error.message : '封面暂未同步，请稍后重试' },
      { status: error instanceof DirectoryError ? error.status : 503, headers });
  }
}

export const GET = (request: NextRequest) => handle(request, false);
export const POST = (request: NextRequest) => handle(request, true);
