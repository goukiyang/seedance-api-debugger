import { loadEnvConfig } from '@next/env';

loadEnvConfig(process.cwd());

async function main() {
  const { prisma, retrySqliteBusy } = await import('../src/lib/prisma');
  const { MODEL3D_INTAKE, DEDICATED_RUNNER_ID, model3dIntake, dedicatedIntakeRecoveryBuild, dedicatedReadiness } = await import('../src/lib/model3d/intake');
  const target = process.argv[2] ?? 'status';
  if (process.argv.length > 3 || !['status', 'draining', 'dedicated', 'dedicated-paused'].includes(target)) {
    throw new Error('用法 node --import tsx ops/model3d-intake.ts [status|draining|dedicated|dedicated-paused]');
  }
  try {
    if (dedicatedIntakeRecoveryBuild && target === 'dedicated') throw new Error('回退版只保留原单回报，请在正式主版开放新接单。');
    const result = await retrySqliteBusy(() => prisma.$transaction(async tx => {
      const mode = await model3dIntake(tx);
      const readiness = await dedicatedReadiness(tx);
      const legacyInFlight = await tx.model3DTask.count({
        where: {
          status: { in: ['running', 'generating'] }, settled_at: null, review_required: false,
          OR: [{ runner_id: null }, { runner_id: { not: DEDICATED_RUNNER_ID } }],
        },
      });
      if (target === 'status' || target === mode) return { mode, readiness, legacyInFlight };
      const allowed = mode === 'legacy' && target === 'draining' ||
        mode === 'draining' && target === 'dedicated' ||
        mode === 'dedicated' && target === 'dedicated-paused' ||
        mode === 'dedicated-paused' && target === 'dedicated';
      if (!allowed) throw new Error('不允许切回旧执行端接单。');
      if (target === 'dedicated' && (!readiness.online || legacyInFlight !== 0)) {
        throw new Error('搬砖 就绪证据缺失或旧单仍在途，保留停收。');
      }
      const key = MODEL3D_INTAKE, value_json = JSON.stringify(target);
      await tx.platformSetting.upsert({ where: { key }, create: { key, value_json }, update: { value_json } });
      return { mode: target, readiness, legacyInFlight };
    }));
    console.log(JSON.stringify(result));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
