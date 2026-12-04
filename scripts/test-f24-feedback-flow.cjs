const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
function fixture() {
  const env = { NODE_ENV: 'test', FEISHU_FEEDBACK_ENABLED: 'true', FEISHU_FEEDBACK_RECIPIENT_USER_ID: 'admin',
    FEISHU_APP_ID: 'synthetic-app', FEISHU_APP_SECRET: 'synthetic-secret', FEISHU_ALLOWED_TENANT_KEY: 'synthetic-tenant' };
  env.FEISHU_FEEDBACK_IDENTITY_SHA256 = crypto.createHash('sha256').update(JSON.stringify(['admin', 'synthetic-admin', env.FEISHU_APP_ID, env.FEISHU_ALLOWED_TENANT_KEY])).digest('hex');
  const users = new Map(['admin', 'author', 'foreign'].map(id => [id, { id, status: 'active',
    role: id === 'admin' ? 'admin' : 'user', expires_at: null, feishu_open_id: `synthetic-${id}`, feishu_tenant_key: env.FEISHU_ALLOWED_TENANT_KEY }]));
  const feedback = new Map([['feedback-one', { id: 'feedback-one', user_id: 'author', content: 'Synthetic issue', pathname: '/generate',
    task_id: null, image_urls_json: null, created_at: new Date().toISOString(), status: 'reviewed', admin_note: 'internal-only-do-not-publish' }]]);
  const settings = new Map(), notifications = new Map(), transactionOptions = [], sends = [], cxSends = [];
  const cxThread = '88888888-1111-1111-1111-999999999999';
  let cxResponse = 'queued';
  let sendError = false;
  const select = (row, projection) => row == null ? null : projection ? Object.fromEntries(Object.keys(projection).map(key => [key, row[key]])) : clone(row);
  const insert = (map, key, data) => { if (map.has(key)) throw Object.assign(new Error('duplicate synthetic record'), { code: 'P2002' }); map.set(key, clone(data)); return clone(data); };
  const db = {
    user: { findUnique: async ({ where, select: fields }) => select(users.get(where.id), fields) },
    feedback: { findUnique: async ({ where, select: fields }) => {
      const row = feedback.get(where.id);
      return select(row && { ...row, created_at: new Date(row.created_at) }, fields);
    },
      findMany: async ({ where, take, select: fields }) => [...feedback.values()].filter(row => {
        const date = new Date(row.created_at);
        return date >= where.created_at.gte && date <= where.created_at.lte &&
          (!where.OR || date > where.OR[0].created_at.gt || (+date === +where.OR[1].created_at && row.id > where.OR[1].id.gt));
      }).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).slice(0, take)
        .map(row => select({ ...row, created_at: new Date(row.created_at) }, fields)),
      update: async ({ where, data }) => { const row = { ...feedback.get(where.id), ...data }; feedback.set(where.id, row); return row; } },
    platformSetting: { findUnique: async ({ where }) => clone(settings.get(where.key)) ?? null,
      findMany: async ({ where, take }) => [...settings.values()]
        .filter(row => row.key.startsWith(where.key.startsWith) && row.value_json.includes(where.value_json.contains)).slice(0, take).map(clone),
      create: async ({ data }) => insert(settings, data.key, data),
      updateMany: async ({ where, data }) => {
        const row = settings.get(where.key);
        if (!row || row.value_json !== where.value_json) return { count: 0 };
        settings.set(where.key, { ...row, ...data }); return { count: 1 };
      } },
    notification: { findUnique: async ({ where, select: fields }) => select(notifications.get(where.id), fields),
      findMany: async ({ where, take }) => [...notifications.values()].filter(row => row.type === where.type && row.status === where.status).slice(0, take).map(clone),
      updateMany: async ({ where, data }) => {
        const row = notifications.get(where.id);
        if (!row || row.status !== where.status || row.metadata_json !== where.metadata_json) return { count: 0 };
        Object.assign(row, data); return { count: 1 };
      },
      create: async ({ data }) => insert(notifications, data.id || crypto.randomUUID(), data) },
    asset: { findMany: async () => [] },
    $transaction: async (run, options) => { transactionOptions.push(options); return run(db); },
  };
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file);
    const module = { exports: {} }; modules.set(file, module.exports);
    const output = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const dependencies = {
      '@prisma/client': { PrismaClient: class { constructor() { return db; } } }, '@/lib/prisma': { prisma: db },
      '@/lib/sqlite-client': { sqliteClient: client => client },
      '@/lib/performance/request-trace': { traceHttpRequest: (_label, _headers, handler) => handler() },
      '@/lib/approvals': { decideApproval: () => { throw new Error('Feedback callback entered approval flow'); } },
      '@/lib/approvals/feishu-notifications': { resolveFeishuApproval: () => { throw new Error('Feedback callback entered approval flow'); } },
      '@/lib/customer-api/auth': { CustomerApiError: class extends Error {} },
      'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
      '@/lib/auth/api-helpers': { getAdminUser: async () => users.get('admin'), errorJson: (error, status) => Response.json({ error }, { status }) },
      '@/lib/navigation': { adminNavItems: [], userNavItems: [], isNavItemActive: () => false },
      '@/lib/release': { release: { version: '1.2.3' } },
      'node:fs/promises': { readFile: async name => name === '.deployed-commit' ? 'a'.repeat(40) : 'synthetic-build' },
      '@/lib/assets/site-url': { siteUploadPathFromUrl: value => typeof value === 'string' && value.startsWith('/uploads/') ? value : null },
    };
    vm.runInNewContext(`(function(require,module,exports){${output}\n})`, {
      Buffer, URL, Headers, Request, Response, console, process: { env }, setTimeout, clearTimeout, AbortSignal,
      fetch: async (url, init) => {
        if (url.startsWith('https://cx.synthetic.invalid/')) {
          const headers = new Headers(init.headers);
          assert.equal(headers.get('x-token'), env.FEEDBACK_CX_SEND_TOKEN);
          assert.equal(headers.has('authorization'), false);
        }
        if (url === 'https://cx.synthetic.invalid/api/turn_status') {
          return Response.json({ ok: true, threadId: cxThread, archived: false, cwd: cxResponse === 'wrong-project' ? '/wrong' : '/sd2' });
        }
        if (url === 'https://cx.synthetic.invalid/api/turn') {
          const body = JSON.parse(init.body); cxSends.push(body);
          const sent = [...settings.values()].find(row => row.key.startsWith('feedback-cx-work:v1:') && JSON.parse(row.value_json).runId === body.intent_id);
          assert.equal(JSON.parse(sent.value_json).state, 'sending');
          if (cxResponse === 'unknown') throw new Error('synthetic CX timeout');
          return Response.json({ ok: true, submitted: true, confirmed: true, delivery_state: 'queued',
            queueId: 'synthetic-queue-id', thread_id: cxThread, intent_id: body.intent_id });
        }
        if (url.includes('tenant_access_token')) return Response.json({ code: 0, tenant_access_token: 'synthetic-token' });
        const body = JSON.parse(init.body); sends.push(body);
        const row = notifications.get(body.uuid), metadata = JSON.parse(row.metadata_json);
        assert.equal(metadata.ambiguousSend, true); assert.ok(metadata.firstSendAt && metadata.leaseUntil);
        if (sendError) throw new Error('synthetic transport interruption');
        return Response.json({ code: 0, data: { message_id: 'synthetic-retest-message' } });
      },
    })(name => {
      if (name in dependencies) return dependencies[name];
      if (name.startsWith('node:') || name === 'sharp') return require(name);
      if (name === '@/lib/feishu/feedback-relay') return load('src/lib/feishu/feedback-relay.ts');
      if (name === '@/lib/feishu/notification-delivery') return load('src/lib/feishu/notification-delivery.ts');
      if (name === '@/lib/notifications' || name === '../notifications') return load('src/lib/notifications/index.ts');
      if (name === '../feishu/notification-delivery') return load('src/lib/feishu/notification-delivery.ts');
      if (name.startsWith('@/lib/feedback/')) return load(`src/lib/feedback/${name.slice('@/lib/feedback/'.length)}.ts`);
      if (name.startsWith('./')) return load(path.posix.join(path.posix.dirname(file), name.slice(2) + '.ts'));
      throw new Error(`Unexpected fixture dependency: ${name}`);
    }, module, module.exports);
    modules.set(file, module.exports);
    return module.exports;
  }
  const lifecycle = load('src/lib/feedback/lifecycle.ts');
  const notification = load('src/lib/feedback/notification.ts');
  const flow = load('src/lib/feedback/flow-state.ts');
  return { env, users, feedback, settings, notifications, db, load, lifecycle, notification, flow, transactionOptions, sends,
    failSend: () => { sendError = true; }, cxSends, cxThread, setCxResponse: value => { cxResponse = value; },
    enableCx: () => Object.assign(env, { FEEDBACK_CX_ENABLED: 'true', FEEDBACK_CX_ORIGIN: 'https://cx.synthetic.invalid',
      FEEDBACK_CX_THREAD_ID: cxThread, FEEDBACK_CX_PROJECT_PATH: '/sd2',
      FEEDBACK_CX_SEND_TOKEN: 't'.repeat(48), FEEDBACK_CX_RESULT_SECRET: 's'.repeat(48) }) };
}
test('actual admin PATCH has an explicit repair action, distinct from reviewed/archive', async () => {
  const f = fixture(), route = f.load('src/app/api/admin/feedback/[id]/route.ts');
  const response = await route.PATCH(new Request('https://synthetic.invalid/api/admin/feedback/feedback-one', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'mark_fixed', operationId: 'repair-op-one', revision: 0, summary: 'Synthetic public fix' }),
  }), { params: { id: 'feedback-one' } });
  const result = await response.json();
  assert.equal(response.status, 200); assert.equal(result.round?.round, 1);
  assert.equal(f.notifications.size, 1);
});
test('repair original operation replays the same round/event, normal view never exposes admin note', async () => {
  const f = fixture(), input = { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic public fix' };
  const first = await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', input);
  const replay = await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', input);
  assert.equal(first.round.round, 1); assert.equal(replay.replayed, true); assert.equal(f.notifications.size, 1);
  await assert.rejects(f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { ...input, summary: 'changed same operation' }));
  const view = await f.lifecycle.feedbackLifecycleView(f.db, 'author', 'feedback-one');
  assert.equal(view.round.review, null); assert.equal(view.round.delivery.status, 'pending');
  assert.ok(!JSON.stringify(view).includes('internal-only-do-not-publish'));
  assert.ok(!JSON.stringify(view).includes(envSecret(f)));
});
test('ordinary reviewed/archive save does not publish a repair or enqueue retest', async () => {
  const f = fixture(), route = f.load('src/app/api/admin/feedback/[id]/route.ts');
  const response = await route.PATCH(new Request('https://synthetic.invalid/api/admin/feedback/feedback-one', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'reviewed' }),
  }), { params: { id: 'feedback-one' } });
  assert.equal(response.status, 200); assert.equal(f.notifications.size, 0); assert.equal(f.settings.size, 0);
});
function envSecret(f) { return f.env.FEISHU_APP_SECRET; }
test('actual author form submits original asset URLs with IDs, not preview URLs; unknown retry preserves the body', async () => {
  const file = path.join(root, 'src/components/feedback/FeedbackLifecyclePanel.tsx');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let submit;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'submit') submit = node; ts.forEachChild(node, visit); }
  visit(source); assert.ok(submit);
  const module = { exports: {} }, bodies = [], pending = { operationId: 'original-unknown-operation', round: 1, result: 'needs_work', note: 'original note', imageUrls: ['/uploads/original.png'], uploadedAssetIds: ['original-asset'] };
  const context = { module, crypto: { randomUUID: () => 'synthetic-review-operation' }, admin: false, owner: 'author',
    usable: () => true, lock: { current: false }, view: { round: { number: 1 } }, hydrated: 'synthetic-scope', scope: 'synthetic-scope', pending: null,
    draft: { result: 'passed', note: ' Synthetic note ', assets: [{ id: 'own-asset', url: '/api/preview/own', originalUrl: '/uploads/original.png' }] },
    endpoint: '/api/feedback/feedback-one', remember: () => {}, setPending: () => {}, setBusy: () => {}, setError: () => {}, setDraft: () => {}, empty: {},
    AbortSignal, refresh: async () => {}, fetch: async (_url, init) => { bodies.push(JSON.parse(init.body)); throw new Error('synthetic unknown transport'); } };
  vm.createContext(context);
  vm.runInContext(ts.transpileModule('module.exports = ' + submit.getText(source), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  await module.exports();
  assert.deepEqual(bodies[0].imageUrls, ['/uploads/original.png']); assert.deepEqual(bodies[0].uploadedAssetIds, ['own-asset']);
  context.pending = pending; await module.exports(); assert.deepEqual(bodies[1], pending);
});
test('retest delivery saves send intent and receipt once, without changing repair or feedback outcome', async () => {
  const f = fixture();
  await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic fix' });
  const original = f.settings.get(f.flow.feedbackRoundKey('feedback-one', 1)).value_json;
  const delivery = f.load('src/lib/feedback/retest-delivery.ts');
  assert.equal((await delivery.processFeedbackRetestDeliveries()).sent, 1);
  assert.equal((await delivery.processFeedbackRetestDeliveries()).sent, 0);
  assert.equal(f.sends.length, 1);
  assert.equal(f.sends[0].receive_id, 'synthetic-author');
  assert.equal([...f.notifications.values()][0].status, 'sent');
  assert.equal(f.settings.get(f.flow.feedbackRoundKey('feedback-one', 1)).value_json, original);
  assert.equal(f.feedback.get('feedback-one').status, 'reviewed');
});
test('retest delivery rejects changed author binding or source, never falls back to another recipient', async () => {
  for (const change of ['binding', 'owner', 'inactive']) {
    const f = fixture();
    await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic fix' });
    if (change === 'binding') f.users.get('author').feishu_open_id = 'synthetic-new-binding';
    if (change === 'owner') f.feedback.get('feedback-one').user_id = 'foreign';
    if (change === 'inactive') f.users.get('author').status = 'disabled';
    const result = await f.load('src/lib/feedback/retest-delivery.ts').processFeedbackRetestDeliveries();
    assert.equal(result.failed, 1); assert.equal(f.sends.length, 0);
  }
});
test('an already reviewed or superseded round never starts a new retest send', async () => {
  for (const reason of ['reviewed', 'superseded']) {
    const f = fixture();
    await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic fix' });
    if (reason === 'reviewed') await f.lifecycle.reviewFeedbackFix(f.db, 'author', 'feedback-one', { operationId: 'review-op-one', round: 1, result: 'passed' });
    else await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-two', revision: 1, summary: 'Synthetic newer fix' });
    await f.load('src/lib/feedback/retest-delivery.ts').processFeedbackRetestDeliveries(1);
    const first = [...f.notifications.values()][0];
    assert.equal(first.status, 'failed'); assert.equal(f.sends.length, 0);
    assert.match(first.error_message, /already_reviewed|superseded/);
  }
});
test('retest unknown send keeps original UUID and safety window, and never resends after the window', async () => {
  const f = fixture();
  await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic fix' });
  const delivery = f.load('src/lib/feedback/retest-delivery.ts');
  f.failSend(); await delivery.processFeedbackRetestDeliveries();
  const row = [...f.notifications.values()][0], meta = JSON.parse(row.metadata_json), uuid = meta.uuid;
  assert.equal(row.status, 'pending'); assert.equal(meta.ambiguousSend, true); assert.ok(meta.firstSendAt);
  meta.firstSendAt = Date.now() - 51 * 60_000; meta.nextAttemptAt = 0; row.metadata_json = JSON.stringify(meta);
  assert.equal((await delivery.processFeedbackRetestDeliveries()).unknown, 1);
  assert.equal(f.sends.length, 1); assert.equal(JSON.parse(row.metadata_json).uuid, uuid);
  assert.equal(JSON.parse(row.metadata_json).state, 'unknown');
});
test('only original author may review, needs-work reopens without changing the old round or admin note', async () => {
  const f = fixture();
  await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic public fix' });
  const input = { operationId: 'review-op-one', round: 1, result: 'needs_work', note: 'Synthetic still wrong' };
  for (const user of ['foreign', 'admin']) await assert.rejects(f.lifecycle.reviewFeedbackFix(f.db, user, 'feedback-one', input), error => error.status === 404);
  for (const invalid of [{ result: ['passed'] }, { round: '1' }, { imageUrls: ['/uploads/foreign.png'], uploadedAssetIds: ['foreign'] }]) {
    await assert.rejects(f.lifecycle.reviewFeedbackFix(f.db, 'author', 'feedback-one', { ...input, ...invalid }));
  }
  const first = await f.lifecycle.reviewFeedbackFix(f.db, 'author', 'feedback-one', input);
  const replay = await f.lifecycle.reviewFeedbackFix(f.db, 'author', 'feedback-one', input);
  assert.equal(first.round.review.result, 'needs_work'); assert.equal(replay.replayed, true);
  assert.equal(f.feedback.get('feedback-one').status, 'new');
  assert.equal(f.feedback.get('feedback-one').admin_note, 'internal-only-do-not-publish');
  assert.equal(f.notifications.size, 1, 'review does not enqueue another outbound message');
});
test('unbound or anonymous author records honest unavailable state, no fabricated recipient', async () => {
  for (const anonymous of [true, false]) {
    const f = fixture();
    if (anonymous) f.feedback.get('feedback-one').user_id = null; else f.users.get('author').feishu_open_id = null;
    const saved = await f.lifecycle.markFeedbackFixed(f.db, 'admin', 'feedback-one', { operationId: 'repair-op-one', revision: 0, summary: 'Synthetic public fix' });
    assert.equal(saved.round.notificationId, null); assert.equal(f.notifications.size, 0);
    assert.ok(saved.round.notificationUnavailable);
  }
});
test('new feedback ack binds exact original recipient/nonce/message, duplicates do not rewrite receive state', async () => {
  const f = fixture();
  await f.notification.enqueueFeedbackNotification(f.db, { id: 'feedback-one', content: 'Synthetic issue', pathname: '/generate' }, { id: 'author', name: 'Synthetic' }, 0);
  const job = [...f.notifications.values()][0], meta = JSON.parse(job.metadata_json);
  assert.equal(job.type, 'feedback_ack_feishu_v1'); assert.equal(meta.ackVersion, 1);
  assert.ok(f.settings.has(f.flow.feedbackFlowKey('feedback-one')));
  const args = { feedbackId: 'feedback-one', nonce: meta.ackNonce, openId: 'synthetic-admin', messageId: 'synthetic-message' };
  await assert.rejects(f.lifecycle.acknowledgeFeedback(f.db, args), error => error.status === 409);
  job.status = 'sent'; meta.receiptId = 'synthetic-message'; meta.state = 'sent'; job.metadata_json = JSON.stringify(meta);
  for (const invalid of [{ nonce: '0'.repeat(48) }, { openId: 'synthetic-author' }, { messageId: 'other-message' }]) {
    await assert.rejects(f.lifecycle.acknowledgeFeedback(f.db, { ...args, ...invalid }));
  }
  const received = await f.lifecycle.acknowledgeFeedback(f.db, args);
  const before = f.settings.get(f.flow.feedbackFlowKey('feedback-one')).value_json;
  const replay = await f.lifecycle.acknowledgeFeedback(f.db, args);
  assert.equal(replay.receivedAt, received.receivedAt);
  assert.equal(f.settings.get(f.flow.feedbackFlowKey('feedback-one')).value_json, before);
});
test('actual callback checks independent purpose; card rendering cannot undo durable acknowledgment', async () => {
  const f = fixture();
  await f.notification.enqueueFeedbackNotification(f.db, { id: 'feedback-one', content: 'Synthetic issue', pathname: '/generate' }, { id: 'author', name: 'Synthetic' }, 0);
  const job = [...f.notifications.values()][0], meta = JSON.parse(job.metadata_json);
  job.status = 'sent'; meta.receiptId = 'synthetic-message'; meta.state = 'sent';
  meta.message = { msgType: 'interactive', content: JSON.stringify({ elements: [null] }) };
  job.metadata_json = JSON.stringify(meta);
  const route = f.load('src/app/api/feishu/feedback-actions/route.ts');
  const body = JSON.stringify({ header: { app_id: f.env.FEISHU_APP_ID, tenant_key: f.env.FEISHU_ALLOWED_TENANT_KEY, event_type: 'card.action.trigger' },
    event: { operator: { open_id: 'synthetic-admin', tenant_key: f.env.FEISHU_ALLOWED_TENANT_KEY },
      action: { value: { source: 'sd2_feedback_ack_v1', feedbackId: 'feedback-one', nonce: meta.ackNonce, action: 'ack' } } },
    context: { open_message_id: 'synthetic-message' } });
  const request = purpose => {
    const time = String(Date.now());
    return new Request('https://synthetic.invalid/api/feishu/feedback-actions', { method: 'POST', body,
      headers: { 'x-sd2-feedback-time': time, 'x-sd2-feedback-signature': crypto.createHmac('sha256', f.env.FEISHU_APP_SECRET).update(`${purpose}\n${time}\n${body}`).digest('hex') } });
  };
  assert.equal((await route.POST(request('sd2-credit-relay-v1'))).status, 401);
  const response = await route.POST(request('sd2-feedback-relay-v1')), data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.toast.type, 'success'); assert.equal(data.card, undefined);
  assert.ok(JSON.parse(f.settings.get(f.flow.feedbackFlowKey('feedback-one')).value_json).acknowledgment.receivedAt);
  assert.equal(f.transactionOptions.at(-1).maxWait, 750); assert.equal(f.transactionOptions.at(-1).timeout, 1250);
});

