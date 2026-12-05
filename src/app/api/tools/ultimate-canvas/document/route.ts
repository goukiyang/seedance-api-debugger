import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getSession } from '@/lib/auth/session';
import { assertInternalOnly } from '@/lib/access/feature-guard';
import { prisma } from '@/lib/prisma';
import { CanvasVideoBatchError, requireCanvasVideoBatchDocumentCapability } from '@/lib/canvas-video-batches-guards';
import { CanvasReferenceError } from '@/lib/canvas-references';
import { sharedCanvasDocument } from '@/lib/canvas-collaboration';
import {
  CanvasDocumentError, MAX_CANVAS_BYTES, canvasDetail, canvasHistory,
  latestCanvasDocument, listCanvasDocuments, mutateCanvasDocument, previewCanvasRevision, readCanvasDocument, readCanvasSaveReceipt,
} from '@/lib/canvas-documents';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function json(value: unknown, status = 200) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

function failure(error: unknown) {
  if (error instanceof CanvasReferenceError) return json({ error: error.message, code: error.code }, error.status);
  if (error instanceof CanvasVideoBatchError) return json({ error: error.message, code: error.code, ...error.details }, error.status);
  if (error instanceof CanvasDocumentError) return json({ error: error.message, code: error.code, ...error.details }, error.status);
  if (error instanceof AuthError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: '画布内容不是有效 JSON', code: 'invalid_document' }, 400);
  // Prisma errors may contain snapshots; do not log their messages or request bodies.
  console.error('[UltimateCanvasDocument] Request failed', error instanceof Error ? error.name : 'UnknownError');
  return json({ error: '画布操作失败，请保留当前内容后重试' }, 500);
}

async function session(request: NextRequest) {
  const user = await getSession();
  if (!user) throw new AuthError('未登录', 401);
  const expected = request.headers.get('x-app-session-user');
  if (expected && user.id !== expected) throw new AuthError('登录账号已变化，请重新打开画布。', 409);
  assertInternalOnly(user, '外部账号无权使用无限画布。');
  return user;
}

export async function GET(request: NextRequest) {
  try {
    const user = await session(request);
    const params = request.nextUrl.searchParams;
    if (params.get('list') === '1') return json(await listCanvasDocuments(user, params));
    const documentId = params.get('document_id')?.trim();
    if (params.get('history') === '1') {
      if (!documentId) throw new AuthError('缺少 document_id', 400);
      return json(await canvasHistory(user, documentId));
    }
    const requestedProject = params.get('project_id')?.trim();
    let document;
    try {
      document = documentId ? await readCanvasDocument(user, documentId) : await latestCanvasDocument(user, requestedProject || null);
    } catch (error) {
      if (!documentId || params.has('save_receipt') || params.has('preview_revision') || !(error instanceof AuthError) || error.status !== 403) throw error;
      const result = await sharedCanvasDocument(user, documentId);
      if (!result.document || requestedProject && result.document.project_id !== requestedProject) throw new AuthError('画布不属于当前项目', 400);
      return json({ document: result.document });
    }
    if (document && requestedProject && document.project_id !== requestedProject) throw new AuthError('画布不属于当前项目', 400);
    const capabilities = (request.headers.get('x-canvas-capabilities') || '').split(',').map(item => item.trim());
    if (document) await requireCanvasVideoBatchDocumentCapability(prisma, document.id, capabilities);
    if (params.has('save_receipt')) {
      if (!documentId || !document) throw new AuthError('缺少画布', 400);
      canvasDetail(document, capabilities);
      return json({ receipt: await readCanvasSaveReceipt(user, document, params.get('save_receipt') || '') });
    }
    if (params.has('preview_revision')) {
      if (!documentId || !document) throw new AuthError('缺少画布', 400);
      canvasDetail(document, capabilities);
      const revision = params.get('preview_revision') || '';
      if (!/^\d+$/.test(revision)) throw new AuthError('版本号无效', 400);
      return json({ preview: await previewCanvasRevision(document, Number(revision)) });
    }
    return json({ document: document ? canvasDetail(document, capabilities) : null });
  } catch (error) { return failure(error); }
}

async function mutate(request: NextRequest, method: 'POST' | 'PATCH') {
  try {
    const user = await session(request);
    // JSON-in-JSON escaping may increase the wire size beyond the snapshot size.
    const maxBodyBytes = MAX_CANVAS_BYTES * 3 + 64 * 1024;
    if (Number(request.headers.get('content-length')) > maxBodyBytes) {
      throw new CanvasDocumentError('请求过大，请拆分画布后保存', 413, 'document_too_large');
    }
    const reader = request.body?.getReader();
    if (!reader) throw new AuthError('缺少请求内容', 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > maxBodyBytes) {
          await reader.cancel();
          throw new CanvasDocumentError('请求过大，请拆分画布后保存', 413, 'document_too_large');
        }
        chunks.push(chunk.value);
      }
    } finally { reader.releaseLock(); }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AuthError('请求内容必须是对象', 400);
    const capabilities = (request.headers.get('x-canvas-capabilities') || '').split(',').map(item => item.trim());
    return json(await mutateCanvasDocument(user, body as Record<string, unknown>, method, capabilities));
  } catch (error) { return failure(error); }
}

export async function POST(request: NextRequest) { return mutate(request, 'POST'); }
export async function PATCH(request: NextRequest) { return mutate(request, 'PATCH'); }
