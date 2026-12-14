import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { customerApiContract } from '@/lib/customer-api/api-links';
import { isTaskHiddenFromRegularUsers } from '@/lib/tasks/retention';
import { apiError, apiJson, authenticateCustomerApi, CustomerApiError, readJson, requestId } from '@/lib/customer-api/auth';
import { normalizeVideoInput } from '@/lib/customer-api/contracts';
import { apiRequestFingerprint, availableApiModels, createApiQuote, originalApiRequest, prepareApiAdmission, rememberRejectedApiRequest, submissionRetry } from '@/lib/customer-api/admission';
import { createIpVideo } from '@/lib/video/ip-create';
import { createOrdinaryApiVideo, type CustomerVideoSource } from '@/lib/customer-api/ordinary-create.server';
import { publicVideoCreateError } from '@/lib/customer-api/video-create-errors';
import { ownApiTask, projectApiTask, recoverApiDelivery } from '@/lib/customer-api/tasks';
import { beginApiUpload, recoverApiUpload, releaseApiUpload, transferApiUpload } from '@/lib/customer-api/uploads';
import { publicUsage } from '@/lib/customer-api/usage';
import { apiOutputFile } from '@/lib/customer-api/output';
import { privateFileResponse } from '@/lib/customer-api/file-response';
import { VerifiedUploadError } from '@/lib/assets/verified-upload';
import { availableImageModels } from '@/lib/customer-api/image-contracts';
import { createApiAssetFolder, listApiAssetFolders, parseApiFolderId, renameApiAssetFolder } from '@/lib/customer-api/asset-folders';
import { PAID_GENERATION_INTENT_HEADER, PAID_GENERATION_INTENT_USER_AUTHORIZED, PAID_GENERATION_REASON_HEADER } from '@/lib/tasks/paid-generation-guard';
import { createImageQuote, imageContentFile, originalImageRequest, ownImageRequest, projectImageRequest, submitImageTask } from '@/lib/customer-api/images';
import { createApiEnhanceQuote, submitApiEnhance } from '@/lib/customer-api/enhance';