async function setupCxCard(f, enabled = true) {
  if (enabled) f.enableCx();
  await f.notification.enqueueFeedbackNotification(f.db, f.feedback.get('feedback-one'), { id: 'author', name: 'Synthetic' }, 0);
  const job = [...f.notifications.values()][0], meta = JSON.parse(job.metadata_json);
  job.status = 'sent'; meta.receiptId = 'synthetic-message'; meta.state = 'sent'; job.metadata_json = JSON.stringify(meta);
  const route = f.load('src/app/api/feishu/feedback-actions/route.ts');
  return async (action, messageId = 'synthetic-message') => {
    const body = JSON.stringify({
      header: { app_id: f.env.FEISHU_APP_ID, tenant_key: f.env.FEISHU_ALLOWED_TENANT_KEY, event_type: 'card.action.trigger' },
      event: { operator: { open_id: 'synthetic-admin' }, action: { value: {
        source: 'sd2_feedback_ack_v1', feedbackId: 'feedback-one', nonce: meta.ackNonce, action,
      } } },
      context: { open_message_id: messageId },
    });
    const time = String(Date.now());
    const signature = crypto.createHmac('sha256', f.env.FEISHU_APP_SECRET).update('sd2-feedback-relay-v1\n' + time + '\n' + body).digest('hex');
    const response = await route.POST(new Request('https://synthetic.invalid/api/feishu/feedback-actions', {
      method: 'POST', body, headers: { 'x-sd2-feedback-time': time, 'x-sd2-feedback-signature': signature },
    }));
    return response.json();
  };
}

