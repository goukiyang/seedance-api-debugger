import assert from 'node:assert/strict';
import { buildStudioProviderErrorEvent } from '../src/lib/image-studio/provider-error-diagnostics';
import { localImageReason, upstreamFailure, imageIssue, imageReasonMessage, pendingImageResult, unknownImageFailure } from '../src/lib/image-studio/image-issue.cjs';
import { externalStudioTaskError } from '../src/lib/image-studio/external-task-projection';

for (const [payload, code, message] of [
  [{ safe_error: { reason_code: 'content_policy_violation' } }, 'CONTENT_REJECTED', '内容审核未通过'],
  [{ error: { code: 'reference_image_limit_exceeded' } }, 'REFERENCE_LIMIT', '参考图过多'],
  [{ error: { code: 'invalid_request_error', type: 'missing_input_image' } }, 'INPUT_IMAGE_REQUIRED', '缺少原图，请补传'],
  [{ safe_error: { code: 'permission_error' }, error: { code: 'content_policy_violation' } }, 'CONTENT_REJECTED', '内容审核未通过'],
  [{ error: { code: 'model_not_found' } }, 'MODEL_UNAVAILABLE', '当前模型不可用'],
  [{ candidates: [{ finishReason: 'IMAGE_SAFETY' }] }, 'CONTENT_REJECTED', '内容审核未通过'],
  [{ safe_error: { reason_code: 'service_http_451' } }, 'POSSIBLE_CONTENT_REJECTION', '可能涉及内容审核'],
  [{ safe_error: { reason_code: 'service_http_400' } }, 'UPSTREAM_BAD_REQUEST', '图片服务未接受请求（400）'],
  [{ safe_error: { reason_code: 'service_http_403' } }, 'UPSTREAM_FORBIDDEN', '图片服务拒绝请求（403）'],
  [{ error: { code: 'unrecognized', message: 'private text' } }, 'UNKNOWN', unknownImageFailure],
] as const) {
  const event = buildStudioProviderErrorEvent({ payload, phase: 'summary', dispatchObserved: true, transportHttpStatus: 200 });
  assert.ok(!JSON.stringify(event).includes('private text'));
  const stored = imageReasonMessage(event.providerReasonCode) ?? unknownImageFailure;
  assert.deepEqual(imageIssue('failed', stored), { code, message });
  assert.equal(externalStudioTaskError(stored, 'failed'), message);
  assert.equal(imageIssue('uncertain', stored)?.message, code === 'UNKNOWN' ? pendingImageResult : message + '，' + pendingImageResult);
  assert.equal(imageIssue('succeeded', stored), null);
}
assert.equal(externalStudioTaskError('原异步图片任务已明确失败', 'failed'), unknownImageFailure);
assert.equal(imageIssue('uncertain', '内容审核未通过，' + pendingImageResult)?.message, '内容审核未通过，' + pendingImageResult);
assert.equal(imageIssue('uncertain', 'private text')?.message, pendingImageResult);
assert.equal(buildStudioProviderErrorEvent({ phase: 'summary', dispatchObserved: true,
  identityEvidence: 'conflict', payload: { code: 'model_not_found' } }).providerReasonCode, null);
assert.deepEqual(imageIssue('failed', localImageReason('download_unsafe_url')), { code: 'IMAGE_DOWNLOAD_FAILED', message: '图片下载链接无效' });
assert.equal(imageIssue('uncertain', localImageReason('download_http_error'))?.message, '图片下载失败，' + pendingImageResult);
assert.deepEqual(imageIssue('failed', upstreamFailure), { code: 'UNKNOWN', message: '上游生成失败，原因未知' });
console.log('Image issue projection OK');
