import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isSeedanceArkModel, isSeedanceOverseasModel, SEEDANCE_2_0_MODEL_ID, SEEDANCE_2_5_MODEL_ID,
  SEEDANCE_ARK_2_0_MODEL_ID, SEEDANCE_ARK_2_5_MODEL_ID } from '@/lib/provider/seedance-models';

export const ROUTE_KEY = 'ordinary_seedance_route_v1';
export type VideoRoute = { line: 'ark' | 'overseas'; revision: number };
export const routeModels = {
  ark: [SEEDANCE_ARK_2_0_MODEL_ID, SEEDANCE_ARK_2_5_MODEL_ID],
  overseas: [SEEDANCE_2_0_MODEL_ID, SEEDANCE_2_5_MODEL_ID],
};
export const routeChanged = '默认线路已变更，请刷新后重新报价。';

export async function videoRoute(tx: Prisma.TransactionClient = prisma): Promise<VideoRoute> {
  const row = await tx.platformSetting.findUnique({ where: { key: ROUTE_KEY }, select: { value_json: true } });
  if (!row) return { line: 'ark', revision: 0 };
  const { line, revision } = JSON.parse(row.value_json);
  if ((line !== 'ark' && line !== 'overseas') || !Number.isSafeInteger(revision)) throw new Error('普通视频线路配置不可读');
  return { line, revision };
}

export function modelOnRoute(model: string, line: VideoRoute['line']) {
  if (model === SEEDANCE_2_0_MODEL_ID || model === SEEDANCE_ARK_2_0_MODEL_ID) return routeModels[line][0];
  if (model === SEEDANCE_2_5_MODEL_ID || model === SEEDANCE_ARK_2_5_MODEL_ID) return routeModels[line][1];
  return model;
}

export function matchesRoute(model: string, route: VideoRoute) {
  return route.line === 'ark' ? isSeedanceArkModel(model) : isSeedanceOverseasModel(model);
}
