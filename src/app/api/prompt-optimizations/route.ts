import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { skillText } from '@/lib/ai-skills/definition';
import { getPromptOptimization, listVideoOptimizationSkills, startPromptOptimization } from '@/lib/ai-skills/prompt-optimization';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  return aiSkillResponse(user => query.has('requestKey')
    ? getPromptOptimization(user, { request_key: skillText(query.get('requestKey'), '请求号', 80) })
    : listVideoOptimizationSkills(user, query));
}

export function POST(request: Request) {
  return aiSkillResponse(async user => startPromptOptimization(user, await aiSkillBody(request)));
}
