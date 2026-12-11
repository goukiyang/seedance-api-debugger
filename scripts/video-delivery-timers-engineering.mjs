import assert from 'node:assert/strict';
import { checkDeliveryTimers, checkMissingVideoOriginals } from '../ops/release-engine/v1/seamless-watchdog.mjs';
import { createNativeSeamlessDriver } from '../ops/release-engine/v1/seamless-web.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
let prior = {}, sent = [];
const names = ['sd2-video-delivery', 'sd2-feedback-delivery', 'sd2-credit-delivery'];
const timers = Object.fromEntries(names.map(name => [name, { ActiveState: 'active' }]));
const run = async now => checkDeliveryTimers({ timers, prior, now, monotonicNow: now,
  write: value => { prior = value; }, send: async value => { sent.push(value); } });
await run(1000); assert.equal(sent.length, 0);
for (const name of names) timers[name] = { ActiveState: 'inactive', InactiveEnterTimestampMonotonic: '1000000' };
await run(300999); assert.equal(sent.length, 0);
await run(301000); assert.equal(sent.length, 3);
await run(600000); assert.equal(sent.length, 3);
for (const name of names) timers[name] = { ActiveState: 'active' };
await run(601000); assert.deepEqual(prior, { observed: {}, notified: {} });
for (const name of names) timers[name] = { ActiveState: 'failed' };
await run(700000); await run(1000000); assert.equal(sent.length, 6);
// Verify production recovery uses the original enabled set, and never enables unrelated timers.
const source = createNativeSeamlessDriver.toString();
assert.match(source, /restoreTimers\(\)/);
assert.match(source, /p\.timers\[name\] === 'active'/);
const canonical = source.slice(source.indexOf('async startCanonical'), source.indexOf('async cutToCanonical'));
assert.match(canonical, /start.*name \+ '\.timer'/);
const controller = fs.readFileSync(new URL('../ops/release-engine/v1/seamless-release.mjs', import.meta.url), 'utf8');
assert.match(controller, /finally \{[\s\S]*driver\.restoreTimers\(\)/);
assert.match(controller, /process\.once\('SIGTERM', interrupted\)/);
console.log('PASS B three timers 5m threshold, one alert per outage, recovery resets, no-timestamp observation, production finally and signal restoration');

let reconciliationAlert, rows = [{ id: 'original', source_type: 'web' }];
const reconcileSent = [];
const inspectQueue = now => checkMissingVideoOriginals({ now, prior: reconciliationAlert, query: () => rows,
  hasLocalOriginal: () => false, write: value => { reconciliationAlert = value; }, send: async value => reconcileSent.push(value),
  reconcile: { observedAt: now, stalledSince: 1000, intervalMs: 300_000, deliveryTimeoutMs: 3_600_000 } });
await inspectQueue(900999);
assert.equal(reconcileSent.length, 0);
await inspectQueue(901000);
await inspectQueue(901001);
assert.deepEqual(reconcileSent.map(alert => alert.key), ['video-reconcile-stalled']);
rows = [];
await inspectQueue(901002);
assert.equal(reconciliationAlert.reconcileAlert, null);
console.log('PASS video reconciliation alerts after three periods, once per incident, and clear on recovery');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sd2-timer-trap-'));
try {
  const control = path.join(directory, 'systemctl');
  const log = path.join(directory, 'calls');
  fs.writeFileSync(control, '#!/bin/sh\nif [ "$1" = is-active ]; then case "$3" in sd2-feedback-delivery.timer) exit 3;; *) exit 0;; esac; fi\nprintf "%s\\n" "$*" >> "$SD2_FIXTURE_LOG"\n', { mode: 0o755 });
  const script = new URL('../ops/server/sd2/run-release-stage.sh', import.meta.url).pathname;
  for (const [command, expected] of [['exit 0', 0], ['exit 7', 7], ['kill -TERM "$PPID"', 143]]) {
    fs.writeFileSync(log, '');
    const result = spawnSync('/bin/bash', [script, '/bin/sh', '-c', command], { env: { ...process.env, PATH: directory + ':' + process.env.PATH, SD2_FIXTURE_LOG: log } });
    assert.equal(result.status, expected);
    const calls = fs.readFileSync(log, 'utf8');
    assert.ok(calls.includes('start sd2-video-delivery.timer sd2-credit-delivery.timer sd2-backup.timer'));
    assert.ok(!calls.includes('sd2-feedback-delivery.timer'));
  }
  console.log('PASS B actual stage shell restores original timers on success, failure and SIGTERM');
} finally { fs.rmSync(directory, { recursive: true }); }
