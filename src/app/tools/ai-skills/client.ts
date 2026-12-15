import { readJsonResponse } from '@/lib/http/json-response';
import type { SkillTextField, TextSkillDefinition } from '@/lib/ai-skills/definition';

export type SkillView = 'library' | 'mine' | 'runs' | 'run' | 'trial' | 'receipt' | 'edit';
export type NavigateSkill = (view: SkillView, id?: string, replace?: boolean) => void | Promise<void>;
export type SkillStatus = 'draft' | 'published' | 'disabled' | 'deleted';
export type SkillCard = { id: string; name: string; description: string; versionId: string;
  version: number; fields: SkillTextField[]; source?: 'own' | 'shared'; author?: string; category?: string;
  favorite?: boolean; canCopy?: boolean; canView?: boolean; canEdit?: boolean };
export type ManagedCard = { id: string; name: string; description: string; status: SkillStatus;
  revision: number; publishedVersionId: string | null };
export type ManagedSkill = ManagedCard & { definition: TextSkillDefinition;
  canManage: boolean; test: { id: string; finished_at: string } | null; audience: string; audienceProjectId: string | null;
  versions: Array<{ id: string; number: number; name: string; created_at: string }>;
  shares: Array<{ name: string; username: string; can_view_instruction: boolean; can_copy_config: boolean; can_edit_draft: boolean }> };
export type SkillResult = { id: string; skillId: string; versionId: string | null; draftRevision: number | null;
  status: 'running' | 'succeeded' | 'unknown' | 'invalid_output'; model: string;
  reasoningEffort: 'high' | null; reportedModel: string | null; output: string | null; usage: { total_tokens?: number } | null };
export type SkillPage<T> = { items: T[]; nextCursor: string | null };
export type ModelList = { models: { id: string; label: string }[]; default: string };

export const skillBase = '/tools/ai-skills';
export const skillStateLabels: Record<SkillStatus, string> = {
  draft: '草稿', published: '已发布', disabled: '已停用', deleted: '已删除',
};
export const resultLabels: Record<SkillResult['status'], string> = {
  running: '正在执行', succeeded: '已完成', unknown: '结果待核对', invalid_output: '结果未通过校验',
};

export function skillModelLabel(model: string, effort?: SkillResult['reasoningEffort']) {
  return effort === 'high' ? `${model} · 高推理` : model;
}

export class SkillRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function skillError(error: unknown) {
  return error instanceof Error ? error.message : '暂时无法完成操作，请稍后再试。';
}

export async function skillRequest<T>(url: string, options?: {
  method?: 'POST' | 'PATCH'; body?: unknown; signal?: AbortSignal;
}) {
  const response = await fetch(url, {
    method: options?.method ?? 'GET', signal: options?.signal, cache: 'no-store', credentials: 'same-origin',
    ...(options?.body !== undefined ? {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(options.body),
    } : {}),
  });
  const data = await readJsonResponse<T & { error?: string }>(response);
  if (!response.ok) throw new SkillRequestError(data.error || '当前操作未确认，请重新核对。', response.status);
  return data as T;
}
