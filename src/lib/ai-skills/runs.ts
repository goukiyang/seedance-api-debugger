import { createHash } from 'node:crypto';
import type { AiSkillRun, Prisma } from '@prisma/client';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import {
  assertPrivateMuskSend, createMuskChatCompletion, getMuskApiSettings, isMuskApiReady,
  MuskApiError, resolveMuskChatModels,
} from '@/lib/integrations/musk';
import { assertSupplementaryModelEnabled } from '@/lib/pricing/model-access.server';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { isStoredPrivatePrompt, privateOrigin } from '@/lib/security/private-prompts.server';
import { skillInput, skillRevision, skillText, validateSkillInputs } from './definition';
import { skillHighReasoningModel } from './model-options';
import { assertOrdinarySkill, isActiveSkillAccount, resolveAiSkill, skillAccountSelect } from './registry';

const timeoutMs = 45000;
const staleMs = timeoutMs + 15000;

function normalizeRun(body: Record<string, unknown>) {
  const requestKey = skillText(body.requestKey, '请求号', 80);
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestKey)) throw new AuthError('请求号无效', 400);
  const skillId = skillText(body.skillId, 'Skill 编号', 80);
  const draftRevision = body.draftRevision === undefined || body.draftRevision === null
    ? null : skillRevision(body.draftRevision);
  const versionId = draftRevision === null ? skillText(body.versionId, '发布版本', 80) : null;
  const model = skillText(body.model, '模型', 80);
  const requestedEffort = body.reasoningEffort ?? null;
  if (requestedEffort !== null && (requestedEffort !== 'high' || model !== skillHighReasoningModel)) {
    throw new AuthError('所选模型不支持此推理档位', 400);
  }
  const reasoningEffort: 'high' | null = requestedEffort;
  const input = skillInput(body.input);
  if (Object.values(input).some(isStoredPrivatePrompt)) throw new AuthError('当前入口不接受受保护的提示词内容', 400);
  // Keep the same digest for runs created before reasoning effort was introduced.
  const digest = createHash('sha256').update(JSON.stringify({
    skillId, draftRevision, versionId, model, input, ...(reasoningEffort ? { reasoningEffort } : {}),
  })).digest('hex');
  return { requestKey, skillId, draftRevision, versionId, model, reasoningEffort, input, digest };
}

function numericUsage(raw: unknown) {
  if (typeof raw !== 'object' || !raw) return null;
  const data = raw as Record<string, unknown>;
  const counters = Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens'].flatMap(key => {
    const value = data[key];
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? [[key, value]] : [];
  }));
  return Object.keys(counters).length ? JSON.stringify(counters) : null;
}

function runView(row: AiSkillRun) {
  return {
    id: row.id, requestKey: row.request_key, skillId: row.skill_id, versionId: row.version_id,
    draftRevision: row.draft_revision, model: row.model, reportedModel: row.reported_model, status: row.status,
    reasoningEffort: row.reasoning_effort,
    output: row.output, usage: row.usage_json ? JSON.parse(row.usage_json) : null,
    createdAt: row.created_at, finishedAt: row.finished_at,
  };
}

function visibleRun(userId: string): Prisma.AiSkillRunWhereInput {
  return { user_id: userId, skill: { OR: [
    { owner_id: userId },
    { status: 'published', grants: { some: { user_id: userId } } },
  ] } };
}

async function settleStaleRun(run: AiSkillRun) {
  if (run.status !== 'running' || Date.now() - run.created_at.getTime() <= staleMs) return run;
  await prisma.aiSkillRun.updateMany({ where: { id: run.id, status: 'running' }, data: { status: 'unknown' } });
  return prisma.aiSkillRun.findUniqueOrThrow({ where: { id: run.id } });
}

export async function readAiSkillRun(user: SessionUser, target: { id: string } | { request_key: string }) {
  const run = await prisma.aiSkillRun.findFirst({ where: { ...target, ...visibleRun(user.id) },
    include: { skill: { select: { owner_id: true } } } });
  if (!run) throw new AuthError('运行记录不存在或无权访问', 404);
  assertOrdinarySkill(run.skill.owner_id, run.skill_id);
  return runView(await settleStaleRun(run));
}

