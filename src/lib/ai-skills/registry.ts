import { randomUUID } from 'node:crypto';
import type { AiSkill, AiSkillVersion, Prisma } from '@prisma/client';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { canUseCompanyTemplates } from '@/lib/image-studio/access';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { isStoredPrivatePrompt, privateOrigin } from '@/lib/security/private-prompts.server';
import { missingSkillInputs, normalizeSkillDraft, skillInput, skillRevision, skillText, storedTextDefinition } from './definition';

type CatalogDb = Pick<Prisma.TransactionClient, 'aiSkill'>;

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

function availableTo(userId: string): Prisma.AiSkillWhereInput {
  return {
    status: 'published',
    published_version_id: { not: null },
    OR: [{ owner_id: userId }, { grants: { some: { user_id: userId } } }],
  };
}

function ownerOverview(skill: Pick<AiSkill, 'id' | 'name' | 'description' | 'status' | 'revision' | 'published_version_id'>) {
  return { id: skill.id, name: skill.name, description: skill.description, status: skill.status,
    revision: skill.revision, publishedVersionId: skill.published_version_id };
}

function publishedOverview(skillId: string, version: Pick<AiSkillVersion, 'id' | 'number' | 'name' | 'description' | 'definition_json'>) {
  const { fields } = storedTextDefinition(version.definition_json);
  return { id: skillId, name: version.name, description: version.description, fields,
    versionId: version.id, version: version.number };
}

const summarySelect = {
  id: true, number: true, name: true, description: true, definition_json: true,
} satisfies Prisma.AiSkillVersionSelect;

export async function listAiSkills(user: SessionUser, owned: boolean, after: string | null,
  filter: { search?: string; source?: string; status?: string } = {}) {
  const conditions: Prisma.AiSkillWhereInput[] = [owned ? { owner_id: user.id } : availableTo(user.id)];
  if (after) conditions.push({ id: { gt: after } });
  if (!owned && filter.source === 'own') conditions.push({ owner_id: user.id });
  if (!owned && filter.source === 'shared') conditions.push({ owner_id: { not: user.id } });
  if (owned && filter.status && ['draft', 'published', 'disabled', 'deleted'].includes(filter.status)) {
    conditions.push({ status: filter.status });
  }
  if (filter.search) {
    const search = { OR: [{ name: { contains: filter.search } }, { description: { contains: filter.search } }] };
    conditions.push(owned ? search : { published_version: { is: search } });
  }
  const rows = await prisma.aiSkill.findMany({
    where: { AND: conditions },
    select: { id: true, owner_id: true, name: true, description: true, status: true, revision: true,
      published_version_id: true, published_version: { select: summarySelect } },
    orderBy: { id: 'asc' },
    take: 31,
  });
  const page = rows.slice(0, 30);
  const items = owned ? page.map(ownerOverview) : page.flatMap(skill => (
    skill.published_version && !privateOrigin('skill', skill.id, skill.owner_id)
      ? [{ ...publishedOverview(skill.id, skill.published_version), source: skill.owner_id === user.id ? 'own' : 'shared' }] : []
  ));
  return { items, nextCursor: rows.length > page.length ? page.at(-1)?.id : null };
}

export async function readAiSkill(user: SessionUser, id: string, view: 'auto' | 'owned' | 'published') {
  if (view !== 'published') {
    const own = await prisma.aiSkill.findFirst({ where: { id, owner_id: user.id } });
    if (own) {
      assertOrdinarySkill(own.owner_id, own.id);
      const [versions, shares] = await Promise.all([
        prisma.aiSkillVersion.findMany({ where: { skill_id: id }, orderBy: { number: 'desc' },
          select: { id: true, number: true, name: true, source_revision: true, created_at: true } }),
        prisma.aiSkillGrant.findMany({ where: { skill_id: id }, orderBy: { user_id: 'asc' },
          select: { user: { select: { username: true, name: true } } } }),
      ]);
      return { ...ownerOverview(own), definition: storedTextDefinition(own.definition_json), versions,
        shares: shares.map(share => share.user) };
    }
  }
  if (view === 'owned') throw new AuthError('Skill 不存在或无权管理', 404);
  const row = await prisma.aiSkill.findFirst({
    where: { id, ...availableTo(user.id) },
    select: { id: true, owner_id: true, published_version: { select: summarySelect } },
  });
  if (!row?.published_version) throw new AuthError('Skill 不存在或无权访问', 404);
  assertOrdinarySkill(row.owner_id, row.id);
  return publishedOverview(row.id, row.published_version);
}

