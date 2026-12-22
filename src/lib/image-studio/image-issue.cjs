// Only reviewed values cross the provider boundary. Never forward free-form provider text.
const reasons = new Map([
  ['content_policy_violation', ['CONTENT_REJECTED', '内容审核未通过']],
  ['reference_image_limit_exceeded', ['REFERENCE_LIMIT', '参考图过多']],
  ['missing_input_image', ['INPUT_IMAGE_REQUIRED', '缺少原图，请补传']],
  ['model_not_found', ['MODEL_UNAVAILABLE', '当前模型不可用']],
  ['request_too_large', ['REQUEST_TOO_LARGE', '请求过大，请减小图片']],
  ['image_download_error', ['IMAGE_DOWNLOAD_FAILED', '图片下载失败']],
  ['invalid_request_error', ['INVALID_REQUEST', '请求参数有误']],
  ['rate_limit_error', ['RATE_LIMITED', '请求过多，请稍后再试']],
  ['overloaded_error', ['OVERLOADED', '服务繁忙，请稍后再试']],
  ['permission_error', ['ACCESS_DENIED', '服务拒绝请求']],
  ['server_error', ['SERVICE_ERROR', '图片服务异常']],
  ['API_KEY_QUOTA_EXHAUSTED', ['QUOTA_EXCEEDED', '图片服务额度已用完']],
  ['service_http_400', ['UPSTREAM_BAD_REQUEST', '图片服务未接受请求（400）']],
  ['service_http_403', ['UPSTREAM_FORBIDDEN', '图片服务拒绝请求（403）']],
  ['service_http_451', ['POSSIBLE_CONTENT_REJECTION', '可能涉及内容审核']],
  ['service_http_429', ['RATE_LIMITED', '请求过多，请稍后再试']],
  ['service_http_408', ['TIMEOUT', '请求超时（408）']],
  ['service_http_500', ['SERVICE_ERROR', '图片服务异常（500）']],
  ['service_http_502', ['SERVICE_ERROR', '网关异常（502）']],
  ['service_http_503', ['OVERLOADED', '图片服务暂不可用（503）']],
  ['service_http_524', ['TIMEOUT', '网关超时（524）']],
  ['timeout_error', ['TIMEOUT', '生成超时']],
  ['service_http_504', ['TIMEOUT', '网关超时（504）']],
]);
const aliases = new Map([
  ['moderation_blocked', 'content_policy_violation'], ['content_filter', 'content_policy_violation'],
  ['too_many_reference_images', 'reference_image_limit_exceeded'],
  ['input_image_required', 'missing_input_image'], ['missing_image', 'missing_input_image'],
  ['rate_limit_exceeded', 'rate_limit_error'],
  ['USAGE_LIMIT_EXCEEDED', 'API_KEY_QUOTA_EXHAUSTED'],
  ['INVALID_ARGUMENT', 'invalid_request_error'],
]);

/** @param {any} data @param {unknown} [httpStatus] */
function imageReason(data, httpStatus) {
  const fields = [data?.safe_error, data?.error, data];
  let generic;
  for (const field of fields) {
    for (const value of [field?.reason_code, field?.code, field?.type]) {
      const key = aliases.get(value) ?? value;
      if (typeof value !== 'string' || !reasons.has(key) || value.startsWith('service_http_')) continue;
      if (!['permission_error', 'invalid_request_error', 'server_error'].includes(key)) return key;
      generic ??= key;
    }
  }
  const blocked = ['SAFETY', 'IMAGE_SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_PROHIBITED_CONTENT'];
  if (blocked.includes(data?.promptFeedback?.blockReason ?? data?.prompt_feedback?.block_reason) ||
      (Array.isArray(data?.candidates) && data.candidates.some(item => blocked.includes(item?.finishReason ?? item?.finish_reason)))) {
    return 'content_policy_violation';
  }
  if (httpStatus === 400 && data?.error?.code === 400 && data.error.status === 'INVALID_ARGUMENT') generic ??= 'invalid_request_error';
  return fields.map(field => field?.reason_code).find(code => reasons.has(code)) ?? generic;
}

function transportReason(status) {
  if (typeof status === 'number' && reasons.has('service_http_' + status)) return 'service_http_' + status;
}

function imageReasonMessage(reason) {
  return reasons.get(aliases.get(reason) ?? reason)?.[1];
}

const upstreamFailure = '上游生成失败，原因未知';
const invalidDownload = '图片下载链接无效';
const localIssues = new Map([
  ['empty_output', ['EMPTY_OUTPUT', '图片服务未返回图片']],
  ['empty_response', ['EMPTY_OUTPUT', '图片服务返回空响应']],
  ['unexpected_count', ['UNEXPECTED_COUNT', '返回图片数量不符']],
  ['unsupported_output', ['UNSUPPORTED_OUTPUT', '返回的图片格式不支持']],
  ['image_too_large', ['IMAGE_TOO_LARGE', '返回图片超过大小限制']],
  ['invalid_or_oversize_response', ['INVALID_RESPONSE', '图片服务响应无法解析']],
  ['generated_image_decode_failed', ['INVALID_IMAGE', '返回图片无法解码']],
  ['query_timeout', ['TIMEOUT', '原任务查询超时']],
  ['timeout', ['TIMEOUT', '生成请求超时']],
  ['network', ['NETWORK_ERROR', '图片服务连接中断']],
]);
const publicIssues = [...reasons.values(), ...localIssues.values(), ['UNKNOWN', upstreamFailure], ['IMAGE_DOWNLOAD_FAILED', invalidDownload]];

function localImageReason(code) {
  if (code === 'download_unsafe_url') return invalidDownload;
  if (typeof code === 'string' && code.startsWith('download_')) return imageReasonMessage('image_download_error');
  return localIssues.get(code)?.[1];
}

const unknownImageFailure = '生成失败，原因未知';
const pendingImageResult = '结果待核对，请勿重复提交';

// Tasks already persist a public message. Match exact approved text for historical reads.
function imageIssue(status, error) {
  if (status === 'uncertain') {
    const reason = typeof error === 'string' ? error.replace('，' + pendingImageResult, '').replace(/，请稍后再试$/, '') : '';
    const cause = publicIssues.find(([, message]) => message.replace(/，请稍后再试$/, '') === reason)?.[1].replace(/，请稍后再试$/, '');
    return { code: 'RESULT_UNCONFIRMED', message: cause ? cause + '，' + pendingImageResult : pendingImageResult };
  }
  if (status !== 'failed') return null;
  for (const [code, message] of publicIssues) {
    if (message === error) return { code, message };
  }
  return { code: 'UNKNOWN', message: unknownImageFailure };
}

exports.upstreamFailure = upstreamFailure;
exports.localImageReason = localImageReason;
exports.transportReason = transportReason;
exports.imageReason = imageReason;
exports.imageReasonMessage = imageReasonMessage;
exports.unknownImageFailure = unknownImageFailure;
exports.pendingImageResult = pendingImageResult;
exports.imageIssue = imageIssue;
