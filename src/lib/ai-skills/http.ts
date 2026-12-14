import { getSessionUser } from '@/lib/auth/api-helpers';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { isPrivatePromptError } from '@/lib/security/private-prompts.server';
import { skillObject } from './definition';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };

export async function aiSkillResponse(handle: (user: SessionUser) => Promise<unknown>, success = 200) {
  try {
    if (process.env.SD2_AI_SKILL_PLATFORM_ENABLED !== '1') throw new AuthError('入口未开放', 404);
    const user = await getSessionUser();
    if (!canUseCompanyTemplates(user)) throw new AuthError('当前账号无权访问 AI Skill', 403);
    return Response.json(await handle(user), { status: success, headers });
  } catch (error) {
    if (error instanceof AuthError) return Response.json({ error: error.message }, { status: error.status, headers });
    if (isPrivatePromptError(error)) return Response.json({ error: '当前保护策略不允许执行此操作' }, { status: error.status, headers });
    return Response.json({ error: 'Skill 服务暂不可用，请通过原入口检查状态' }, { status: 503, headers });
  }
}

export async function aiSkillBody(request: Request) {
  const host = request.headers.get('host');
  const origin = request.headers.get('origin');
  const forwarded = request.headers.get('x-forwarded-proto');
  const protocol = forwarded ? `${forwarded}:` : new URL(request.url).protocol;
  if (!host || /[/\\?#@,\s]/.test(host) || !origin || !['http:', 'https:'].includes(protocol)
    || origin !== new URL(`${protocol}//${host}`).origin) {
    throw new AuthError('请求来源无效', 403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new AuthError('请提交 JSON', 415);
  }
  const maximum = 96 * 1024;
  if (Number(request.headers.get('content-length') || 0) > maximum) throw new AuthError('请求内容过大', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new AuthError('缺少请求正文', 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new AuthError('请求内容过大', 413);
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  let input: unknown;
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new AuthError('请求 JSON 无效', 400); }
  return skillObject(input);
}