function cxCardActionNames(data) {
  return data.card.data.elements.flatMap(element => element.actions || []).map(action => action.text.content);
}

test('existing card works with CX disabled and cannot be forged into a repair button after enabling', async () => {
  const f = fixture(), click = await setupCxCard(f, false);
  f.enableCx();
  assert.equal((await click('repair')).toast.type, 'error');
  assert.ok(cxCardActionNames(await click('ack')).includes('查看意见'));
  assert.equal([...f.settings.keys()].filter(key => key.startsWith('feedback-cx-work:')).length, 0);
});

test('card acknowledgment preserves repair actions and a repair click reserves one work item and original author notices', async () => {
  const f = fixture(), click = await setupCxCard(f);
  const acked = cxCardActionNames(await click('ack'));
  assert.ok(acked.includes('直接修改')); assert.ok(acked.includes('一键全部解决')); assert.ok(!acked.includes('已收到'));
  assert.equal((await click('repair', 'forged-card')).toast.type, 'error');
  assert.ok(cxCardActionNames(await click('repair')).includes('查看工单'));
  assert.ok(cxCardActionNames(await click('ack')).includes('查看工单'));
  await click('repair');
  const store = f.load('src/lib/feedback/cx-work.ts');
  assert.equal((await store.readCxWork(f.db, 'feedback-one')).value.state, 'pending');
  const author = [...f.notifications.values()].filter(item => item.type === store.CX_STARTED_NOTICE);
  assert.equal(author.length, 2);
  assert.ok(author.every(item => item.target_user_id === 'author'));
  assert.equal(f.cxSends.length, 0);
});

