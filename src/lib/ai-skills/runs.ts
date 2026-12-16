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
import { assertNoInstructionEcho, skillInput, skillObject, skillRevision, skillText, validateSkillInputs } from './definition';
import { skillHighReasoningModel } from './model-options';
import { assertOrdinarySkill, availableAiSkills, isActiveSkillAccount, resolveAiSkill, skillAccountSelect } from './registry';
import { validatedVideoResult, videoOptimizationMessages } from './prompt-optimization';

import { AI_SKILL_EXECUTION_ENABLED } from './build-mode';

const timeoutMs = 45000;
const staleMs = timeoutMs + 15000;
type VideoTestContext = Omit<Parameters<typeof videoOptimizationMessages>[1], 'prompt'>;
type TestCaseSnapshot = { input: Record<string, string>; testContext?: VideoTestContext };

function normalizeRun(body: Record<string, unknown>) {
  const requestKey = skillText(body.requestKey, '请求号', 80);
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(requestKey)) throw new AuthError('请求号无效', 400);
  const skillId = skillText(body.skillId, 'Skill 编号', 80);
  const draftRevision = body.draftRevision === undefined || body.draftRevision === null
    ? null : skillRevision(body.draftRevision);
  const caseName = skillText(body.caseName, '用例名称', 80, true);
  if (caseName && draftRevision === null) throw new AuthError('请从作者草稿试跑保存用例', 400);
  const versionId = draftRevision === null ? skillText(body.versionId, '发布版本', 80) : null;
  const model = skillText(body.model, '模型', 80);
  const requestedEffort = body.reasoningEffort ?? null;
  if (requestedEffort !== null && (requestedEffort !== 'high' || model !== skillHighReasoningModel)) {
    throw new AuthError('所选模型不支持此推理档位', 400);
  }
  const reasoningEffort: 'high' | null = requestedEffort;
  const input = skillInput(body.input);
  if (Object.values(input).some(isStoredPrivatePrompt)) throw new AuthError('当前入口不接受受保护的提示词内容', 400);
  let testContext: Parameters<typeof videoOptimizationMessages>[1] | null = null;
  if (body.testContext !== undefined) {
    const context = skillObject(body.testContext);
    if (typeof context.duration !== 'number' || !Number.isFinite(context.duration)
      || context.duration < 1 || context.duration > 3600) throw new AuthError('草稿试跑的目标时长无效', 400);
    testContext = { prompt: skillText(input.text || input.prompt || Object.values(input)[0], '测试提示词', 8000),
      model: skillText(context.model, '目标视频模型', 100), duration: context.duration,
      referenceMode: skillText(context.referenceMode, '参考模式', 80),
      ratio: skillText(context.ratio, '比例', 20), resolution: skillText(context.resolution, '分辨率', 20) };
  }
  // Keep the same digest for runs created before reasoning effort was introduced.
  const digest = createHash('sha256').update(JSON.stringify({
    skillId, draftRevision, versionId, model, input, ...(reasoningEffort ? { reasoningEffort } : {}),
    ...(testContext ? { testContext } : {}), ...(caseName ? { caseName } : {}),
  })).digest('hex');
  const testCase: TestCaseSnapshot = { input, ...(testContext ? { testContext: {
    model: testContext.model, duration: testContext.duration, referenceMode: testContext.referenceMode,
    ratio: testContext.ratio, resolution: testContext.resolution,
  } } : {}) };
  return { requestKey, skillId, draftRevision, versionId, model, reasoningEffort, input, testContext, digest, caseName, testCase };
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

async function visibleRun(user: SessionUser): Promise<Prisma.AiSkillRunWhereInput> {
  return { user_id: user.id, skill: { OR: [
    { owner_id: user.id },
    await availableAiSkills(user),
  ] } };
}

function ownedTestCase(user: SessionUser): Prisma.AiSkillRunWhereInput {
  return { user_id: user.id, draft_revision: { not: null }, test_case_json: { not: null }, test_case_name: { not: null },
    skill: { owner_id: user.id, status: { not: 'deleted' } } };
}

