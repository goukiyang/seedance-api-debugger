import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi, apiJson, apiError } from '@/lib/customer-api/auth';
import { catalog } from '@/lib/model3d/contract';
import { model3dSettings } from '@/lib/model3d/settings';
import { model3dRunnerStatus } from '@/lib/model3d/runner';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:read', ['model3d']);
    await requireModel3dSchema();
    const settings = await model3dSettings();
    return apiJson({ ...catalog, pricing: { pointsPerCredit: settings.pointsPerCredit, dailyCredits: settings.memberDailyCredits[context.user.id] ?? settings.dailyCredits, revision: settings.revision }, runner: await model3dRunnerStatus() });
  } catch (error) { return apiError(error); }
}
