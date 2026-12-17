import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { changeAiSkill, createAiSkill, portableAiSkill, readAiSkill, readAiSkillVersion, setAiSkillFavorite } from '@/lib/ai-skills/registry';
import { skillText } from '@/lib/ai-skills/definition';
import { SKILL_EDIT_REQUEST_MAX_BYTES } from '@/lib/ai-skills/limits';

export const dynamic = 'force-dynamic';
type Context = { params: { id: string } };

export function GET(request: Request, { params: { id } }: Context) {
  return aiSkillResponse(user => {
    const query = new URL(request.url).searchParams;
    if (query.get('view') === 'export') return portableAiSkill(user, id);
    if (query.has('versionId')) return readAiSkillVersion(user, id, skillText(query.get('versionId'), '版本号', 80));
    const view = query.get('view');
    return readAiSkill(user, id, view === 'published' || view === 'owned' ? view : 'auto');
  });
}

export function PATCH(request: Request, { params: { id } }: Context) {
  return aiSkillResponse(async user => {
    const body = await aiSkillBody(request, SKILL_EDIT_REQUEST_MAX_BYTES);
    if (body.action === 'favorite') return setAiSkillFavorite(user, id, body.favorite);
    if (body.action === 'duplicate') return createAiSkill(user, await portableAiSkill(user, id));
    return changeAiSkill(user, id, body);
  });
}