export async function listAiSkillRuns(user: SessionUser, after: string | null) {
  const rows = await prisma.aiSkillRun.findMany({
    where: { ...visibleRun(user.id), ...(after ? { id: { lt: after } } : {}) },
    orderBy: { id: 'desc' },
    take: 31,
    select: { id: true, skill_id: true, model: true, reasoning_effort: true, version_id: true, draft_revision: true,
      status: true, created_at: true, finished_at: true, skill: { select: { owner_id: true } } },
  });
  const page = rows.slice(0, 30);
  const items = page.flatMap(({ skill, ...run }) => {
    if (privateOrigin('skill', run.skill_id, skill.owner_id)) return [];
    const status = run.status === 'running' && Date.now() - run.created_at.getTime() > staleMs ? 'unknown' : run.status;
    return [{ id: run.id, skillId: run.skill_id, model: run.model, reasoningEffort: run.reasoning_effort, versionId: run.version_id,
      draftRevision: run.draft_revision, status, createdAt: run.created_at, finishedAt: run.finished_at }];
  });
  return { items, nextCursor: rows.length > page.length ? page.at(-1)?.id : null };
}

function checkRunDefinition(
  resolved: Awaited<ReturnType<typeof resolveAiSkill>>,
  request: ReturnType<typeof normalizeRun>,
) {
  if (resolved.versionId !== request.versionId) throw new AuthError('发布版本已更新，请重新读取 Skill', 409);
  validateSkillInputs(resolved.definition, request.input);
}

export async function runAiSkill(user: SessionUser, body: Record<string, unknown>) {
  const request = normalizeRun(body);
  const unique = { user_id_request_key: { user_id: user.id, request_key: request.requestKey } };
  const existing = await prisma.aiSkillRun.findUnique({ where: unique });
  if (existing) {
    if (existing.request_digest !== request.digest) throw new AuthError('此请求号已用于不同输入', 409);
    return { reused: true, run: await readAiSkillRun(user, { id: existing.id }) };
  }

  checkRunDefinition(await resolveAiSkill(user, request.skillId, request.draftRevision), request);
  const settings = await getMuskApiSettings();
  if (!isMuskApiReady(settings)) throw new AuthError('文本模型服务尚未启用', 503);
  const provider = new URL(settings.base_url);
  const localTest = process.env.NODE_ENV === 'development' && ['127.0.0.1', '[::1]'].includes(provider.hostname);
  if (provider.protocol !== 'https:' && !localTest) {
    throw new AuthError('Skill 模型服务须使用 HTTPS', 503);
  }
  if (!(await resolveMuskChatModels(settings)).includes(request.model)) {
    throw new AuthError('所选文字模型已不可用，请更新模型目录', 409);
  }
  assertPrivateMuskSend({ ...settings, default_model: request.model }, []);

  const reserved = await retrySqliteBusy(() => prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({ where: { id: user.id }, select: skillAccountSelect });
    if (!isActiveSkillAccount(actor)) throw new AuthError('当前账号无权发起 Skill 执行', 403);
    const previous = await tx.aiSkillRun.findUnique({ where: unique });
    if (previous) {
      if (previous.request_digest !== request.digest) throw new AuthError('此请求号已用于不同输入', 409);
      return { id: previous.id, definition: null };
    }
    const resolved = await resolveAiSkill(user, request.skillId, request.draftRevision, tx);
    checkRunDefinition(resolved, request);
    await assertSupplementaryModelEnabled('text', request.model, tx);
    const run = await tx.aiSkillRun.create({ data: { skill_id: request.skillId, user_id: user.id,
      version_id: resolved.versionId, draft_revision: request.draftRevision, request_key: request.requestKey,
      request_digest: request.digest, model: request.model, reasoning_effort: request.reasoningEffort }, select: { id: true } });
    return { id: run.id, definition: resolved.definition };
  }));
  if (!reserved.definition) return { reused: true, run: await readAiSkillRun(user, { id: reserved.id }) };

  let outcome: Prisma.AiSkillRunUpdateInput;
  try {
    const result = await createMuskChatCompletion({
      settings, model: request.model, reasoningEffort: request.reasoningEffort ?? undefined,
      skillRun: true, jsonMode: false, timeoutMs,
      messages: [
        { role: 'system', content: reserved.definition.instruction },
        { role: 'user', content: JSON.stringify(request.input) },
      ],
    });
    const output = result.content.trim();
    const usable = output.length <= 24000;
    outcome = { status: usable ? 'succeeded' : 'invalid_output', output: usable ? output : null,
      reported_model: result.model && /^[A-Za-z0-9_.:/-]{1,100}$/.test(result.model) ? result.model : null,
      usage_json: numericUsage(result.usage), provider_request: result.diagnostics.upstreamRequestId };
  } catch (error) {
    // Even a gateway timeout can occur after the upstream service received the request.
    outcome = { status: 'unknown', provider_request: error instanceof MuskApiError ? error.diagnostics?.upstreamRequestId : null };
  }
  await retrySqliteBusy(() => prisma.aiSkillRun.update({
    where: { id: reserved.id }, data: { ...outcome, finished_at: new Date() },
  }));
  return { reused: false, run: await readAiSkillRun(user, { id: reserved.id }) };
}
