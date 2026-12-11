import './server-runtime.cjs';
import { prisma } from '@/lib/prisma';
import { recordUpscaleCreatorDownload } from '@/lib/video/upscale-download-grants';

async function main() {
  const ids = Array.from(new Set(process.argv.slice(2)));
  if (!ids.length || ids.some(id => !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) {
    throw new Error('请传入明确的超分订单 ID');
  }
  const grants = await prisma.$transaction(async tx => {
    const results = [];
    for (const id of ids) {
      const order = await tx.videoTask.findUnique({ where: { id }, select: { local_status: true } });
      if (order?.local_status !== 'succeeded') throw new Error(`订单 ${id} 尚未成功，未补授权`);
      const grant = await recordUpscaleCreatorDownload(tx, id);
      if (!grant) throw new Error(`订单 ${id} 无法确认原片创建者的共同取件资格`);
      results.push(grant);
    }
    return results;
  });
  console.log(JSON.stringify(grants));
}

main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
