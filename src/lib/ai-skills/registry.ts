import { createHash, randomUUID } from 'node:crypto';
import type { AiSkill, AiSkillVersion, Prisma } from '@prisma/client';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { assertCanManageProject } from '@/lib/projects/permissions';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { isStoredPrivatePrompt, privateOrigin } from '@/lib/security/private-prompts.server';
import { missingSkillInputs, normalizeSkillDraft, skillInput, skillRevision, skillText, storedTextDefinition, type TextSkillDefinition } from './definition';

type CatalogDb = Pick<Prisma.TransactionClient, 'aiSkill' | 'project'>;

export const skillAccountSelect = {
  id: true, status: true, expires_at: true, role: true, account_type: true, feature_profile_id: true,
  feishu_tenant_key: true, feishu_user_id: true, feishu_open_id: true, feishu_union_id: true,
} satisfies Prisma.UserSelect;

export function isActiveSkillAccount(account: Prisma.UserGetPayload<{ select: typeof skillAccountSelect }> | null) {
  return Boolean(account && account.status === 'active' && (!account.expires_at || account.expires_at > new Date())
    && canUseCompanyTemplates(account));
}

export function assertOrdinarySkill(ownerId: string, skillId: string) {
  if (privateOrigin('skill', skillId, ownerId)) {
    throw new AuthError('此工单的隔离入口仅支持普通文字定义', 403);
  }
}

export async function availableAiSkills(user: SessionUser, db: CatalogDb = prisma): Promise<Prisma.AiSkillWhereInput> {
  const tenant = user.feishu?.tenant_key ?? null;
  const projects = await db.project.findMany({ where: { status: 'active', type: { not: 'system' }, OR: [
    { owner_user_id: user.id }, { members: { some: { user_id: user.id, status: 'active' } } },
  ] }, select: { id: true } });
  const sameTenant = { owner: { feishu_tenant_key: tenant } };
  return {
    status: 'published',
    published_version_id: { not: null },
    OR: [
      { owner_id: user.id },
      { ...sameTenant, grants: { some: { user_id: user.id } } },
      { ...sameTenant, audience: 'project', audience_project_id: { in: projects.map(project => project.id) } },
      ...(tenant ? [{ ...sameTenant, audience: 'company' }] : []),
    ],
  };
}

export function skillDraftFingerprint(skill: Pick<AiSkill, 'name' | 'description' | 'definition_json'>) {
  return createHash('sha256').update(JSON.stringify([skill.name, skill.description, skill.definition_json])).digest('hex');
}

function ownerOverview(skill: Pick<AiSkill, 'id' | 'name' | 'description' | 'status' | 'revision' | 'published_version_id'>) {
  return { id: skill.id, name: skill.name, description: skill.description, status: skill.status,
    revision: skill.revision, publishedVersionId: skill.published_version_id };
}

function publishedOverview(skillId: string, version: Pick<AiSkillVersion, 'id' | 'number' | 'name' | 'description' | 'definition_json'>) {
  const { fields, category } = storedTextDefinition(version.definition_json);
  return { id: skillId, name: version.name, description: version.description, fields, category,
    versionId: version.id, version: version.number };
}

const summarySelect = {
  id: true, number: true, name: true, description: true, definition_json: true,
} satisfies Prisma.AiSkillVersionSelect;

export async function listAiSkills(user: SessionUser, owned: boolean, after: string | null,
  filter: { search?: string; source?: string; status?: string } = {}) {
  const conditions: Prisma.AiSkillWhereInput[] = [owned ? { owner_id: user.id } : await availableAiSkills(user)];
  if (after) conditions.push({ id: { gt: after } });
  if (!owned && filter.source === 'own') conditions.push({ owner_id: user.id });
  if (!owned && filter.source === 'shared') conditions.push({ owner_id: { not: user.id } });
  if (!owned && filter.source === 'favorites') conditions.push({ favorites: { some: { user_id: user.id } } });
  if (!owned && filter.source === 'organization') conditions.push({ audience: { in: ['project', 'company'] } });
  if (owned && filter.status && ['draft', 'published', 'disabled', 'deleted'].includes(filter.status)) {
    conditions.push({ status: filter.status });
  }
  if (filter.search) {
    const search = { OR: [{ name: { contains: filter.search } }, { description: { contains: filter.search } },
      { definition_json: { contains: `"category":${JSON.stringify(filter.search)}` } }] };
    conditions.push(owned ? search : { OR: [{ published_version: { is: search } },
      { owner: { OR: [{ name: { contains: filter.search } }, { username: { contains: filter.search } }] } }] });
  }
  const rows = await prisma.aiSkill.findMany({
    where: { AND: conditions },
    select: { id: true, owner_id: true, name: true, description: true, status: true, revision: true,
      published_version_id: true, published_version: { select: summarySelect },
      owner: { select: { name: true, username: true } }, audience: true,
      favorites: { where: { user_id: user.id }, select: { user_id: true } } },
    orderBy: { id: 'asc' },
    take: 31,
  });
  const page = rows.slice(0, 30);
  const items = owned ? page.map(ownerOverview) : page.flatMap(skill => (
    skill.published_version && !privateOrigin('skill', skill.id, skill.owner_id)
      ? [{ ...publishedOverview(skill.id, skill.published_version), source: skill.owner_id === user.id ? 'own' : 'shared',
          author: skill.owner.name || skill.owner.username, favorite: Boolean(skill.favorites.length), audience: skill.audience }] : []
  ));
  return { items, nextCursor: rows.length > page.length ? page.at(-1)?.id : null };
}

