import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

// Fault simulation only: this script never imports the real Tripo/browser client.
if (process.env.MODEL3D_DRY_RUN_ONLY !== '1') throw new Error('Local fault simulation requires dry-run-only mode');
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'model3d-local-relay-'));
const cases = ['query_error', 'download_error', 'wait_error', 'interrupted', 'refused', 'input_fetch',
  'quote_only', 'replay_query_error', 'complete_lost', 'preparing', 'transient', 'missing', 'dry_success'];
const jobs = new Map(), reports = new Map(), beats = new Map(), enqueues = new Map();
const receipt = name => ({ source: 'tripo_balance_delta', taskId: `provider-${name}`, balanceBefore: 1000, balanceAfter: 960, credits: 40 });
const accepted = name => ({ submitted: true, taskId: `provider-${name}`, cost: 60, costEvidence: receipt(name) });
jobs.set('replay_query_error', { id: 'job-replay', sd2TaskId: 'replay_query_error', status: 'done', result: accepted('replay_query_error') });
const file = path.join(home, 'synthetic.glb'); await fs.writeFile(file, Buffer.alloc(24));
let index = 0, finish, queryCount = 0;
const done = new Promise(resolve => { finish = resolve; });
const server = http.createServer(async (req, res) => {
  if (req.url === '/denied-input') { res.writeHead(403).end(); return; }
  assert.equal(req.headers.authorization, 'Bearer local-fixture-only');
  const buffers = []; for await (const chunk of req) buffers.push(chunk);
  const bytes = Buffer.concat(buffers), name = req.url.split('/').at(-1);
  let body;
  if (name === 'complete') {
    const request = new Request('http://localhost/complete', { method: 'POST', headers: req.headers, body: bytes });
    body = JSON.parse((await request.formData()).get('meta'));
  } else body = JSON.parse(bytes.toString());
  let result = { ok: true };
  if (name === 'claim' && req.method === 'PATCH') {
    assert.equal(body.ready, true);
    result.sessionChecks = 1;
  } else if (name === 'claim') {
    const id = cases[index++];
    result = { task: id ? { id, leaseToken: `lease-${id}`, tool: 'tripo_text_to_3d', maxTripoCredits: 100,
      resumeOnly: id === 'missing', dryRun: id === 'dry_success', args: { fixtureCase: id, ...(id === 'input_fetch' && { image_url: `${base}/denied-input` }) } } : null };
  } else if (name === 'heartbeat') beats.set(body.taskId, body);
  else if (name === 'complete' && body.taskId === 'complete_lost') {
    res.writeHead(503, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'synthetic reply loss' })); return;
  } else if (name === 'fail' || name === 'complete') reports.set(body.taskId, { endpoint: name, body });
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
  if (reports.size === cases.length) finish();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
await fs.writeFile(path.join(home, 'sd2.json'), JSON.stringify({ baseUrl: base, runnerId: 'local-fault-fixture', pollSec: .02 }), { mode: 0o600 });
process.env.TRIPO_RUNNER_HOME = home; process.env.TRIPO_SD2_TOKEN = 'local-fixture-only';
const { startSd2Source } = await import(process.env.MODEL3D_FIXTURE_SOURCE || '../ops/model3d-runner/sd2-source.mjs');
await startSd2Source({
  delay: async () => {},
  findJob: predicate => [...jobs.values()].find(predicate),
  async enqueue(tool, args, agent, meta) {
    const name = args.fixtureCase; enqueues.set(name, (enqueues.get(name) || 0) + 1);
    const job = { id: `job-${name}`, sd2TaskId: meta.sd2TaskId, status: 'done', result: accepted(name) };
    if (name === 'preparing') { job.status = 'interrupted'; job.submitPhase = 'preparing'; delete job.result; }
    if (name === 'interrupted') { job.status = 'interrupted'; delete job.result; }
    if (name === 'refused') job.result = { submitted: false, refused: 'synthetic pre-submit refusal', cost: 60 };
    if (name === 'quote_only') delete job.result.costEvidence;
    if (name === 'dry_success') { assert.equal(args.dry_run, true); job.result = { dryRun: true, submitted: false, cost: 60, button: '60', settings: {} }; }
    jobs.set(name, job); return job;
  },
  async waitJob(id) {
    const job = [...jobs.values()].find(j => j.id === id);
    if (job.sd2TaskId === 'wait_error') throw new Error('synthetic wait lost after durable acceptance');
    return job;
  },
  tripo: {
    async checkReadiness() { return { verified: true, space: 'team', credits: 1000 }; },
    async getTask(id) {
      if (id === 'provider-transient' && ++queryCount === 1) throw new Error('temporary disconnect');
      if (['provider-query_error', 'provider-replay_query_error'].includes(id)) throw new Error('synthetic accepted query failure'); return { status: 'done' }; },
    async download(id) { if (id === 'provider-download_error') throw new Error('synthetic accepted download failure'); return { path: file }; }
  }
});
const timeout = setTimeout(() => { console.error('Local relay fixture timed out'); process.exit(1); }, 15000);
await done; clearTimeout(timeout);
for (const name of ['query_error', 'download_error', 'replay_query_error', 'complete_lost', 'quote_only']) {
  const { endpoint, body } = reports.get(name);
  assert.equal(endpoint, 'fail'); assert.equal(body.submitted, true); assert.equal(body.tripoTaskId, `provider-${name}`);
}
assert.equal(reports.get('interrupted').body.submitted, true);
assert.equal(reports.get('preparing').body.submitted, false);
assert.equal(reports.get('missing').body.submitted, true);
assert.equal(enqueues.has('missing'), false);
assert.equal(queryCount, 2);
for (const name of ['transient', 'wait_error']) {
  assert.equal(reports.get(name).endpoint, 'complete');
  assert.equal(enqueues.get(name), 1);
}
for (const name of ['refused', 'input_fetch']) assert.equal(reports.get(name).body.submitted, false);
assert.equal(enqueues.get('replay_query_error'), undefined);
assert.equal(enqueues.get('input_fetch'), undefined);
assert.equal(beats.get('query_error').tripoTaskId, 'provider-query_error');
assert.equal(beats.get('query_error').stage, 'generating');
assert.equal(reports.get('dry_success').endpoint, 'complete');
assert.equal(reports.get('dry_success').body.tripoCredits, 0);
assert.equal(reports.get('dry_success').body.dryRun, true);
console.log(JSON.stringify({ accepted_query_download_wait_complete_faults: 'PASS', durable_replay_no_resubmit: 'PASS',
  interrupted_unknown_holds: 'PASS', proven_unsubmitted_refund_signal: 'PASS', quote_not_used_as_cost: 'PASS', dry_zero_cost: 'PASS', providerCalls: 0 }));
server.close(); server.closeAllConnections(); await fs.rm(home, { recursive: true }); process.exit(0);