export async function listAiSkillTestCases(user: SessionUser, skillId: string) {
  const rows = await prisma.aiSkillRun.findMany({
    where: { ...ownedTestCase(user), skill_id: skillId }, take: 20,
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    select: { id: true, test_case_name: true, test_case_json: true, model: true, reasoning_effort: true, created_at: true },
  });
  assertOrdinarySkill(user.id, skillId);
  return rows.map(row => ({ id: row.id, name: row.test_case_name, model: row.model, reasoningEffort: row.reasoning_effort,
    createdAt: row.created_at, ...(JSON.parse(row.test_case_json!) as TestCaseSnapshot) }));
}

async function comparisonInput(user: SessionUser, body: Record<string, unknown>) {
  const test = await prisma.aiSkillRun.findFirst({ where: { ...ownedTestCase(user),
    id: skillText(body.compareRunId, '试跑记录', 80), status: 'succeeded' },
    select: { skill_id: true, model: true, reasoning_effort: true, test_case_json: true,
      skill: { select: { published_version_id: true, status: true } } } });
  if (!test) throw new AuthError('试跑用例不存在或无权比较', 404);
  if (test.skill.status !== 'published' || !test.skill.published_version_id) throw new AuthError('请先启用该技能的正式版本', 409);
  return { ...JSON.parse(test.test_case_json!) as TestCaseSnapshot, requestKey: body.requestKey,
    skillId: test.skill_id, versionId: test.skill.published_version_id, model: test.model, reasoningEffort: test.reasoning_effort };
}

async function settleStaleRun(run: AiSkillRun) {
  if (run.status !== 'running' || Date.now() - run.created_at.getTime() <= staleMs) return run;
  await prisma.aiSkillRun.updateMany({ where: { id: run.id, status: 'running' }, data: { status: 'unknown' } });
  return prisma.aiSkillRun.findUniqueOrThrow({ where: { id: run.id } });
}

export async function readAiSkillRun(user: SessionUser, target: { id: string } | { request_key: string }) {
  const run = await prisma.aiSkillRun.findFirst({ where: { ...target, ...await visibleRun(user) },
    include: { skill: { select: { owner_id: true } } } });
  if (!run) throw new AuthError('运行记录不存在或无权访问', 404);
  assertOrdinarySkill(run.skill.owner_id, run.skill_id);
  return runView(await settleStaleRun(run));
}