export async function readAiSkillVersion(user: SessionUser, id: string, versionId: string) {
  const row = await prisma.aiSkillVersion.findFirst({
    where: { id: versionId, skill_id: id, skill: { owner_id: user.id } },
  });
  if (!row) throw new AuthError('版本不存在或无权访问', 404);
  assertOrdinarySkill(user.id, id);
  return { ...publishedOverview(id, row), definition: storedTextDefinition(row.definition_json),
    sourceRevision: row.source_revision, createdAt: row.created_at };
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
  return ownerOverview(await prisma.aiSkill.create({ data: { id, owner_id: user.id, ...data } }));
}

export async function changeAiSkill(user: SessionUser, id: string, body: Record<string, unknown>) {
  const revision = skillRevision(body.revision);
  const action = body.action;
  return retrySqliteBusy(() => prisma.$transaction(async tx => {
    const skill = await tx.aiSkill.findFirst({ where: { id, owner_id: user.id } });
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
        const last = await tx.aiSkillVersion.findFirst({ where: { skill_id: id },
          orderBy: { number: 'desc' }, select: { number: true } });
        const version = await tx.aiSkillVersion.create({ data: { skill_id: id, number: (last?.number || 0) + 1,
          source_revision: revision, name: skill.name, description: skill.description, definition_json: skill.definition_json } });
        changes = { status: 'published', published_version_id: version.id };
        break;
      }
      case 'disable':
        if (skill.status !== 'published') throw new AuthError('只能停用已发布的 Skill', 409);
        changes = { status: 'disabled' };
        break;
      case 'delete':
        await tx.aiSkillGrant.deleteMany({ where: { skill_id: id } });
        changes = { status: 'deleted', published_version_id: null };
        break;
      case 'restore':
        if (skill.status !== 'deleted') throw new AuthError('只有已删除的 Skill 可以恢复为草稿', 409);
        changes = { status: 'draft' };
        break;
      case 'restore-version': {
        const versionId = skillText(body.versionId, '版本编号', 80);
        const version = await tx.aiSkillVersion.findFirst({ where: { id: versionId, skill_id: id } });
        if (!version) throw new AuthError('找不到该历史版本', 404);
        changes = { name: version.name, description: version.description, definition_json: version.definition_json };
        break;
      }
      case 'share':
      case 'revoke': {
        if (action === 'share' && skill.status !== 'published') throw new AuthError('请先发布 Skill', 409);
        const username = skillText(body.recipient, '接收人账号', 80);
        const recipient = await tx.user.findUnique({ where: { username }, select: skillAccountSelect });
        if (!recipient || recipient.id === user.id || (action === 'share' && !isActiveSkillAccount(recipient))) {
          throw new AuthError('接收人不可用', 404);
        }
        if (action === 'share') {
          await tx.aiSkillGrant.upsert({
            where: { skill_id_user_id: { skill_id: id, user_id: recipient.id } },
            create: { skill_id: id, user_id: recipient.id }, update: {},
          });
        } else await tx.aiSkillGrant.deleteMany({ where: { skill_id: id, user_id: recipient.id } });
        changes = {};
        break;
      }
      default:
        throw new AuthError('无效的 Skill 操作', 400);
    }
    return ownerOverview(await tx.aiSkill.update({ where: { id, revision }, data: { ...changes, revision: { increment: 1 } } }));
  }));
}

export async function resolveAiSkill(user: SessionUser, id: string, draftRevision: number | null, db: CatalogDb = prisma) {
  const row = await db.aiSkill.findFirst({
    where: { id, ...(draftRevision === null ? availableTo(user.id) : { owner_id: user.id, status: { not: 'deleted' } }) },
    include: { published_version: true },
  });
  if (!row) throw new AuthError('Skill 不可用或无权执行', 404);
  assertOrdinarySkill(row.owner_id, row.id);
  if (draftRevision !== null) {
    if (row.revision !== draftRevision) throw new AuthError('草稿已更新，请重新读取后试跑', 409);
    return { definition: storedTextDefinition(row.definition_json), versionId: null };
  }
  if (!row.published_version) throw new AuthError('Skill 尚无可执行版本', 409);
  return { definition: storedTextDefinition(row.published_version.definition_json), versionId: row.published_version.id };
}

export async function matchAiSkills(user: SessionUser, body: Record<string, unknown>) {
  const intent = skillText(body.intent, '使用目的', 500).normalize('NFKC').toLowerCase();
  const input = skillInput(body.input ?? {});
  const candidates = await prisma.aiSkill.findMany({
    where: availableTo(user.id),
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
