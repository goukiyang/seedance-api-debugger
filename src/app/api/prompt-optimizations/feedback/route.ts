import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { skillText } from '@/lib/ai-skills/definition';
import { promptGenerationFeedback, submitPromptFeedback, summarizePromptFeedback } from '@/lib/ai-skills/prompt-optimization';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  return aiSkillResponse(user => query.has('versionId')
    ? summarizePromptFeedback(user, skillText(query.get('versionId'), '版本编号', 80))
    : promptGenerationFeedback(user, skillText(query.get('taskId'), '任务编号', 80)));
}

export function POST(request: Request) {
  return aiSkillResponse(async user => {
    const body = await aiSkillBody(request);
    return submitPromptFeedback(user, skillText(body.taskId, '任务编号', 80), body.code);
  });
}
