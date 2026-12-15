export const optimizationStrengths = {
  precise: '精准优化，只改善表达',
  standard: '标准优化',
  creative: '创意增强，不突破约束',
} as const;

export type OptimizationStrength = keyof typeof optimizationStrengths;

export type PromptOptimizationApplication = { id: string; projectId: string; workspaceId: string; groupKey: string };

export const optimizationFeedback = {
  character: '角色不一致', motion: '动作不自然', camera: '运镜不符', intent: '原始需求被改动',
  style: '风格偏移', duration: '时长不合理', complexity: '提示词过复杂', other: '其他',
} as const;

export type VideoPromptContext = {
  projectId: string;
  workspaceId: string;
  groupKey: string;
  prompt: string;
  model: string;
  referenceMode: string;
  duration: number;
  ratio: string;
  resolution: string;
  assetKeys: string[];
};

export type VideoSkillChoice = {
  id: string; versionId: string; name: string; version: number; description: string; favorite: boolean; lastUsedAt: string | null;
};

export type PromptOptimizationRun = {
  id: string;
  status: 'running' | 'succeeded' | 'failed' | 'unknown' | 'cancelled';
  original: string;
  contextRevision: string;
  model: string;
  reasoningEffort: string | null;
  durationMs: number | null;
  skill: Pick<VideoSkillChoice, 'id' | 'versionId' | 'name' | 'version'>;
  result: {
    optimizedPrompt: string;
    changes: string[];
    warnings: string[];
    validation: { status: 'pass' | 'warning' | 'blocked'; issues: string[] };
    matchReason: string;
    appliedSkills?: Array<{ skillId: string; versionId: string; role: 'primary' | 'auxiliary' }>;
  } | null;
  error: string | null;
  application: { id: string; prompt: string } | null;
};
