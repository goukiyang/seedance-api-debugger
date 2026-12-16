import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { changePromptOptimization, getPromptOptimization } from '@/lib/ai-skills/prompt-optimization';

export const dynamic = 'force-dynamic';
type Context = { params: { id: string } };

export function GET(_request: Request, { params: { id } }: Context) {
  return aiSkillResponse(user => getPromptOptimization(user, { id }));
}

export function PATCH(request: Request, { params: { id } }: Context) {
  return aiSkillResponse(async user => changePromptOptimization(user, { id }, await aiSkillBody(request)));
}
