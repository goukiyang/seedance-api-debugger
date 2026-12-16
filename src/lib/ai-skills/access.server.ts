import 'server-only';
import type { SessionUser } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';

export function isAiSkillPlatformEnabled() {
  return process.env.SD2_AI_SKILL_PLATFORM_ENABLED === '1';
}

export function canAccessAiSkills(user: SessionUser) {
  return isAiSkillPlatformEnabled() && canUseCompanyTemplates(user);
}
