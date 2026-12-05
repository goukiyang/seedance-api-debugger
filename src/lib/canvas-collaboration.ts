import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { assertInternalOnly } from '@/lib/access/feature-guard';
import { AuthError, type SessionUser } from '@/lib/auth/session';
import { isRoleCollaborationReadOnly } from '@/lib/canvas-roles/guard';
import {
  CANVAS_MUTATION_TTL_MS, CanvasDocumentError, assertCanReadCanvasDocument,
  canvasMetadata, parseCanvasSnapshot, saveCanvasHistory,
} from '@/lib/canvas-documents';
import { prisma, retrySqliteBusy } from '@/lib/prisma';
import { assertProjectActiveInTransaction } from '@/lib/projects/permissions';
import {
  canCopyAlbumImage, canUseAlbumImage, canViewReferenceImage, getReferenceImageByIdForAccess,
} from '@/lib/reference-albums/permissions';

const INVITE_SCOPE = 'invite-v1:';
type Db = Prisma.TransactionClient;
type Snapshot = ReturnType<typeof parseCanvasSnapshot>;
type Node = Snapshot['canvas']['nodes'][number];

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
}

function invitations(value: string): Record<string, string> {
  if (!value.startsWith(INVITE_SCOPE)) return {};
  return JSON.parse(value.slice(INVITE_SCOPE.length));
}

async function collaborationAccess(db: Db, user: SessionUser, documentId: string) {
  assertInternalOnly(user, '外部账号无权使用无限画布。');
  const document = await db.canvasDocument.findUnique({ where: { id: documentId } });
  if (!document?.project_id || document.status === 'deleted' || user.status !== 'active') {
    throw new AuthError('画布不存在或无权访问', 404);
  }
  const member = await db.projectMember.findUnique({
    where: { project_id_user_id: { project_id: document.project_id, user_id: user.id } },
    include: { project: { select: { id: true, name: true, type: true, status: true, owner_user_id: true } } },
  });
  if (!member || member.status !== 'active' || !['team', 'public'].includes(member.project.type)
    || member.project.status === 'deleted' || invitations(document.access_scope)[user.id] !== member.joined_at.toISOString()) {
    throw new AuthError('未受邀或邀请已失效，请联系画布所有者', 403);
  }
  return { document, project: member.project, canEdit: document.status === 'active' && member.project.status === 'active'
    && ['project_owner', 'editor', 'member'].includes(member.role)
    && document.protocol_version >= 2 && !(document.schema_version >= 5 && isRoleCollaborationReadOnly()) };
}

export async function canvasInvitationSettings(user: SessionUser, documentId: string) {
  const document = await assertCanReadCanvasDocument(user, documentId);
  const project = document.project_id && await prisma.project.findUnique({ where: { id: document.project_id } });
  if (!project || !['team', 'public'].includes(project.type)) return { members: [], can_invite: false };
  const people = await prisma.projectMember.findMany({
    where: { project_id: project.id, status: 'active', user_id: { not: user.id }, user: { status: 'active', account_type: 'internal' } },
    select: { user_id: true, role: true, joined_at: true, user: { select: { name: true, username: true } } },
    orderBy: { user_id: 'asc' },
  });
  const current = invitations(document.access_scope);
  return { can_invite: project.status === 'active' && document.status === 'active',
    members: people.map(person => ({ id: person.user_id, name: person.user.name || person.user.username,
      read_only: person.role === 'viewer', invited: current[person.user_id] === person.joined_at.toISOString() })) };
}

