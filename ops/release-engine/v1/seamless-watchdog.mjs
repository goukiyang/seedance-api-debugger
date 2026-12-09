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

function readOptional(file) {
  try { return JSON.parse(rootBytes(file)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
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
  const message = 'SD2｜发布需要处理\n' + (alert.key === 'release-failed' ? '发布未完成。' : '原本运行的定时器已停超过 15 分钟。')
    + '\n发布编号 ' + alert.runId + (alert.inactive.length ? '\n未运行 ' + alert.inactive.join('、') : '');
  await post('im/v1/messages?receive_id_type=open_id', {
    receive_id: openId, msg_type: 'text', content: JSON.stringify({ text: message }),
    uuid: createHash('sha256').update(alert.runId + ':' + alert.key).digest('hex').slice(0, 32),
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
        write(alert) {
          const file = stage + '/seamless-watchdog.json', temporary = file + '.' + randomUUID();
          writeExclusive(temporary, JSON.stringify(alert) + '\n');
          fs.renameSync(temporary, file);
        },
      });
      if (done) fs.unlinkSync(registration);
    } catch {
      failed = true;
      console.error('SD2 release watchdog could not check or notify for ' + name.slice(0, -5));
    }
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
