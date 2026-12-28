import { preflightModel3D } from '@/lib/model3d/preflight';
import {
  apiError, apiJson, authenticateCustomerApi, CustomerApiError, isMemberApiSessionWrite, readJson, requestId,
} from '@/lib/customer-api/auth';
import { catalogResponse, catalogError } from '@/lib/model3d/catalog-response';
import { model3dRunnerStatus } from '@/lib/model3d/runner';
import { requireModel3dSchema } from '@/lib/model3d/schema';
import { model3DFileResponse } from '@/lib/model3d/storage';
import { cancelModel3DTask, createModel3DTask, inputAssets, model3dTaskView, ownModel3DTask, quoteModel3D } from '@/lib/model3d/tasks';
import { prisma } from '@/lib/prisma';

export async function handleFormLabMember3D(request: Request, userId: string) {
  let readingCatalog = false;
  try {
    if (request.method === 'GET') return apiJson({ account: userId });
    if (request.method !== 'POST' || !isMemberApiSessionWrite(request, userId)) {
      throw new CustomerApiError('ACCOUNT_CHANGED', '请在当前账号下重新打开 FormLab。', 403);
    }
    const body = await readJson(request);
    const { operation, ...input } = body;
    readingCatalog = operation === 'catalog';
    if (!['catalog', 'assets', 'quote', 'preflight', 'create', 'request', 'cancel', 'download'].includes(String(operation))) {
      throw new CustomerApiError('INVALID_ACTION', '无效的站内 3D 操作。');
    }
    const context = await authenticateCustomerApi(request, ['catalog', 'assets', 'request', 'download'].includes(String(operation))
      ? 'model3d:read' : 'model3d:write', ['model3d']);
    if (context.user.id !== userId) throw new CustomerApiError('KEY_ACCOUNT_MISMATCH', '请输入当前站内账号的 Key。', 403);
    await requireModel3dSchema();
    if (readingCatalog) return await catalogResponse('member.catalog', {
      paidGeneration: process.env.MODEL3D_DRY_RUN_ONLY === '0',
    });
    if (operation === 'assets') {
      if (!Array.isArray(input.ids) || input.ids.length > 80 || !input.ids.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,180}$/.test(id))) {
        throw new CustomerApiError('INVALID_ASSET_IDS', '图片素材编号无效。');
      }
      await inputAssets(prisma, userId, input.ids);
      return apiJson({ ok: true });
    }
    if (operation === 'preflight') return apiJson(await preflightModel3D(context, input, await model3dRunnerStatus()));
    if (operation === 'quote') {
      if (!(await model3dRunnerStatus()).online) throw new CustomerApiError('RUNNER_OFFLINE', '3D 执行端离线，请稍后再试。', 503);
      return apiJson(await quoteModel3D(context, { dryRun: true, ...input }));
    }
    if (operation === 'create') {
      const id = requestId(request.headers.get('Idempotency-Key'));
      return apiJson(await createModel3DTask(context, input, id), 202);
    }
    const task = await ownModel3DTask(context, requestId(input.id), operation !== 'cancel');
    if (operation === 'download') {
      if (task.status !== 'succeeded' || task.dry_run) {
        throw new CustomerApiError('CONTENT_NOT_READY', '原成品尚未就绪。', 409);
      }
      const file = await prisma.model3DVersion.findFirst({
        where: { task_id: task.id, owner_id: userId, format: 'glb' },
      });
      if (!file) throw new CustomerApiError('CONTENT_NOT_READY', '原成品尚未就绪。', 409);
      return model3DFileResponse(request, file, true);
    }
    return apiJson(operation === 'cancel' ? await cancelModel3DTask(context, task.id) : model3dTaskView(task));
  } catch (error) {
    return readingCatalog ? catalogError('member.catalog', error) : apiError(error);
  }
}
