import contract from '../../../api-contracts/customer-api/openapi.json';
import { resolveSitePublicBaseUrl } from '@/lib/assets/site-url';

function customerApiBaseUrl() {
  const configured = resolveSitePublicBaseUrl();
  const url = configured ? new URL(configured) : null;
  return url?.protocol === 'https:' ? `${url.origin}/api/v1` : contract.servers[0].url;
}

export function customerApiContract() {
  return { ...contract, servers: [{ url: customerApiBaseUrl() }], paths: { ...contract.paths, ...publicContractPaths, ...model3dPaths, ...soundPaths } };
}

export function customerApiTaskUrl(product: 'video' | 'images', id: string) {
  return `${customerApiBaseUrl()}/${product}/tasks/${encodeURIComponent(id)}`;
}

export function customerApiUpscaleDownloadUrl(taskId: string) {
  return `${customerApiBaseUrl()}/video/download/${encodeURIComponent(taskId)}?variant=upscale`;
}

const publicContractPaths = Object.fromEntries([
  ['/', 'getVideoApiIntroduction'], ['/images', 'getImageApiIntroduction'], ['/3d', 'getModel3dApiIntroduction'],
].map(([path, operationId]) => [path, { get: { operationId, security: [],
  summary: '读取完整接入协议，无需登录或 Key，不生成、不扣点',
  responses: { '200': { description: '视频、图片和 3D 共用的 OpenAPI 接入协议',
    content: { 'application/json': { schema: { type: 'object' } } } } },
} }]));

const model3dPaths = Object.fromEntries([
  ['get', '/3d/models', '3D 参数目录'], ['post', '/3d/quotes', '3D 报价（10 分钟）'],
  ['post', '/3d/tasks', '用 quoteId 创建；Idempotency-Key 必填'], ['get', '/3d/requests/{id}', '查本人原请求'],
  ['get', '/3d/tasks/{id}', '查本人任务、实际 Tripo 积分与站内扣点'],
  ['get', '/3d/tasks/{id}/files/{format}', '下载本人 GLB'], ['post', '/3d/tasks/{id}/cancel', '取消未领取任务并全退'],
].map(([method, path, summary]) => [path, { [method]: { summary, security: [{ bearerAuth: [] }],
  ...(path.includes('{id}') ? { parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    ...(path.includes('{format}') ? [{ name: 'format', in: 'path', required: true, schema: { type: 'string', enum: ['glb'] } }] : [])] } : {}),
  ...(method === 'post' && path === '/3d/tasks' ? { parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }],
    requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['quoteId'], properties: { quoteId: { type: 'string' } } } } } } } : {}),
  ...(path === '/3d/quotes' ? { requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['args'], additionalProperties: false, properties: {
      tool: { type: 'string', enum: ['tripo_text_to_3d', 'tripo_image_to_3d'] },
      args: { type: 'object', description: '型号和枚举见 GET /3d/models；文字输入必填 prompt，图片输入不带 prompt。smart_mesh 仅支持 model_type、ai_model、topology、face_limit，以及 P2.0 的 quantity=1；不传 texture（即使 false）、texture_quality、pbr、delight、part_generation、part_precision、ultra_geometry、ai_enhance、t_pose。', properties: {
        prompt: { type: 'string', minLength: 1, maxLength: 4000 }, model_type: { type: 'string', enum: ['hd', 'smart_mesh'] },
        ai_model: { type: 'string' }, texture: { type: 'boolean' }, texture_quality: { type: 'string', enum: ['2K', '4K', '8K'] },
        part_generation: { type: 'boolean', description: '与纹理生成互斥' }, part_precision: { type: 'string', description: '仅分部件启用时可设置' },
        ultra_geometry: { type: 'boolean', description: '仅 H3.5/H3.1' }, ai_enhance: { type: 'boolean', description: '仅图片' },
        t_pose: { type: 'boolean', description: '仅文字高精度' }, pbr: { type: 'boolean' }, delight: { type: 'boolean' },
        quantity: { type: 'integer', enum: [1], description: '当前每单只交付一个模型，P1.0 不传此项' },
        topology: { type: 'string', enum: ['quad', 'triangle'], description: 'P1.0 仅支持 triangle（默认）；P2.0 默认 quad' }, face_limit: { type: 'integer', minimum: 500, maximum: 5000000, description: '智能网格最高 25000' },
      } },
      image_asset_id: { type: 'string', description: '本人有效图片 Asset 或 ApiAsset ID，图片输入三种方式选一' },
      image_asset_ids: { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string' }, description: '当前仅单成品，不支持多图批量' },
      view_asset_ids: { type: 'object', required: ['front', 'left', 'right', 'back'], additionalProperties: false,
        properties: { front: { type: 'string' }, left: { type: 'string' }, right: { type: 'string' }, back: { type: 'string' } } },
      dryRun: { type: 'boolean', default: false, description: 'true 只演练读价、实扣为零；false 创建后会生成并扣费' },
      maxTripoCredits: { type: 'integer', minimum: 1, maximum: 3000, description: '必须覆盖估算，按此上限预留；以回报实际费用结算' },
    } },
    example: { tool: 'tripo_text_to_3d', args: { model_type: 'hd', ai_model: 'H3.5', prompt: 'a ceramic teapot', texture_quality: '2K' }, dryRun: true, maxTripoCredits: 60 } } } } } : {}),
  responses: { '200': { description: '成功；报价含 quoteId/points/frozenPoints/expiresAt，任务含 status/chargedPoints/refundedPoints' },
    ...(path === '/3d/tasks' ? { '202': { description: '已持久保存并预留；按原号查询，不重发' } } : {}),
    '401': { description: '需要有效成员 Key' }, '403': { description: '成员未获 3D 权限或输入失权' },
    '409': { description: '报价、租约或原操作冲突；核对原请求' }, '503': { description: '3D 迁移或换算率尚未就绪' } } } }]));