const BOTH = ['video', 'image', 'model3d'] as const;
const IMAGE = ['image'] as const;

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function handle(request: NextRequest, { params }: { params: { path: string[] } }) {
  try {
    const p = params.path, route = p.join('/'), method = request.method;
    if (route === 'openapi.json' && ['GET', 'HEAD'].includes(method)) {
      return apiJson(customerApiContract());
    }
    if (route === 'models' && method === 'GET') return apiJson({ models: await availableApiModels(await authenticateCustomerApi(request, 'models:read')) });
    if (route === 'usage' && method === 'GET') {
      const context = await authenticateCustomerApi(request, 'usage:read', BOTH);
      const cursor = request.nextUrl.searchParams.get('cursor') || undefined;
      if (cursor && !/^[a-zA-Z0-9_-]{8,128}$/.test(cursor)) throw new CustomerApiError('INVALID_CURSOR', '分页游标无效。');
      const agentId = request.nextUrl.searchParams.get('agent_id') || undefined;
      if (agentId && !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(agentId)) throw new CustomerApiError('INVALID_AGENT_ID', 'Agent 标识无效。');
      return apiJson(await publicUsage(context, cursor, agentId));
    }
    if (route === 'assets/uploads' && method === 'POST') return apiJson(await beginApiUpload(await authenticateCustomerApi(request, 'assets:write', BOTH), await readJson(request)), 201);
    if (route === 'assets/folders' && method === 'GET') {
      return apiJson({ folders: await listApiAssetFolders(await authenticateCustomerApi(request, 'content:read', BOTH)) });
    }
    if (p[0] === 'assets' && p[1] === 'folders' && (p.length === 2 && method === 'POST' || p.length === 3 && method === 'PATCH')) {
      const context = await authenticateCustomerApi(request, 'assets:write', BOTH);
      const body = await readJson(request);
      if (method === 'POST') return apiJson(await createApiAssetFolder(context, requestId(request.headers.get('idempotency-key')), body), 201);
      return apiJson(await renameApiAssetFolder(context, parseApiFolderId(p[2])!, body));
    }
    if (p[0] === 'assets' && p[1] === 'uploads' && p.length >= 3 && p.length <= 4) {
      const context = await authenticateCustomerApi(request, 'assets:write', BOTH);
      if (p.length === 3 && method === 'GET') return apiJson(await recoverApiUpload(context, p[2]));
      if (p[3] === 'transfer' && method === 'PUT') return apiJson(await transferApiUpload(context, p[2], request));
      if (p[3] === 'release' && method === 'POST') return apiJson(await releaseApiUpload(context, p[2]));
      if (['complete', 'recover'].includes(p[3]) && method === 'POST') return apiJson(await recoverApiUpload(context, p[2], p[3] === 'recover'));
    }
    if (p[0] === 'images') {
      if (route === 'images/models' && method === 'GET') return apiJson({ models: await availableImageModels(await authenticateCustomerApi(request, 'models:read', IMAGE)) });
      if (route === 'images/quotes' && method === 'POST') return apiJson(await createImageQuote(await authenticateCustomerApi(request, 'image:write', IMAGE), await readJson(request)));
      if (route === 'images/tasks' && method === 'POST') {
        const context = await authenticateCustomerApi(request, 'image:write', IMAGE);
        const id = requestId(request.headers.get('idempotency-key'));
        // Same contract as video: an API caller is a script or agent, so every paid generation is declared explicitly.
        if (request.headers.get(PAID_GENERATION_INTENT_HEADER)?.trim() !== PAID_GENERATION_INTENT_USER_AUTHORIZED
          || (request.headers.get(PAID_GENERATION_REASON_HEADER)?.trim().length ?? 0) < 8) {
          throw new CustomerApiError('PAID_GENERATION_AUTH_REQUIRED', '请按接入协议显式声明本次为已获授权的真实扣费生成。', 403);
        }
        const result = await submitImageTask(context, id, await readJson(request));
        return apiJson(await projectImageRequest(context, result.receipt), result.accepted ? 202 : 200);
      }
      if (p[1] === 'requests' && p.length === 3 && method === 'GET') {
        const context = await authenticateCustomerApi(request, 'image:read', IMAGE);
        const id = requestId(p[2]);
        const original = await originalImageRequest(context, id);
        if (original) return apiJson(await projectImageRequest(context, original));
        return apiJson({ request_id: id, status: 'not_found', message: '尚未受理此原请求号；可用同一请求号和同一内容重新提交。' }, 404);
      }
      if (p[1] === 'tasks' && p.length === 3 && method === 'GET') {
        const context = await authenticateCustomerApi(request, 'image:read', IMAGE);
        return apiJson(await projectImageRequest(context, await ownImageRequest(context, p[2])));
      }
      if (p[1] === 'tasks' && p.length === 6 && p[3] === 'images' && p[5] === 'content' && ['GET', 'HEAD'].includes(method)) {
        const context = await authenticateCustomerApi(request, 'content:read', IMAGE);
        const index = Number(p[4]);
        if (!/^\d{1,2}$/.test(p[4]) || !Number.isInteger(index)) throw new CustomerApiError('TASK_NOT_FOUND', '图片不存在。', 404);
        const file = await imageContentFile(context, await ownImageRequest(context, p[2]), index);
        return privateFileResponse(request, file.file, file.bytes, file.mime, file.filename);
      }
      throw new CustomerApiError('NOT_FOUND', '接口或请求方法不存在。', 404);
    }
    if (route === 'video/enhance/quotes' && method === 'POST') {
      return await createApiEnhanceQuote(await authenticateCustomerApi(request, 'video:write'), await readJson(request));
    }
    if (route === 'video/enhance/tasks' && method === 'POST') {
      const context = await authenticateCustomerApi(request, 'video:write');
      const id = requestId(request.headers.get('idempotency-key'));
      if (request.headers.get(PAID_GENERATION_INTENT_HEADER)?.trim() !== PAID_GENERATION_INTENT_USER_AUTHORIZED
        || (request.headers.get(PAID_GENERATION_REASON_HEADER)?.trim().length ?? 0) < 8) {
        throw new CustomerApiError('PAID_GENERATION_AUTH_REQUIRED', '请按接入协议显式声明本次为已获授权的真实扣费超分。', 403);
      }
      return await submitApiEnhance(request, context, id, await readJson(request));
    }
    if (route === 'video/quotes' && method === 'POST') return await createApiQuote(await authenticateCustomerApi(request, 'video:write'), await readJson(request));
    if (route === 'video/tasks' && method === 'POST') {
      const context = await authenticateCustomerApi(request, 'video:write');
      const id = requestId(request.headers.get('idempotency-key')), body = await readJson(request);
      if (Object.keys(body).some(k => !['quote_id', 'input', 'folder_id'].includes(k)) || typeof body.quote_id !== 'string' || body.quote_id.length > 128) throw new CustomerApiError('INVALID_INPUT', '需要 quote_id 与 input，不接受站内归属参数。');
      const input = normalizeVideoInput(body.input);
      const folderId = parseApiFolderId(body.folder_id);
      const fingerprint = apiRequestFingerprint(input) + (folderId ? ':folder:' + folderId : '');
      try {
        const prepared = await prepareApiAdmission(context, id, body.quote_id, input, fingerprint, folderId);
        if (prepared.original) return apiJson(await projectApiTask(context, prepared.original));
        const source: CustomerVideoSource = { source_type: 'customer_api', source_label: '客户 API', source_request_id: id,
          source_metadata: { customer_api: true, agent_id: context.key.agent_id, api_key_id: context.key.id } };
        const response = prepared.kind === 'ordinary'
          ? await createOrdinaryApiVideo(request, prepared.body, source, prepared.admission)
          : await createIpVideo(request, context.user, source, prepared.body, prepared.admission);
        const original = await originalApiRequest(context, id, fingerprint);
        if (original) return apiJson(await projectApiTask(context, original), 202);
        throw publicVideoCreateError(response.status, await response.json().catch(() => null), prepared.kind === 'ordinary');
      } catch (error) {
        const original = await originalApiRequest(context, id, fingerprint);
        if (original) return apiJson(await projectApiTask(context, original), 202);
        const retry = submissionRetry(error);
        if (retry && error instanceof CustomerApiError) {
          const accepted = await rememberRejectedApiRequest(context, id, fingerprint, error.code, retry);
          if (accepted) return apiJson(await projectApiTask(context, accepted), 202);
          return apiError(error, retry);
        }
        throw error;
      }
    }
    if (p[0] === 'video' && p[1] === 'requests' && p.length === 3 && method === 'GET') {
      const context = await authenticateCustomerApi(request, 'video:read');
      const id = requestId(p[2]);
      const scope = { customer_id: context.customer.id, request_id: id };
      const [original, rejected] = await prisma.$transaction([
        prisma.apiRequest.findUnique({ where: { customer_id_request_id: scope } }),
        prisma.apiRequestRejection.findUnique({ where: { customer_id_request_id: scope } }),
      ]);
      if (original) return apiJson(await projectApiTask(context, original));
      if (rejected) return apiJson({ request_id: id, status: 'rejected', code: rejected.code, retry: rejected.retry });
      return apiJson({ request_id: id, status: 'not_found', resubmit_allowed: false, message: '尚未找到原请求；不能据此换号重发。' }, 404);
    }
    if (p[0] === 'video' && p[1] === 'tasks' && p.length >= 3 && p.length <= 4) {
      const content = p[3] === 'content', recovery = p[3] === 'recover-delivery';
      const context = await authenticateCustomerApi(request, content || recovery ? 'content:read' : 'video:read');
      const receipt = await ownApiTask(context, p[2]);
      if (p.length === 3 && method === 'GET') return apiJson(await projectApiTask(context, receipt));
      if (recovery && method === 'POST') return apiJson(await recoverApiDelivery(context, receipt), 202);
      if (content && ['GET', 'HEAD'].includes(method)) {
        const task = await prisma.videoTask.findUnique({ where: { id: receipt.task_id }, select: { user_id: true, local_status: true, retention_status: true } });
        if (!task || task.user_id !== context.user.id
          || (context.user.account_type === 'internal' && isTaskHiddenFromRegularUsers(task))) {
          throw new CustomerApiError('TASK_NOT_FOUND', '任务不存在。', 404);
        }
        const file = task.local_status === 'succeeded' && await apiOutputFile(receipt.task_id);
        if (!file) throw new CustomerApiError('CONTENT_NOT_READY', '视频文件尚未准备好，请继续查询原任务。', 409);
        return privateFileResponse(request, file.file, file.bytes, 'video/mp4', `${receipt.id}.mp4`);
      }
    }
    throw new CustomerApiError('NOT_FOUND', '接口或请求方法不存在。', 404);
  } catch (error) {
    if (error instanceof VerifiedUploadError) return apiError(new CustomerApiError(error.code, '上传未完成，请检查文件并查询原上传票据。', error.status));
    return apiError(error, request.method === 'POST' && ['video/tasks', 'video/enhance/tasks'].includes(params.path.join('/'))
      && error instanceof CustomerApiError && error.code === 'RATE_LIMIT' ? 'same_request' : undefined);
  }
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const HEAD = handle;
