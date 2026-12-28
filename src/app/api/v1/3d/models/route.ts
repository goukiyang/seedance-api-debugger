import { requireModel3dSchema } from '@/lib/model3d/schema';
import { authenticateCustomerApi } from '@/lib/customer-api/auth';
import { catalogResponse, catalogError } from '@/lib/model3d/catalog-response';
import { model3dSettings } from '@/lib/model3d/settings';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const context = await authenticateCustomerApi(request, 'model3d:read', ['model3d']);
    await requireModel3dSchema();
    const settings = await model3dSettings();
    return await catalogResponse('models', { pricing: { pointsPerCredit: settings.pointsPerCredit, dailyCredits: settings.memberDailyCredits[context.user.id] ?? settings.dailyCredits, revision: settings.revision } });
  } catch (error) { return catalogError('models', error); }
}