export async function setCanvasInvitation(user: SessionUser, documentId: string, memberId: unknown, invite: boolean) {
  if (!validId(memberId) || memberId === user.id) throw new AuthError('请选择一名项目成员', 400);
  await retrySqliteBusy(() => prisma.$transaction(async db => {
    const document = await assertCanReadCanvasDocument(user, documentId, undefined, db);
    if (!document.project_id) throw new AuthError('此画布还未关联团队项目', 409);
    const current = invitations(document.access_scope);
    if (invite) {
      const member = await db.projectMember.findUnique({
        where: { project_id_user_id: { project_id: document.project_id, user_id: memberId } },
        include: { project: { select: { type: true, status: true } }, user: { select: { status: true, account_type: true } } },
      });
      if (!member || member.status !== 'active' || member.user.status !== 'active' || member.user.account_type !== 'internal'
        || !['team', 'public'].includes(member.project.type) || member.project.status !== 'active' || document.status !== 'active') {
        throw new AuthError('只能邀请当前团队项目的有效成员', 403);
      }
      current[memberId] = member.joined_at.toISOString();
    } else {
      delete current[memberId];
    }
    const accessScope = Object.keys(current).length ? `${INVITE_SCOPE}${JSON.stringify(current)}` : 'private';
    if (accessScope !== document.access_scope) {
      await db.canvasDocument.update({ where: { id: documentId }, data: { access_scope: accessScope } });
    }
  }));
}

function editableText(node: Node) {
  const key = ['text', 'script'].includes(node.type) ? 'authoredText' : ['image', 'video'].includes(node.type) ? 'prompt' : null;
  if (!key) return null;
  const text = key === 'authoredText' ? node.data.authoredText ?? node.data.generatedText ?? node.data.prompt : node.data.prompt;
  return { key, text: typeof text === 'string' ? text : '' };
}

function mediaRef(node: Node) {
  const ref = node.data.referenceImageId ?? node.data.reference_image_id;
  return node.type === 'image' && validId(ref) ? ref : null;
}

async function projectedSnapshot(db: Db, user: SessionUser, source: Snapshot, projectId: string, copy: boolean) {
  const referenceIds = new Set(source.canvas.nodes.map(mediaRef).filter((value): value is string => value !== null));
  const references = new Set<string>();
  for (const id of Array.from(referenceIds)) {
    const image = await getReferenceImageByIdForAccess(id, db);
    if (!image || (image.asset && image.asset.status !== 'active')) continue;
    const projectBound = image.album.project_id && (image.album.album_type === 'project' || image.album.visibility === 'project');
    const allowed = copy
      ? (!projectBound || image.album.project_id === projectId) && await canCopyAlbumImage(user, image, db) && await canUseAlbumImage(user, image, db)
      : await canViewReferenceImage(user, image, db);
    if (allowed) references.add(id);
  }
  const hiddenNodes: string[] = [];
  const nodes = source.canvas.nodes.map(node => {
    const { id, x, y, type } = node;
    const text = editableText(node);
    const ref = mediaRef(node);
    const privateMedia = Boolean(node.data.assetId || node.data.asset_id || node.data.referenceImageId
      || node.data.reference_image_id || node.data.previewImage || node.data.originalUrl || node.data.videoUrl
      || node.data.audioUrl || node.data.generationResult || node.data.taskId || node.data.canvas_references);
    if (!text || (privateMedia && !ref) || (ref && !references.has(ref))) hiddenNodes.push(id);
    if (!text) return { id, x, y, type: 'text', data: { title: '此节点不可随画布共享', authoredText: '' } };
    const title = (privateMedia && !ref) || (ref && !references.has(ref)) ? '需重新选择素材'
      : ref ? '参考图' : typeof node.data.title === 'string' ? node.data.title : '未命名节点';
    const data: Record<string, unknown> = { title, [text.key]: text.text };
    if (ref && references.has(ref)) {
      data.referenceImageId = ref;
      if (!copy) data.previewImage = `/api/reference-images/${encodeURIComponent(ref)}/content?variant=thumbnail`;
    }
    return { id, x, y, type, data };
  });
  const connections = source.canvas.connections.map(({ from, to }) => ({ from, to }));
  const viewport = source.canvas.viewport as Record<string, number> | undefined;
  const snapshot = { schema: 'ultimate_canvas.v1', schemaVersion: 2, context: { project_id: projectId },
    canvas: { version: 1, nodes, connections, ...(viewport ? { viewport: { scale: viewport.scale, offsetX: viewport.offsetX,
      offsetY: viewport.offsetY, nextNodeId: viewport.nextNodeId } } : {}) } };
  return { snapshot, hiddenNodes };
}

