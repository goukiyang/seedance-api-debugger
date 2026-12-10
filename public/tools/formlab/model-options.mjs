export const modelLimits = { tripo: [100, 1500000], meshy: [100, 300000], hi3d: [100000, 5000000] };
export const textureQualities = { '2k': 'standard', '4k': 'detailed', '8k': 'extreme' };
export const modelFormats = ['glb', 'fbx'];
export const modelMime = { glb: 'model/gltf-binary', fbx: 'application/octet-stream' };

export function faceRange(provider, plan) {
  const low = plan.mode === 'low';
  if (provider === 'auto') {
    if (low) return [100, 30000];
    return plan.topology === 'quad' ? [100, 300000] : [100, 5000000];
  }
  if (provider === 'tripo') {
    if (low) return [500, plan.topology === 'quad' ? 10000 : 20000];
    if (plan.topology === 'quad') return [100, 150000];
    if (plan.geometryQuality === 'detailed') return [100, 2000000];
  }
  if (provider === 'meshy' && low) return [100, 30000];
  return modelLimits[provider] ?? [0, 0];
}

export function modelOptionIssue(provider, plan) {
  if (plan.topology === 'quad' && plan.format !== 'fbx') return '四边面请选择 FBX 输出';
  if (provider === 'meshy') {
    if (plan.delight && plan.texture) return 'Meshy 当前贴图模型不支持去光';
    if (plan.mode === 'low' &&
        (plan.count > 1 || plan.topology === 'quad' || plan.geometryQuality === 'detailed'))
      return 'Meshy 低模需要单张图片、三角面和标准精度';
    if (plan.format === 'fbx' && !plan.texture) return 'Meshy 无贴图任务请选择 GLB 输出';
  }
  if (provider === 'hi3d') {
    if (plan.mode === 'low' || plan.topology === 'quad') return 'Hi3D 当前支持三角面高模';
    if (plan.texture && plan.textureSize) return 'Hi3D 贴图尺寸由服务决定';
    if (plan.format === 'fbx' && !plan.texture) return 'Hi3D 无贴图任务请选择 GLB 输出';
  }
  return '';
}