export async function readAiSkill(user: SessionUser, id: string, view: 'auto' | 'owned' | 'published') {
  if (view !== 'published') {
    const own = await prisma.aiSkill.findFirst({ where: { id, OR: [{ owner_id: user.id },
      { owner: { feishu_tenant_key: user.feishu?.tenant_key ?? null }, status: 'published',
        grants: { some: { user_id: user.id, can_edit_draft: true } } }] } });
    if (own) {
      assertOrdinarySkill(own.owner_id, own.id);
      if (own.owner_id !== user.id) {
        return { ...ownerOverview(own), definition: storedTextDefinition(own.definition_json), versions: [], shares: [],
          canManage: false, test: null, audience: own.audience, audienceProjectId: own.audience_project_id };
      }
      const [versions, shares, test] = await Promise.all([
        prisma.aiSkillVersion.findMany({ where: { skill_id: id }, orderBy: { number: 'desc' },
          select: { id: true, number: true, name: true, source_revision: true, created_at: true } }),
        prisma.aiSkillGrant.findMany({ where: { skill_id: id }, orderBy: { user_id: 'asc' },
          select: { can_view_instruction: true, can_copy_config: true, can_edit_draft: true,
            user: { select: { username: true, name: true } } } }),
        prisma.aiSkillRun.findFirst({ where: { skill_id: id, status: 'succeeded', test_fingerprint: skillDraftFingerprint(own) },
          orderBy: { finished_at: 'desc' }, select: { id: true, finished_at: true } }),
      ]);
      return { ...ownerOverview(own), definition: storedTextDefinition(own.definition_json), versions,
        shares: shares.map(({ user, ...rights }) => ({ ...user, ...rights })), test,
        audience: own.audience, audienceProjectId: own.audience_project_id, canManage: true };
    }
  }
  if (view === 'owned') throw new AuthError('Skill 不存在或无权管理', 404);
  const row = await prisma.aiSkill.findFirst({
    where: { id, ...await availableAiSkills(user) },
    select: { id: true, owner_id: true, published_version: { select: summarySelect },
      grants: { where: { user_id: user.id }, select: { can_view_instruction: true, can_copy_config: true, can_edit_draft: true } } },
  });
  if (!row?.published_version) throw new AuthError('Skill 不存在或无权访问', 404);
  assertOrdinarySkill(row.owner_id, row.id);
  return { ...publishedOverview(row.id, row.published_version),
    canView: row.owner_id === user.id || row.grants[0]?.can_view_instruction === true,
    canCopy: row.owner_id === user.id || row.grants[0]?.can_copy_config === true,
    canEdit: row.owner_id === user.id || row.grants[0]?.can_edit_draft === true };
}

export async function readAiSkillVersion(user: SessionUser, id: string, versionId: string) {
  const row = await prisma.aiSkillVersion.findFirst({
    where: { id: versionId, skill_id: id, skill: { OR: [{ owner_id: user.id }, {
      ...await availableAiSkills(user), published_version_id: versionId,
      grants: { some: { user_id: user.id, can_view_instruction: true } },
    }] } }, include: { skill: { select: { owner_id: true } } },
  });
  if (!row) throw new AuthError('版本不存在或无权访问', 404);
  assertOrdinarySkill(row.skill.owner_id, id);
  return { ...publishedOverview(id, row), definition: storedTextDefinition(row.definition_json),
    sourceRevision: row.source_revision, createdAt: row.created_at };
}

