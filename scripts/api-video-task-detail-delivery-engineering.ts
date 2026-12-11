import assert from 'node:assert/strict';
import { privateApiVideoDeliveryForTask, videoDetailDeliveryPending } from '../src/lib/video/delivery-status';
import { taskThumbnailProjection } from '../src/lib/video/task-thumbnail-projection';

const saved = {
  id: 'api-original',
  source_type: 'customer_api',
  local_status: 'succeeded',
  delivery_status: 'succeeded',
  public_video_url: null,
  local_video_path: 'api-private://videos/fixture',
  result_video_url: 'https://provider.invalid/private-result',
};
const ready = privateApiVideoDeliveryForTask(saved, true);
assert.deepEqual(ready, {
  state: 'ready',
  playUrl: '/api/video/play/api-original',
  downloadUrl: '/api/video/download/api-original',
});
assert.equal(videoDetailDeliveryPending({ ...saved, private_api_delivery: ready }), false);
assert.equal(taskThumbnailProjection(saved, ready).stable_download_ready, true);
const missingOutput = taskThumbnailProjection(saved, privateApiVideoDeliveryForTask(saved, false));
assert.equal(missingOutput.delivery_stage.key, 'failed');
assert.equal(missingOutput.stable_download_ready, false);
assert.equal(missingOutput.play_url, null);
assert.equal(missingOutput.download_url, null);
assert.deepEqual(privateApiVideoDeliveryForTask({ ...saved, delivery_status: 'failed' }, true), ready,
  'The verified original takes precedence over a stale failed queue marker');
assert.deepEqual(privateApiVideoDeliveryForTask(saved, false), { state: 'failed' },
  'A completed delivery row without a verified file must not create a download link');
assert.equal(videoDetailDeliveryPending({ ...saved, private_api_delivery: { state: 'failed' } }), false);
for (const status of ['pending', 'running']) {
  const transferring = { ...saved, delivery_status: status };
  const delivery = privateApiVideoDeliveryForTask(transferring, false);
  assert.deepEqual(delivery, { state: 'preparing' });
  assert.equal(videoDetailDeliveryPending({ ...transferring, private_api_delivery: delivery }), true);
}
const unknown = { ...saved, local_status: 'submission_unknown', delivery_status: null };
assert.deepEqual(privateApiVideoDeliveryForTask(unknown, false), { state: 'unavailable' });
assert.equal(videoDetailDeliveryPending({ ...unknown, private_api_delivery: { state: 'unavailable' } }), false);
const ordinary = { ...saved, source_type: 'web', local_video_path: '/videos/ordinary.mp4' };
assert.equal(videoDetailDeliveryPending(ordinary), true);
assert.equal(videoDetailDeliveryPending({ ...ordinary, public_video_url: 'https://storage.invalid/ordinary.mp4' }), false);
console.log('PASS: private original, stale queue failure, missing file, in-flight queue, unknown submission, and public delivery');
