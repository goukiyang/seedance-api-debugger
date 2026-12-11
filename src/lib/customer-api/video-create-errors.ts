import { CustomerApiError } from './auth';

// These messages are public. The shared generation route can include diagnostics intended for the site UI.
const referenceValidationMessages = new Map([
  ['REFERENCE_MEDIA_METADATA_UNAVAILABLE', '无法读取参考素材信息，请检查文件后重新上传。'],
  ['REFERENCE_MEDIA_DIMENSIONS_UNSUPPORTED', '参考素材的宽高不符合当前模型要求。'],
  ['REFERENCE_MEDIA_ASPECT_RATIO_UNSUPPORTED', '参考素材的宽高比不符合当前模型要求。'],
  ['REFERENCE_MEDIA_TOO_SMALL', '参考素材尺寸过小，请换用尺寸合规的文件。'],
  ['REFERENCE_VIDEO_DURATION_UNSUPPORTED', '参考视频的时长不符合当前模型要求。'],
  ['REFERENCE_AUDIO_DURATION_UNSUPPORTED', '参考音频的时长不符合当前模型要求。'],
  ['REFERENCE_VIDEO_FORMAT_UNSUPPORTED', '当前模型不支持此参考视频格式。'],
  ['REFERENCE_AUDIO_FORMAT_UNSUPPORTED', '当前模型不支持此参考音频格式。'],
]);

export function publicVideoCreateError(status: number, response: unknown, ordinary: boolean) {
  const fields = response && typeof response === 'object' ? response as Record<string, unknown> : {};
  const codes = [fields.code, fields.error];
  if (status === 400 && codes.includes('PROMPT_REFERENCE_ERROR')) {
    const missing = Array.isArray(fields.missing_reference_labels)
      ? Array.from(new Set(fields.missing_reference_labels.filter((label): label is string =>
        typeof label === 'string' && label === label.trim() && /^图[0-9]{1,6}$/.test(label)))).slice(0, 9)
      : [];
    const message = missing.length ? `提示词中引用的图号不存在：${missing.join('、')}。` : '提示词引用了不存在的参考图，请核对图号。';
    return new CustomerApiError('PROMPT_REFERENCE_ERROR', message, 400);
  }
  if (status === 400) {
    for (const code of codes) {
      if (typeof code !== 'string') continue;
      const message = referenceValidationMessages.get(code);
      if (message) return new CustomerApiError(code, message, 400);
    }
  }
  if ((status === 400 || status === 402) && codes.includes('INSUFFICIENT_CREDITS')) {
    return new CustomerApiError('INSUFFICIENT_BALANCE', '该账号的可用积分不足。', 402);
  }
  if (status === 403) {
    if (codes.includes('PAID_GENERATION_AUTH_REQUIRED')) {
      return new CustomerApiError('PAID_GENERATION_AUTH_REQUIRED', '请按接入协议显式声明本次为已获授权的真实扣费生成。', 403);
    }
    return new CustomerApiError('GENERATION_FORBIDDEN', '当前账号无权使用此生成配置。', 403);
  }
  if (ordinary && status === 409 && typeof fields.code === 'string' && fields.code.startsWith('pricing_')) {
    return new CustomerApiError('QUOTE_CHANGED', '网页报价已变化，请重新报价。', 409);
  }
  return new CustomerApiError('REQUEST_NOT_ACCEPTED', '本次尚未受理，请核对参数、素材与客户配置。', status >= 400 && status < 500 ? status : 503);
}
