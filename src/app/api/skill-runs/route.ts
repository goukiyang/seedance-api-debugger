import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { listAiSkillRuns, listAiSkillTestCases, readAiSkillRun, runAiSkill } from '@/lib/ai-skills/runs';
import { skillText } from '@/lib/ai-skills/definition';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return aiSkillResponse(user => {
    const params = new URL(request.url).searchParams;
    if (params.has('requestKey')) return readAiSkillRun(user, { request_key: skillText(params.get('requestKey'), '请求号', 80) });
    if (params.has('testCases')) return listAiSkillTestCases(user, skillText(params.get('testCases'), 'Skill 编号', 80));
    return listAiSkillRuns(user, params.has('cursor') ? skillText(params.get('cursor'), '游标', 80) : null);
  });
}

export function POST(request: Request) {
  return aiSkillResponse(async user => runAiSkill(user, await aiSkillBody(request)));
}
