import { NextRequest, NextResponse } from 'next/server';
import { assertInternalOnly } from '@/lib/access/feature-guard';
import { AuthError, getSession } from '@/lib/auth/session';
import {
  canvasInvitationSettings, editSharedCanvasText, setCanvasInvitation, sharedCanvasDocument,
} from '@/lib/canvas-collaboration';
import { CanvasDocumentError, MAX_CANVAS_BYTES } from '@/lib/canvas-documents';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function respond(request: NextRequest) {
  let status = 200;
  let result: unknown;
  try {
    const user = await getSession();
    if (!user) throw new AuthError('未登录', 401);
    if (request.headers.get('x-app-session-user') !== user.id) throw new AuthError('登录账号已变化，请重新打开画布。', 409);
    assertInternalOnly(user, '外部账号无权使用无限画布。');
    const query = request.nextUrl.searchParams;
    const documentId = query.get('document_id') || '';
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(documentId)) throw new AuthError('画布编号无效', 400);
    if (request.method === 'GET') {
      const target = query.get('target_project');
      if (target && !/^[A-Za-z0-9_-]{1,160}$/.test(target)) throw new AuthError('项目编号无效', 400);
      result = target ? await sharedCanvasDocument(user, documentId, target) : await canvasInvitationSettings(user, documentId);
    } else {
      const capacity = MAX_CANVAS_BYTES * 4;
      if (Number(request.headers.get('content-length')) > capacity) throw new AuthError('输入文字过长', 413);
      const raw = await request.text();
      if (Buffer.byteLength(raw, 'utf8') > capacity) throw new AuthError('输入文字过长', 413);
      const body = JSON.parse(raw);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AuthError('画布操作无效', 400);
      if (body.action === 'text') {
        result = await editSharedCanvasText(user, documentId, body);
      } else if (['invite', 'revoke'].includes(body.action)) {
        await setCanvasInvitation(user, documentId, body.member_id, body.action === 'invite');
        result = { success: true };
      } else {
        throw new AuthError('画布操作无效', 400);
      }
    }
  } catch (error) {
    status = error instanceof AuthError ? error.status : error instanceof SyntaxError ? 400 : 500;
    result = { error: error instanceof AuthError ? error.message : status === 400 ? '画布操作无效' : '画布操作失败，请重试',
      ...(error instanceof CanvasDocumentError ? { code: error.code } : {}) };
  }
  return NextResponse.json(result, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = respond;
export const POST = respond;