test('same-card batch reuses cutoff and excludes out-of-window, archived and already claimed feedback', async () => {
  const f = fixture(), click = await setupCxCard(f);
  const seed = f.feedback.get('feedback-one');
  f.feedback.set('earlier', { ...seed, id: 'earlier', created_at: new Date(Date.now() - 25 * 3600000).toISOString() });
  f.feedback.set('archived', { ...seed, id: 'archived', status: 'archived' });
  f.feedback.set('eligible', { ...seed, id: 'eligible' });
  await click('repair');
  assert.ok(cxCardActionNames(await click('repair_batch')).includes('查看批次'));
  const store = f.load('src/lib/feedback/cx-work.ts');
  const before = [...f.settings.values()].find(row => row.key.startsWith(store.CX_BATCH_PREFIX));
  await click('repair_batch');
  assert.equal(f.settings.get(before.key).value_json, before.value_json);
  await store.advanceCxBatch(f.db, before.key, f.cxThread);
  const batch = JSON.parse(f.settings.get(before.key).value_json);
  assert.deepEqual(batch.accepted, ['eligible']); assert.equal(batch.skipped, 2); assert.equal(batch.done, true);
});

test('dispatcher requires the fixed project, preserves the original text and does not resubmit an unknown send', async () => {
  const f = fixture(), click = await setupCxCard(f);
  const store = f.load('src/lib/feedback/cx-work.ts');
  const worker = f.load('src/lib/feedback/cx-dispatch.ts');
  await click('repair');
  delete f.env.FEEDBACK_CX_RESULT_SECRET;
  f.setCxResponse('wrong-project');
  await worker.processFeedbackCxWork();
  assert.equal(f.cxSends.length, 0);
  assert.equal((await store.readCxWork(f.db, 'feedback-one')).value.state, 'pending');
  assert.equal(f.sends.length, 1, 'bound author was notified before dispatch');
  f.setCxResponse('unknown');
  await worker.processFeedbackCxWork();
  await worker.processFeedbackCxWork();
  assert.equal(f.cxSends.length, 1);
  const [sent] = f.cxSends;
  assert.equal(sent.tid, f.cxThread); assert.match(sent.text, /Synthetic issue/);
  assert.doesNotMatch(sent.text, /internal-only-do-not-publish|synthetic-admin/);
  assert.equal((await store.readCxWork(f.db, 'feedback-one')).value.state, 'unknown');
});

