import { esc, icon } from './icons.mjs';
import { faceRange } from './model-options.mjs';

const providers = [['auto', '自动择优'], ['tripo', 'Tripo3D'], ['meshy', 'Meshy'], ['hi3d', 'Hi3D']];
const formats = [['glb', 'GLB'], ['fbx', 'FBX']];
const toggled = (disabled) => disabled ? ' disabled' : '';
const option = (key, text, selected, disabled = false) =>
  '<option value="' + key + '"' + (key === selected ? ' selected' : '') + toggled(disabled) + '>' + text + '</option>';

export function modelControls(settings) {
  const provider = settings.modelService || 'auto';
  const mode = settings.mode || (settings.priority === 'lowpoly' ? 'low' : 'high');
  const quality = settings.geometryQuality || (settings.priority === 'detail' ? 'detailed' : 'standard');
  const topology = settings.topology || 'triangle';
  const format = settings.format || 'glb';
  const [min, max] = faceRange(provider, { mode, geometryQuality: quality, topology });
  const autoFaces = !settings.faces || settings.faces === 'auto';
  const faces = autoFaces ? '' : esc(settings.faces);
  const texture = settings.uv === 'off' ? 'off' : settings.texture || 'auto';
  const plain = texture === 'off';
  const liteMeshy = provider === 'meshy' && mode === 'low';
  const select = (label, key, options, value) =>
    '<label class="model-field"><span>' + label + '</span><select aria-label="' + label +
    '" data-model-setting="' + key + '">' +
    options.map(([id, text, disabled]) => option(id, text, value, disabled)).join('') +
    '</select></label>';
  const segments = (label, key, options, value, style = '') =>
    '<div class="model-field"><span>' + label + '</span><div role="group" aria-label="' + label +
    '" class="model-segments ' + style + '">' +
    options.map(([id, text, disabled]) =>
      '<button type="button" data-model-setting="' + key + '" data-value="' + id + '" aria-pressed="' +
      (id === value) + '"' + toggled(disabled) + '>' + text + '</button>',
    ).join('') + '</div></div>';
  const toggle = (label, key, state, disabled = false) =>
    '<button type="button" class="model-toggle" role="switch" aria-label="' + label +
    '" data-model-setting="' + key + '" data-value="' + (state === 'on' ? 'off' : 'on') +
    '" aria-checked="' + (state === 'on') + '"' + toggled(disabled) + '><span>' + label +
    '</span>' + (state === 'auto' ? '<small>自动</small>' : '') +
    '<span class="model-switch" aria-hidden="true"><i>' + icon(state === 'on' ? 'check' : 'x', 12) +
    '</i></span></button>';
  return (
    '<div class="model-node-options">' +
    select('模型', 'modelService', providers, provider) +
    segments('生成模式', 'mode', [['high', '生成高模'], ['low', '生成低模', provider === 'hi3d']], mode) +
    segments('模型精度', 'geometryQuality', [['standard', '标准'], ['detailed', '超清', liteMeshy]], quality, 'model-pills') +
    segments('布线方式', 'topology', [
      ['triangle', '三角面'], ['quad', '四边面', provider === 'hi3d' || liteMeshy],
    ], topology, 'model-pills') +
    '<div class="model-field model-face"><div><span>面数控制</span><small>' +
    min.toLocaleString() + '–' + max.toLocaleString() + '</small><input type="number" aria-label="目标面数" ' +
    'data-model-setting="faces" min="' + min + '" max="' + max + '" placeholder="自动" value="' + faces + '"></div>' +
    '<input type="range" aria-label="面数滑条" data-model-setting="faces" min="' + min + '" max="' + max +
    '" value="' + (autoFaces ? min : faces) + '"></div>' +
    '<div class="model-toggles">' +
    toggle('生成贴图', 'texture', texture) +
    toggle('PBR', 'pbr', !plain && settings.pbr !== false ? 'on' : 'off', plain) +
    toggle('贴图去光', 'delight', !plain && settings.delight ? 'on' : 'off', plain || provider === 'meshy') +
    '</div>' +
    segments('贴图尺寸', 'textureSize', provider === 'hi3d' ? [['auto', '服务决定', true]] :
      ['2k', '4k', '8k'].map((v) => [v, v.toUpperCase(), plain]),
    provider === 'hi3d' ? 'auto' : settings.textureSize || '2k') +
    select('文件格式', 'format', formats.map(([id, text]) => [id, text,
      id === 'glb' && topology === 'quad']), format) +
    (format === 'fbx' ? '<p class="model-format-note">FBX 结果可从输出节点下载。</p>' : '') +
    '<button type="button" class="model-advanced" data-flow-run="settings">' +
    icon('sliders', 14) + '高级设置</button></div>'
  );
}
