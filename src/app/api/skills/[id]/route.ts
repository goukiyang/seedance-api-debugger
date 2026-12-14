import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { changeAiSkill, readAiSkill, readAiSkillVersion } from '@/lib/ai-skills/registry';
import { skillText } from '@/lib/ai-skills/definition';

export const dynamic = 'force-dynamic';
type Context = { params: { id: string } };

export function GET(request: Request, { params: { id } }: Context) {
  return aiSkillResponse(user => {
    const query = new URL(request.url).searchParams;
    if (query.has('versionId')) return readAiSkillVersion(user, id, skillText(query.get('versionId'), '版本号', 80));
    const view = query.get('view');
    return readAiSkill(user, id, view === 'published' || view === 'owned' ? view : 'auto');
  });
}

export function PATCH(request: Request, { params: { id } }: Context) {
  return aiSkillResponse(async user => changeAiSkill(user, id, await aiSkillBody(request)));
}
