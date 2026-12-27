import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBridgeGitChain } from '../ops/studio-bridge-git-chain.mjs';

let root, repository, tree, base, next, unrelated, merge;
const env = { ...process.env, GIT_AUTHOR_NAME: 'SD2 fixture', GIT_AUTHOR_EMAIL: 'fixture@localhost',
  GIT_COMMITTER_NAME: 'SD2 fixture', GIT_COMMITTER_EMAIL: 'fixture@localhost' };
const git = (args, input) => execFileSync('/usr/bin/git', ['-C', repository, ...args],
  { input, env, maxBuffer: 8_000_000, stdio: ['pipe', 'pipe', 'pipe'] });
const commit = (parents, message) => git(['-c', 'commit.gpgsign=false', 'commit-tree', tree,
  ...parents.flatMap(parent => ['-p', parent])], message).toString().trim();

before(() => {
  assert.ok(process.env.BUILD_TMP, 'Run through build-scratch');
  root = fs.mkdtempSync(path.join(process.env.BUILD_TMP, 'sd2-git-chain-'));
  repository = path.join(root, 'bridge'); fs.mkdirSync(repository);
  git(['init', '-q']);
  git(['remote', 'add', 'origin', 'https://github.com/goukiyang/sd2-production-bridge.git']);
  tree = git(['hash-object', '-t', 'tree', '-w', '--stdin'], '').toString().trim();
  base = commit([], 'live base\n');
  next = commit([base], 'candidate with 原始提交字节\n');
  unrelated = commit([], 'unrelated history\n');
  merge = commit([unrelated, next], 'merge whose live base is through its second parent\n');
});
after(() => { if (root) fs.rmSync(root, { recursive: true, force: true }); });

test('bridge chain encodes exact native bytes, candidate first, and excludes the live base', () => {
  const result = createBridgeGitChain(repository, base, next), chain = JSON.parse(result.bytes);
  assert.equal(result.commits, 1);
  assert.equal(chain.length, 1);
  assert.deepEqual(Buffer.from(chain[0], 'base64'), git(['cat-file', 'commit', next]));
});

test('bridge chain follows the actual reachable parent when a merge first parent is unrelated', () => {
  const result = createBridgeGitChain(repository, base, merge), chain = JSON.parse(result.bytes);
  assert.equal(result.commits, 2);
  for (const [index, id] of [merge, next].entries()) {
    assert.deepEqual(Buffer.from(chain[index], 'base64'), git(['cat-file', 'commit', id]));
  }
});

test('bridge chain rejects same source, unrelated history, incomplete identifiers and another project', () => {
  assert.throws(() => createBridgeGitChain(repository, base, base), /must differ/);
  assert.throws(() => createBridgeGitChain(repository, unrelated, next), /must be an ancestor/);
  assert.throws(() => createBridgeGitChain(repository, base.slice(0, 12), next));
  git(['remote', 'set-url', 'origin', 'https://github.com/goukiyang/seedance-api-debugger.git']);
  try { assert.throws(() => createBridgeGitChain(repository, base, next), /production-bridge/); }
  finally { git(['remote', 'set-url', 'origin', 'https://github.com/goukiyang/sd2-production-bridge.git']); }
});

test('bridge chain retains the native encoded size limit', () => {
  const large = commit([base], 'x'.repeat(3_100_000) + '\n');
  assert.throws(() => createBridgeGitChain(repository, base, large), /4000000 bytes/);
});

test('bridge chain CLI creates a private file once and refuses to overwrite it', () => {
  const file = path.join(root, 'git-chain.json');
  const entry = fileURLToPath(new URL('../ops/studio-bridge-git-chain.mjs', import.meta.url));
  const args = [entry, repository, base, next, file];
  const result = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const bytes = fs.readFileSync(file);
  assert.deepEqual(bytes, createBridgeGitChain(repository, base, next).bytes);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(spawnSync(process.execPath, args, { encoding: 'utf8' }).status, 1);
  assert.deepEqual(fs.readFileSync(file), bytes);
});
