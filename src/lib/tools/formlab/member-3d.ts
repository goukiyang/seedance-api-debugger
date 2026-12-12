import {
  apiError, apiJson, authenticateCustomerApi, CustomerApiError, isMemberApiSessionWrite, readJson, requestId,
} from '@/lib/customer-api/auth';
import { catalog, type Model3DInput } from '@/lib/model3d/contract';
import { model3dRunnerStatus } from '@/lib/model3d/runner';
import { requireModel3dSchema } from '@/lib/model3d/schema';
import { cancelModel3DTask, createModel3DTask, inputAssets, model3dTaskView, ownModel3DTask, quoteModel3D } from '@/lib/model3d/tasks';
import { prisma } from '@/lib/prisma';

export async function handleFormLabMember3D(request: Request, userId: string) {
  try {
    if (request.method === 'GET') return apiJson({ account: userId });
    if (request.method !== 'POST' || !isMemberApiSessionWrite(request, userId)) {
      throw new CustomerApiError('ACCOUNT_CHANGED', '请在当前账号下重新打开 FormLab。', 403);
    }
    const body = await readJson(request);
    const { operation, ...input } = body;
    if (!['catalog', 'assets', 'quote', 'create', 'request', 'cancel'].includes(String(operation))) {
      throw new CustomerApiError('INVALID_ACTION', '无效的站内 3D 操作。');
    }
    const context = await authenticateCustomerApi(request, operation === 'catalog' || operation === 'assets' || operation === 'request'
      ? 'model3d:read' : 'model3d:write', ['model3d']);
    if (context.user.id !== userId) throw new CustomerApiError('KEY_ACCOUNT_MISMATCH', '请输入当前站内账号的 Key。', 403);
    await requireModel3dSchema();
    if (operation === 'catalog') return apiJson({ ...catalog, runner: await model3dRunnerStatus() });
    if (operation === 'assets') {
      if (!Array.isArray(input.ids) || input.ids.length > 80 || !input.ids.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,180}$/.test(id))) {
        throw new CustomerApiError('INVALID_ASSET_IDS', '图片素材编号无效。');
      }
      await inputAssets(prisma, userId, input.ids);
      return apiJson({ ok: true });
    }
    if (operation === 'quote') {
      if (!(await model3dRunnerStatus()).online) throw new CustomerApiError('RUNNER_OFFLINE', '3D 执行端离线，请稍后演练。', 503);
      return apiJson(await quoteModel3D(context, { ...input, dryRun: true }));
    }
    if (operation === 'create') {
      const id = requestId(request.headers.get('Idempotency-Key'));
      const quote = typeof input.quoteId === 'string' ? await prisma.apiQuote.findFirst({
        where: { id: input.quoteId, customer_id: context.customer.id, product: 'model3d' },
        select: { input_json: true },
      }) : null;
      // Member quotes are immutable. Check the stored input so a paid quote cannot enter through FormLab.
      if (!quote || (JSON.parse(quote.input_json) as Model3DInput).dryRun !== true) {
        throw new CustomerApiError('DRY_RUN_REQUIRED', '请选择 FormLab 的演练报价。', 403);
      }
      return apiJson(await createModel3DTask(context, input, id), 202);
    }
    const task = await ownModel3DTask(context, requestId(input.id), operation === 'request');
    if (!task.dry_run) throw new CustomerApiError('TASK_NOT_FOUND', '找不到此演练任务。', 404);
    return apiJson(operation === 'cancel' ? await cancelModel3DTask(context, task.id) : model3dTaskView(task));
  } catch (error) {
    return apiError(error);
  }
}
