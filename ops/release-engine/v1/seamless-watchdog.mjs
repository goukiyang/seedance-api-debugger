import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { digest, SEAMLESS_CONTROL } from './seamless-policy.mjs';
import { nativeCall, PROJECT, rootBytes, TIMERS, writeExclusive } from './seamless-web.mjs';

const watchDir = SEAMLESS_CONTROL + '/watchdog';
const unit = 'sd2-release-watchdog';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const envFiles = ['/srv/video-api-debugger/app/.env', PROJECT + '/feedback-delivery/.env.feedback'];
const videoAlertFile = watchDir + '/video-originals.json';
const videoOriginalWaitMs = 30 * 60_000;
const timerState = name => Object.fromEntries(nativeCall('/usr/bin/systemctl',
  ['show', name + '.timer', '-p', 'ActiveState', '-p', 'InactiveEnterTimestampMonotonic'])
  .split('\n').map(line => line.split('=')));

export async function checkSeamlessWatch({ plan, state, prior, timers, now, monotonicNow, write, send }) {
  const inactive = TIMERS.filter(name => plan.timers[name] === 'active' && timers[name].ActiveState !== 'active');
  const observed = Object.fromEntries(inactive.filter(name => !Number(timers[name].InactiveEnterTimestampMonotonic))
    .map(name => [name, prior?.observed?.[name] ?? now]));
  const stalled = inactive.filter(name => {
    const since = Number(timers[name].InactiveEnterTimestampMonotonic) / 1000;
    return (since > 0 ? monotonicNow - since : now - observed[name]) >= 15 * 60_000;
  });
  const failed = state?.status === 'failed';
  if (!failed && stalled.length === 0) {
    if (JSON.stringify(observed) !== JSON.stringify(prior?.observed ?? {})) write({ ...prior, observed });
    return inactive.length === 0 && ['complete', 'recovered'].includes(state?.status);
  }
  const key = failed ? 'release-failed' : 'timer-stalled';
  const alert = {
    severity: 'critical', key, runId: plan.runId, step: state?.activeStep ?? null, inactive, stalled, observed,
    detectedAt: prior?.key === key ? prior.detectedAt : now,
    notifiedAt: prior?.key === key ? prior.notifiedAt : null,
  };
  write(alert);
  if (alert.notifiedAt === null) {
    await send(alert);
    write({ ...alert, notifiedAt: now });
  }
  return false;
}

export async function checkDeliveryTimers({ timers, prior = {}, now, monotonicNow, write, send }) {
  const observed = {}, notified = {};
  for (const name of ['sd2-video-delivery', 'sd2-feedback-delivery', 'sd2-credit-delivery']) {
    const state = timers[name];
    if (state?.ActiveState === 'active') continue;
    observed[name] = prior.observed?.[name] ?? now;
    const since = Number(state?.InactiveEnterTimestampMonotonic) / 1000;
    const elapsed = since > 0 ? monotonicNow - since : now - observed[name];
    if (prior.notified?.[name]) notified[name] = prior.notified[name];
    if (elapsed >= 5 * 60_000 && !notified[name]) {
      await send({ key: 'delivery-timer-stopped', timer: name });
      notified[name] = now;
    }
  }
  write({ observed, notified });
}