export async function portableAiSkill(user: SessionUser, id: string) {
  const row = await prisma.aiSkill.findFirst({ where: { id, OR: [
    { owner_id: user.id, status: { not: 'deleted' } },
    { ...await availableAiSkills(user), grants: { some: { user_id: user.id, can_copy_config: true } } },
  ] }, include: { published_version: true } });
  if (!row) throw new AuthError('Skill 不存在或无权复制、导出', 404);
  assertOrdinarySkill(row.owner_id, id);
  const source = row.owner_id === user.id ? row : row.published_version;
  if (!source) throw new AuthError('没有可以导出的版本', 404);
  const definition = storedTextDefinition(source.definition_json);
  return { schema: 'sd2-ai-skill/v1', name: source.name, description: source.description, definition };
}

export async function setAiSkillFavorite(user: SessionUser, id: string, favorite: unknown) {
  if (typeof favorite !== 'boolean') throw new AuthError('收藏设置无效', 400);
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const row = await tx.aiSkill.findFirst({ where: { id, ...await availableAiSkills(user, tx) }, select: { owner_id: true } });
    if (!row) throw new AuthError('Skill 不存在或无权访问', 404);
    assertOrdinarySkill(row.owner_id, id);
    const key = { skill_id: id, user_id: user.id };
    if (favorite) await tx.aiSkillFavorite.upsert({ where: { skill_id_user_id: key }, create: key, update: {} });
    else await tx.aiSkillFavorite.deleteMany({ where: key });
    return { favorite };
  }));
}

function draftData(body: Record<string, unknown>) {
  const data = normalizeSkillDraft(body);
  if (isStoredPrivatePrompt(storedTextDefinition(data.definition_json).instruction)) {
    throw new AuthError('不可导入受保护的提示词定义', 400);
  }
  return data;
}

export async function createAiSkill(user: SessionUser, body: Record<string, unknown>) {
  const data = draftData(body);
  const id = randomUUID();
  assertOrdinarySkill(user.id, id);
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const created = await tx.aiSkill.create({ data: { id, owner_id: user.id, original_author_id: user.id, ...data } });
    await tx.operationLog.create({ data: { operator_id: user.id, action: 'ai_skill_create', target_type: 'ai_skill', target_id: id } });
    return ownerOverview(created);
  }));
}

async function assertNoActiveDependents(id: string, tx: Prisma.TransactionClient) {
  const references = await tx.aiSkill.findMany({ where: { status: 'published', id: { not: id },
    published_version: { is: { definition_json: { contains: JSON.stringify(id) } } } },
    select: { published_version: { select: { definition_json: true } } } });
  const count = references.filter(({ published_version }) => published_version
    && storedTextDefinition(published_version.definition_json).video?.dependencies?.includes(id)).length;
  if (count) throw new AuthError(`还有 ${count} 个已发布技能依赖此 Skill。请先解除依赖或停用它们。`, 409);
}

async function assertVideoSkillDependencies(user: SessionUser, id: string, rules: TextSkillDefinition['video'], tx: Prisma.TransactionClient) {
  if (rules?.dependencies?.includes(id) || rules?.conflicts?.includes(id)) throw new AuthError('技能不能依赖自身或与自身互斥', 400);
  if (!rules?.dependencies?.length) return;
  const dependencies = await tx.aiSkill.findMany({ where: { ...await availableAiSkills(user, tx),
    id: { in: rules.dependencies } }, select: { published_version: { select: { definition_json: true } } } });
  if (dependencies.length !== rules.dependencies.length || dependencies.some(dependency => !dependency.published_version
    || storedTextDefinition(dependency.published_version.definition_json).video?.role !== 'auxiliary')) {
    throw new AuthError('依赖未发布、无权使用，或指定了非辅助依赖', 409);
  }
}

