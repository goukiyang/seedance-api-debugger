import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mock } from 'node:test';
import type { SessionUser } from '../src/lib/auth/session';

const url = process.env.DATABASE_URL || '';
const file = /^file:(\/(?:private\/)?tmp\/sd2-canvas-collaboration-[A-Za-z0-9]+\/proof\.db)$/.exec(url)?.[1];
if (!file || process.env.NODE_ENV !== 'test' || realpathSync(file) !== file) {
  throw Error('Use a fresh synthetic canvas collaboration database in /tmp.');
}

async function main() {
  const require = createRequire(import.meta.url);
  const resolver = require('node:module') as { _resolveFilename: (...args: unknown[]) => string };
  const resolve = resolver._resolveFilename;
  const marker = require.resolve('next/dist/compiled/server-only/empty.js');
  const serverOnly = mock.method(resolver, '_resolveFilename', (...args: unknown[]) => args[0] === 'server-only' ? marker : resolve.apply(resolver, args));
  const { prisma } = await import('../src/lib/prisma');
  const { canvasInvitationSettings, setCanvasInvitation, sharedCanvasDocument, editSharedCanvasText } = await import('../src/lib/canvas-collaboration');
  const { assertCanEditCanvasDocument, canvasHistory, mutateCanvasDocument } = await import('../src/lib/canvas-documents');
  const rejects = (action: () => Promise<unknown>, status: number) => assert.rejects(action, error => (error as { status?: number }).status === status);
  try {
    const databases = await prisma.$queryRawUnsafe<Array<{ name: string; file: string }>>('PRAGMA database_list');
    assert.equal(databases.find(row => row.name === 'main')?.file, file);
    assert.equal(await prisma.user.count(), 0);
    const user = async (id: string, role = 'user') => await prisma.user.create({ data: { id,
      name: id, email: `${id}@example.invalid`, username: id, password_hash: 'synthetic-does-not-log-in', role,
      account_type: 'internal', status: 'active', feature_profile_id: 'internal_email_authorized', user_profile: 'core_video' } }) as SessionUser;
    const owner = await user('owner');
    const editor = await user('editor');
    const editorTwo = await user('editor-two');
    const viewer = await user('viewer');
    const admin = await user('admin', 'admin');
    const source = await prisma.project.create({ data: { name: 'A', type: 'team', created_by: owner.id, owner_user_id: owner.id } });
    const target = await prisma.project.create({ data: { name: 'B', type: 'personal', created_by: editor.id, owner_user_id: editor.id } });
    await prisma.projectMember.createMany({ data: [editor, editorTwo, viewer].map(person => ({
      user_id: person.id, project_id: source.id, role: person === viewer ? 'viewer' : 'editor',
    })) });
    const url = 'https://example.invalid/signed-original-not-for-sharing';
    const publicAlbum = await prisma.referenceAlbum.create({ data: { name: 'General', owner_user_id: owner.id, visibility: 'public' } });
    const projectAlbum = await prisma.referenceAlbum.create({ data: { name: 'A only', owner_user_id: owner.id, project_id: source.id, album_type: 'project', visibility: 'project' } });
    const generalRef = await prisma.referenceImage.create({ data: { owner_user_id: owner.id, album_id: publicAlbum.id, url } });
    const projectRef = await prisma.referenceImage.create({ data: { owner_user_id: owner.id, album_id: projectAlbum.id, url } });
    const snapshot = { schema: 'ultimate_canvas.v1', schemaVersion: 2, context: { project_id: source.id }, canvas: {
      viewport: { scale: 1, offsetX: 100, hidden: url }, connections: [{ from: 'body', to: 'render' }],
      nodes: [{ id: 'body', type: 'text', x: 0, y: 0, data: { title: 'Body', authoredText: 'Draft A' } },
        { id: 'render', type: 'video', x: 400, y: 0, data: { title: 'Render', prompt: 'Video A', taskId: 'original-job', videoUrl: url, videoHistory: [{ url }] } },
        { id: 'general', type: 'image', x: 0, y: 300, data: { title: 'General reference', referenceImageId: generalRef.id, originalUrl: url } },
        { id: 'project', type: 'image', x: 400, y: 300, data: { title: 'Project reference', referenceImageId: projectRef.id, originalUrl: url } }],
    } };
    const document = await prisma.canvasDocument.create({ data: { title: 'A', owner_user_id: owner.id, project_id: source.id,
      document_json: JSON.stringify(snapshot), protocol_version: 2, schema_version: 2, revision: 1 } });
    const id = document.id;
    await rejects(() => sharedCanvasDocument(editor, id), 403);
    await rejects(() => sharedCanvasDocument(admin, id), 403);
    await rejects(() => setCanvasInvitation(owner, id, admin.id, true), 403);
    await rejects(() => setCanvasInvitation(editor, id, editorTwo.id, true), 403);
    await setCanvasInvitation(owner, id, editor.id, true);
    await setCanvasInvitation(owner, id, editorTwo.id, true);
    await setCanvasInvitation(owner, id, viewer.id, true);
    assert.equal((await canvasInvitationSettings(owner, id)).members.filter(member => member.invited).length, 3);
    const readOnly = (await sharedCanvasDocument(viewer, id)).document?.collaboration;
    assert.equal(readOnly?.can_edit_text, false);
    assert.equal(readOnly?.project.id, source.id);
    assert.equal(readOnly?.project.can_generate, false);
    await rejects(() => editSharedCanvasText(viewer, id, { node_id: 'body', base_text: 'Draft A', text: 'No', mutation_id: 'viewer-request' }), 403);
    await rejects(() => sharedCanvasDocument(viewer, id, target.id), 403);
    await rejects(() => assertCanEditCanvasDocument(editor, id), 403);
    await rejects(() => canvasHistory(editor, id), 403);
    const shared = (await sharedCanvasDocument(editor, id)).document!;
    assert.ok(shared.collaboration.can_edit_text);
    assert.ok(shared.document_json.includes('/api/reference-images/'));
    assert.doesNotMatch(JSON.stringify(shared), /signed-original-not-for-sharing|original-job|videoHistory|canvas_references_by_node|workspace_key/);
    const detached = (await sharedCanvasDocument(editor, id, target.id)).copy!;
    assert.match(detached.document_json, new RegExp(generalRef.id));
    assert.doesNotMatch(detached.document_json, new RegExp(projectRef.id));
    assert.match(detached.document_json, /需重新选择素材/);
    const created = await mutateCanvasDocument(editor, { title: detached.title, protocol_version: 2, base_revision: 0,
      mutation_id: 'editor-copy', project_id: target.id, document_json: detached.document_json }, 'POST');
    assert.notEqual(created.document.id, id);
    assert.equal(created.document.project_id, target.id);
    assert.equal((await prisma.canvasDocument.findUniqueOrThrow({ where: { id } })).revision, 1);
    const first = { node_id: 'body', base_text: 'Draft A', text: 'Edited A', mutation_id: 'original-save' };
    assert.equal((await editSharedCanvasText(editor, id, first)).revision, 2);
    assert.equal((await editSharedCanvasText(editorTwo, id, { node_id: 'render', base_text: 'Video A', text: 'Edited video', mutation_id: 'different-node' })).revision, 3);
    assert.equal((await editSharedCanvasText(editor, id, first)).revision, 2);
    await rejects(() => editSharedCanvasText(editorTwo, id, { ...first, text: 'Stale one', mutation_id: 'same-node' }), 409);
    const saved = await prisma.canvasDocument.findUniqueOrThrow({ where: { id } });
    assert.equal(saved.revision, 3);
    const nodes = JSON.parse(saved.document_json).canvas.nodes;
    assert.deepEqual(nodes[0].data, { title: 'Body', authoredText: 'Edited A' });
    assert.deepEqual(nodes[1].data, { ...snapshot.canvas.nodes[1].data, prompt: 'Edited video' });
    await setCanvasInvitation(owner, id, editor.id, false);
    await rejects(() => sharedCanvasDocument(editor, id), 403);
    await rejects(() => editSharedCanvasText(editor, id, first), 403);
    await prisma.projectMember.update({ where: { project_id_user_id: { project_id: source.id, user_id: editorTwo.id } }, data: { status: 'removed' } });
    await rejects(() => sharedCanvasDocument(editorTwo, id), 403);
    await prisma.projectMember.update({ where: { project_id_user_id: { project_id: source.id, user_id: editorTwo.id } }, data: { status: 'active', joined_at: new Date(0) } });
    await rejects(() => sharedCanvasDocument(editorTwo, id), 403);
    await mutateCanvasDocument(owner, { action: 'archive', document_id: id, protocol_version: 2, base_revision: 3, mutation_id: 'archive' }, 'PATCH');
    assert.equal((await sharedCanvasDocument(viewer, id)).document?.status, 'archived');
    await mutateCanvasDocument(owner, { action: 'restore', document_id: id, protocol_version: 2, base_revision: 4, mutation_id: 'restore' }, 'PATCH');
    assert.equal((await sharedCanvasDocument(viewer, id)).document?.status, 'active');
    assert.equal(await prisma.videoTask.count(), 0);
    assert.equal(await prisma.creditLedger.count(), 0);
    console.log('Canvas collaboration checks passed: named invitations, independent media, copy, revision, retry, conflict, revocation, rejoin and archive.');
  } finally {
    await prisma.$disconnect();
    serverOnly.mock.restore();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
