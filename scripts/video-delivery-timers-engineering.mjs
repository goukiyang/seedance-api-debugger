import assert from 'node:assert/strict';
import { pauseVideoDeliveryForHandoff } from '../ops/release-engine/v1/seamless-web.mjs';
import { checkVideoDeliveryTimer } from '../ops/release-engine/v1/seamless-watchdog.mjs';

const actions = [];
const pause = () => actions.push('pause');
const resume = () => actions.push('resume');
const failure = new Error('original video save still running');
await assert.rejects(pauseVideoDeliveryForHandoff({
  wasActive: true, pause, resume,
  drain: async () => { actions.push('drain'); throw failure; },
}), error => error === failure);
assert.deepEqual(actions.splice(0), ['pause', 'drain', 'resume']);
await pauseVideoDeliveryForHandoff({
  wasActive: true, pause, resume, drain: async () => { actions.push('drain'); },
});
assert.deepEqual(actions.splice(0), ['pause', 'drain']);
await pauseVideoDeliveryForHandoff({
  wasActive: false, pause, resume, drain: async () => { actions.push('drain'); },
});
assert.deepEqual(actions.splice(0), ['drain']);

let prior = null;
const alerts = [];
const observe = (active, now) => checkVideoDeliveryTimer({
  timer: { ActiveState: active ? 'active' : 'inactive', InactiveEnterTimestampMonotonic: '1000000' },
  prior, now, monotonicNow: now,
  write: value => { prior = value; }, send: async alert => { alerts.push(alert); },
});
await observe(false, 300_999);
assert.equal(alerts.length, 0);
await observe(false, 301_000);
await observe(false, 360_000);
assert.equal(alerts.length, 1);
await observe(true, 360_001);
assert.equal(prior, null);
console.log('PASS: natural video drain, recovery on interruption, inactive timer preservation and deduplicated stop alert');
