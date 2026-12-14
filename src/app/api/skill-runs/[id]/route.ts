import { aiSkillResponse } from '@/lib/ai-skills/http';
import { readAiSkillRun } from '@/lib/ai-skills/runs';

export const dynamic = 'force-dynamic';

export function GET(_request: Request, { params }: { params: { id: string } }) {
  return aiSkillResponse(user => readAiSkillRun(user, { id: params.id }));
}