export async function checkMissingVideoOriginals({ now, query, hasLocalOriginal, prior, write, send, reconcile }) {
  const cutoff = now - (reconcile?.deliveryTimeoutMs || videoOriginalWaitMs);
  assert.ok(Number.isSafeInteger(cutoff));
  const rows = query(`SELECT t.id, t.source_type, t.local_video_path
    FROM VideoTask t LEFT JOIN ApiRequest r ON r.task_id = t.id
    WHERE t.local_status = 'succeeded' AND t.retention_status IN ('active', 'retained')
      ${reconcile ? "AND COALESCE(t.delivery_status, '') <> 'failed'" : ''}
      AND CASE WHEN typeof(COALESCE(t.completed_at, t.updated_at)) IN ('integer', 'real')
        THEN COALESCE(t.completed_at, t.updated_at)
        ELSE 1000 * unixepoch(COALESCE(t.completed_at, t.updated_at)) END <= ${cutoff}
      AND ((t.source_type = 'customer_api' AND COALESCE(r.output_bytes, 0) <= 0)
        OR (t.source_type <> 'customer_api' AND COALESCE(t.delivery_status, '') <> 'succeeded'
          AND COALESCE(t.public_video_url, '') = ''))
    ORDER BY t.id`);
  const missing = rows.filter(row => row.source_type === 'customer_api' || !hasLocalOriginal(row.local_video_path))
    .map(row => row.id);
  if (reconcile?.observedAt && reconcile.intervalMs >= 60_000) {
    const stoppedSince = now - reconcile.observedAt >= 3 * reconcile.intervalMs ? reconcile.observedAt : null;
    const since = reconcile.stalledSince ?? stoppedSince;
    const incident = missing.length && since && now - since >= 3 * reconcile.intervalMs ? prior?.reconcileAlert || since : null;
    if (incident && !prior?.reconcileAlert) await send({ key: 'video-reconcile-stalled', missingCount: missing.length, since: incident });
    if ((prior?.reconcileAlert ?? null) !== incident) write({ ...prior, reconcileAlert: incident });
    return { missing: missing.length, newlyNotified: incident && !prior?.reconcileAlert ? 1 : 0 };
  }
  const previous = new Set(prior?.notified ?? []);
  const pending = missing.filter(id => !previous.has(id)).slice(0, 100);
  if (pending.length) {
    await send({ key: 'video-original-missing', tasks: pending, missingCount: missing.length });
    for (const id of pending) previous.add(id);
  }
  const notified = missing.filter(id => previous.has(id));
  if (JSON.stringify(notified) !== JSON.stringify(prior?.notified ?? [])) write({ notified });
  return { missing: missing.length, newlyNotified: pending.length };
}