export async function changeAiSkill(user: SessionUser, id: string, body: Record<string, unknown>) {
  const revision = skillRevision(body.revision);
  const action = body.action;
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const skill = await tx.aiSkill.findFirst({ where: { id, OR: [{ owner_id: user.id },
      ...(action === 'transfer' && user.role === 'admin' && user.feishu?.tenant_key
        ? [{ owner: { feishu_tenant_key: user.feishu.tenant_key, status: { not: 'active' } }, audience: { not: 'private' } }] : []),
      ...(action === 'save' ? [{ owner: { feishu_tenant_key: user.feishu?.tenant_key ?? null },
        status: 'published', grants: { some: { user_id: user.id, can_edit_draft: true } } }] : [])] } });
    if (!skill) throw new AuthError('Skill 不存在或无权管理', 404);
    assertOrdinarySkill(user.id, id);
    if (skill.revision !== revision) throw new AuthError('Skill 已更新，请重新读取，当前输入可以保留', 409);
    if (skill.status === 'deleted' && action !== 'restore') throw new AuthError('请先恢复已删除的 Skill', 409);

    let changes: Prisma.AiSkillUncheckedUpdateInput;
    switch (action) {
      case 'save':
        changes = draftData(body);
        break;
      case 'publish': {
        const tested = await tx.aiSkillRun.findFirst({ where: { skill_id: id, status: 'succeeded', test_fingerprint: skillDraftFingerprint(skill) },
          select: { id: true } });
        if (!tested) throw new AuthError('请先用当前草稿完成一次有效试跑', 409);
        await assertVideoSkillDependencies(user, id, storedTextDefinition(skill.definition_json).video, tx);
        const last = await tx.aiSkillVersion.findFirst({ where: { skill_id: id },
          orderBy: { number: 'desc' }, select: { number: true } });
        const version = await tx.aiSkillVersion.create({ data: { skill_id: id, number: (last?.number || 0) + 1,
          source_revision: revision, name: skill.name, description: skill.description, definition_json: skill.definition_json } });
        changes = { status: 'published', published_version_id: version.id };
        break;
      }
      case 'disable':
        if (skill.status !== 'published') throw new AuthError('只能停用已发布的 Skill', 409);
        await assertNoActiveDependents(id, tx);
        changes = { status: 'disabled' };
        break;
      case 'enable': {
        if (skill.status !== 'disabled' || !skill.published_version_id) throw new AuthError('没有可以启用的版本', 409);
        const version = await tx.aiSkillVersion.findUniqueOrThrow({ where: { id: skill.published_version_id } });
        await assertVideoSkillDependencies(user, id, storedTextDefinition(version.definition_json).video, tx);
        changes = { status: 'published' };
        break;
      }
      case 'delete': {
        await assertNoActiveDependents(id, tx);
        await tx.aiSkillGrant.deleteMany({ where: { skill_id: id } });
        changes = { status: 'deleted', published_version_id: null, deleted_at: new Date(), audience: 'private', audience_project_id: null };
        break;
      }
      case 'restore':
        if (skill.status !== 'deleted') throw new AuthError('只有已删除的 Skill 可以恢复为草稿', 409);
        changes = { status: 'draft', deleted_at: null };
        break;
      case 'rollback': {
        if (skill.status !== 'published') throw new AuthError('只可回滚已发布的 Skill', 409);
        const versionId = skillText(body.versionId, '版本编号', 80);
        const version = await tx.aiSkillVersion.findFirst({ where: { id: versionId, skill_id: id }, select: { id: true } });
        if (!version) throw new AuthError('找不到该历史版本', 404);
        changes = { published_version_id: version.id };
        break;
      }
      case 'restore-version': {
        const versionId = skillText(body.versionId, '版本编号', 80);
        const version = await tx.aiSkillVersion.findFirst({ where: { id: versionId, skill_id: id } });
        if (!version) throw new AuthError('找不到该历史版本', 404);
        await assertVideoSkillDependencies(user, id, storedTextDefinition(version.definition_json).video, tx);
        changes = { name: version.name, description: version.description, definition_json: version.definition_json };
        break;
      }
      case 'share':
      case 'revoke': {
        if (action === 'share' && skill.status !== 'published') throw new AuthError('请先发布 Skill', 409);
        const username = skillText(body.recipient, '接收人账号', 80);
        const recipient = await tx.user.findUnique({ where: { username }, select: skillAccountSelect });
        if (!recipient || recipient.id === user.id || (action === 'share' && (!isActiveSkillAccount(recipient)
          || recipient.feishu_tenant_key !== (user.feishu?.tenant_key ?? null)))) {
          throw new AuthError('接收人不可用', 404);
        }
        if (action === 'share') {
          const rights = { can_view_instruction: body.canView === true, can_copy_config: body.canCopy === true,
            can_edit_draft: body.canEdit === true };
          await tx.aiSkillGrant.upsert({
            where: { skill_id_user_id: { skill_id: id, user_id: recipient.id } },
            create: { skill_id: id, user_id: recipient.id, ...rights }, update: rights,
          });
        } else await tx.aiSkillGrant.deleteMany({ where: { skill_id: id, user_id: recipient.id } });
        changes = {};
        break;
      }
      case 'audience': {
        if (skill.status !== 'published') throw new AuthError('请先发布 Skill', 409);
        const audience = body.audience;
        if (audience !== 'private' && audience !== 'project' && audience !== 'company') throw new AuthError('共享范围无效', 400);
        let projectId: string | null = null;
        if (audience === 'project') {
          projectId = skillText(body.projectId, '项目编号', 80);
          await assertCanManageProject(user, projectId, tx);
        }
        if (audience === 'company' && (!user.feishu?.tenant_key
          || (process.env.SD2_AI_SKILL_COMPANY_REVIEW === '1' && user.role !== 'admin'))) {
          throw new AuthError('全公司共享需要有效的组织身份及相应审批资格', 403);
        }
        changes = { audience, audience_project_id: projectId };
        break;
      }
      case 'transfer': {
        const username = skillText(body.recipient, '新所有者账号', 80);
        const recipient = await tx.user.findUnique({ where: { username }, select: skillAccountSelect });
        if (!recipient || !isActiveSkillAccount(recipient) || recipient.id === skill.owner_id
          || recipient.feishu_tenant_key !== (user.feishu?.tenant_key ?? null)) throw new AuthError('接收人不可用', 404);
        if (skill.audience_project_id) await assertCanManageProject(user, skill.audience_project_id, tx);
        await tx.aiSkillGrant.deleteMany({ where: { skill_id: id, user_id: recipient.id } });
        changes = { owner_id: recipient.id, original_author_id: skill.original_author_id ?? skill.owner_id };
        break;
      }
      default:
        throw new AuthError('无效的 Skill 操作', 400);
    }
    const updated = await tx.aiSkill.update({ where: { id, revision }, data: { ...changes, revision: { increment: 1 } } });
    await tx.operationLog.create({ data: { operator_id: user.id, action: `ai_skill_${action}`, target_type: 'ai_skill', target_id: id,
      detail: JSON.stringify({ revision: updated.revision, versionId: updated.published_version_id }) } });
    return ownerOverview(updated);
  }));
}

