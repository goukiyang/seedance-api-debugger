const assert = require('node:assert/strict');
const { AsyncLocalStorage } = require('node:async_hooks');
const { mkdtempSync, existsSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { randomBytes } = require('node:crypto');
const Module = require('node:module');

globalThis.AsyncLocalStorage ??= AsyncLocalStorage;
const fixture = mkdtempSync(join(tmpdir(), 'sd2-public-contract-'));
const database = join(fixture, 'must-not-be-opened.db');
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: 'file:' + database,
  SITE_PUBLIC_BASE_URL: 'https://site.fixture.invalid', SESSION_SECRET: randomBytes(48).toString('hex') });
const load = Module._load;
Module._load = function (id, ...args) { return id === 'server-only' ? {} : load.call(this, id, ...args); };
let providerCalls = 0;
let prisma;
global.fetch = async () => { providerCalls++; assert.fail('Contract checks must stay offline'); };

async function main() {
  const { NextRequest } = require('next/server');
  const { requestAsyncStorage } = require('next/dist/client/components/request-async-storage.external');
  const { RequestCookies } = require('next/dist/compiled/@edge-runtime/cookies');
  const { customerApiContract } = require('../src/lib/customer-api/api-links');
  const { PAID_GENERATION_INTENT_USER_AUTHORIZED } = require('../src/lib/tasks/paid-generation-guard');
  const expected = customerApiContract();
  assert.equal(expected.servers[0].url, 'https://site.fixture.invalid/api/v1');
  for (const path of ['/', '/images', '/3d', '/openapi.json']) assert.deepEqual(expected.paths[path].get.security, []);
  assert.deepEqual(expected.security, [{ bearerAuth: [] }]);
  for (const path of ['/video/tasks', '/images/tasks']) {
    const headers = expected.paths[path].post.parameters;
    assert.deepEqual(headers.map(header => header.name), ['Idempotency-Key', 'X-Paid-Generation-Intent', 'X-Paid-Generation-Reason']);
    assert.deepEqual(headers[1].schema.enum, [PAID_GENERATION_INTENT_USER_AUTHORIZED]);
  }
  assert.match(expected.info.description, /Agent 快速接入/);
  assert.match(expected.info.description, /X-Paid-Generation-Reason/);
  for (const file of ['route', 'images/route', '3d/route', 'openapi.json/route']) {
    const response = await require('../src/app/api/v1/' + file).GET();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), expected);
  }
  assert.equal(existsSync(database), false, 'Public document handlers must not import the database');
  const api = require('../src/app/api/v1/[...path]/route');
  const member = require('../src/app/api/me/api-access/route');
  prisma = require('../src/lib/prisma').prisma;
  await globalThis.sd2SqliteTransactionQueue?.tail;
  let businessQueries = 0;
  prisma.$use(async (params, next) => {
    if (params.model) { businessQueries++; assert.fail('Anonymous calls must not query business models'); }
    return next(params);
  });
  async function call(method, path, authorization) {
    const headers = new Headers(authorization ? { authorization } : {});
    const request = new NextRequest('https://site.fixture.invalid/api/v1/' + path, { method, headers });
    return api[method](request, { params: { path: path.split('/') } });
  }
  for (const authorization of [undefined, 'Bearer invalid-or-expired-key']) {
    const response = await call('GET', 'openapi.json', authorization);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  }
  const empty = new Headers();
  const sessionCall = (method, suffix = '') => requestAsyncStorage.run({ headers: empty, cookies: new RequestCookies(empty) },
    () => member[method](new NextRequest('https://site.fixture.invalid/api/me/api-access' + suffix, { method })));
  assert.deepEqual(await (await sessionCall('GET', '?contract=1')).json(), expected);
  assert.equal((await sessionCall('GET')).status, 401);
  assert.equal((await sessionCall('POST', '?contract=1')).status, 401);
  for (const path of ['models', 'images/models', 'assets/folders', 'usage', 'video/tasks/fixture', 'images/tasks/fixture']) {
    assert.equal((await call('GET', path)).status, 401, path);
  }
  for (const path of ['video/tasks', 'images/tasks']) assert.equal((await call('POST', path)).status, 401, path);
  for (const [file, method] of [['models/route', 'GET'], ['tasks/route', 'POST']]) {
    const route = require('../src/app/api/v1/3d/' + file);
    assert.equal((await route[method](new NextRequest('https://site.fixture.invalid/api/v1/3d/' + file.split('/')[0], { method }))).status, 401);
  }
  assert.equal(providerCalls, 0);
  assert.equal(businessQueries, 0);
  console.log(JSON.stringify({ publicBases: 3, openapiWithoutKey: 'PASS', invalidKeyStillReadsDocs: 'PASS',
    legacyLinkWithoutLogin: 'PASS', schemasAndPaidHeaders: 'PASS', privateRoutesProtected: 'PASS', publicDocsOpenedDatabase: false, businessQueries, providerCalls }));
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => {
    await globalThis.sd2SqliteTransactionQueue?.tail;
    if (prisma) await prisma.$disconnect();
    rmSync(fixture, { recursive: true, force: true });
  });
