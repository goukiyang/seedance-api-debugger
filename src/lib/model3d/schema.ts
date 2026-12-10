import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { CustomerApiError } from '@/lib/customer-api/auth';

export async function model3dSchemaReady(db: Prisma.TransactionClient = prisma) {
  const rows = await db.$queryRaw<{ name: string }[]>`SELECT name FROM sqlite_master WHERE type='table' AND name IN ('Model3DTask','Model3DVersion')`;
  return rows.length === 2;
}
export async function requireModel3dSchema(db: Prisma.TransactionClient = prisma) {
  if (!await model3dSchemaReady(db)) throw new CustomerApiError('MODEL3D_NOT_READY', '3D 接口尚未启用，请稍后重试。', 503);
}
