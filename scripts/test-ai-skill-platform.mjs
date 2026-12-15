import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/lib/auth/password.ts';

const baselineSchema = process.argv[2];
assert(baselineSchema && existsSync(baselineSchema), 'Pass a pre-Skill Prisma schema as the first argument');
for (const name of ['.env', '.env.local', '.env.development', '.env.development.local']) {
  assert(!existsSync(name), 'Run the isolation check in a clean checkout without application dotenv files');
}

const isolate = mkdtempSync(path.join(os.tmpdir(), 'sd2-skills-api-'));
const dbUrl = `file:${path.join(isolate, 'upgrade.sqlite')}`;
const env = { PATH: process.env.PATH, HOME: isolate, NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: dbUrl, SESSION_SECRET: randomUUID() + randomUUID(), SD2_AI_SKILL_PLATFORM_ENABLED: '1' };
const db = new PrismaClient({ datasourceUrl: dbUrl });
const migration = 'prisma/migrations/20261214090000_ai_skill_platform/migration.sql';
const reasoningMigration = 'prisma/migrations/20261214100000_ai_skill_reasoning/migration.sql';
const videoOptimizationMigration = 'prisma/migrations/20261215100000_ai_skill_v1/migration.sql';
const model = 'gpt-skill-local-fixture';
const reasoningModel = 'gpt-6.2-sol';
const testContext = { model: 'seedance', duration: 4, referenceMode: 'all_in_one_reference', ratio: '16:9', resolution: '720p' };
const mark = 'SYNTHETIC_PROVIDER_ERROR_BODY_6f1d';
const calls = [];
let app;
let appLog = '';
let catalogGate;

function prisma(...args) {
  const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}

const upstream = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET' && req.url === '/v1/models') {
    if (catalogGate) {
      const gate = catalogGate;
      catalogGate = null;
      gate.joined.resolve();
      await gate.resume.promise;
    }
    res.end(JSON.stringify({ data: [{ id: model }, { id: reasoningModel }] }));
    return;
  }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    res.writeHead(404).end('{}');
    return;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const payload = JSON.parse(raw);
  const input = JSON.parse(payload.messages[1].content);
  calls.push(payload);
  res.setHeader('x-request-id', `fixture-${calls.length}`);
  await delay(120);
  if (input.text === 'timeout') {
    res.writeHead(504).end(JSON.stringify({ error: { message: mark } }));
    return;
  }
  if (typeof input.original === 'string') {
    if (input.original === '运输超时样本') {
      res.writeHead(504).end(JSON.stringify({ error: { message: mark } }));
      return;
    }
    const optimizedPrompt = input.original === '超长输出样本' ? '长'.repeat(20001) : input.original + '，保持动作清晰。';
    const content = input.original === '无效输出格式样本' ? 'not JSON'
      : JSON.stringify({ optimizedPrompt, changes: ['梳理动作节奏'], warnings: [] });
    res.end(JSON.stringify({ model: payload.model, choices: [{ message: { content } }],
      usage: { prompt_tokens: 9, completion_tokens: 8, total_tokens: 17 } }));
    return;
  }
  res.end(JSON.stringify({ model: payload.model, choices: [{ message: { content: `Fixture output for ${input.text}` } }],
    usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 } }));
});