function hasLocalVideoOriginal(localPath) {
  if (!/^\/videos\/[A-Za-z0-9_-]+\.mp4$/.test(localPath || '')) return false;
  try {
    const file = fs.lstatSync(PROJECT + '/var-lib' + localPath);
    return file.isFile() && file.size > 0;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

function readOptional(file) {
  try { return JSON.parse(rootBytes(file)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

function writeWatchRecord(file, value) {
  const temporary = file + '.' + randomUUID();
  writeExclusive(temporary, JSON.stringify(value) + '\n');
  fs.renameSync(temporary, file);
}

export function releaseWatchAlert(stage) {
  const state = readOptional(stage + '/seamless-watchdog.json');
  return state?.severity ? state : null;
}

export function assertSeamlessWatchReady() {
  assert.equal(nativeCall('/usr/bin/systemctl', ['is-active', unit + '.timer']), 'active');
}

export function registerSeamlessWatch(reference) {
  assert.match(reference.runId, uuid);
  const file = watchDir + '/' + reference.runId + '.json';
  const existing = readOptional(file);
  if (existing) assert.deepEqual(existing, reference);
  else writeExclusive(file, JSON.stringify(reference) + '\n');
}

function feishuRecipient() {
  const { FEISHU_FEEDBACK_RECIPIENT_USER_ID: id, FEISHU_FEEDBACK_IDENTITY_SHA256: identity,
    FEISHU_APP_ID: app, FEISHU_APP_SECRET: secret, FEISHU_ALLOWED_TENANT_KEY: tenant } = process.env;
  assert.ok(/^[a-zA-Z0-9_-]{1,80}$/.test(id || '') && /^[a-f0-9]{64}$/.test(identity || '') && app && secret && tenant,
    'SD2 feedback recipient binding is unavailable');
  const rows = JSON.parse(nativeCall('/usr/bin/sqlite3', ['-readonly', '-json', PROJECT + '/var-lib/dev.db',
    "SELECT feishu_open_id, feishu_tenant_key, expires_at FROM User WHERE role='admin' AND status='active' AND id='" + id + "'"]));
  const [recipient] = rows;
  const expiresAt = recipient?.expires_at;
  assert.ok(recipient?.feishu_open_id && recipient.feishu_tenant_key === tenant
    && (!expiresAt || (typeof expiresAt === 'number' ? expiresAt : Date.parse(expiresAt)) > Date.now())
    && digest(JSON.stringify([id, recipient.feishu_open_id, app, tenant])) === identity,
  'SD2 feedback recipient binding does not match');
  return { app, secret, openId: recipient.feishu_open_id };
}

async function sendFeishuAlert(alert) {
  const { app, secret, openId } = feishuRecipient();
  async function post(route, payload, token) {
    const response = await fetch('https://open.feishu.cn/open-apis/' + route, {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    assert.ok(response.ok && data.code === 0, 'Feishu release alert failed');
    return data;
  }
  const auth = await post('auth/v3/tenant_access_token/internal', { app_id: app, app_secret: secret });
  const videoAlarm = alert.key === 'video-original-missing';
  const reconcileAlarm = alert.key === 'video-reconcile-stalled';
  const message = videoAlarm
    ? 'SD2｜视频成功后仍缺原片\n生成已成功超过 30 分钟，本次发现 ' + alert.tasks.length
      + ' 笔待核对（当前共 ' + alert.missingCount + ' 笔）。\n任务号\n' + alert.tasks.join('\n')
    : reconcileAlarm ? 'SD2｜视频交付对账连续三个周期无进展\n当前缺原片 ' + alert.missingCount + ' 笔，请查看视频待处理。'
    : alert.key === 'delivery-timer-stopped' ? 'SD2｜后台定时任务已停止超过5分钟\n' + alert.timer
    : 'SD2｜发布需要处理\n' + (alert.key === 'release-failed' ? '发布未完成。' : '原本运行的定时器已停超过 15 分钟。')
      + '\n发布编号 ' + alert.runId + (alert.inactive.length ? '\n未运行 ' + alert.inactive.join('、') : '');
  const alertId = alert.key === 'delivery-timer-stopped' ? alert.key + ':' + alert.timer + ':' + Math.floor(Date.now() / 300000)
    : videoAlarm ? alert.key + ':' + alert.tasks.join(',') : reconcileAlarm ? alert.key + ':' + alert.since : alert.runId + ':' + alert.key;
  await post('im/v1/messages?receive_id_type=open_id', {
    receive_id: openId, msg_type: 'text', content: JSON.stringify({ text: message }),
    uuid: createHash('sha256').update(alertId).digest('hex').slice(0, 32),
  }, auth.tenant_access_token);
}

async function runWatchdog() {
  let failed = false;
  for (const name of fs.readdirSync(watchDir)) {
    if (!name.endsWith('.json') || !uuid.test(name.slice(0, -5))) continue;
    const registration = path.join(watchDir, name);
    try {
      const ref = readOptional(registration);
      if (!ref) continue;
      const runId = name.slice(0, -5), stage = PROJECT + '/release-staging/' + runId;
      assert.equal(ref.runId, runId);
      assert.equal(ref.planFile, stage + '/seamless-plan.json');
      const planBytes = rootBytes(ref.planFile);
      assert.equal(digest(planBytes), ref.planSha256);
      const plan = JSON.parse(planBytes);
      assert.equal(plan.runId, runId);
      const done = await checkSeamlessWatch({
        plan, state: readOptional(stage + '/seamless-state.json'), prior: readOptional(stage + '/seamless-watchdog.json'),
        timers: Object.fromEntries(TIMERS.filter(timer => plan.timers[timer] === 'active').map(timer => [timer, timerState(timer)])),
        now: Date.now(), monotonicNow: Number(process.hrtime.bigint() / 1_000_000n), send: sendFeishuAlert,
        write: alert => writeWatchRecord(stage + '/seamless-watchdog.json', alert),
      });
      if (done) fs.unlinkSync(registration);
    } catch {
      failed = true;
      console.error('SD2 release watchdog could not check or notify for ' + name.slice(0, -5));
    }
  }
  try {
    await checkDeliveryTimers({ timers: Object.fromEntries(['sd2-video-delivery', 'sd2-feedback-delivery', 'sd2-credit-delivery'].map(name => [name, timerState(name)])),
      prior: readOptional(watchDir + '/delivery-timers.json') || {}, now: Date.now(), monotonicNow: Number(process.hrtime.bigint() / 1_000_000n),
      write: value => writeWatchRecord(watchDir + '/delivery-timers.json', value), send: sendFeishuAlert });
  } catch { failed = true; console.error('SD2 delivery timer watchdog check failed'); }
  try {
    const query = sql => JSON.parse(nativeCall('/usr/bin/sqlite3', ['-readonly', '-json', PROJECT + '/var-lib/dev.db', sql]) || '[]');
    const marker = query("SELECT value_json FROM PlatformSetting WHERE key = 'video-delivery-reconcile:v1'")[0];
    await checkMissingVideoOriginals({ now: Date.now(), prior: readOptional(videoAlertFile),
      query, reconcile: marker ? JSON.parse(marker.value_json) : undefined,
      hasLocalOriginal: hasLocalVideoOriginal, write: value => writeWatchRecord(videoAlertFile, value), send: sendFeishuAlert });
  } catch {
    failed = true;
    console.error('SD2 release watchdog could not check or notify for missing video originals');
  }
  if (failed) process.exitCode = 1;
}

export function installSeamlessWatchdog(engineRoot) {
  assert.equal(process.platform, 'linux'); assert.equal(process.getuid(), 0);
  assert.match(engineRoot, /^\/data\/video-api-debugger\/release-engines\/1\.1\.2-[a-f0-9]{64}$/);
  rootBytes(engineRoot + '/seamless-watchdog.mjs');
  for (const file of envFiles) assert.ok(fs.statSync(file).isFile(), 'Existing Feishu environment is unavailable');
  nativeCall('/usr/bin/systemd-run', ['--wait', '--pipe', '--collect',
    ...envFiles.map(file => '--property=EnvironmentFile=' + file),
    '/usr/bin/node', engineRoot + '/seamless-watchdog.mjs', '--check-recipient']);
  if (!fs.existsSync(watchDir)) fs.mkdirSync(watchDir, { recursive: true, mode: 0o700 });
  assert.equal(fs.realpathSync(watchDir), watchDir);
  const stat = fs.statSync(watchDir);
  assert.ok(stat.uid === 0 && (stat.mode & 0o077) === 0);
  const service = '[Unit]\nDescription=SD2 release watchdog\nAfter=network-online.target\n\n[Service]\nType=oneshot\n'
    + envFiles.map(file => 'EnvironmentFile=' + file + '\n').join('')
    + 'ExecStart=/usr/bin/node ' + engineRoot + '/seamless-watchdog.mjs\n'
    + 'TimeoutStartSec=90\nNoNewPrivileges=true\nPrivateTmp=true\nUMask=0077\n';
  const timer = '[Unit]\nDescription=Check SD2 release and delivery timers\n\n[Timer]\n'
    + 'OnBootSec=30s\nOnUnitInactiveSec=30s\nAccuracySec=1s\n\n[Install]\nWantedBy=timers.target\n';
  for (const [extension, contents] of Object.entries({ service, timer })) {
    const file = '/etc/systemd/system/' + unit + '.' + extension;
    if (fs.existsSync(file)) {
      const current = rootBytes(file).toString();
      const stem = current.replace(/\/release-engines\/1\.1\.2-[a-f0-9]{64}\//g, '/release-engines/current/');
      assert.equal(stem, contents.replace(/\/release-engines\/1\.1\.2-[a-f0-9]{64}\//g, '/release-engines/current/'));
      if (current === contents) continue;
    }
    const temporary = file + '.' + randomUUID();
    writeExclusive(temporary, contents, 0o644);
    fs.renameSync(temporary, file);
  }
  nativeCall('/usr/bin/systemctl', ['daemon-reload']);
  nativeCall('/usr/bin/systemctl', ['enable', '--now', unit + '.timer']);
  assert.equal(nativeCall('/usr/bin/systemctl', ['is-active', unit + '.timer']), 'active');
  return { watchdog: unit + '.timer', active: true };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--check-recipient') {
    feishuRecipient();
    console.log('SD2 Feishu recipient binding verified');
  } else await runWatchdog();
}
