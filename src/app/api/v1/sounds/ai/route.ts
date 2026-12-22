import { requestSound as requestPilot } from '@/lib/tools/sounds/pilot-queue';
import { requireSoundAccess } from '@/lib/tools/sounds/access';
import { apiError, apiJson, CustomerApiError } from '@/lib/customer-api/auth';
import { requestSound } from '@/lib/tools/sounds/queue';

import { weatherIntent, weatherPage } from '@/lib/tools/sounds/weather';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const pilot = await requireSoundAccess(request);
    const params = new URL(request.url).searchParams;
    const q = params.get('q')?.trim() ?? '';
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 30);
    if (!q || q.length > 128 || /[\\/:]|%2[fF]|%5[cC]|%3[aA]|www\./i.test(q.normalize('NFKC'))
        || !Number.isInteger(offset) || offset < 0 || offset > 1000
        || !Number.isInteger(limit) || limit < 1 || limit > 50
        || params.has('folder') || params.has('preview')) {
      throw new CustomerApiError('INVALID_QUERY', '请描述声音，AI 搜索面向全库，每页最多 50 条，偏移不超过 1000。');
    }
    const intent = pilot ? weatherIntent(q) : undefined;
    const data = await (pilot ? requestPilot : requestSound)({
      kind: 'ai', q: intent?.[2] ?? q,
      offset: intent && offset < 50 ? 0 : offset,
      limit: intent && offset < 50 ? 50 : limit,
    });
    const page = JSON.parse(new TextDecoder().decode(data));
    if (page.error === 'session') {
      throw new CustomerApiError('SOUND_AI_SESSION', '请在音效库电脑上重新开启 YouDoo Sound 只读连接。', 503);
    }
    if (page.mode !== 'ai') {
      throw new CustomerApiError('SOUND_AI_OFFLINE', 'YouDoo Sound 暂不可用，请使用关键词搜索。', 503);
    }
    return apiJson(pilot ? weatherPage(page, q, offset, limit) : page);
  } catch (error) {
    return apiError(error);
  }
}
