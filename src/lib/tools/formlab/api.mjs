import { transportReason, imageReason, imageReasonMessage, unknownImageFailure } from '../../image-studio/image-issue.cjs';
import { readRanking, sources, limits, roles, partImageModel } from '../../../../public/tools/formlab/routing.mjs';
import { imageModel, imageProviders, imageRatios, imageSizes, imagePixelSize, maxImageReferences } from '../../../../public/tools/formlab/image-models.mjs';
import { faceRange, modelFormats, modelMime, modelOptionIssue, textureQualities } from '../../../../public/tools/formlab/model-options.mjs';

const tripoHost = { global: 'https://openapi.tripo3d.ai/v3', cn: 'https://openapi.tripo3d.com/v3' };
const meshyHost = 'https://api.meshy.ai/openapi/v2';
const envKeys = { tripo: 'TRIPO_API_KEY', meshy: 'MESHY_API_KEY', hi3d: 'FAL_KEY',
  gemini: 'GEMINI_API_KEY', openai: 'OPENAI_API_KEY', ark: 'ARK_API_KEY' };
const falBase = 'https://queue.fal.run/hitem3d/hi3d';
const angleKeys = ['front', 'right', 'back', 'left'];
const googleInteractions = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const googleHeaders = (key) => ({ 'x-goog-api-key': key, 'Api-Revision': '2026-05-20' });
const connectionUrls = {
  meshy: meshyHost + '/balance',
  openai: 'https://api.openai.com/v1/models',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
  ark: 'https://ark.cn-beijing.volces.com/api/v3/models',
  hi3d: 'https://api.fal.ai/v1/models/usage?expand=summary&limit=1',
};
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
function requireValue(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function imageInput(url) {
  requireValue(typeof url === 'string' && url.length < 15_000_000, '请将参考图缩小到 10 MB 以内');
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(url);
  requireValue(match, '需要 PNG、JPEG 或 WebP 图片');
  return { mime: 'image/' + match[1], data: match[2] };
}
function keyFor(provider, req, env) {
  return req.headers.get('x-formlab-' + provider)?.trim() || env[envKeys[provider]] || '';
}
async function testConnection(provider, key, host, signal) {
  const region = host === tripoHost.cn ? '中国站' : '国际站';
  const url = provider === 'tripo' ? host + '/account/balance' : connectionUrls[provider];
  const headers = provider === 'gemini' ? { 'x-goog-api-key': key } :
    { Authorization: (provider === 'hi3d' ? 'Key ' : 'Bearer ') + key };
  requireValue(/^[\x21-\x7e]+$/.test(key), '请填写完整的 API Key', 400);
  if (provider === 'tripo') requireValue(!key.startsWith('tcli_'), '请填写以 tsk_ 开头的 API Key，当前输入是 Client ID。', 400);
  let response;
  try {
    response = await fetch(url, {
      method: 'GET', headers, redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    });
  } catch (error) {
    throw Object.assign(new Error(error.name === 'TimeoutError' ? '连接测试超时，请重试。' :
      '暂时无法连接供应商，请重试。'), { status: 502 });
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const message = ({
      400: provider === 'gemini' ? 'Gemini 未接受此 API Key，请核对密钥和项目设置。' : '供应商拒绝了测试请求（HTTP 400）。',
      401: provider === 'tripo' ? 'Tripo3D ' + region + '未接受此密钥，请核对密钥所属站点和有效状态。' : '供应商未接受此 API 密钥，请核对密钥有效状态。',
      403: provider === 'tripo' ? 'Tripo3D ' + region + '拒绝访问，请核对账户区域和 API 权限。' : '供应商拒绝访问测试接口，请核对密钥的读取权限。',
      429: '供应商限制了请求频率，请稍后再试。',
    })[response.status];
    requireValue(false, message || '供应商测试失败（HTTP ' + response.status + '）。', response.status);
  }
  const data = await response.json().catch(() => null);
  requireValue(data && !data.error && (provider !== 'tripo' || (data.code === 0 && data.data)),
    '供应商未返回有效的连接结果。', 502);
  return { connected: true, ...(provider === 'tripo' && { region }) };
}
async function callJSON(url, key, body, method = 'POST', extra = {}, signal) {
  const multipart = body instanceof FormData;
  const headers = {
    ...(key ? { Authorization: 'Bearer ' + key } : {}),
    ...(!multipart && body ? { 'Content-Type': 'application/json' } : {}),
    ...extra,
  };
  const response = await fetch(url, {
    method,
    headers,
    body: body ? (multipart ? body : JSON.stringify(body)) : undefined,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(110000)]) : AbortSignal.timeout(110000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result.code && result.code !== 0)) {
    const imageCall = body?.response_format?.type === 'image' || /\/images\/(edits|generations)$/.test(url);
    const reason = imageCall && imageReasonMessage(imageReason(result, response.status) ?? transportReason(response.status));
    const detail = result.error?.message ?? result.message ?? result.error_msg ?? result.detail;
    const messages = {
      401: 'API 密钥无效',
      402: '服务账户余额不足',
      403: '服务拒绝访问，请核对区域、权限和账户余额',
      429: '服务限流，请稍后再试',
    };
    if (url === googleInteractions && body?.response_format?.type==='image') {
      messages[401] = 'Gemini API 密钥无效，请在「连接 AI 服务」中更新';
      messages[403] = 'Gemini 拒绝访问，请核对密钥所属项目的模型权限、结算和可用地区';
      messages[429] = 'Gemini 额度或速率已达上限，请检查配额后再试';
    }
    const clean =
      typeof detail === 'string'
        ? detail.replace(/data:image\/\S+|https?:\/\/\S+|[A-Za-z0-9_-]{34,}/g, '…').slice(0, 350)
        : '';
    throw Object.assign(
      new Error(reason || messages[response.status] || (imageCall ? unknownImageFailure : clean || '供应商请求失败（HTTP ' + response.status + '）')),
      { status: response.ok ? 422 : response.status },
    );
  }
  return result;
}
async function uploadTripo(url, key, host) {
  const img = imageInput(url);
  requireValue(img.mime !== 'image/webp', 'Tripo 上传需要 PNG 或 JPEG');
  const bytes = Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append(
    'file',
    new Blob([bytes], { type: img.mime }),
    'reference.' + (img.mime === 'image/png' ? 'png' : 'jpg'),
  );
  const reply = await callJSON(host + '/files', key, form);
  requireValue(typeof reply.data?.file_token === 'string', 'Tripo 未返回上传凭据', 502);
  return reply.data.file_token;
}
async function processTripo(body, key, host) {
  const { process, parent, modelData, modelFormat = 'glb', settings = {}, images = [] } = body;
  const endpoints = {
    uv: '/mesh/uv', texture: '/models/texture', 'rig-check': '/animations/rig-check',
    rig: '/animations/rig', decimate: '/mesh/decimate', convert: '/models/convert',
  };
  requireValue(Object.hasOwn(endpoints, process), '不支持的模型处理操作');
  requireValue(settings && typeof settings === 'object' && !Array.isArray(settings), '模型处理参数无效');
  const data = {};
  if (process === 'texture') {
    const prompt = typeof settings.prompt === 'string' && settings.prompt.trim();
    requireValue(prompt?.length <= 1200 || !prompt, '贴图描述过长');
    requireValue(['text', 'single', 'multi'].includes(settings.guide), '请选择贴图参考方式');
    requireValue(Object.hasOwn(textureQualities, settings.size), '请选择有效的贴图尺寸');
    requireValue(Array.isArray(images) && images.every((image) => image && typeof image.src === 'string'),
      '参考图格式无效');
    if (settings.guide === 'text') requireValue(prompt, '请填写贴图描述');
    else if (settings.guide === 'single') requireValue(images.length === 1, '请选择一张参考图');
    else requireValue(images.length >= 2 && images.length <= 4 && images.some((view) => view.role === 'front') &&
      new Set(images.map((view) => view.role)).size === images.length &&
      images.every((view) => angleKeys.includes(view.role)), '多参考需要正视图和一至三张其他视角');
    Object.assign(data, { model: 'v3.5-20260815', texture_quality: textureQualities[settings.size],
      pbr: settings.pbr === true, delight: settings.delight === true });
    if (settings.guide === 'text') data.texture_prompt = { text: prompt };
  }
  if (process === 'uv') data.bake = settings.bake !== false;
  if (process === 'rig') {
    requireValue(['biped', 'quadruped', 'hexapod', 'octopod', 'avian', 'serpentine', 'aquatic'].includes(settings.rigType),
      '绑骨检查未返回可用的骨架类型');
    requireValue(modelFormats.includes(settings.format), '绑骨格式无效');
    Object.assign(data, { model: 'v3.0-20260909', rig_type: settings.rigType,
      spec: 'tripo', out_format: settings.format });
  }
  if (process === 'decimate') {
    const quad = settings.quad === true;
    requireValue(Number.isInteger(settings.faces) && settings.faces >= 500 && settings.faces <= (quad ? 10000 : 20000),
      '目标面数超出此拓扑的支持范围');
    Object.assign(data, { model: 'v3.0', face_limit: settings.faces, quad,
      bake: settings.bake !== false, smart_uv: settings.smartUV === true });
  }
  if (process === 'convert') data.format = 'FBX';
  if (typeof parent === 'string' && /^[\w-]{5,128}$/.test(parent)) data.input = parent;
  else {
    requireValue(modelFormats.includes(modelFormat), '请选择 GLB 或 FBX 文件');
    const syntax = modelFormat === 'fbx' ? /^data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)$/ :
      /^data:model\/gltf-binary;base64,([A-Za-z0-9+/=]+)$/;
    const match = typeof modelData === 'string' && modelData.length <= 28_000_000 &&
      syntax.exec(modelData);
    requireValue(match, '请选择 20 MB 以内的 GLB 或 FBX 文件');
    const raw = atob(match[1]), bytes = new Uint8Array(raw.length);
    requireValue(modelFormat === 'fbx' ? /^(Kaydara FBX Binary|\s*;\s*FBX|\s*FBXHeaderExtension)/.test(raw.slice(0, 180)) :
      raw.startsWith('glTF'), '模型文件头无效');
    for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
    requireValue(bytes.length <= 20_000_000, '上传模型需小于 20 MB', 413);
    const form = new FormData();
    form.append('file', new Blob([bytes], { type: modelMime[modelFormat] }), 'source.' + modelFormat);
    const r = await callJSON(host + '/files', key, form);
    requireValue(typeof r.data?.file_token === 'string' && /^[\w-]{5,128}$/.test(r.data.file_token),
      'Tripo 未返回有效的模型上传凭据', 502);
    data.input = r.data.file_token;
  }
  if (process === 'texture' && settings.guide !== 'text') {
    const refs = [];
    for (const image of images) refs.push([image.role, await uploadTripo(image.src, key, host)]);
    data.texture_prompt = settings.guide === 'single' ? { image: refs[0][1] } :
      { images: refs.map(([role, token]) => ({ [role]: token })) };
  }
  const result = idResult('tripo', await callJSON(host + endpoints[process], key, data));
  return { ...result, ...(process === 'rig-check' && { input: data.input }) };
}
export async function submit(provider, body, key, host) {
  const { kind, images = [], plan = {} } = body;
  if (kind === 'process-model') {
    requireValue(provider === 'tripo', '模型处理需要 Tripo3D');
    return processTripo(body, key, host);
  }
  requireValue(['views', 'model', 'unwrap', 'convert'].includes(kind), '未知任务类型');
  if (kind === 'convert') {
    requireValue(provider === 'tripo' && /^[\w-]{5,128}$/.test(body.parent || ''), 'FBX 转换任务缺少模型');
    return idResult(provider, await callJSON(host + '/models/convert', key, { input: body.parent, format: 'FBX' }));
  }
  if (kind === 'unwrap') {
    requireValue(provider === 'meshy' && /^[\w-]{5,128}$/.test(body.parent || ''), 'UV 任务缺少模型');
    return idResult(provider, await callJSON(meshyHost + '/uv-unwrap', key, { input_task_id: body.parent }));
  }
  requireValue(
    Array.isArray(images) && images.length >= 1 && images.length <= (kind === 'model' ? 4 : 1),
    '图片数量不适用于当前任务',
  );
  for (const image of images) imageInput(image.src);
  if (kind === 'model') {
    const [min, max] = faceRange(provider, plan);
    requireValue(Number.isInteger(plan.faces) && plan.faces >= min && plan.faces <= max, '面数超出服务范围');
    requireValue(
      typeof plan.texture === 'boolean' && typeof plan.uv === 'boolean' && (!plan.texture || plan.uv),
      '生成贴图需要 UV',
    );
    requireValue(!plan.format || modelFormats.includes(plan.format), '文件格式无效');
    requireValue(!plan.textureSize || Object.hasOwn(textureQualities, plan.textureSize), '贴图尺寸无效');
    requireValue(!plan.topology || ['triangle', 'quad'].includes(plan.topology), '布线方式无效');
    requireValue(!plan.geometryQuality || ['standard', 'detailed'].includes(plan.geometryQuality), '模型精度无效');
    requireValue(!plan.mode || ['high', 'low'].includes(plan.mode), '生成模式无效');
    const issue = modelOptionIssue(provider, { ...plan, count: images.length });
    requireValue(!issue, issue);
  }
  if (provider === 'tripo') {
    if (images.length > 1)
      requireValue(
        images.some((i) => i.role === 'front') &&
          images.every((i) => angleKeys.includes(i.role)) &&
          new Set(images.map((i) => i.role)).size === images.length,
        'Tripo 多图需要正视图和明确且互异的朝向',
      );
    const tokens = await Promise.all(images.map((i) => uploadTripo(i.src, key, host)));
    let endpoint = 'image-to-multiview',
      data = { input: tokens[0] };
    if (kind === 'model') {
      endpoint = images.length > 1 ? 'multiview-to-model' : 'image-to-model';
      data = {
        ...(images.length > 1
          ? { inputs: images.map((im, i) => ({ [im.role]: tokens[i] })) }
          : { input: tokens[0] }),
        model: 'v3.1-20260211',
        face_limit: plan.faces,
        texture: plan.texture,
        pbr: plan.texture && plan.pbr !== false,
        export_uv: plan.uv,
      };
      if (plan.geometryQuality || plan.priority === 'detail')
        data.geometry_quality = plan.geometryQuality || 'detailed';
      if (plan.mode === 'low') data.smart_low_poly = true;
      if (plan.topology === 'quad') data.quad = true;
      if (plan.texture && plan.textureSize) data.texture_quality = textureQualities[plan.textureSize];
      if (plan.texture && typeof plan.delight === 'boolean') {
        data.texture_version = 'v3.5-20260815';
        data.delight = plan.delight;
      }
    }
    return idResult(provider, await callJSON(host + '/generation/' + endpoint, key, data));
  }
  if (provider === 'hi3d') {
    requireValue(
      kind === 'model' && images.length === 1 && (!plan.uv || plan.texture),
      'Hi3D 当前适用于单图高面数模型',
    );
    const body = {
      model: 'hi3dv3.0',
      resolution: (plan.geometryQuality ? plan.geometryQuality === 'detailed' : plan.faces >= 2000000)
        ? '2048master' : '2048quality',
      image_url: images[0].src,
      face_count: plan.faces,
      enable_texture: plan.texture,
      enable_pbr: plan.texture && plan.pbr !== false,
      export_format: plan.format || 'glb',
      ...(plan.texture && typeof plan.delight === 'boolean' && { shading: plan.delight ? 0.5 : 0 }),
    };
    const task = await callJSON(falBase + '/v3.0/image-to-3d', null, body, 'POST', {
      Authorization: 'Key ' + key,
    });
    return idResult(provider, { id: task.request_id });
  }
  requireValue(provider === 'meshy', '服务不支持该任务');
  if (kind === 'views') {
    const prompt =
      'Create consistent orthographic front, anatomical right side, and back views of precisely the same object. Match silhouette, proportions and all visible parts. Plain background, centered, no labels.' +
      (plan.line
        ? ' Preserve the original black ink line art on white; no color or shading.'
        : ' Preserve materials and colors.');
    return idResult(
      provider,
      await callJSON(meshyHost + '/image-to-image', key, {
        reference_image_urls: [images[0].src],
        ai_model: 'nano-banana-2-1',
        generate_multi_view: true,
        prompt,
      }),
    );
  }
  const single = images.length === 1;
  const smart = single && (plan.mode === 'low' || (!plan.mode && plan.priority === 'lowpoly')) &&
    plan.faces <= 30000 && plan.topology !== 'quad' && plan.geometryQuality !== 'detailed';
  const data = {
    ...(single ? { image_url: images[0].src } : { image_urls: images.map((i) => i.src) }),
    ai_model: smart ? 'meshy-t2.5' : 'meshy-7.1',
    target_polycount: plan.faces,
    should_texture: plan.texture,
    target_formats: [plan.format || 'glb'],
  };
  if (!smart) {
    data.should_remesh = true;
    if (plan.topology) data.topology = plan.topology;
    if (plan.geometryQuality) data.geometry_resolution = plan.geometryQuality === 'detailed' ? '2k' : 'standard';
  }
  if (plan.texture) {
    Object.assign(data, { texture_model: 'meshy-7', enable_pbr: plan.pbr !== false });
    if (plan.textureSize) data.texture_resolution = plan.textureSize;
  }
  return idResult(
    provider,
    await callJSON(meshyHost + (single ? '/image-to-3d' : '/multi-image-to-3d'), key, data),
  );
}
function idResult(provider, r) {
  const id = provider === 'tripo' ? r.data?.task_id : r.id;
  requireValue(
    typeof id === 'string' && /^[\w-]{5,128}$/.test(id),
    '服务已响应，但缺少有效任务编号，请先检查供应商任务记录',
    502,
  );
  return { id };
}
export function normalizeStatus(provider, reply, format = 'glb') {
  const t = provider === 'tripo' ? reply.data : reply;
  requireValue(t && typeof t.status === 'string', '供应商状态格式异常', 502);
  const status = t.status.toLowerCase();
  const phase = ['success', 'succeeded', 'completed'].includes(status)
    ? 'done'
    : /fail|cancel|expired|banned|unknown|reject/.test(status)
      ? 'failed'
      : 'running';
  const output = t.output ?? {};
  const error = t.task_error?.message ?? t.error?.message ?? t.error_msg ?? t.message;
  let views = [];
  if (provider === 'tripo') {
    const map = output.generate_multiview_image ?? {};
    views = angleKeys
      .filter((a) => map[a + '_view_url'])
      .map((a) => ({ role: a, url: map[a + '_view_url'] }));
  } else {
    views = (output.image_urls ?? []).map((url, index) => ({ role: 'unknown', index, url }));
  }
  return {
    phase,
    progress: Math.max(0, Math.min(100, Number(t.progress) || 0)),
    error: typeof error === 'string' ? error.slice(0, 270) : '',
    model: provider === 'tripo' ? output.model_url : output.model_urls?.[format],
    ...(provider === 'tripo' && typeof output.riggable === 'boolean' &&
      { riggable: output.riggable, rigType: output.rig_type }),
    views,
  };
}
async function getTask(provider, id, key, host, format) {
  requireValue(typeof id === 'string' && /^[\w-]{5,128}$/.test(id), '任务编号无效');
  if (provider === 'hi3d') {
    const base = falBase + '/requests/' + encodeURIComponent(id),
      auth = { Authorization: 'Key ' + key };
    const task = await callJSON(base + '/status', null, null, 'GET', auth);
    if (task.error || task.status === 'FAILED')
      return { phase: 'failed', progress: 0, views: [], error: task.error || 'Hi3D 任务失败' };
    if (task.status !== 'COMPLETED') return { phase: 'running', progress: 0, views: [], error: '' };
    try {
      const result = await callJSON(base, null, null, 'GET', auth);
      return { phase: 'done', progress: 100, error: '', model: result.model_mesh?.url, views: [] };
    } catch (e) {
      if (e.status === 422) return { phase: 'failed', progress: 0, error: e.message, views: [] };
      throw e;
    }
  }
  return normalizeStatus(
    provider,
    await callJSON(
      (provider === 'tripo' ? host : meshyHost) + '/tasks/' + encodeURIComponent(id),
      key,
      null,
      'GET',
    ),
    format,
  );
}
async function generatePartImage(body, key, signal) {
  const { part, role, backdrop } = body;
  requireValue(part && typeof part.name === 'string' && part.name.trim(), '请指定要生成的部件');
  requireValue(Object.hasOwn(roles, role), '部件视角无效');
  requireValue(['#ff00ff', '#00ff00', '#00ffff'].includes(backdrop), '部件参考底色无效');
  const references = [body.marked, body.cutout].map((src) => {
    const { mime, data } = imageInput(src);
    return { type: 'image', mime_type: mime, data };
  });
  const metadata = {
    part: part.name.trim().slice(0, 80),
    position: String(part.position || '').slice(0, 120),
    description: String(part.description || '').slice(0, 600),
    view: role,
  };
  const prompt = [
    'Generate a clean, isolated modeling reference of the single artist-selected component.',
    'Image 1 locates it in the original art. A green highlight, if present, only identifies the selection.',
    'Image 2 shows the exact selected pixels in their original colors and defines the output framing.',
    body.completeStructure === true
      ? 'Reconstruct the hidden continuation of this one component behind foreground occluders. Use visible seams, shading, outlines and fasteners as anchors. Preserve intentional openings, including an open garment front. Keep the same view, scale, extreme points and framing as image 2. Remove all occluders. Do not add a body, straps from other parts, or new accessories.'
      : 'Match image 2 in camera angle, silhouette, scale, and placement. Preserve materials, markings, openings and every selected island.',
    role === 'line' ? 'Keep the monochrome line drawing and line weights.' : 'Match the original drawing style and palette.',
    'Paint only the selected component on a solid flat ' + backdrop + ' backdrop, including inside holes. No shadows, labels or adjacent objects.',
    'Component metadata: ' + JSON.stringify(metadata),
  ].join(' ');
  return googleImage(references, prompt, '1:1', key, signal);
}
async function generateViewSheet(body, model, key, signal) {
  requireValue(typeof body.prompt === 'string' && body.prompt.trim() && body.prompt.length <= 3000,
    '请输入不超过 3000 字的提示词');
  requireValue(Array.isArray(body.images) && body.images.length >= 1 && body.images.length <= maxImageReferences,
    '请连接 1 到 ' + maxImageReferences + ' 张参考图');
  const references = body.images.map(imageInput);
  const prompt = body.prompt.trim();
  const { size = '1K', ratio = '16:9' } = body.imageOptions || {};
  requireValue(imageRatios.includes(ratio) && imageSizes(model, ratio).includes(size),
    '所选生图模型不支持这个分辨率和比例组合');
  const format = size === '4K' ? 'jpeg' : 'png';
  if (model.provider === 'gemini') {
    const input = references.map(({ mime, data }) => ({ type: 'image', mime_type: mime, data }));
    return googleImage(input, prompt, ratio, key, signal, model.id, size, 'image/' + format);
  }
  const parameters = { model: model.id, prompt, size: imagePixelSize(size, ratio), output_format: format };
  const openai=model.provider==='openai';
  const data=openai
    ? {...parameters,images:body.images.map(image_url=>({image_url}))}
    : {...parameters,image:body.images,response_format:'b64_json'};
  const endpoint=openai?'https://api.openai.com/v1/images/edits':'https://ark.cn-beijing.volces.com/api/v3/images/generations';
  const result=await callJSON(endpoint,key,data,'POST',{},signal);
  const output=result.data?.[0];
  requireValue(output?.b64_json,imageReasonMessage(imageReason(result)) ?? '未返回图片',502);
  const returned = output.output_format || format;
  return imageResult(model.id, 'image/' + (returned === 'jpg' ? 'jpeg' : returned),
    output.b64_json, imageProviders[model.provider]);
}
async function googleImage(references, prompt, aspectRatio, key, signal, model=partImageModel.id, size='1K', mime='image/png') {
  const result = await callJSON(
    googleInteractions, null,
    {
      model,
      store: false,
      input: [{ type: 'text', text: prompt }, ...references],
      response_format: { type: 'image', mime_type: mime, aspect_ratio: aspectRatio, image_size: size },
    },
    'POST', googleHeaders(key), signal,
  );
  requireValue(!result.status || result.status === 'completed', imageReasonMessage(imageReason(result)) ?? '未返回图片', 502);
  const content = Array.isArray(result.steps)
    ? result.steps.filter((step) => step.type === 'model_output').flatMap((step) => step.content || [])
    : result.outputs || [];
  const output = content.findLast((item) => item.type === 'image' && !item.thought && item.data);
  requireValue(output, imageReasonMessage(imageReason(result)) ?? '未返回图片', 502);
  return imageResult(model,output.mime_type,output.data,'Nano Banana');
}
function imageResult(model,mime,data,service) {
  requireValue(
    ['image/png','image/jpeg','image/webp'].includes(mime) &&
      typeof data==='string' && data.length>0 && data.length<15_000_000 &&
      data.length%4===0 && /^[A-Za-z0-9+/]+={0,2}$/.test(data),
    service+' 返回的图片格式无效',502,
  );
  return {model,src:'data:'+mime+';base64,'+data};
}
async function segment(body, key, env) {
  const img = imageInput(body.image);
  const known = (Array.isArray(body.parts) ? body.parts : []).slice(0, 32).map((p) => ({
    id: String(p.id).slice(0, 80),
    name: String(p.name).slice(0, 60),
    position: String(p.position || '').slice(0, 120),
    description: String(p.description || '').slice(0, 600),
  }));
  const lasso = body.lasso;
  const ref = body.crossView;
  const media = (im) => ({ type: 'image', mime_type: im.mime, data: im.data });
  let referenceInputs = [];
  if (ref !== undefined) {
    requireValue(
      ref &&
        typeof ref === 'object' &&
        !lasso &&
        ref.sourceRole === 'front' &&
        ['right', 'left', 'side', 'back'].includes(ref.targetRole),
      '跨视图参考无效',
    );
    referenceInputs = [
      { type: 'text', text: 'REFERENCE: front view. Green overlay identifies the exact selected pixels.' },
      media(imageInput(ref.marked)),
      { type: 'text', text: 'REFERENCE DETAIL: isolated selected pixels in their original colors.' },
      media(imageInput(ref.cutout)),
      { type: 'text', text: 'TARGET: unmarked ' + ref.targetRole + ' view. Return polygons in THIS image.' },
    ];
  }
  if (lasso !== undefined)
    requireValue(
      Array.isArray(lasso) &&
        lasso.length >= 3 &&
        lasso.length <= 64 &&
        lasso.every(
          (p) =>
            Array.isArray(p) && p.length === 2 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000),
        ),
      '套索范围无效',
    );
  const task = ref
    ? 'Find exactly the same physical component in the TARGET image as the highlighted extraction from the REFERENCE. Use the actual selected subset or group, including disconnected islands, distinctive geometry, attachments and object-relative left/right. Allow changes in crop, pose, position, scale and partial occlusion. Trace only visible pixels in TARGET coordinates. Never copy the front contour or substitute a symmetric counterpart. For an ambiguous identity mark uncertain; if entirely occluded mark hidden. Both return empty parts. Otherwise return one part and visibility visible or partial. Component label: ' +
      JSON.stringify(String(ref.name || '').slice(0, 60))
    : lasso
      ? 'Identify only the visible component that the artist circled. The rough closed lasso is a location and size hint in full-image [x,y] coordinates 0..1000. Follow the actual physical boundary around that component, correcting both overdraw and underdraw. Exclude adjacent parts. If the target is unclear return an empty parts array. Lasso: ' +
        JSON.stringify(lasso)
      : 'Segment visible, separately modelable physical components of this concept drawing. Use 2 to 12 meaningful assemblies where present.';
  const prompt =
    task +
    ' Provide an accurate silhouette polygon of [x,y] points per visible island, normalized to 0..1000 in the FULL image, not the bounding box. Skip background, outlines, shadows and hidden parts. Provide a concise Chinese name, a position on the object and a short visual description in Chinese, and a consistent English semantic_id. Use the user-supplied component position and description as visual guidance. Across views, reuse existing semantic_id and names for the same physical component. For line art infer enclosed shapes. Known components: ' +
    JSON.stringify(known);
  const schema = {
    type: 'object',
    required: ['parts'],
    properties: {
      parts: {
        type: 'array',
        items: {
          type: 'object',
          required: ['semantic_id', 'name', 'polygons'],
          properties: {
            semantic_id: { type: 'string' },
            name: { type: 'string' },
            position: { type: 'string' },
            description: { type: 'string' },
            polygons: {
              type: 'array',
              items: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
            },
          },
        },
      },
    },
  };
  if (ref) {
    schema.required.push('visibility');
    schema.properties.visibility = { type: 'string', enum: ['visible', 'partial', 'hidden', 'uncertain'] };
  }
  const result = await callJSON(
    googleInteractions,
    null,
    {
      model: env.FORMLAB_VISION_MODEL || 'gemini-4-hydrogen',
      store: false,
      input: [{ type: 'text', text: prompt }, ...referenceInputs, media(img)],
      response_format: { type: 'text', mime_type: 'application/json', schema },
    },
    'POST',
    googleHeaders(key),
  );
  const content = (result.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .concat(result.outputs ?? []);
  const raw =
    content
      .filter((c) => c.type === 'text' || c.type === 'output_text')
      .map((c) => c.text)
      .join('') ||
    result.output_text ||
    '';
  let parts, visibility;
  try {
    ({ parts, visibility } = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, '')));
  } catch {
    throw new Error('部件识别未返回有效轮廓，请重试或使用本机套索');
  }
  requireValue(Array.isArray(parts), '未返回部件列表', 502);
  if (ref && !['visible', 'partial', 'hidden', 'uncertain'].includes(visibility)) visibility = 'uncertain';
  if (ref && ['hidden', 'uncertain'].includes(visibility)) return { visibility, parts: [] };
  return {
    ...(ref ? { visibility } : {}),
    parts: parts
      .slice(0, lasso || ref ? 1 : 30)
      .map((p) => ({
        id: String(p.semantic_id ?? '')
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 80),
        name: String(p.name ?? '部件').slice(0, 60),
        position: String(p.position ?? '').slice(0, 120),
        description: String(p.description ?? '').slice(0, 600),
        polygons: (Array.isArray(p.polygons) ? p.polygons : [])
          .slice(0, 30)
          .map((poly) =>
            Array.isArray(poly)
              ? poly
                  .slice(0, 1500)
                  .filter(
                    (pt) =>
                      Array.isArray(pt) &&
                      pt.length === 2 &&
                      pt.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000),
                  )
              : [],
          )
          .filter((poly) => poly.length >= 3),
      }))
      .filter((p) => p.id && p.polygons.length),
  };
}
let marketCache;
export async function handleAPI(req, env = {}) {
  try {
    const url = new URL(req.url),
      action = url.pathname.replace(/^\/api\//, '');
    if (action === 'services' && req.method === 'GET')
      return json({ configured: Object.fromEntries(Object.entries(envKeys).map(([p, k]) => [p, !!env[k]])) });
    if (action === 'market' && req.method === 'GET') {
      if (!marketCache || Date.now() - marketCache.time > 86400000 || url.searchParams.has('refresh')) {
        const resp = await fetch(sources.benchmark + '/resolve/main/README.md', {
          signal: AbortSignal.timeout(12000),
        });
        requireValue(resp.ok, '公开评测暂时无法读取', 502);
        const rows = readRanking(await resp.text());
        requireValue(rows.length >= 2, '公开评测格式已变更', 502);
        marketCache = { time: Date.now(), checked: new Date().toISOString(), live: true, rows };
      }
      return json(marketCache);
    }
    requireValue(req.method === 'POST' && req.headers.get('x-formlab-request') === '1', '请求方式无效', 405);
    const origin = req.headers.get('origin');
    requireValue(!origin || origin === url.origin, '来源无效', 403);
    requireValue(Number(req.headers.get('content-length') || 0) < 45_000_000, '参考图过大', 413);
    const body = await req.json();
    const model=action==='view-sheet'?imageModel(body.imageModel):null;
    if(action==='view-sheet')requireValue(model?.id,'此生图模型尚无可用接口，请选择已接入的版本');
    const provider=model?.provider || (['segment','part-image'].includes(action)?'gemini':body.provider);
    requireValue(Object.hasOwn(envKeys, provider), '未知服务');
    const key = keyFor(provider, req, env);
    requireValue(key, '请先在服务设置中连接 ' + (imageProviders[provider]||provider), 401);
    const host = tripoHost[body.region === 'cn' ? 'cn' : 'global'];
    if (action === 'test-service') return json(await testConnection(provider, key, host, req.signal));
    if (action === 'segment') return json(await segment(body, key, env));
    if (action === 'part-image') return json(await generatePartImage(body, key, req.signal));
    if (action === 'view-sheet') return json(await generateViewSheet(body, model, key, req.signal));
    requireValue(Object.hasOwn(limits, provider), '需要建模服务');
    if (action === 'submit') return json(await submit(provider, body, key, host));
    requireValue(action === 'status' || action === 'asset', '未知操作', 404);
    const format = body.format ?? 'glb';
    requireValue(modelFormats.includes(format), '文件格式无效');
    const result = await getTask(provider, body.id, key, host, format);
    if (action === 'status')
      return json({
        phase: result.phase,
        progress: result.progress,
        error: result.error,
        hasModel: !!result.model,
        ...(typeof result.riggable === 'boolean' && { riggable: result.riggable, rigType: result.rigType }),
        views: result.views.map(({ role }, i) => ({ role, index: i })),
      });
    const src = body.type === 'model' ? result.model : result.views[body.index]?.url;
    requireValue(typeof src === 'string' && src.startsWith('https://'), '生成文件尚未就绪', 409);
    const asset = await fetch(src, { signal: AbortSignal.timeout(120000) });
    requireValue(asset.ok, '供应商文件下载失败或已过期', 502);
    return new Response(asset.body, {
      headers: {
        'Content-Type':
          body.type === 'model' ? modelMime[format] : asset.headers.get('content-type') || 'image/png',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    return json(
      { error: e.name === 'TimeoutError' ? '供应商响应超时，请检查任务记录' : e.message || '请求失败' },
      e.status >= 400 && e.status < 600 ? e.status : 502,
    );
  }
}