export async function resolveAiSkill(user: SessionUser, id: string, draftRevision: number | null, db: CatalogDb = prisma) {
  const row = await db.aiSkill.findFirst({
    where: { id, ...(draftRevision === null ? await availableAiSkills(user, db) : { owner_id: user.id, status: { not: 'deleted' } }) },
    include: { published_version: true, grants: { where: { user_id: user.id, can_view_instruction: true }, select: { user_id: true } } },
  });
  if (!row) throw new AuthError('Skill 不可用或无权执行', 404);
  assertOrdinarySkill(row.owner_id, row.id);
  if (draftRevision !== null) {
    if (row.revision !== draftRevision) throw new AuthError('草稿已更新，请重新读取后试跑', 409);
    return { definition: storedTextDefinition(row.definition_json), versionId: null, testFingerprint: skillDraftFingerprint(row),
      canViewInstruction: true, ownerId: row.owner_id };
  }
  if (!row.published_version) throw new AuthError('Skill 尚无可执行版本', 409);
  return { definition: storedTextDefinition(row.published_version.definition_json), versionId: row.published_version.id,
    testFingerprint: null, ownerId: row.owner_id, canViewInstruction: row.owner_id === user.id || Boolean(row.grants.length) };
}

export async function matchAiSkills(user: SessionUser, body: Record<string, unknown>) {
  const intent = skillText(body.intent, '使用目的', 500).normalize('NFKC').toLowerCase();
  const input = skillInput(body.input ?? {});
  const candidates = await prisma.aiSkill.findMany({
    where: await availableAiSkills(user),
    select: { id: true, owner_id: true, published_version: { select: summarySelect } },
    orderBy: { id: 'asc' },
  });
  let best = 0;
  const matches: Array<ReturnType<typeof publishedOverview> & { missingFields: string[] }> = [];
  for (const skill of candidates) {
    const version = skill.published_version;
    if (!version || privateOrigin('skill', skill.id, skill.owner_id)) continue;
    const definition = storedTextDefinition(version.definition_json);
    if (Object.keys(input).some(key => !definition.fields.some(field => field.key === key))) continue;
    const score = definition.triggers.filter(trigger => intent.includes(trigger)).length;
    if (!score || score < best) continue;
    if (score > best) { best = score; matches.length = 0; }
    matches.push({ ...publishedOverview(skill.id, version), missingFields: missingSkillInputs(definition.fields, input) });
  }
  const status = matches.length === 0 ? 'no_match' : matches.length > 1 ? 'ambiguous'
    : matches[0].missingFields.length ? 'needs_input' : 'matched';
  return { status, matches: matches.slice(0, 30) };
}
