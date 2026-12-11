export const WORKS_PROTOCOL = 'works.v1' as const;
export type WorkMedium = 'image' | 'video' | 'model3d';
export type WorkAudience = 'source' | 'team' | 'project' | 'private';
export type WorkShareAudience = Exclude<WorkAudience, 'source'>;
export type WorkSharing = { audience: WorkShareAudience; selection?: WorkShareAudience | null; maximum: WorkShareAudience; teamProject: boolean; excluded: boolean };
export const workShareLabels: Record<WorkShareAudience, string> = { team: '全体同事可看', project: '仅项目组可看', private: '仅自己可看' };
export type WorkSourceKind = 'image_task' | 'video_task' | 'multiview_work' | 'upload_asset' | 'model3d_task';
export type WorkPersonal = { liked: boolean; favorited: boolean; hidden: boolean; version: number };
export type WorkActivity = { views: number; reuses: number };
export type WorkProvenance = { tool: { label: string; href: string }; template: { label: string; href: string; version: string | null; reuseVersion: string | null } | null; videoReferenceHref?: string | null; imageReferenceHref?: string };
export type WorkCard = {
  model3d?: { chargedPoints: number | null; tripoCredits: number | null; dryRun: boolean };
  id: string; title: string; medium: WorkMedium; mediaVersion: string; revision: number;
  width: number | null; height: number | null; duration: number | null; completedAt: string;
  author: { id: string; name: string; avatarUrl: string | null };
  project: { id: string; name: string } | null;
  thumbnailUrl: string | null; previewUrl: string | null; detailPreviewUrl: string | null; downloadUrl: string | null;
  previewStatus: 'ready' | 'preparing' | 'not-prepared' | 'unavailable';
  reuse: { assetId?: string; referenceImageId?: string } | null;
  sourceHref: string | null; audience: WorkAudience; canManage: boolean;
  discoverable: boolean; withdrawn: boolean; personal: WorkPersonal;
  sharing?: WorkSharing;
  favoriteCount?: number;
  likeCount: number; collectionIds: string[]; activity?: WorkActivity;
  provenance?: WorkProvenance;
  editorial?: { version: number; featured: boolean; nominated: boolean; nominationExpired: boolean; canFeature: boolean; canNominate: boolean };
};
export type WorkQuery = {
  q?: string; medium?: 'all' | WorkMedium; scope?: 'all' | 'recommended' | 'discoveries' | 'mine' | 'favorites' | 'hidden' | 'managed';
  author?: string; project?: string; collection?: string;
};
export type WorkPage = {
  protocol: typeof WORKS_PROTOCOL; viewerId: string; items: WorkCard[];
  window: string; previousCursor: string | null; nextCursor: string | null;
  anchorId: string | null; anchorUnavailable: boolean;
  omittedIds?: string[];
};
export type WorkCollectionDTO = { id: string; name: string; revision: number; createdAt: string };
export type WorkCollectionPage = { viewerId: string; collections: WorkCollectionDTO[]; nextCursor: string | null };
export type WorkMutationIdentity = { viewerId: string; requestId: string };
export type WorkStateMutation = WorkMutationIdentity & {
  action: 'like' | 'favorite' | 'hide'; active: boolean;
  expectedVersion: number; expectedMediaVersion: string;
};
export type WorkLifecycleMutation = WorkMutationIdentity & {
  action: 'exclude' | 'restore-discovery' | 'withdraw' | 'restore-sharing' | 'set-audience' | 'exclude-recommendation' | 'restore-recommendation';
  audience?: WorkShareAudience;
  expectedRevision: number; expectedMediaVersion: string;
};
export type WorkEditorialMutation = WorkMutationIdentity & {
  action: 'feature' | 'nominate'; active: boolean; expectedVersion: number; expectedMediaVersion: string;
};
export type WorkOperationReceipt = { requestId: string; state: 'committed'; result: Record<string, unknown> };
export type EndedWorkOperation = { requestId: string; state: 'ended'; result: null };
export class WorkError extends Error {
  constructor(message: string, public status = 400, public code = 'WORKS_INVALID') { super(message); }
}
export const workAudienceLabels: Record<WorkAudience, string> = {
  source: '保留原有范围', team: '全体同事可看成品', project: '仅项目组', private: '仅本人',
};
