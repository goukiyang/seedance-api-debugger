import contract from '../../../api-contracts/customer-api/openapi.json';
import { resolveSitePublicBaseUrl } from '@/lib/assets/site-url';

function customerApiBaseUrl() {
  const configured = resolveSitePublicBaseUrl();
  const url = configured ? new URL(configured) : null;
  return url?.protocol === 'https:' ? `${url.origin}/api/v1` : contract.servers[0].url;
}

export function customerApiContract() {
  return { ...contract, servers: [{ url: customerApiBaseUrl() }], paths: { ...contract.paths, ...model3dPaths } };
}

export function customerApiTaskUrl(product: 'video' | 'images', id: string) {
  return `${customerApiBaseUrl()}/${product}/tasks/${encodeURIComponent(id)}`;
}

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
  ...(path === '/3d/quotes' ? { requestBody: { required: true, content: { 'application/json': { schema: { type: 'object' },
    example: { tool: 'tripo_text_to_3d', args: { model_type: 'hd', ai_model: 'H3.5', prompt: 'a ceramic teapot', texture_quality: '2K' }, dryRun: true, maxTripoCredits: 60 } } } } } : {}),
  responses: { '200': { description: '成功；报价含 quoteId/points/frozenPoints/expiresAt，任务含 status/chargedPoints/refundedPoints' },
    ...(path === '/3d/tasks' ? { '202': { description: '已持久保存并预留；按原号查询，不重发' } } : {}),
    '401': { description: '需要有效成员 Key' }, '403': { description: '成员未获 3D 权限或输入失权' },
    '409': { description: '报价、租约或原操作冲突；核对原请求' }, '503': { description: '3D 迁移或换算率尚未就绪' } } } }]));