export async function listAiSkillRuns(user: SessionUser, after: string | null) {
  const rows = await prisma.aiSkillRun.findMany({
    where: { ...await visibleRun(user), ...(after ? { id: { lt: after } } : {}) },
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
  user: SessionUser,
  resolved: Awaited<ReturnType<typeof resolveAiSkill>>,
  request: ReturnType<typeof normalizeRun>,
) {
  if (resolved.versionId !== request.versionId) throw new AuthError('发布版本已更新，请重新读取 Skill', 409);
  validateSkillInputs(resolved.definition, request.input);
  if (request.testContext && resolved.ownerId !== user.id) throw new AuthError('只有作者可以指定试跑上下文', 403);
  const scope = resolved.definition.video;
  if (request.testContext && (scope === null || scope?.models.length && !scope.models.includes(request.testContext.model)
    || scope?.referenceModes.length && !scope.referenceModes.includes(request.testContext.referenceMode))) {
    throw new AuthError('草稿不适配此目标模型或参考模式', 409);
  }
  if (request.draftRevision !== null && scope && !request.testContext) throw new AuthError('视频 Skill 需要用视频上下文试跑', 400);
}

export async function runAiSkill(user: SessionUser, body: Record<string, unknown>) {
  const request = normalizeRun(body.compareRunId === undefined ? body : await comparisonInput(user, body));
  const unique = { user_id_request_key: { user_id: user.id, request_key: request.requestKey } };
  const existing = await prisma.aiSkillRun.findUnique({ where: unique });
  if (existing) {
    if (existing.request_digest !== request.digest) throw new AuthError('此请求号已用于不同输入', 409);
    return { reused: true, run: await readAiSkillRun(user, { id: existing.id }) };
  }

  if (!AI_SKILL_EXECUTION_ENABLED) throw new AuthError('Skill 暂停接受新运行，可查询已有记录', 503);
  checkRunDefinition(user, await resolveAiSkill(user, request.skillId, request.draftRevision), request);
  const settings = await getMuskApiSettings();
  if (!isMuskApiReady(settings)) throw new AuthError('文本模型服务尚未启用', 503);
  const provider = new URL(settings.base_url);
  const localTest = process.env.NODE_ENV === 'development' && ['127.0.0.1', '[::1]'].includes(provider.hostname);
  if (provider.protocol !== 'https:' && !localTest) {
    throw new AuthError('Skill 模型服务须使用 HTTPS', 503);
  }
  if (!(await resolveMuskChatModels(settings, undefined, [])).includes(request.model)) {
    throw new AuthError('所选文字模型已不可用，请更新模型目录', 409);
  }
  assertPrivateMuskSend({ ...settings, default_model: request.model }, [], true);

  const reserved = await retrySqliteBusy(() => prisma.$transaction(async tx => {
    const actor = await tx.user.findUnique({ where: { id: user.id }, select: skillAccountSelect });
    if (!isActiveSkillAccount(actor)) throw new AuthError('当前账号无权发起 Skill 执行', 403);
    const previous = await tx.aiSkillRun.findUnique({ where: unique });
    if (previous) {
      if (previous.request_digest !== request.digest) throw new AuthError('此请求号已用于不同输入', 409);
      return { id: previous.id, definition: null };
    }
    const resolved = await resolveAiSkill(user, request.skillId, request.draftRevision, tx);
    checkRunDefinition(user, resolved, request);
    await assertSupplementaryModelEnabled('text', request.model, tx);
    const run = await tx.aiSkillRun.create({ data: { skill_id: request.skillId, user_id: user.id,
      version_id: resolved.versionId, draft_revision: request.draftRevision, request_key: request.requestKey,
      request_digest: request.digest, model: request.model, reasoning_effort: request.reasoningEffort,
      test_fingerprint: resolved.testFingerprint,
      ...(request.caseName ? { test_case_name: request.caseName, test_case_json: JSON.stringify(request.testCase) } : {}),
    }, select: { id: true } });
    return { id: run.id, definition: resolved.definition, canViewInstruction: resolved.canViewInstruction };
  }));
  if (!reserved.definition) return { reused: true, run: await readAiSkillRun(user, { id: reserved.id }) };

  let outcome: Prisma.AiSkillRunUpdateInput;
  try {
    const result = await createMuskChatCompletion({
      settings, model: request.model, reasoningEffort: request.reasoningEffort ?? undefined,
      skillRun: true, jsonMode: false, timeoutMs,
      messages: request.testContext ? videoOptimizationMessages(reserved.definition.instruction, request.testContext, [], 'standard') : [
        { role: 'system', content: reserved.definition.instruction },
        { role: 'user', content: JSON.stringify(request.input) },
      ],
    });
    let output = result.content.trim();
    let usable = output.length <= 24000;
    if (request.testContext) {
      const validated = validatedVideoResult(output, request.testContext, [], '草稿试跑');
      usable = validated.validation.status !== 'blocked';
      output = [validated.optimizedPrompt, ...validated.changes, ...validated.warnings].join('\n');
    }
    if (!reserved.canViewInstruction) assertNoInstructionEcho(output, Object.values(request.input).join('\n'), [reserved.definition.instruction]);
    outcome = { status: usable ? 'succeeded' : 'invalid_output', output: usable ? output : null,
      reported_model: result.model && /^[A-Za-z0-9_.:/-]{1,100}$/.test(result.model) ? result.model : null,
      usage_json: numericUsage(result.usage), provider_request: result.diagnostics.upstreamRequestId };
  } catch (error) {
    // Even a gateway timeout can occur after the upstream service received the request.
    outcome = { status: error instanceof AuthError ? 'invalid_output' : 'unknown',
      provider_request: error instanceof MuskApiError ? error.diagnostics?.upstreamRequestId : null };
  }
  await retrySqliteBusy(() => prisma.aiSkillRun.update({
    where: { id: reserved.id }, data: { ...outcome, finished_at: new Date() },
  }));
  return { reused: false, run: await readAiSkillRun(user, { id: reserved.id }) };
}
