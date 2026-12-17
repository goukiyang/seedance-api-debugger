import assert from 'node:assert/strict';
import {
  DEFAULT_SEEDANCE_VIDEO_MODEL_ID, SEEDANCE_2_0_MODEL_ID, SEEDANCE_2_5_MODEL_ID,
  SEEDANCE_2_5_IP_MODEL_ID, SEEDANCE_ARK_2_0_MODEL_ID, SEEDANCE_ARK_2_5_MODEL_ID, ORDINARY_SEEDANCE_VIDEO_MODEL_OPTIONS,
  SEEDANCE_VIDEO_MODEL_OPTIONS, isSeedanceArkModel, parseSeedanceVideoModel,
  seedanceVideoDurationOptions, seedanceRatioFollowsFirstFrame, seedanceVideoModelLabel,
  seedanceVideoModelPricingLabel, seedanceVideoModelInternalMultiplier,
} from '../src/lib/provider/seedance-models';
import { DEFAULT_SEEDANCE_ARK_SETTINGS, seedanceArkConfiguredModel, isSeedanceArkApiReady } from '../src/lib/integrations/seedance-ark';

assert.equal(DEFAULT_SEEDANCE_VIDEO_MODEL_ID, SEEDANCE_2_0_MODEL_ID);
assert.deepEqual(parseSeedanceVideoModel(undefined), { ok: true, model: SEEDANCE_2_0_MODEL_ID });
for (const [legacy, ark, version, maxDuration] of [
  [SEEDANCE_2_0_MODEL_ID, SEEDANCE_ARK_2_0_MODEL_ID, '2.0', 15],
  [SEEDANCE_2_5_MODEL_ID, SEEDANCE_ARK_2_5_MODEL_ID, '2.5', 30],
] as const) {
  assert.equal(seedanceVideoModelLabel(legacy), `Seedance ${version}（海外）`);
  assert.equal(seedanceVideoModelPricingLabel(legacy), `Seedance ${version}`);
  assert.equal(seedanceVideoModelPricingLabel(`Seedance ${version}`), `Seedance ${version}`);
  assert.equal(seedanceVideoModelLabel(ark), `Seedance ${version}`);
  assert(isSeedanceArkModel(ark));
  assert.deepEqual(parseSeedanceVideoModel(ark), { ok: true, model: ark });
  assert.equal(seedanceVideoDurationOptions(ark).at(-1), maxDuration);
  assert(!SEEDANCE_VIDEO_MODEL_OPTIONS.some(item => item.id === ark));
  assert(ORDINARY_SEEDANCE_VIDEO_MODEL_OPTIONS.some(item => item.id === ark));
}
assert.equal(seedanceVideoModelLabel(SEEDANCE_2_5_IP_MODEL_ID), 'Seedance 2.5');
assert.equal(seedanceVideoModelPricingLabel(SEEDANCE_2_5_IP_MODEL_ID), 'Seedance 2.5');
assert.equal(seedanceVideoModelInternalMultiplier('Seedance 2.5'), 1.5);
assert.equal(seedanceVideoModelInternalMultiplier(SEEDANCE_ARK_2_5_MODEL_ID), 1.5);
assert.equal(seedanceRatioFollowsFirstFrame(SEEDANCE_ARK_2_5_MODEL_ID, 'first_last_frame'), true);
assert.equal(seedanceRatioFollowsFirstFrame(SEEDANCE_ARK_2_0_MODEL_ID, 'first_last_frame'), false);
assert.equal(parseSeedanceVideoModel('doubao-seedance-2-5-260628').ok, false);

const configured = { ...DEFAULT_SEEDANCE_ARK_SETTINGS, enabled: true, enabled_25: true, api_key: 'offline-fixture' };
const old20 = seedanceArkConfiguredModel(configured, SEEDANCE_ARK_2_0_MODEL_ID);
const old25 = seedanceArkConfiguredModel(configured, SEEDANCE_ARK_2_5_MODEL_ID);
assert.deepEqual(old20, { enabled: true, base_url: configured.base_url, default_model: configured.default_model, api_key: configured.api_key });
assert.deepEqual(seedanceArkConfiguredModel({ ...configured, enabled: false, default_model: 'ep-other20' }, SEEDANCE_ARK_2_5_MODEL_ID), old25);
assert.deepEqual(seedanceArkConfiguredModel({ ...configured, enabled_25: false, model_25: 'ep-other25' }, SEEDANCE_ARK_2_0_MODEL_ID), old20);
assert.equal(isSeedanceArkApiReady({ ...configured, enabled: false }, SEEDANCE_ARK_2_5_MODEL_ID), true);
assert.equal(isSeedanceArkApiReady({ ...configured, enabled_25: false }, SEEDANCE_ARK_2_0_MODEL_ID), true);
assert.equal(isSeedanceArkApiReady({ ...configured, enabled_25: false }, SEEDANCE_ARK_2_5_MODEL_ID), false);
assert.equal(isSeedanceArkApiReady({ ...configured, api_key: null }, SEEDANCE_ARK_2_5_MODEL_ID), false);
console.log('Seedance dual-model names, legacy pricing, capabilities and independent configuration checks passed');
