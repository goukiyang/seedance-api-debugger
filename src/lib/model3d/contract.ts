import { CustomerApiError, digest } from '@/lib/customer-api/auth';

export const MODEL3D_APPROVAL = 'member_3d_api_access';
export const MODEL3D_SETTINGS = 'model3d-pricing:v1';
export const LEASE_MS = 10 * 60_000;
export const QUEUE_TIMEOUT_MS = 24 * 60 * 60_000;
export const catalog = {
  tools: ['tripo_text_to_3d', 'tripo_image_to_3d'], model_type: ['hd', 'smart_mesh'],
  ai_model: { hd: ['H3.5', 'H3.1', 'H3.0', 'H2.5'], smart_mesh: ['P2.0', 'P1.0'] },
  texture_quality: ['2K', '4K', '8K'], part_precision: ['coarse', 'standard', 'fine'],
  topology: ['quad', 'triangle'], quantity: [1], formats: ['glb'],
} as const;
export type Model3DInput = { tool: string; args: Record<string, string | number | boolean>;
  assetIds: string[]; inputMode: 'text' | 'single' | 'multi' | 'multiview'; dryRun: boolean; maxTripoCredits: number };
function invalid(message: string): never { throw new CustomerApiError('INVALID_3D_INPUT', message); }
function choice(value: unknown, allowed: readonly string[], fallback: string): string {
  const selected = value ?? fallback;
  if (typeof selected !== 'string' || !allowed.includes(selected)) invalid(`参数必须为 ${allowed.join(' / ')}。`);
  return selected;
}
function assetId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,180}$/.test(value)) invalid('请提供本人图片素材 ID。');
  return value;
}
function bool(value: unknown, fallback: boolean): boolean {
  if (value !== undefined && typeof value !== 'boolean') invalid('开关参数必须为布尔值。');
  return value === undefined ? fallback : value as boolean;
}
/** Explicit defaults prevent inheriting another member's remembered Tripo settings. */
export function normalizeModel3DInput(body: Record<string, unknown>): Model3DInput {
  const allowed = ['tool', 'args', 'image_asset_id', 'image_asset_ids', 'view_asset_ids', 'dryRun', 'maxTripoCredits'];
  if (Object.keys(body).some(k => !allowed.includes(k))) invalid('包含不支持的 3D 参数。');
  const tool = choice(body.tool, catalog.tools, 'tripo_text_to_3d');
  if (!body.args || typeof body.args !== 'object' || Array.isArray(body.args)) invalid('请提供 args。');
  const raw = body.args as Record<string, unknown>;
  const keys = ['prompt', 'model_type', 'ai_model', 'part_generation', 'part_precision', 'ultra_geometry', 'ai_enhance',
    'texture', 'texture_quality', 'delight', 'pbr', 't_pose', 'quantity', 'topology', 'face_limit'];
  if (Object.keys(raw).some(k => !keys.includes(k))) invalid('args 包含不支持的参数。');
  const type = choice(raw.model_type, catalog.model_type, 'hd') as 'hd' | 'smart_mesh';
  const model = choice(raw.ai_model, catalog.ai_model[type], type === 'hd' ? 'H3.5' : 'P2.0');
  const args: Model3DInput['args'] = { model_type: type, ai_model: model };
  const text = tool === 'tripo_text_to_3d';
  if (text) {
    if (typeof raw.prompt !== 'string' || !raw.prompt.trim() || raw.prompt.length > 4000) invalid('文字描述需为 1–4000 字。');
    args.prompt = raw.prompt.trim();
    if (raw.ai_enhance !== undefined) invalid('AI 增强只支持图片输入。');
  } else if (raw.prompt !== undefined || raw.t_pose !== undefined) invalid('图片输入不支持文字或 T pose。');
  let inputMode: Model3DInput['inputMode'] = 'text', assetIds: string[] = [];
  const modes = ['image_asset_id', 'image_asset_ids', 'view_asset_ids'].filter(k => body[k] !== undefined);
  if ((text && modes.length) || (!text && modes.length !== 1)) invalid('图片生成必须且只能选一种图片输入。');
  if (!text) {
    if (body.image_asset_id !== undefined) { inputMode = 'single'; assetIds = [assetId(body.image_asset_id)]; }
    else if (body.image_asset_ids !== undefined) {
      if (!Array.isArray(body.image_asset_ids) || !body.image_asset_ids.length || body.image_asset_ids.length > 1) invalid('当前回传协议仅交付一个模型，请每张图片创建独立任务。');
      inputMode = 'multi'; assetIds = body.image_asset_ids.map(assetId);
    } else {
      const views = body.view_asset_ids as Record<string, unknown>;
      if (!views || typeof views !== 'object' || Array.isArray(views) || Object.keys(views).length !== 4
        || ['front', 'left', 'right', 'back'].some(k => views[k] === undefined)) invalid('四视图需前、左、右、后四张。');
      inputMode = 'multiview'; assetIds = ['front', 'left', 'right', 'back'].map(k => assetId(views[k]));
    }
  }
  if (type === 'hd') {
    if (raw.quantity !== undefined || raw.topology !== undefined) invalid('高精度模式不支持数量和拓扑参数。');
    args.part_generation = bool(raw.part_generation, false); args.texture = bool(raw.texture, !args.part_generation);
    if (args.texture && args.part_generation) invalid('分部件与纹理生成互斥。');
    if (args.part_generation) args.part_precision = choice(raw.part_precision, catalog.part_precision, 'standard');
    else if (raw.part_precision !== undefined) invalid('分部件关闭时不能设置部件精度。');
    if (['H3.5', 'H3.1'].includes(model)) args.ultra_geometry = bool(raw.ultra_geometry, true);
    else if (raw.ultra_geometry !== undefined) invalid('此型号不支持超清几何。');
    if (args.texture) {
      args.texture_quality = choice(raw.texture_quality, catalog.texture_quality, '2K');
      args.delight = bool(raw.delight, false); args.pbr = bool(raw.pbr, true);
    } else if (['texture_quality', 'delight', 'pbr'].some(k => raw[k] !== undefined)) invalid('纹理关闭时不能设置纹理参数。');
    if (text) args.t_pose = bool(raw.t_pose, false); else args.ai_enhance = bool(raw.ai_enhance, false);
  } else {
    if (['texture', 'texture_quality', 'part_generation', 'part_precision', 'ultra_geometry', 'pbr', 'delight', 'ai_enhance', 't_pose'].some(k => raw[k] !== undefined)) invalid('智能网格与高精度参数不能混用。');
    // Tripo offers only triangles on P1.0; quad there can never be submitted.
    args.topology = choice(raw.topology, model === 'P1.0' ? ['triangle'] : catalog.topology, model === 'P1.0' ? 'triangle' : 'quad');
    if (model === 'P1.0' && raw.quantity !== undefined) invalid('P1.0 不支持生成数量。');
    if (model === 'P2.0') {
      if (raw.quantity !== undefined && raw.quantity !== 1) invalid('当前回传协议仅交付一个模型，数量需为 1。');
      args.quantity = (raw.quantity ?? 1) as number;
    }
  }
  const faces = raw.face_limit ?? (type === 'hd' ? 5_000_000 : 5000);
  if (typeof faces !== 'number' || !Number.isSafeInteger(faces) || faces < 500 || faces > (type === 'hd' ? 5_000_000 : 25_000)) invalid('面数超出范围。');
  args.face_limit = faces;
  const dryRun = bool(body.dryRun, false);
  const estimate = estimatedTripoCredits({ args, inputMode, assetIds });
  const cap = body.maxTripoCredits ?? estimate;
  if (typeof cap !== 'number' || !Number.isSafeInteger(cap) || cap < estimate || cap > 3000) invalid('积分上限需覆盖报价，且不超过 3000。');
  return { tool, args, assetIds, inputMode, dryRun, maxTripoCredits: cap };
}
export function estimatedTripoCredits(input: Pick<Model3DInput, 'args' | 'inputMode' | 'assetIds'>) {
  const a = input.args;
  let credits: number;
  if (a.model_type === 'smart_mesh') credits = a.ai_model === 'P1.0' ? 35 : 100;
  else if (a.ai_model === 'H3.5') {
    credits = a.part_generation ? 75 : a.texture ? ({ '2K': 60, '4K': 70, '8K': 80 }[String(a.texture_quality)] ?? 80) : 45;
    if (!a.ultra_geometry) credits -= 15;
    if (a.texture && !a.pbr) credits -= 5;
  } else credits = a.texture || a.part_generation ? 100 : a.ai_model === 'H3.1' ? 30 : 15;
  return credits * (input.inputMode === 'multi' ? input.assetIds.length : 1);
}
export function assertSingleModelDelivery(input: Model3DInput) {
  if (input.inputMode === 'multi' && input.assetIds.length > 1 || Number(input.args.quantity ?? 1) > 1)
    invalid('当前回传协议仅交付一个模型，请创建独立任务。');
}
export const model3dHash = (input: Model3DInput) => digest(JSON.stringify(input));
export const sitePoints = (credits: number, rate: number) => Math.round(credits * rate * 10) / 10;
/** Tripo shows no per-task receipt; the runner reads the team balance right before and after its own click (one job at a time). */
export type Model3DCostEvidence = {
  source: 'tripo_balance_delta';
  taskId: string;
  balanceBefore: number;
  balanceAfter: number;
  credits: number;
};
