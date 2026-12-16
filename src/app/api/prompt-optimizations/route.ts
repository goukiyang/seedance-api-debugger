import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { skillText } from '@/lib/ai-skills/definition';
import { changePromptOptimization, getPromptOptimization, listPromptOptimizationHistory,
  listVideoOptimizationSkills, startPromptOptimization } from '@/lib/ai-skills/prompt-optimization';
import { AuthError } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  return aiSkillResponse(user => query.has('requestKey')
    ? getPromptOptimization(user, { request_key: skillText(query.get('requestKey'), '请求号', 80) })
    : query.has('history') ? listPromptOptimizationHistory(user, skillText(query.get('projectId'), '项目', 80),
      query.has('groupId') ? skillText(query.get('groupId'), '提示词组', 80) : undefined)
    : listVideoOptimizationSkills(user, query));
}

export function PATCH(request: Request) {
  return aiSkillResponse(async user => {
    const body = await aiSkillBody(request);
    if (body.action !== 'cancel') throw new AuthError('未知的优化操作', 400);
    return changePromptOptimization(user, { request_key: skillText(body.requestKey, '请求号', 80) }, body);
  });
}

export function POST(request: Request) {
  return aiSkillResponse(async user => startPromptOptimization(user, await aiSkillBody(request)));
}
