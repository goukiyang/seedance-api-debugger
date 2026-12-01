export type CanvasWorkspaceContext = {
  version: 2;
  owner_id: string;
  document_id: string;
  project_id: string;
  video_card_id: string | null;
  workspace_key: string;
};

export function isCanvasWorkspaceKey(value: unknown): value is string {
  return typeof value === 'string' && /^uc2_[a-f0-9]{64}$/.test(value);
}

export function canvasWorkspaceHeaders(context: {
  workspaceKey: string;
  projectId: string | null;
  documentId: string | null;
  cardId: string | null;
  nodeId?: string;
}) {
  return {
    'x-tab-id': context.workspaceKey,
    'x-canvas-project-id': context.projectId || '',
    'x-canvas-document-id': context.documentId || '',
    'x-canvas-card-id': context.cardId || '',
    'x-canvas-node-id': context.nodeId || '',
    'x-canvas-capabilities': 'canvas.references.v1',
  };
}
