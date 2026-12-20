import { videoRoute, routeModels, ROUTE_KEY, type VideoRoute } from '@/lib/integrations/seedance-route';
import { isApiKeyConfigured } from '@/lib/provider/jimeng';
import { SEEDANCE_ARK_SUBMISSIONS_ENABLED } from '@/lib/provider/seedance-ark';
import { quoteVideoPricing, videoPricingError } from '@/lib/pricing/video';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthError } from '@/lib/auth/session';
import { getAdminUser } from '@/lib/auth/api-helpers';
import { SEEDANCE_ARK_2_5_MODEL_ID } from '@/lib/provider/seedance-models';
import { SEEDANCE_ARK_API_SETTING_KEY, buildSeedanceArkSettingsPatch, getSeedanceArkApiSettings,
  isSeedanceArkApiReady, safeSeedanceArkConfigDto } from '@/lib/integrations/seedance-ark';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  try {
    await getAdminUser(request);
    return NextResponse.json({ ok: true, route: await videoRoute(), config: safeSeedanceArkConfigDto(await getSeedanceArkApiSettings()) });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: '读取方舟普通视频配置失败' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    const body = await request.json() as Record<string, unknown>;
    const saved = await prisma.$transaction(async tx => {
      const candidate = buildSeedanceArkSettingsPatch(await getSeedanceArkApiSettings(tx), body);
      if (candidate.enabled && !isSeedanceArkApiReady(candidate)) throw new Error('方舟普通视频启用前须设置完整配置和 API Key');
      if (candidate.enabled_25 && !isSeedanceArkApiReady(candidate, SEEDANCE_ARK_2_5_MODEL_ID)) {
        throw new Error('方舟普通视频 2.5 启用前须设置完整配置和 API Key');
      }
      await tx.platformSetting.upsert({ where: { key: SEEDANCE_ARK_API_SETTING_KEY },
        update: { value_json: JSON.stringify(candidate), updated_by: admin.id },
        create: { key: SEEDANCE_ARK_API_SETTING_KEY, value_json: JSON.stringify(candidate), updated_by: admin.id } });
      await tx.operationLog.create({ data: { operator_id: admin.id, action: 'seedance_ark_api_config_update',
        target_type: 'PlatformSetting', target_id: SEEDANCE_ARK_API_SETTING_KEY,
        detail: JSON.stringify({ ...safeSeedanceArkConfigDto(candidate),
          api_key_changed: typeof body.api_key === 'string' && Boolean(body.api_key.trim()), api_key_cleared: body.clear_api_key === true }) } });
      return candidate;
    });
    return NextResponse.json({ ok: true, config: safeSeedanceArkConfigDto(saved) });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Error && error.message.startsWith('方舟普通视频')) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: '保存方舟普通视频配置失败，输入已保留' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await getAdminUser(request);
    const { line, revision } = await request.json() as VideoRoute;
    if (line !== 'ark' && line !== 'overseas') throw new AuthError('请选择普通视频线路', 400);
    const route = await prisma.$transaction(async tx => {
      const previous = await videoRoute(tx);
      if (previous.revision !== revision) throw new AuthError('线路已变更，请刷新', 409);
      if (previous.line === line) return previous;
      const models = routeModels[line];
      if (line === 'ark') {
        const settings = await getSeedanceArkApiSettings(tx);
        if (!SEEDANCE_ARK_SUBMISSIONS_ENABLED || !models.every(model => isSeedanceArkApiReady(settings, model))) {
          throw new AuthError('请先配置并启用方舟 2.0 和 2.5', 409);
        }
      } else if (!isApiKeyConfigured()) throw new AuthError('海外线路未配置', 409);
      for (const model of models) {
        for (const resolution of ['480p', '720p', '1080p']) {
          for (const referenceVideo of ['none', 'present'] as const) {
            await quoteVideoPricing({ provider: 'seedance', model, resolution, duration: 4, referenceVideo, pricingPurpose: 'standard' }, tx);
          }
        }
      }
      const next = { line, revision: revision + 1 };
      const data = { value_json: JSON.stringify(next), updated_by: admin.id };
      await tx.platformSetting.upsert({ where: { key: ROUTE_KEY }, create: { key: ROUTE_KEY, ...data }, update: data });
      await tx.operationLog.create({ data: { operator_id: admin.id, action: 'ordinary_seedance_route_update',
        target_type: 'PlatformSetting', target_id: ROUTE_KEY, detail: JSON.stringify({ previous, next }) } });
      return videoRoute(tx);
    });
    return NextResponse.json({ route });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    const pricing = videoPricingError(error);
    return NextResponse.json({ error: pricing?.message || '线路切换失败，请刷新核对' }, { status: pricing?.status || 500 });
  }
}
