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
    return NextResponse.json({ ok: true, config: safeSeedanceArkConfigDto(await getSeedanceArkApiSettings()) });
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
