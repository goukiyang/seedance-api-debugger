import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SessionUser } from '../src/lib/auth/session';
import type { PrivatePromptPolicy } from '../src/lib/security/private-prompts.server';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'sd2-group-optimization-')));
const realFetch = globalThis.fetch;
const tenant = 'synthetic-tenant';
const ownerId = 'qa-group-owner';
const model = 'gpt-6.2-sol';
const credential = 'synthetic-optimization-key';
const gateway = 'https://text-provider.example.invalid/v1';
const policyFile = join(root, 'policy.json');
const original = '合成蓝色纸船，一镜到底，固定镜头，4秒。';
const optimized = '4秒，固定镜头。合成蓝色纸船在静水上平稳漂浮。';
const edit = '4秒，固定镜头。蓝色纸船轻轻漂过画面正中。';
let calls = 0;

function identity(id: string): SessionUser {
  return {
    id, name: id, username: id, email: `${id}@example.invalid`, role: 'user',
    account_type: 'internal', user_profile: 'internal', feature_profile_id: null,
    status: 'active', expires_at: null,
    feishu: { user_id: id, open_id: id, union_id: null, tenant_key: tenant,
      employee_no: null, department_ids: [], last_sync_at: null },
  };
}

async function main() {
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: `file:${join(root, 'fixture.sqlite')}`,
    PRIVATE_PROMPTS_FIXTURE_ROOT: root, PRIVATE_PROMPTS_POLICY_FILE: policyFile,
    PRIVATE_PROMPTS_MIN_STATE: 'compatible-read', PRIVATE_PROMPTS_CONSUMER_ID: 'fixture',
    FEISHU_ALLOWED_TENANT_KEY: tenant, SESSION_SECRET: randomBytes(40).toString('hex'),
  });
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], {
    env: { PATH: process.env.PATH, HOME: root, NODE_ENV: 'test', DATABASE_URL: process.env.DATABASE_URL }, stdio: 'pipe',
  });
  const { prisma } = await import('../src/lib/prisma');
  try {
    const { signVerifiedFeishuIdentity, authenticatePrivateIdentity } = await import('../src/lib/security/private-prompt-identity.server');
    const { privateCredentialVersion } = await import('../src/lib/security/private-prompt-send.server');
    const { getMuskApiSettings, resolveMuskChatModels } = await import('../src/lib/integrations/musk');
    const { saveVideoPromptGroup, readVideoPromptGroupDetail } = await import('../src/lib/video/prompt-groups.server');
    const { startPromptOptimization, changePromptOptimization, getPromptOptimization, listPromptOptimizationHistory,
      linkPromptOptimization, validatedVideoResult } = await import('../src/lib/ai-skills/prompt-optimization');

    const constraintExample = { prompt: '4秒，固定镜头。蓝色验收纸船斜过水面。纯黑背景。', duration: 4 };
    const cameraResult = (optimizedPrompt: string) => JSON.stringify({ optimizedPrompt, changes: [], warnings: [] });
    assert.equal(validatedVideoResult(cameraResult('一艘蓝色验收纸船沿画面斜向滑过水面。全片4秒，镜头固定，背景为纯黑色。'),
      constraintExample, [], '隔离验收').validation.status, 'pass');
    assert.deepEqual(validatedVideoResult(cameraResult('纸船划过水面。镜头固定，随后切到近景。背景为纯蓝。'),
      constraintExample, [], '隔离验收').validation.issues, ['结果改变了固定镜头要求', '结果没有保留纯黑背景']);

    const policy: PrivatePromptPolicy = {
      schema: 'private-prompt-policy.v1', revision: 'fixture', state: 'compatible-read', minimumReader: 1,
      identities: [{ userId: ownerId, tenant, subject: ownerId }], origins: [],
      authorKinds: [{ ownerId, kinds: ['skill'] }], destinations: [], consumers: ['fixture'],
      keys: Object.fromEntries((['body', 'index', 'backup'] as const).map(domain => {
        const key = join(root, domain); writeFileSync(key, randomBytes(32), { mode: 0o600 });
        return [domain, { active: domain, files: { [domain]: key } }];
      })) as PrivatePromptPolicy['keys'],
    };
    const writePolicy = () => writeFileSync(policyFile, JSON.stringify(policy), { mode: 0o600 });
    writePolicy();
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url === gateway + '/models') return Response.json({ data: [{ id: model }] });
      assert.equal(url, gateway + '/chat/completions');
      const body = JSON.parse(String(init?.body));
      assert.equal(JSON.parse(body.messages[1].content).original, original);
      assert.equal(body.reasoning_effort, 'high');
      assert.equal(init?.redirect, 'error');
      calls++;
      return Response.json({ choices: [{ message: { content: JSON.stringify({ optimizedPrompt: optimized, changes: ['精简动作'], warnings: [] }) } }] });
    };

    const user = identity(ownerId);
    const signed = signVerifiedFeishuIdentity({ userId: ownerId, role: 'user', tenant, subject: ownerId }, 'synthetic-login');
    assert(signed);
    assert.equal(authenticatePrivateIdentity(user, signed, 'synthetic-login'), true);
    for (const id of [ownerId, 'qa-skill-publisher']) {
      await prisma.user.create({ data: { id, name: id, username: id, email: `${id}@example.invalid`,
        account_type: 'internal', feishu_tenant_key: tenant, feishu_user_id: id,
        feishu_open_id: id, password_hash: 'unused-synthetic-password' } });
    }
    const project = await prisma.project.create({ data: { name: '隔离项目', owner_user_id: ownerId, created_by: ownerId, type: 'personal' } });
    const workspace = await prisma.workspace.create({ data: { owner_id: ownerId } });
    await prisma.platformSetting.create({ data: { key: 'musk_api_v1', value_json: JSON.stringify({
      enabled: true, base_url: gateway, default_model: model, allowed_models: [model], api_key: credential,
    }) } });
    const definition_json = JSON.stringify({ type: 'text', instruction: '保留明确要求。',
      fields: [{ key: 'text', label: '提示词', required: true }], triggers: [] });
    const { createAiSkill, readAiSkill } = await import('../src/lib/ai-skills/registry');
    const ordinary = await createAiSkill(user, { name: '提示词组作者新建的普通技能', description: '',
      definition: JSON.parse(definition_json) });
    const editable = await readAiSkill(user, ordinary.id, 'owned');
    assert('canManage' in editable && editable.canManage);
    policy.origins.push({ kind: 'skill', id: ordinary.id, ownerId });
    writePolicy();
    await assert.rejects(readAiSkill(user, ordinary.id, 'owned'), { status: 403 });
    policy.origins.pop();
    writePolicy();
    const skill = await prisma.aiSkill.create({ data: { owner_id: 'qa-skill-publisher', name: '合成公开技能', description: '',
      status: 'published', definition_json, grants: { create: { user_id: ownerId, can_view_instruction: true } } } });
    const release = await prisma.aiSkillVersion.create({ data: { skill_id: skill.id, number: 1, source_revision: 1,
      name: skill.name, description: '', definition_json } });
    await prisma.aiSkill.update({ where: { id: skill.id }, data: { published_version_id: release.id } });

    const first = await saveVideoPromptGroup(user, { groupId: randomUUID(), requestId: randomUUID(), revision: 0,
      name: '纸船', body: original, shared: true, disabled: false });
    const second = await saveVideoPromptGroup(user, { groupId: randomUUID(), requestId: randomUUID(), revision: 0,
      name: '其它组', body: '水面用深色。', shared: true, disabled: false });
    assert.equal(first.state, 'saved');
    assert.equal(second.state, 'saved');
    const group = { groupId: first.groupId, versionId: first.versionId };
    const other = { groupId: second.groupId, versionId: second.versionId };
    const context = { projectId: project.id, workspaceId: workspace.id, groupKey: JSON.stringify([group, other]), targetGroup: group,
      prompt: original, model: 'seedance', referenceMode: 'all_in_one_reference', duration: 4, ratio: '16:9', resolution: '720p', assetKeys: [] };
    const request = { context, requestKey: randomUUID(), versionId: release.id };
    await assert.rejects(startPromptOptimization(user, request), { status: 403 });
    assert.equal(calls, 0);
    assert.equal(await prisma.aiPromptOptimization.count(), 0);

    const destination = { endpoint: gateway + '/chat/completions', provider: 'musk',
      credentialVersion: privateCredentialVersion('musk', credential), models: [model] };
    // Older shared destinations cannot authorize exporting a group through AI Skills.
    policy.destinations.push(destination);
    writePolicy();
    await assert.rejects(startPromptOptimization(user, request), { status: 403 });
    policy.destinations = [];
    policy.aiSkillTextDestinations = [{ ...destination, groups: [{ kind: 'skill', id: `video-group:${group.groupId}`, ownerId }] }];
    writePolicy();
    const settings = await getMuskApiSettings();
    assert.deepEqual(await resolveMuskChatModels(settings, [model]), []);
    assert.deepEqual(await resolveMuskChatModels(settings, [model], []), [model]);
    await assert.rejects(startPromptOptimization(user, { ...request,
      context: { ...context, targetGroup: other, prompt: '水面用深色。' } }), { status: 403 });
    await assert.rejects(startPromptOptimization(user, { ...request, context: { ...context, prompt: '测试替换组正文。' } }), { status: 409 });
    assert.equal(calls, 0);
    assert.equal(await prisma.aiPromptOptimization.count(), 0);
    const run = await startPromptOptimization(user, request);
    assert.equal(run.result?.optimizedPrompt, optimized);
    assert.equal((await startPromptOptimization(user, request)).id, run.id);
    assert.equal(calls, 1);
    await assert.rejects(getPromptOptimization({ ...user }, { id: run.id }), { status: 403 });
    const target = { id: run.id };
    const apply = { action: 'apply', context, prompt: edit };
    await assert.rejects(changePromptOptimization(user, target, { ...apply, context: { ...context, targetGroup: other } }), { status: 409 });
    const applied = await changePromptOptimization(user, target, apply);
    assert('applicationId' in applied && applied.applicationId);
    const row = await prisma.aiPromptOptimization.findUniqueOrThrow({ where: target, include: { applications: true } });
    assert.match(JSON.parse(row.context_json).prompt, /^ppenc:/);
    assert.match(row.result_json || '', /^ppenc:/);
    assert.match(row.applications[0].edited_prompt, /^ppenc:/);
    assert.equal((await getPromptOptimization(user, target)).application?.prompt, edit);
    await assert.rejects(linkPromptOptimization(prisma, user, project.id, workspace.id, context.groupKey,
      'no-generated-task', applied.applicationId, edit), { status: 409 });
    const undone = await changePromptOptimization(user, target, { action: 'undo', context: { ...context, prompt: edit } });
    assert('prompt' in undone);
    assert.equal(undone.prompt, original);
    assert.deepEqual((await listPromptOptimizationHistory(user, project.id, group.groupId)).map(item => item.id), [run.id]);
    assert.deepEqual(await listPromptOptimizationHistory(user, project.id), []);
    assert.equal((await readVideoPromptGroupDetail(user, other)).body, '水面用深色。');
    assert.equal(await prisma.videoTask.count(), 0);
    const reapplied = await changePromptOptimization(user, target, apply);
    assert('applicationId' in reapplied && reapplied.applicationId);
    const updated = await saveVideoPromptGroup(user, { groupId: group.groupId, requestId: randomUUID(), revision: first.revision,
      name: '纸船', body: edit + ' 水面静止。', shared: true, disabled: false, optimizationApplicationId: reapplied.applicationId });
    assert.equal(updated.state, 'saved');
    assert('optimizationApplicationId' in updated);
    assert.equal(updated.optimizationApplicationId, reapplied.applicationId);
    const task = await prisma.videoTask.create({ data: { provider: 'fixture', model: 'seedance',
      generation_mode: 'all_in_one_reference', workspace_id: workspace.id, project_id: project.id,
      user_id: user.id, owner_user_id: user.id, prompt: '个人描述' } });
    const updatedGroupKey = JSON.stringify([{ groupId: updated.groupId, versionId: updated.versionId }, other]);
    await linkPromptOptimization(prisma, user, project.id, workspace.id, updatedGroupKey, task.id, reapplied.applicationId, task.prompt);
    assert.equal((await prisma.aiPromptGeneration.findUniqueOrThrow({ where: { task_id: task.id } })).edited_again, true);
    console.log('Protected group optimization passed: approved transport, identity, encryption, isolation, undo and generation attribution.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  globalThis.fetch = realFetch;
  rmSync(root, { recursive: true, force: true });
});
