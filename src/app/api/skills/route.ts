import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { createAiSkill, listAiSkills } from '@/lib/ai-skills/registry';
import { parsePortableSkill, skillText } from '@/lib/ai-skills/definition';
import { SKILL_IMPORT_REQUEST_MAX_BYTES } from '@/lib/ai-skills/limits';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return aiSkillResponse(user => {
    const params = new URL(request.url).searchParams;
    return listAiSkills(user, params.get('scope') === 'mine',
      params.has('cursor') ? skillText(params.get('cursor'), '游标', 80) : null, {
        search: skillText(params.get('q') ?? undefined, '搜索关键词', 80, true),
        source: params.get('source') ?? undefined,
        status: params.get('status') ?? undefined,
      });
  });
}

export function POST(request: Request) {
  return aiSkillResponse(async user => {
    const body = await aiSkillBody(request, SKILL_IMPORT_REQUEST_MAX_BYTES);
    if (body.action === 'preview-import') return parsePortableSkill(body.file, body.fileName);
    if (body.action === 'import') return createAiSkill(user, parsePortableSkill(body.file, body.fileName));
    return createAiSkill(user, body);
  }, 201);
}
