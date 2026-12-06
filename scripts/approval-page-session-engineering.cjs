const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const React = require('react');
const { act, create } = require('react-test-renderer');
const ts = require('typescript');

const url = '/api/approvals?id=original-image-application';
let session;
let opens = [];
let requests = [];
let decision;
let sessionReads;
const noRender = () => null;
const original = {
  id: 'original-image-application', requester_user_id: 'owner', status: 'pending',
  requester: { id: 'owner', name: 'Applicant' }, scope_json: '{"product":"image"}',
  can_manage: true, type: 'member_api_access', revision: 1,
};
const dependencies = {
  '@/components/useProductDialog': { useProductDialog: () => ({
    productDialog: null,
    prompt: async (_label, _initial, options) => { decision = options.onSubmit; },
  }) },
  '@/lib/context/AppSessionContext': { useAppSession: () => session },
  '@/lib/auth/client-session-boundary': { isClientSessionBlocked: () => false },
  '@/components/RelativeTime': { RelativeTime: noRender },
  '@/components/PageBanner': { default: noRender, __esModule: true },
  '@/components/UserIdentityBadge': { default: noRender, __esModule: true },
  '@/lib/navigation': { showVideoCardManagementUi: false },
  'next/link': { default: noRender, __esModule: true },
};
const compiled = ts.transpileModule(readFileSync('src/app/approvals/page.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exportsObject = {};
new Function('require', 'exports', compiled)(id => dependencies[id] || require(id), exportsObject);
const Page = exportsObject.default;

async function verify(actor, canManage = actor !== 'owner') {
  opens = [];
  requests = [];
  decision = null;
  sessionReads = 0;
  session = { hasLoadedUser: false, loadingUser: false, userLoadError: null, sessionChanged: false, user: null,
    refreshUser: async () => { sessionReads++; } };
  let status = 'pending';
  global.fetch = async (path, options) => {
    if (options?.method === 'PATCH') {
      requests.push({ path, options });
      status = 'approved';
      return Response.json({ approval: { ...original, status } });
    }
    assert.equal(path, url);
    opens.push(path);
    return Response.json({ actor_id: actor, approvals: [{ ...original, status, can_manage: canManage }] });
  };
  let view;
  await act(async () => { view = create(React.createElement(Page)); });
  const buttons = name => view.root.findAllByType('button').filter(button => button.children.includes(name));
  const text = () => JSON.stringify(view.toJSON());
  assert.equal(opens.length, 1);
  assert.equal(sessionReads, 1);
  assert.equal(buttons('通过').length, 0);
  assert.equal(buttons('拒绝').length, 0);
  assert.match(text(), canManage ? /正在确认登录账号/ : /待管理员审批/);

  session = { ...session, hasLoadedUser: true, user: { id: actor, role: 'admin' } };
  await act(async () => { view.update(React.createElement(Page)); });
  if (!canManage) {
    assert.match(text(), /需由其他管理员审批/);
    assert.equal(buttons('通过').length, 0);
    assert.equal(buttons('拒绝').length, 0);
  } else {
    assert.equal(buttons('通过').length, 1);
    assert.equal(buttons('拒绝').length, actor === 'owner' ? 0 : 1);
    await act(async () => { await buttons('通过')[0].props.onClick(); });
    session = { ...session, user: { id: 'different-admin', role: 'admin' } };
    await act(async () => { view.update(React.createElement(Page)); });
    await assert.rejects(() => decision('approval without new account consent'), /账号已变化/);
    assert.equal(requests.length, 0);
    session = { ...session, user: { id: actor, role: 'admin' } };
    await act(async () => { view.update(React.createElement(Page)); });
    await act(async () => { await buttons('通过')[0].props.onClick(); });
    await act(async () => { await decision('审批通过'); });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].path, '/api/approvals/original-image-application');
    assert.equal(requests[0].options.headers['x-app-session-user'], actor);
    assert.equal(buttons('通过').length, 0);
  }
  await act(async () => { view.unmount(); });
}

global.window = { location: { search: '?api=pending&id=original-image-application' } };
verify('owner').then(() => verify('owner', true)).then(() => verify('other-admin')).then(() => {
  console.log('PASS approval deep link loads the session, allows only authorized self approval, and preserves the stale-account guard');
}).catch(error => { console.error(error); process.exitCode = 1; });
