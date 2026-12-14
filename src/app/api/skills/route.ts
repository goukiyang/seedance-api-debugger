import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { createAiSkill, listAiSkills } from '@/lib/ai-skills/registry';
import { skillText } from '@/lib/ai-skills/definition';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return aiSkillResponse(user => {
    const params = new URL(request.url).searchParams;
    return listAiSkills(user, params.get('scope') === 'mine',
      params.has('cursor') ? skillText(params.get('cursor'), '游标', 80) : null);
  });
}

export function POST(request: Request) {
  return aiSkillResponse(async user => createAiSkill(user, await aiSkillBody(request)), 201);
}