export async function sharedCanvasDocument(user: SessionUser, documentId: string, targetProject?: string) {
  // SQLite interactive transactions acquire a write lock. Media checks are read-only.
  const { document, project, canEdit } = await collaborationAccess(prisma, user, documentId);
  const source = parseCanvasSnapshot(document.document_json, document.project_id, false);
  if (targetProject) {
    if (!canEdit) throw new AuthError('当前共享权限仅可查看画布', 403);
    await assertProjectActiveInTransaction(prisma, user, targetProject);
  }
  const { snapshot, hiddenNodes } = await projectedSnapshot(prisma, user, source, targetProject || document.project_id!, Boolean(targetProject));
  const documentJson = JSON.stringify(snapshot);
  if (targetProject) return { copy: { title: `${document.title.slice(0, 115)} 副本`, document_json: documentJson,
    restricted_nodes: hiddenNodes.length } } as const;
  const { document_json: _original, ...metadata } = document;
  return { document: { ...canvasMetadata(metadata), schema_version: 2, active_generation_node_id: null,
    workspace_context: null, document_json: documentJson,
    collaboration: { actor_user_id: user.id, project: { ...project, can_generate: false, group: 'joined' },
      can_edit_text: canEdit, restricted_nodes: hiddenNodes,
      editable_nodes: source.canvas.nodes.filter(node => editableText(node)).map(node => node.id) } } } as const;
}

export async function editSharedCanvasText(user: SessionUser, documentId: string, body: Record<string, unknown>) {
  const { node_id: nodeId, mutation_id: mutationId, base_text: baseText, text } = body;
  if (!validId(nodeId) || !validId(mutationId) || typeof baseText !== 'string' || typeof text !== 'string') {
    throw new AuthError('缺少原文字或保存编号', 400);
  }
  const hash = createHash('sha256').update(JSON.stringify(['canvas-edit-text', documentId, nodeId, baseText, text])).digest('hex');
  const where = { actor_user_id_mutation_id: { actor_user_id: user.id, mutation_id: mutationId } };
  try {
    return await prisma.$transaction(async db => {
      const { document, canEdit } = await collaborationAccess(db, user, documentId);
      const receipt = await db.canvasDocumentMutation.findUnique({ where });
      if (receipt && receipt.created_at.getTime() >= Date.now() - CANVAS_MUTATION_TTL_MS) {
        if (receipt.request_hash !== hash) throw new AuthError('保存编号对应的文字有变化', 409);
        return JSON.parse(receipt.response_json) as { revision: number };
      }
      if (!canEdit) throw new AuthError('当前画布只读', 403);
      parseCanvasSnapshot(document.document_json, document.project_id, false);
      const snapshot = JSON.parse(document.document_json) as Snapshot;
      const node = snapshot.canvas.nodes.find(item => item.id === nodeId);
      const existing = node && editableText(node);
      if (!node || !existing || existing.text !== baseText && existing.text !== text) {
        throw new CanvasDocumentError('此节点已更新。草稿已保留，请先查看最新文字。', 409, 'shared_text_conflict');
      }
      let revision = document.revision;
      if (existing.text !== text) {
        node.data[existing.key] = text;
        const updatedJson = JSON.stringify(snapshot);
        parseCanvasSnapshot(updatedJson, document.project_id, false);
        const saved = await db.canvasDocument.update({ where: { id: documentId, revision: document.revision },
          data: { document_json: updatedJson, revision: { increment: 1 } } });
        revision = saved.revision;
        await saveCanvasHistory(db, saved);
      }
      if (receipt) await db.canvasDocumentMutation.delete({ where });
      await db.canvasDocumentMutation.create({ data: { actor_user_id: user.id, mutation_id: mutationId,
        document_id: documentId, request_hash: hash, response_json: JSON.stringify({ revision }) } });
      return { revision };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2025', 'P2034', 'P1008', 'P2028', 'P2002'].includes(error.code)) {
      throw new CanvasDocumentError('画布正在保存，请保留草稿并用原编号重试。', 409, 'shared_write_conflict');
    }
    throw error;
  }
}
