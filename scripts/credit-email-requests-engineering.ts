import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'sd2-email-credit-engineering-'));
  const db = join(dir, 'test.db');
  Object.assign(process.env, { DATABASE_URL: `file:${db}`, CREDIT_REQUESTS_ENABLED: 'true',
    CREDIT_REQUEST_APPROVER_ID: 'test-admin', FEISHU_APP_ID: 'test-app', FEISHU_APP_SECRET: 'test-only',
    FEISHU_ALLOWED_TENANT_KEY: 'test-tenant', CREDIT_CALLBACK_MODE: 'relay-v1' });
  const sql = execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'diff', '--from-empty',
    '--to-schema-datamodel', 'prisma/schema.prisma', '--script'], { encoding: 'utf8', env: process.env });
  execFileSync('sqlite3', [db], { input: sql });
  const { prisma } = await import('../src/lib/prisma');
  const { submitCreditRequest, handleCreditDecision, listCreditRequests } = await import('../src/lib/credits/requests');
  const { processCreditDeliveries } = await import('../src/lib/credits/request-delivery');
  const { submitMultiview1080pRequest } = await import('../src/lib/video/multiview-1080p-approval');
  const originalFetch = globalThis.fetch;
  const recipients: string[] = [];
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).startsWith('https://open.feishu.cn/open-apis/'));
    if (String(url).includes('/im/')) {
      const payload = JSON.parse(String(init?.body));
      assert.ok(payload.receive_id && payload.uuid); recipients.push(payload.receive_id);
    }
    return new Response(JSON.stringify({ code: 0, tenant_access_token: 'test-token', data: { message_id: 'test-message' } }));
  };
  try {
    const add = (id: string, balance = 0, options: { status?: string; expires_at?: Date; account_type?: string;
      feishu_open_id?: string; feishu_tenant_key?: string } = {}) => prisma.user.create({ data: {
      id, username: id, name: id, email: `${id}@example.invalid`, password_hash: 'not-a-login',
      account_type: 'external', role: id === 'test-admin' ? 'admin' : 'user', ...options,
      credit_account: { create: { balance } },
    } });
    await add('test-admin', 0, { account_type: 'internal', feishu_open_id: 'open-admin', feishu_tenant_key: 'test-tenant' });
    for (const id of ['email', 'rejected', 'withdrawn', 'changed', 'stranger']) await add(id);
    await add('rich', 500); await add('disabled', 0, { status: 'disabled' });
    await add('expired', 0, { expires_at: new Date(0) });
    await add('wrong-tenant', 0, { account_type: 'internal', feishu_open_id: 'open-other', feishu_tenant_key: 'other' });
    await add('feishu', 0, { account_type: 'internal', feishu_open_id: 'open-user', feishu_tenant_key: 'test-tenant' });
    for (const id of ['disabled', 'expired', 'wrong-tenant']) await assert.rejects(submitCreditRequest(id, 'test'), /不可用|公司飞书/);
    await assert.rejects(submitCreditRequest('rich', 'test'), /少于/);
    await assert.rejects(submitCreditRequest('email', ' '), /用途/);
    const request = await submitCreditRequest('email', 'email user purpose');
    assert.equal(request.applicant_open_id, ''); assert.equal(request.tenant_key, 'test-tenant');
    assert.equal((await submitCreditRequest('email', 'duplicate')).id, request.id);
    assert.equal(await prisma.creditRequest.count({ where: { user_id: 'email' } }), 1);
    assert.equal((await processCreditDeliveries()).processed, 1);
    assert.deepEqual(recipients, ['open-admin'], 'Email request approval goes to the real configured approver');
    await assert.rejects(handleCreditDecision({ requestId: request.id, actorId: 'stranger', action: 'prepare', amount: 2000 }), /无权/);
    await assert.rejects(handleCreditDecision({ requestId: request.id, openId: 'open-admin', nonce: 'wrong', action: 'prepare', amount: 2000 }), /无权/);
    const { POST } = await import('../src/app/api/feishu/credit-actions/route');
    const { creditApprovalCard } = await import('../src/lib/credits/request-cards');
    const card = creditApprovalCard({ ...request, name: 'email', available: 0 });
    const [, quick] = card.elements;
    assert.deepEqual(card.elements.map(e => e.tag), ['div', 'action', 'action', 'action']);
    assert(!JSON.stringify(card).includes('"url"'));
    assert('actions' in quick && quick.actions);
    const buttons = quick.actions.filter(button => 'value' in button);
    assert.deepEqual(buttons.map(button => 'amount' in button.value && button.value.amount), [2000, 3000, 10000]);
    // Cards delivered before the mobile fix can still submit the old form.
    const custom = { ...buttons[0].value, custom: true };
    const click = async (value: unknown, points?: string) => {
      const body = JSON.stringify({ header: { app_id: 'test-app', tenant_key: 'test-tenant', event_type: 'card.action.trigger' },
        event: { operator: { open_id: 'open-admin' }, action: { value, form_value: { points } } } });
      const time = String(Date.now());
      const signature = createHmac('sha256', 'test-only').update(`sd2-credit-relay-v1\n${time}\n${body}`).digest('hex');
      return (await POST(new NextRequest('https://example.invalid/api/feishu/credit-actions', {
        method: 'POST', body, headers: { 'x-sd2-credit-time': time, 'x-sd2-credit-signature': signature },
      }))).json();
    };
    const tap = async (current: typeof card | Record<string, unknown>, label: string) => {
      const rows = JSON.parse(JSON.stringify(current)).elements as { actions?: {text: {content: string}; value: unknown}[] }[];
      const button = rows.flatMap(row => row.actions ?? []).find(b => b.text.content === label);
      assert(button, label);
      const result = await click(button.value);
      assert(result.card?.data, JSON.stringify(result.toast));
      assert(!JSON.stringify(result.card.data).includes('"url"'));
      return result.card.data;
    };
    const enter = async (original: typeof card, digits: string) => {
      let screen = await tap(original, '自定义积分');
      for (const digit of digits) screen = await tap(screen, digit);
      return screen;
    };
    const pad = await enter(card, '3219');
    const corrected = await tap(await tap(pad, '退格'), '0');
    const cleared = await tap(corrected, '清空');
    assert.deepEqual(await tap(cleared, '返回'), card);
    const full = await enter(card, '10000');
    assert.equal((await click(full.elements[1].actions[0].value)).toast.type, 'error');
    assert.equal((await prisma.creditRequest.findUniqueOrThrow({ where: {id:request.id} })).proposed_amount, null);
    const checked = await tap(corrected, '核对 3210 点');
    assert.deepEqual(await tap(checked, '重新选择'), card);
    await assert.rejects(handleCreditDecision({ requestId: request.id, actorId: 'test-admin', action: 'prepare', amount: 10001 }), /有效/);
    const site = await handleCreditDecision({ requestId: request.id, actorId: 'test-admin', action: 'prepare', amount: 3211 });
    assert.equal(site.amount, 3211);
    assert.equal((await click({ ...buttons[0].value, amount: 5000 })).toast.type, 'success');
    const previous = await click(buttons[1].value);
    assert.equal(previous.card.data.elements[1].actions[0].text.content, '确认发放 3000');
    for (const invalid of ['', '0', '-1', '2.5', '1e3', '10001']) assert.equal((await click(custom, invalid)).toast.type, 'error');
    assert.equal((await click(custom, ' 3210 ')).toast.type, 'success');
    const prepared = await tap(await enter(card, '3210'), '核对 3210 点');
    const confirm = prepared.elements[1].actions[0];
    assert.equal(confirm.text.content, '确认发放 3210');
    assert.equal((await click(previous.card.data.elements[1].actions[0].value)).toast.type, 'error');
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: 'email' } })).balance, 0);
    await click(confirm.value);
    await click(confirm.value);
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: 'email' } })).balance, 3210);
    assert.equal(await prisma.creditLedger.count({ where: { idempotency_key: `credit_request:${request.id}` } }), 1);
    assert.equal(await prisma.notification.count({ where: { target_user_id: 'email', type: 'credit_request_result' } }), 1);
    assert.equal(await prisma.creditRequestDelivery.count({ where: { request_id: request.id, kind: 'result' } }), 0);
    assert.equal((await listCreditRequests('email')).requests[0].status, 'approved');
    assert.equal((await listCreditRequests('stranger')).requests.length, 0);
    const rejected = await submitCreditRequest('rejected', 'rejection');
    await handleCreditDecision({ requestId: rejected.id, actorId: 'test-admin', action: 'reject', reason: 'test reason' });
    assert.equal((await listCreditRequests('rejected')).requests[0].decision_reason, 'test reason');
    const withdrawn = await submitCreditRequest('withdrawn', 'withdrawal');
    await handleCreditDecision({ requestId: withdrawn.id, actorId: 'withdrawn', action: 'withdraw' });
    assert.equal((await listCreditRequests('withdrawn')).pendingRequest, null);
    const changed = await submitCreditRequest('changed', 'approver identity protection');
    await prisma.user.update({ where: { id: 'test-admin' }, data: { feishu_open_id: 'changed-admin' } });
    await assert.rejects(handleCreditDecision({ requestId: changed.id, actorId: 'test-admin', action: 'prepare', amount: 2000 }), /身份发生变更/);
    await prisma.user.update({ where: { id: 'test-admin' }, data: { feishu_open_id: 'open-admin' } });
    await assert.rejects(submitMultiview1080pRequest('email', 'no implicit 1080p access'), /公司飞书/);
    const feishu = await submitCreditRequest('feishu', 'original Feishu path');
    const grant = await handleCreditDecision({ requestId: feishu.id, actorId: 'test-admin', action: 'prepare', amount: 2000 });
    await handleCreditDecision({ requestId: feishu.id, actorId: 'test-admin', action: 'confirm', confirmationNonce: grant.confirmationNonce });
    assert.equal(await prisma.creditRequestDelivery.count({ where: { request_id: feishu.id, kind: 'result' } }), 1);
    assert.ok(readFileSync('src/components/ComposerTopbar.tsx', 'utf8').includes('{user && <CreditRequestDialog />}'));
    assert.ok(!readFileSync('src/components/CreditRequestDialog.tsx', 'utf8').includes('user.feishu'));
    const proposal = { operationId: randomUUID(), projectName: '临时测试', requested: 100000 };
    for (const requested of [0, 100001, 1.1, null, '1']) {
      await assert.rejects(submitCreditRequest('rich', '用途', { ...proposal, requested }));
    }
    await assert.rejects(submitCreditRequest('test-admin', '用途', proposal), /独立审批人/);
    await assert.rejects(submitCreditRequest('rich', '用途', { operationId: randomUUID(), projectId: 'inaccessible', requested: 1 }), /无权/);
    const special = await submitCreditRequest('rich', '用途', proposal);
    await assert.rejects(submitCreditRequest('rich', '修改', proposal), /不一致/);
    await assert.rejects(submitCreditRequest('rich', '用途', { ...proposal, operationId: randomUUID() }), /待|已/);
    assert.equal((await listCreditRequests('stranger', undefined, special.id)).selected, null);
    const delivery = await prisma.creditRequestDelivery.findFirstOrThrow({ where: { request_id: special.id } });
    const { notificationHref, notificationActionLabel } = await import('../src/lib/notifications/display');
    const notice = await prisma.notification.findFirstOrThrow({ where: { target_user_id: 'test-admin', actor_user_id: 'rich', type: 'credit_request' } });
    assert.equal(notificationHref(notice), '/points?creditRequest=' + encodeURIComponent(special.id));
    assert.equal(notificationActionLabel(notice), '查看申请');
    assert.equal(notificationHref({ ...notice, metadata_json: JSON.stringify({ href: '/multiview' }) }), '/multiview');
    assert.equal(notificationHref({ ...notice, metadata_json: JSON.stringify({ href: 'https://example.invalid' }) }), '/points');
    const inbox = () => listCreditRequests('test-admin', undefined, undefined, 'pending');
    assert.ok((await inbox()).requests.some(row => row.id === special.id));
    assert.ok((await inbox()).requests.every(row => row.status === 'pending' && row.approver_id === 'test-admin'));
    const specialCard = JSON.parse(JSON.parse(delivery.payload_json).content);
    assert.equal(specialCard.header.template, 'orange');
    assert(!JSON.stringify(specialCard).includes('"url"'));
    assert.deepEqual(specialCard.elements.map((e: { tag: string }) => e.tag), ['div', 'action', 'action', 'action']);
    const customValue = { ...specialCard.elements[1].actions[0].value, custom: true };
    assert.equal((await click(customValue, '100001')).toast.type, 'error');
    const first = await tap(await enter(specialCard, '12000'), '核对 12000 点');
    const actions = first.elements[2].actions;
    const revision = (await listCreditRequests('test-admin', undefined, special.id)).selected!.revision;
    const base = { requestId: special.id, actorId: 'test-admin' };
    const next = await handleCreditDecision({ ...base, action: 'prepare', amount: 11000, nonce: revision });
    for (const action of actions.slice(0, 2)) assert.equal((await click(action.value)).toast.type, 'error');
    const decision = { ...base, action: 'confirm' as const, nonce: next.revision, confirmationNonce: next.confirmationNonce };
    await handleCreditDecision(decision);
    await handleCreditDecision(decision);
    assert.equal((await submitCreditRequest('rich', '用途', proposal)).status, 'approved');
    assert.ok(!(await inbox()).requests.some(row => row.id === special.id));
    const resultNotice = await prisma.notification.findFirstOrThrow({ where: { target_user_id: 'rich', type: 'credit_request_result' } });
    assert.equal(notificationHref(resultNotice), notificationHref(notice));
    assert.equal((await prisma.creditAccount.findUniqueOrThrow({ where: { user_id: 'rich' } })).balance, 11500);
    assert.equal(await prisma.creditLedger.count({ where: { idempotency_key: 'credit_request:' + special.id } }), 1);
    await add('low', 499);
    await submitCreditRequest('low', '普通');
    for (const projectName of ['A', 'B']) await submitCreditRequest('low', '特殊', { operationId: randomUUID(), requested: 1, projectName });
    assert.equal((await listCreditRequests('low')).requests.length, 3);
    console.log(JSON.stringify({ completed: true, synthetic: true, currentSchema: true, isolatedDatabase: true,
      checks: ['inline keypad, no links, backspace, clear, return, limits, confirm', 'project limits, isolation, replay, stale decisions, single grant', 'email submit/pending', 'admin approval delivery', 'signed identity/nonce', 'one grant/ledger', 'site result without empty Feishu delivery',
        'history/privacy', 'reject/withdraw', 'threshold/status/expiry', 'approver change', 'foreign tenant blocked', '1080p unchanged', 'Feishu result unchanged', 'topbar existing entry'],
      productionWrites: 0, providerCalls: 0, browserRuns: 0 }));
  } finally { globalThis.fetch = originalFetch; await prisma.$disconnect(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