test('fixed result verifies target and live build, reuses one repair round and notifies the unbound author in site', async () => {
  const f = fixture(), click = await setupCxCard(f);
  f.users.get('author').feishu_open_id = null;
  await click('repair');
  const worker = f.load('src/lib/feedback/cx-dispatch.ts');
  await worker.processFeedbackCxWork();
  const store = f.load('src/lib/feedback/cx-work.ts');
  const work = (await store.readCxWork(f.db, 'feedback-one')).value;
  assert.equal(work.state, 'queued');
  delete f.env.FEEDBACK_CX_SEND_TOKEN;
  const config = f.load('src/lib/feedback/cx-config.ts');
  const route = f.load('src/app/api/feedback/cx-result/route.ts');
  const base = { feedbackId: work.id, runId: work.runId, thread: f.cxThread };
  const send = (fields, valid = true) => {
    const time = String(Date.now()), body = JSON.stringify({ ...base, ...fields });
    return route.POST(new Request('https://synthetic.invalid/api/feedback/cx-result', { method: 'POST', body,
      headers: { 'x-sd2-feedback-cx-time': time, 'x-sd2-feedback-cx-signature': valid
        ? config.signFeedbackCxResult(f.env.FEEDBACK_CX_RESULT_SECRET, time, body) : 'a'.repeat(64) },
    }));
  };
  assert.equal((await send({ state: 'working' }, false)).status, 401);
  assert.equal((await send({ state: 'working', thread: 'another-chat' })).status, 403);
  assert.equal((await send({ state: 'working', runId: 'old-run' })).status, 409);
  assert.equal((await send({ state: 'working' })).status, 200);
  const result = { state: 'published', summary: 'Corrected the asset view', source: 'a'.repeat(40), build: 'synthetic-build' };
  assert.equal((await send({ ...result, build: 'not-live' })).status, 409);
  assert.equal((await send(result)).status, 200);
  assert.equal((await (await send(result)).json()).replayed, true);
  const notices = [...f.notifications.values()].filter(item => item.type === store.CX_RETEST_NOTICE);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].channel, 'in_app');
  assert.equal(notices[0].target_user_id, 'author');
  assert.deepEqual(JSON.parse(notices[0].metadata_json), { feedbackId: work.id, round: 1 });
  await assert.rejects(f.lifecycle.feedbackLifecycleView(f.db, 'foreign', work.id));
});
