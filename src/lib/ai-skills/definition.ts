import { AuthError } from '@/lib/auth/session';

export type SkillTextField = { key: string; label: string; required: boolean };

export type TextSkillDefinition = {
  type: 'text';
  instruction: string;
  fields: SkillTextField[];
  triggers: string[];
};

export function skillObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AuthError('请提交有效的对象', 400);
  }
  return value as Record<string, unknown>;
}

export function skillText(value: unknown, label: string, maximum: number, optional = false) {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || value.length > maximum || (!optional && !value.trim())) {
    throw new AuthError(`${label}无效或超过 ${maximum} 字`, 400);
  }
  return value.trim();
}

export function skillRevision(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new AuthError('Skill 修订号无效', 400);
  }
  return value;
}

export function normalizeSkillDraft(body: Record<string, unknown>) {
  const name = skillText(body.name, '名称', 80);
  const description = skillText(body.description, '简介', 300, true);
  const definition = skillObject(body.definition);
  if (definition.type !== 'text') throw new AuthError('当前仅支持普通文字 Skill', 400);
  const instruction = skillText(definition.instruction, '指令', 8000);
  if (!Array.isArray(definition.fields) || !definition.fields.length || definition.fields.length > 8) {
    throw new AuthError('请提供 1 至 8 个文字输入字段', 400);
  }
  const fields = definition.fields.map(value => {
    const field = skillObject(value);
    const key = skillText(field.key, '字段键', 32);
    if (!/^[a-z][a-z0-9_]*$/.test(key) || key === 'constructor' || typeof field.required !== 'boolean') {
      throw new AuthError('字段键或必填设置无效', 400);
    }
    return { key, label: skillText(field.label, '字段名', 60), required: field.required };
  });
  if (new Set(fields.map(field => field.key)).size !== fields.length) {
    throw new AuthError('字段键不能重复', 400);
  }
  const triggerValues = definition.triggers ?? [];
  if (!Array.isArray(triggerValues) || triggerValues.length > 12) {
    throw new AuthError('触发词最多 12 个', 400);
  }
  const triggers = Array.from(new Set(triggerValues.map(value =>
    skillText(value, '触发词', 40).normalize('NFKC').toLowerCase(),
  )));
  const normalized: TextSkillDefinition = { type: 'text', instruction, fields, triggers };
  return { name, description, definition_json: JSON.stringify(normalized) };
}

export function storedTextDefinition(stored: string): TextSkillDefinition {
  return JSON.parse(stored) as TextSkillDefinition;
}

export function skillInput(value: unknown): Record<string, string> {
  const entries = Object.entries(skillObject(value));
  if (entries.length > 8 || entries.some(([key, text]) =>
    !/^[a-z][a-z0-9_]{0,31}$/.test(key) || key === 'constructor' || typeof text !== 'string' || text.length > 8000,
  )) throw new AuthError('Skill 文字输入无效', 400);
  const sorted = entries
    .map(([key, text]) => [key, (text as string).trim()] as const)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
  if (sorted.reduce((size, [, text]) => size + text.length, 0) > 16000) {
    throw new AuthError('Skill 输入总长度最多 16000 字', 400);
  }
  return Object.fromEntries(sorted);
}

export function missingSkillInputs(fields: SkillTextField[], input: Record<string, string>) {
  return fields.filter(field => field.required && (!Object.hasOwn(input, field.key) || !input[field.key]))
    .map(field => field.key);
}

export function validateSkillInputs(definition: TextSkillDefinition, input: Record<string, string>) {
  const allowed = new Set(definition.fields.map(field => field.key));
  if (Object.keys(input).some(key => !allowed.has(key))) throw new AuthError('输入包含未定义的字段', 400);
  if (missingSkillInputs(definition.fields, input).length) throw new AuthError('请填写所有必填字段', 400);
}