try {
  prisma('db', 'push', '--schema', baselineSchema, '--skip-generate');
  for (const [username, role, accountType, feishu] of [
    ['author', 'admin', 'internal', 'author-feishu'], ['colleague', 'user', 'internal', 'coll'],
    ['outsider', 'user', 'internal', 'out'], ['external', 'admin', 'external', null],
    ['foreignadmin', 'admin', 'internal', 'outside-feishu'],
  ]) {
    await db.user.create({ data: { id: username, username, email: `${username}@example.invalid`, name: username,
      role, account_type: accountType, password_hash: hashPassword('local-test-password'),
      feishu_user_id: feishu, feishu_tenant_key: username === 'foreignadmin' ? 'outside-tenant' : feishu ? 'test-tenant' : null } });
  }
  const existingRow = { key: 'old_fixture', value_json: '{"untouched":true}' };
  await db.platformSetting.create({ data: existingRow });
  prisma('db', 'execute', '--url', dbUrl, '--file', migration);
  prisma('db', 'execute', '--url', dbUrl, '--file', reasoningMigration);
  prisma('db', 'execute', '--url', dbUrl, '--file', videoOptimizationMigration);
  prisma('migrate', 'diff', '--from-url', dbUrl, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code');
  assert.equal((await db.platformSetting.findUniqueOrThrow({ where: { key: existingRow.key } })).value_json, existingRow.value_json);
  assert.deepEqual(await db.$queryRawUnsafe('PRAGMA foreign_key_check'), []);

  const upstreamPort = await listen(upstream);
  const modelSettings = {
    enabled: true, base_url: `http://127.0.0.1:${upstreamPort}`, default_model: model,
    allowed_models: [model, reasoningModel], api_key: 'loopback-only-fixture-token',
  };
  await db.platformSetting.create({ data: { key: 'musk_api_v1', value_json: JSON.stringify(modelSettings) } });

  const probe = http.createServer();
  const port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const address = `http://127.0.0.1:${port}`;
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', String(port)],
    { env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const output of [app.stdout, app.stderr]) output.on('data', chunk => { appLog += chunk.toString(); });
  for (let i = 0; ; i++) {
    try {
      const ready = await fetch(`${address}/api/skills`, { signal: AbortSignal.timeout(3000) });
      if (ready.status === 401) break;
    } catch {}
    if (i === 45 || app.exitCode !== null) throw new Error(`Isolated Skill server did not become ready\n${appLog}`);
    await delay(500);
  }
  const session = async username => {
    const response = await fetch(`${address}/api/auth/login`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: username, password: 'local-test-password' }) });
    assert.equal(response.status, 200, await response.text());
    const session = response.headers.getSetCookie().find(cookie => cookie.startsWith('session='));
    assert(session);
    return session.split(';')[0];
  };
  const author = await session('author');
  const colleague = await session('colleague');
  const outsider = await session('outsider');
  const external = await session('external');
  const foreignAdmin = await session('foreignadmin');
  async function api(cookie, url, status, body, method = 'POST', origin = address) {
    const response = await fetch(address + url, { method: body === undefined ? 'GET' : method,
      headers: { Cookie: cookie, Origin: origin, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      signal: AbortSignal.timeout(65000),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const value = await response.json();
    assert.equal(response.status, status, `${url} ${JSON.stringify(value)}`);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    return value;
  }

  const payload = { name: 'Prompt helper', description: 'Input to prompt', definition: {
    type: 'text', instruction: 'Use the text to make a prompt.',
    fields: [{ key: 'text', label: 'Source', required: true }], triggers: ['prompt'],
    video: { models: [], referenceModes: [], priority: 0, fallback: true },
  } };
  await api(external, '/api/skills', 403);
  await api(author, '/api/skills', 403, payload, 'POST', 'https://other.example.invalid');
  await api(author, '/api/skills', 400, { ...payload, definition: { ...payload.definition, fields: [] } });
  let skill = await api(author, '/api/skills', 201, payload);
  const url = `/api/skills/${skill.id}`;
  const change = async (action, changes = {}) => {
    skill = await api(author, url, 200, { action, revision: skill.revision, ...changes }, 'PATCH');
  };
  await api(colleague, url, 404);
  const draftRun = await api(author, '/api/skill-runs', 200, {
    skillId: skill.id, requestKey: randomUUID(), draftRevision: skill.revision, input: { text: 'draft' }, model, testContext,
  });
  assert.equal(draftRun.run.status, 'succeeded');
  assert.equal(draftRun.run.draftRevision, skill.revision);
  await change('publish');
  const firstVersion = skill.publishedVersionId;
  await api(author, url, 409, { action: 'publish', revision: 1 }, 'PATCH');
  await change('save', { ...payload, name: 'Second draft', definition: { ...payload.definition, instruction: 'New instructions' } });
  assert.equal((await api(author, `${url}?view=published`, 200)).name, payload.name);
  await api(author, url, 404, { action: 'share', revision: skill.revision, recipient: 'external' }, 'PATCH');
  await change('share', { recipient: 'colleague' });
  assert.equal((await api(colleague, url, 200)).definition, undefined);
  await api(colleague, `${url}?versionId=${firstVersion}`, 404);
  await api(outsider, url, 404);
  await api(colleague, url, 404, { action: 'delete', revision: skill.revision }, 'PATCH');
  assert.equal((await api(outsider, '/api/skills/match', 200, { intent: 'new prompt' })).status, 'no_match');
  assert.equal((await api(colleague, '/api/skills/match', 200, { intent: 'new prompt' })).status, 'needs_input');
  assert.equal((await api(colleague, '/api/skills/match', 200, { intent: 'new prompt', input: { text: 'story' } })).status, 'matched');

  const submit = { skillId: skill.id, versionId: firstVersion, requestKey: randomUUID(), input: { text: 'story' }, model };
  await api(colleague, '/api/skill-runs', 400, { ...submit, input: {} });
  await api(colleague, '/api/skill-runs', 409, { ...submit, model: 'gpt-unavailable' });
  await db.platformSetting.update({ where: { key: 'musk_api_v1' },
    data: { value_json: JSON.stringify({ ...modelSettings, base_url: 'http://plaintext.example.invalid' }) } });
  assert.match((await api(colleague, '/api/skill-runs', 503, submit)).error, /HTTPS/);
  await db.platformSetting.update({ where: { key: 'musk_api_v1' },
    data: { value_json: JSON.stringify(modelSettings) } });
  const submitted = await Promise.all([
    api(colleague, '/api/skill-runs', 200, submit),
    api(colleague, '/api/skill-runs', 200, submit),
  ]);
  assert.equal(submitted[0].run.id, submitted[1].run.id);
  assert.equal(submitted.filter(value => !value.reused).length, 1);
  assert.equal(calls.length, 2, 'One trial and one accepted live run');
  assert.equal(calls.at(-1).messages[0].content, payload.definition.instruction);
  assert.equal(calls.at(-1).reasoning_effort, undefined);
  assert.equal(calls.at(-1).temperature, 0.2);
  const runId = submitted[0].run.id;
  assert.equal((await api(colleague, `/api/skill-runs/${runId}`, 200)).output, 'Fixture output for story');
  assert.equal((await api(colleague, `/api/skill-runs?requestKey=${submit.requestKey}`, 200)).usage.total_tokens, 9);
  assert.equal((await api(colleague, `/api/skill-runs/${runId}`, 200)).reasoningEffort, null);
  await api(author, `/api/skill-runs/${runId}`, 404);
  await api(colleague, '/api/skill-runs', 409, { ...submit, input: { text: 'changed' } });
  const unknownRequest = { ...submit, requestKey: randomUUID(), input: { text: 'timeout' } };
  const unknown = await api(colleague, '/api/skill-runs', 200, unknownRequest);
  assert.equal(unknown.run.status, 'unknown');
  assert.equal(unknown.run.output, null);
  assert.equal(unknown.run.usage, null);
  assert.equal((await api(colleague, '/api/skill-runs', 200, unknownRequest)).reused, true);
  assert.equal(calls.length, 3, 'Upstream 504 must not be retried by either layer');
  assert(!appLog.includes(mark), 'Do not log raw upstream error text for Skill runs');

  // Use a new fixture credential so the existing model-directory cache cannot skip the barrier.
  await db.platformSetting.update({ where: { key: 'musk_api_v1' },
    data: { value_json: JSON.stringify({ ...modelSettings, api_key: 'loopback-only-revocation' }) } });
  const gate = { joined: Promise.withResolvers(), resume: Promise.withResolvers() };
  catalogGate = gate;
  const pending = api(colleague, '/api/skill-runs', 403, { ...submit, requestKey: randomUUID() });
  await Promise.race([gate.joined.promise, pending.then(() => assert.fail('Model directory was not called'))]);
  try {
    await db.user.update({ where: { id: 'colleague' }, data: { status: 'disabled' } });
  } finally {
    gate.resume.resolve();
  }
  await pending;
  assert.equal(calls.length, 3, 'Disabled account must not reach model completion');
  await db.user.update({ where: { id: 'colleague' }, data: { status: 'active' } });

  const high = { ...submit, model: reasoningModel, reasoningEffort: 'high', requestKey: randomUUID() };
  await api(colleague, '/api/skill-runs', 400, { ...high, model });
  await api(colleague, '/api/skill-runs', 400, { ...high, reasoningEffort: 'low' });
  await api(outsider, '/api/skill-runs', 404, high);
  const highRun = (await api(colleague, '/api/skill-runs', 200, high)).run;
  assert.equal(highRun.reasoningEffort, 'high');
  assert.equal(highRun.reportedModel, reasoningModel);
  assert.equal(calls.at(-1).model, reasoningModel);
  assert.equal(calls.at(-1).reasoning_effort, 'high');
  assert.equal(calls.at(-1).temperature, undefined);
  assert.equal((await api(colleague, `/api/skill-runs/${highRun.id}`, 200)).reasoningEffort, 'high');
  assert.equal((await api(colleague, '/api/skill-runs', 200, high)).run.id, highRun.id);
  await api(colleague, '/api/skill-runs', 409, { ...high, reasoningEffort: undefined });
  assert.equal((await api(colleague, '/api/skill-runs', 200)).items.find(item => item.id === highRun.id).reasoningEffort, 'high');
  assert.equal(calls.length, 4, 'The selected reasoning effort must not be dropped or submitted twice');

  await api(author, url, 409, { action: 'publish', revision: skill.revision }, 'PATCH');
  await api(author, '/api/skill-runs', 200, { skillId: skill.id, requestKey: randomUUID(), draftRevision: skill.revision,
    input: { text: 'test changed draft' }, model, testContext });
  await change('publish');
  assert.notEqual(skill.publishedVersionId, firstVersion);
  const secondVersion = skill.publishedVersionId;
  await change('rollback', { versionId: firstVersion });
  assert.equal((await api(colleague, url, 200)).versionId, firstVersion);
  await change('rollback', { versionId: secondVersion });
  assert.equal((await api(colleague, `/api/skill-runs/${runId}`, 200)).versionId, firstVersion);
  await api(colleague, '/api/skill-runs', 409, { ...submit, requestKey: randomUUID() });
  await api(colleague, `${url}?view=export`, 404);
  await api(colleague, url, 404, { action: 'duplicate' }, 'PATCH');
  assert.equal((await api(author, `${url}?view=export`, 200)).schema, 'sd2-ai-skill/v1');
  await api(colleague, url, 200, { action: 'favorite', favorite: true }, 'PATCH');
  assert.equal((await api(colleague, '/api/skills?source=favorites', 200)).items[0].favorite, true);
  const importFile = '---\nname: Imported instruction\ndescription: Test only\n---\nKeep the original prompt.\n\n```bash\ntouch /tmp/sd2-must-not-execute\n```';
  assert.equal((await api(author, '/api/skills', 201, { action: 'preview-import', file: importFile })).name, 'Imported instruction');
  const imported = await api(author, '/api/skills', 201, { action: 'import', file: importFile });
  assert.equal(imported.status, 'draft');
  assert.equal(existsSync('/tmp/sd2-must-not-execute'), false);

  const project = await db.project.create({ data: { name: 'Skill QA', owner_user_id: 'author', created_by: 'author', type: 'personal' } });
  const workspace = await db.workspace.create({ data: { owner_id: 'author' } });
  const promptContext = { projectId: project.id, workspaceId: workspace.id, groupKey: '[]', model: 'seedance',
    referenceMode: 'all_in_one_reference', duration: 4, ratio: '16:9', resolution: '720p', assetKeys: [],
    prompt: '小悠跳起来击打网球，球飞向镜头，4秒，固定镜头，纯黑背景' };
  const firstOptimization = { context: promptContext, requestKey: randomUUID(), versionId: secondVersion, strength: 'standard' };
  const choicesQuery = new URLSearchParams({ projectId: project.id, model: promptContext.model, referenceMode: promptContext.referenceMode });
  await api(outsider, '/api/prompt-optimizations', 403, firstOptimization);
  await api(foreignAdmin, '/api/prompt-optimizations?' + choicesQuery, 403);
  await api(foreignAdmin, '/api/prompt-optimizations', 403, firstOptimization);
  await api(author, '/api/prompt-optimizations', 400, { ...firstOptimization, context: { ...promptContext, prompt: '' } });
  await api(author, '/api/prompt-optimizations', 400, { ...firstOptimization,
    context: { ...promptContext, prompt: '', assetKeys: ['unreadable-asset'] } });
  await api(author, '/api/prompt-optimizations', 409, { ...firstOptimization, context: { ...promptContext, duration: 5 } });
  const beforeVideo = await db.videoTask.count();
  const optimization = await api(author, '/api/prompt-optimizations', 200, firstOptimization);
  assert.equal(optimization.status, 'succeeded');
  assert.equal(optimization.skill.versionId, secondVersion);
  assert.equal(optimization.result.validation.status, 'pass');
  assert.match(optimization.result.optimizedPrompt, /小悠.*固定镜头.*纯黑背景/);
  const originalOptimizationCalls = calls.length;
  assert.equal((await api(author, '/api/prompt-optimizations', 200, firstOptimization)).id, optimization.id);
  assert.equal(calls.length, originalOptimizationCalls);
  const choices = await api(author, '/api/prompt-optimizations?' + choicesQuery, 200);
  assert(choices.find(choice => choice.versionId === secondVersion)?.lastUsedAt);
  const automatic = await api(author, '/api/prompt-optimizations', 200, { context: { ...promptContext,
    assetKeys: ['unreadable-asset'] }, requestKey: randomUUID() });
  assert.equal(automatic.skill.versionId, secondVersion);
  assert.match(automatic.result.matchReason, /通用技能/);
  assert.match(automatic.result.warnings.join(' '), /未通过读取核对/);
  assert.deepEqual(JSON.parse(calls.at(-1).messages[1].content).referenceTypes, []);
  assert.doesNotMatch(calls.at(-1).messages[1].content, /unreadable-asset|fixture-token/);
  for (const [prompt, status, message] of [
    ['无效输出格式样本', 'failed', /格式/], ['超长输出样本', 'failed', /字数上限/],
    ['运输超时样本', 'unknown', /核对原请求/],
  ]) {
    const request = { ...firstOptimization, requestKey: randomUUID(), context: { ...promptContext, prompt } };
    const run = await api(author, '/api/prompt-optimizations', 200, request);
    assert.equal(run.status, status);
    assert.match(run.error, message);
    const count = calls.length;
    assert.equal((await api(author, '/api/prompt-optimizations', 200, request)).id, run.id);
    assert.equal(calls.length, count);
  }
  const optimizationUrl = `/api/prompt-optimizations/${optimization.id}`;
  const apply = { action: 'apply', context: promptContext, prompt: optimization.result.optimizedPrompt };
  await api(author, optimizationUrl, 409, { ...apply, context: { ...promptContext, groupKey: 'different' } }, 'PATCH');
  const applied = await api(author, optimizationUrl, 200, apply, 'PATCH');
  assert(applied.applicationId);
  await api(author, optimizationUrl, 409, { action: 'undo', context: { ...promptContext, prompt: 'later edit' } }, 'PATCH');
  assert.equal((await api(author, optimizationUrl, 200, {
    action: 'undo', context: { ...promptContext, prompt: applied.prompt },
  }, 'PATCH')).prompt, promptContext.prompt);
  assert.equal(await db.videoTask.count(), beforeVideo);

  await change('revoke', { recipient: 'colleague' });
  await api(colleague, `/api/skill-runs/${runId}`, 404);
  await change('share', { recipient: 'colleague' });
  await change('disable');
  await api(colleague, url, 404);
  await change('delete');
  await change('restore');
  assert.equal(skill.status, 'draft');
  await change('restore-version', { versionId: firstVersion });
  assert.equal((await api(author, url, 200)).definition.instruction, payload.definition.instruction);
  await change('publish');
  await api(colleague, url, 404);
  let second = await api(author, '/api/skills', 201, { ...payload, name: 'Second tool' });
  await api(author, '/api/skill-runs', 200, { skillId: second.id, requestKey: randomUUID(), draftRevision: second.revision,
    input: { text: 'second skill draft' }, model, testContext });
  second = await api(author, `/api/skills/${second.id}`, 200, { action: 'publish', revision: second.revision }, 'PATCH');
  assert(second.publishedVersionId);
  assert.equal((await api(author, '/api/skills/match', 200, { intent: 'prompt', input: { text: 'test' } })).status, 'ambiguous');
  assert.equal(await db.aiSkillVersion.count({ where: { skill_id: skill.id } }), 3);
  assert.equal(await db.aiSkillRun.count(), 6);
  assert.equal(await db.aiSkillGrant.count({ where: { skill_id: skill.id } }), 0);
  assert.deepEqual(await db.$queryRawUnsafe('PRAGMA foreign_key_check'), []);
  console.log('Skill HTTP and SQLite checks passed (loopback model protocol, no real provider or production writes)');
} catch (error) {
  console.error(appLog.slice(-12000));
  throw error;
} finally {
  if (app && app.exitCode === null) {
    const closed = once(app, 'exit');
    app.kill();
    await closed;
  }
  if (upstream.listening) await new Promise(resolve => upstream.close(resolve));
  await db.$disconnect();
  rmSync(isolate, { recursive: true, force: true });
}