const soundPaths = {
  '/sounds/download': { get: {
    operationId: 'downloadSoundChunk', summary: '下载音效原件分块',
    description: '从 offset 字节起返回最多 524288 字节。按实际返回字节数累加，直至达到列表的 size。文件变更后请重新搜索，勿拼接不同 id。',
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: 'id', in: 'query', required: true, schema: { type: 'string', pattern: '^[a-f0-9]{32}$' } },
      { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
    ],
    responses: { '200': { description: '原始音频分块', content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } } },
  } },
  '/sounds/search-audio': { post: {
    operationId: 'searchByReferenceAudio', summary: '以外部参考音频搜相似',
    description: 'audio/wav 为标准 44 字节头 PCM16LE 单/双声道 WAV，8–192 kHz，最多 32 MB、120 秒。整条省略 start/end，选区同时传起止秒。旧 application/octet-stream 仍为裸单声道 48000 Hz PCM16LE，最多 10 秒，不接受选区。须发送 Content-Length。参考片段仅用于本次计算，不入库。分页须重传参考音频。返回同 /sounds/similar。',
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: 'start', in: 'query', schema: { type: 'number', minimum: 0 } },
      { name: 'end', in: 'query', schema: { type: 'number', maximum: 120 } },
      { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 1000, default: 0 } },
      { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 30 } },
    ],
    requestBody: { required: true, content: { 'audio/wav': { schema: { type: 'string', format: 'binary' } }, 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } },
    responses: { '200': { description: '原版文件级声音相似列表与分页' }, '400': { description: '参考声音或分页无效' },
      '429': { description: '音效库忙' }, '503': { description: '音效引擎暂不可用' } },
  } },
  '/sounds/similar': { get: {
    operationId: 'searchSimilarSounds', summary: 'YouDoo Sound · 以声搜声',
    description: '用搜索结果的 id 搜相似。可选 start 和 end 同时提供，按原文件秒数框选片段。按 nextOffset 翻页。使用原版文件级声音向量，score 为余弦相似度，indexed 为当前候选向量数。',
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: 'id', in: 'query', required: true, schema: { type: 'string', pattern: '^[a-f0-9]{32}$' } },
      { name: 'start', in: 'query', schema: { type: 'number', minimum: 0 } },
      { name: 'end', in: 'query', schema: { type: 'number', maximum: 86400 } },
      { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 1000, default: 0 } },
      { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 30 } },
    ],
    responses: {
      '200': { description: '音效列表与分页信息', content: { 'application/json': { schema: { type: 'object' } } } },
      '400': { description: '查询参数无效' }, '401': { description: '需要有效身份' },
      '403': { description: '音效权限不可用' }, '429': { description: '正在处理其他查询' },
      '503': { description: '音效服务或只读连接暂不可用' },
    },
  } },
  '/sounds/ai': { get: {
    operationId: 'searchSoundsAi',
    summary: 'YouDoo Sound · 描述声音搜索全库',
    description: '使用免费音效权限。例 GET /api/v1/sounds/ai?q=雨中踩过水洼。items 按原版顺序，id 用于 /sounds?preview= 试听，path 为相对路径，size 为字节。match_percent 是排序参考。fallback 为 true 表示仅匹配文件资料，null 表示原版未报告。skipped 为无法定位的条数。按 nextOffset 翻页，null 表示结束。truncated 为 true 时请缩小范围。',
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 1, maxLength: 128 } },
      { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 1000, default: 0 } },
      { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 30 } },
    ],
    responses: {
      '200': { description: '音效列表与分页信息', content: { 'application/json': { schema: { type: 'object' } } } },
      '400': { description: '查询参数无效' }, '401': { description: '需要有效身份' },
      '403': { description: '音效权限不可用' }, '429': { description: '正在处理其他查询' },
      '503': { description: '音效服务或只读连接暂不可用' },
    },
  } },
  '/sounds': { get: {
    operationId: 'searchSounds',
    summary: '免费音效库 · 搜索、浏览目录或按编号试听',
    description: '内部成员申请音效权限后使用账号 Bearer Key。返回 total、folders（name、count）、items（id、path、size 字节）。目录用 / 分隔，例 GET /api/v1/sounds?q=脚步。将返回的 id 作为 preview 取得最多 30 秒的 MP3。',
    security: [{ bearerAuth: [] }],
    parameters: [
      { name: 'q', in: 'query', description: '文件名和目录关键词，空格分词', schema: { type: 'string', maxLength: 128 } },
      { name: 'folder', in: 'query', description: '相对目录，递归包含子目录', schema: { type: 'string' } },
      { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
      { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 30 } },
      { name: 'start', in: 'query', description: '试听起点（秒）', schema: { type: 'number', minimum: 0, maximum: 86400 } },
      { name: 'preview', in: 'query', description: '音效编号，提供时直接返回试听音频', schema: { type: 'string' } },
    ],
    responses: {
      '200': { description: '查询结果或 MP3 片段', content: {
        'application/json': { schema: { type: 'object' } },
        'audio/mpeg': { schema: { type: 'string', format: 'binary' } },
      } },
      '403': { description: '音效权限未开通或已停用' },
      '503': { description: '音效库暂不可用' },
    },
  } },
};
