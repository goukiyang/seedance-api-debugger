import { aiSkillBody, aiSkillResponse } from '@/lib/ai-skills/http';
import { matchAiSkills } from '@/lib/ai-skills/registry';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
  return aiSkillResponse(async user => matchAiSkills(user, await aiSkillBody(request)));
}
