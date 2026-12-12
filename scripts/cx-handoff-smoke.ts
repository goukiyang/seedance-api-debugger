import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';

/** 仅使用临时 SQLite 和虚构用户，调用真实路由、会话和原子消费实现。 */
async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'sd2-cx-handoff-'));
  process.env.DATABASE_URL = `file:${path.join(temporary, 'test.sqlite')}`;
  process.env.CX_HANDOFF_SECRET = crypto.randomBytes(32).toString('hex');
  // 独立 Node 脚本补齐 Next 服务端启动时设置的异步请求上下文。
  Object.assign(globalThis, { AsyncLocalStorage });
  // 沿现有离线会话检查做法，跳过仅用于防客户端打包的 server-only 哨兵。
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  const loader = require('node:module') as { _load: (name: string, parent: unknown, isMain: boolean) => unknown };
  const originalLoad = loader._load;
  loader._load = (name, parent, isMain) => name === 'server-only' ? {} : originalLoad.call(loader, name, parent, isMain);
  const { NextRequest } = await import('next/server');
  const { RequestCookies } = await import('next/dist/server/web/spec-extension/cookies');
  const { requestAsyncStorage } = await import('next/dist/client/components/request-async-storage.external');
  const { prisma } = await import('../src/lib/prisma');
  const { createSession } = await import('../src/lib/auth/session');
  const { GET } = await import('../src/app/api/auth/cx-handoff/route');
  const { POST } = await import('../src/app/api/auth/cx-handoff/redeem/route');
  const { createCxHandoff, redeemCxHandoff } = await import('../src/lib/auth/cx-handoff');
  const { getSessionByToken } = await import('../src/lib/auth/session');
  loader._load = originalLoad;
  const account = {
    id: 'cx-handoff-fixture', name: '测试同事', username: 'fixture', email: 'fixture@example.invalid',
    role: 'user', account_type: 'internal', user_profile: '', feature_profile_id: null,
    status: 'active', expires_at: null, password_hash: 'fixture-only',
    avatar_url: 'https://example.invalid/avatar.png', feishu_open_id: 'ou_fixture',
    feishu_union_id: 'on_fixture', feishu_tenant_key: 'tenant_fixture',
    feishu_user_id: null, feishu_employee_no: null, feishu_department_ids: '[]', last_feishu_sync_at: null,
  };
  const originalFindUser = prisma.user.findUnique;
  prisma.user.findUnique = (async () => account) as unknown as typeof originalFindUser;
  try {
    await prisma.$executeRawUnsafe(`CREATE TABLE PlatformSetting (
      id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, value_json TEXT NOT NULL,
      updated_by TEXT, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL
    )`);
    const callback = 'https://cx.youdooart.com/api/auth/feishu/callback?state=fixture-state';
    const startUrl = new URL('https://sd2.youdooart.com/api/auth/cx-handoff');
    startUrl.searchParams.set('return', callback);
    const session = await createSession(account.id);

    // 由 Next 的请求作用域提供 cookie，保留真实 SD2 会话校验。
    const start = async (url: URL, token = '') => {
      const headers = new Headers(token ? { cookie: `session=${token}` } : {});
      const request = new NextRequest(url, { headers });
      // 这条离线路由只从 Next 请求上下文读取 cookies。
      const store = { cookies: new RequestCookies(headers) } as unknown as Parameters<typeof requestAsyncStorage.run>[0];
      return requestAsyncStorage.run(store, () => GET(request));
    };

    /** 按双方约定的服务端请求头调用真实兑换入口。 */
    const redeem = async (code: string, secret = process.env.CX_HANDOFF_SECRET!) => {
      return POST(new NextRequest('https://sd2.youdooart.com/api/auth/cx-handoff/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CX-Handoff-Secret': secret },
        body: JSON.stringify({ code }),
      }));
    };

    for (const unsafe of [
      'https://evil.invalid/', 'http://cx.youdooart.com/', 'https://cx.youdooart.com.evil.invalid/',
      'https://cx.youdooart.com@evil.invalid/', 'https://cx.youdooart.com:444/',
    ]) {
      const url = new URL(startUrl);
      url.searchParams.set('return', unsafe);
      assert.equal((await start(url)).status, 400);
    }
    const login = await start(startUrl);
    assert.equal(login.status, 302);
    const loginUrl = new URL(login.headers.get('location')!);
    assert.equal(loginUrl.origin, 'https://sd2.youdooart.com');
    assert.equal(loginUrl.pathname, '/api/auth/feishu/authorize');
    assert.equal(loginUrl.searchParams.get('next'), startUrl.pathname + startUrl.search);

    // 邮箱/密码签名会话也必须继续飞书授权，不能因已有网站会话直接拒绝。
    const feishuOpenId = account.feishu_open_id;
    account.feishu_open_id = '';
    const passwordSession = await createSession(account.id);
    const passwordLogin = await start(startUrl, passwordSession);
    assert.equal(passwordLogin.status, 302);
    assert.equal(passwordLogin.headers.get('location'), login.headers.get('location'));
    assert.equal(await prisma.platformSetting.count(), 0);
    account.feishu_open_id = feishuOpenId;

    const redirect = await start(startUrl, session);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('cache-control'), 'no-store');
    assert.equal(redirect.headers.get('referrer-policy'), 'no-referrer');
    const returned = new URL(redirect.headers.get('location')!);
    assert.equal(returned.origin, 'https://cx.youdooart.com');
    assert.equal(returned.searchParams.get('state'), 'fixture-state');
    const code = returned.searchParams.get('code')!;
    const stored = await prisma.platformSetting.findFirst();
    assert.ok(stored && !stored.key.includes(code) && !stored.value_json.includes(code));
    assert.equal((await redeem(code, 'wrong-secret')).status, 401);
    const accepted = await redeem(code);
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), {
      open_id: 'ou_fixture', union_id: 'on_fixture', tenant_key: 'tenant_fixture',
      name: '测试同事', avatar_url: 'https://example.invalid/avatar.png',
    });
    assert.equal((await redeem(code)).status, 400);

    const user = (await getSessionByToken(session))!;
    const expired = (await createCxHandoff(user))!;
    await prisma.platformSetting.updateMany({ data: { created_at: new Date(Date.now() - 60_000) } });
    assert.equal((await redeem(expired)).status, 400);
    const simultaneous = (await createCxHandoff(user))!;
    const responses = await Promise.all([redeem(simultaneous), redeem(simultaneous)]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 400]);
    assert.equal(await redeemCxHandoff(null), null);
    assert.equal(await createCxHandoff({ ...user, feishu: undefined }), null);
    delete process.env.CX_HANDOFF_SECRET;
    assert.equal((await start(startUrl, session)).status, 503);
    assert.equal((await redeem('unavailable')).status, 503);
    console.log('CX handoff PASS — login return, identity, origin, secret, 60s expiry and concurrent single use');
  } finally {
    prisma.user.findUnique = originalFindUser;
    await prisma.$disconnect();
    await fs.rm(temporary, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
