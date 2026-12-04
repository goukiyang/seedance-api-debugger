import assert from 'node:assert/strict';
import { buildProviderHttpErrorStatus } from '../src/lib/provider/jimeng';
import { isFailedSeedanceVideoExtensionRatioTask, normalizeProviderErrorMessage, providerFailureUserMessage,
  VIDEO_EXTENSION_RATIO_REQUIRED, visibleProviderErrorMessage } from '../src/lib/provider/error-message';

const terminalFailure = buildProviderHttpErrorStatus(
  'provider-task-1',
  400,
  { error: { code: 'ProviderTaskFailed', message: 'copyright restriction' } },
);

assert.equal(terminalFailure?.local_status, 'failed');
assert.equal(terminalFailure?.provider_status, 'failed');
assert.equal(
  terminalFailure?.error_message,
  '生成内容未通过视频生成服务的内容安全或版权审核。请调整提示词、参考素材和授权信息后重新提交。',
);
assert.equal(terminalFailure?.provider_task_id, 'provider-task-1');

assert.equal(
  buildProviderHttpErrorStatus('provider-task-2', 401, { message: 'invalid api key' }),
  null,
);
assert.equal(
  buildProviderHttpErrorStatus('provider-task-3', 429, { message: 'rate limit' }),
  null,
);
assert.equal(
  buildProviderHttpErrorStatus('provider-task-4', 500, { message: 'provider unavailable' }),
  null,
);

const extensionFailure = {
  status: 'failed',
  error: {
    code: 'InvalidParameter.TaskTypeConstraint',
    message: 'Seedance identified your task as video extension based on your prompt. Issues: [0] `ratio` must be `adaptive`.',
  },
};
const historicalTask = { provider: 'seedance', local_status: 'failed', error_code: 'PROVIDER_TASK_FAILED',
  raw_status_response: JSON.stringify(extensionFailure) };
assert.equal(isFailedSeedanceVideoExtensionRatioTask(historicalTask), true);
assert.equal(isFailedSeedanceVideoExtensionRatioTask(historicalTask, extensionFailure), true);
assert.equal(isFailedSeedanceVideoExtensionRatioTask({ ...historicalTask, local_status: 'submission_unknown' }), false);
assert.equal(isFailedSeedanceVideoExtensionRatioTask({ ...historicalTask, provider: 'volcengine_ark' }), false);
assert.equal(isFailedSeedanceVideoExtensionRatioTask({ ...historicalTask, raw_status_response: '{' }), false);
const translated = providerFailureUserMessage(normalizeProviderErrorMessage(extensionFailure.error));
assert.equal(translated.code, VIDEO_EXTENSION_RATIO_REQUIRED);
assert.equal(visibleProviderErrorMessage(VIDEO_EXTENSION_RATIO_REQUIRED), translated.message);
assert.equal(providerFailureUserMessage(translated.message, { includeRefundText: true }).code, translated.code);
assert.match(translated.message, /复用原输入/);
const explicitExtensionFailure = {
  code: 'InvalidParameter.TaskTypeConstraint',
  message: 'The parameter ratio specified in the request is not valid. You specified the task type video extension. For this task type, the output ratio follows the input video selected by the model for extension.',
};
assert.equal(providerFailureUserMessage(normalizeProviderErrorMessage(explicitExtensionFailure)).code, VIDEO_EXTENSION_RATIO_REQUIRED);
assert.equal(providerFailureUserMessage('[InvalidParameter.TaskTypeConstraint] video extension duration out of bounds').code, 'PROVIDER_CREATE_FAILED');
assert.equal(providerFailureUserMessage('[InvalidParameter.TaskTypeConstraint] The output ratio follows the first-frame image.').code, 'FIRST_FRAME_RATIO_REQUIRED');

console.log('seedance status http error smoke passed');
