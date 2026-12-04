import assert from 'node:assert/strict';
import type { CreateVideoInput } from '@/types';
import { creationSpecHash, normalizeVideoCreationSpec } from '@/lib/creation/intents';
import { buildSeedanceVideoPayload } from '@/lib/provider/jimeng';
import { SEEDANCE_2_5_MODEL_ID } from '@/lib/provider/seedance-models';
import { DEFAULT_SEEDANCE_GATEWAY, isSeedanceVideoExtensionEnabled, seedanceExtensionRequestIssue, SEEDANCE_EXTENSION_RATIO } from '@/lib/provider/seedance-video-extension';

const video = 'https://media.example.invalid/video.mp4';
const ordinary = {
  entry: 'ordinary', creation_contract_version: 2,
  provider: 'seedance', model: SEEDANCE_2_5_MODEL_ID, project_id: 'project-fixture',
  generation_mode: 'all_in_one_reference', ratio: '16:9', duration: 15, resolution: '480p',
  prompt: '续写第一个视频', reference_video_urls: [video],
} as const;
const extension = { ...ordinary, omni_reference_task_type: 'extend', ratio: SEEDANCE_EXTENSION_RATIO };

assert.equal(seedanceExtensionRequestIssue(extension, 1), null);
assert.match(seedanceExtensionRequestIssue(extension, 0)!, /只支持一段/);
assert.match(seedanceExtensionRequestIssue(extension, 2)!, /只支持一段/);
assert.match(seedanceExtensionRequestIssue({ ...extension, ratio: '16:9' }, 1)!, /跟随原视频/);
for (const invalid of [
  { entry: 'ip' }, { provider: 'h3' }, { draft: true }, { generation_mode: 'first_last_frame' },
  { template_studio_run_id: 'template-fixture' }, { canvas_document_id: 'canvas-fixture' },
]) assert.match(seedanceExtensionRequestIssue({ ...extension, ...invalid }, 1)!, /普通生成页/);

const spec = normalizeVideoCreationSpec(extension);
assert.equal(spec.input.omni_reference_task_type, 'extend');
assert.equal(spec.input.ratio, 'adaptive');
assert.notEqual(creationSpecHash(spec), creationSpecHash(normalizeVideoCreationSpec(ordinary)));
assert.notEqual(creationSpecHash(spec), creationSpecHash(normalizeVideoCreationSpec({ ...extension, reference_video_urls: ['https://media.example.invalid/other.mp4'] })));
assert.throws(() => normalizeVideoCreationSpec({ ...extension, count: 2 }), /单条生成/);

const providerInput: CreateVideoInput = {
  model: ordinary.model, generation_mode: ordinary.generation_mode, prompt: ordinary.prompt,
  ratio: ordinary.ratio, duration: ordinary.duration, resolution: ordinary.resolution,
  reference_video_urls: [video], reference_image_urls: ['https://media.example.invalid/other.jpg'],
  reference_audio_urls: ['https://media.example.invalid/other.mp3'],
};
const payload = buildSeedanceVideoPayload({ ...providerInput, omni_reference_task_type: 'extend' });
assert.equal(payload.omni_reference_task_type, 'extend');
assert.equal(payload.ratio, 'adaptive');
assert.equal(payload.duration, 15);
assert.deepEqual((payload.content as { role?: string }[]).map(item => item.role).filter(Boolean).sort(), ['reference_audio', 'reference_image', 'reference_video']);
assert.throws(() => buildSeedanceVideoPayload({ ...providerInput, omni_reference_task_type: 'extend', reference_video_urls: [] }), /一段参考视频/);

const ordinaryPayload = buildSeedanceVideoPayload(providerInput);
assert.equal(ordinaryPayload.omni_reference_task_type, undefined);
assert.equal(ordinaryPayload.ratio, '16:9');
assert.equal(ordinaryPayload.duration, 15);

const savedBase = process.env.SEEDANCE_BASE_URL;
const savedSetting = process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED;
try {
  delete process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED;
  process.env.SEEDANCE_BASE_URL = DEFAULT_SEEDANCE_GATEWAY;
  assert.equal(isSeedanceVideoExtensionEnabled(), true);
  process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED = 'false';
  assert.equal(isSeedanceVideoExtensionEnabled(), false);
  delete process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED;
  process.env.SEEDANCE_BASE_URL = 'https://unverified.example.invalid/server/api';
  assert.equal(isSeedanceVideoExtensionEnabled(), false);
} finally {
  if (savedBase === undefined) delete process.env.SEEDANCE_BASE_URL;
  else process.env.SEEDANCE_BASE_URL = savedBase;
  if (savedSetting === undefined) delete process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED;
  else process.env.SEEDANCE_VIDEO_EXTENSION_ENABLED = savedSetting;
}
console.log('seedance video extension smoke passed');
