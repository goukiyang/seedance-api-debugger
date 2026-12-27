#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MAX_ITEMS = 2048;
const MAX_BYTES = 4_000_000;
const SOURCE = /^[a-f0-9]{40}$/;
const ORIGIN = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)goukiyang\/sd2-production-bridge(?:\.git)?$/;

export function createBridgeGitChain(repository, base, candidate) {
  assert.match(base, SOURCE); assert.match(candidate, SOURCE);
  assert.notEqual(candidate, base, 'The next release must differ from the live base');
  const root = fs.realpathSync(repository);
  const git = (...args) => execFileSync('/usr/bin/git', ['-C', root, ...args],
    { maxBuffer: MAX_BYTES + 1, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(fs.realpathSync(git('rev-parse', '--show-toplevel').toString().trim()), root);
  assert.match(git('config', '--get', 'remote.origin.url').toString().trim(), ORIGIN, 'Use the production-bridge repository');
  const isAncestor = commit => {
    const result = spawnSync('/usr/bin/git', ['-C', root, 'merge-base', '--is-ancestor', base, commit],
      { stdio: ['ignore', 'pipe', 'pipe'] });
    if (result.error) throw result.error;
    assert.ok(result.status === 0 || result.status === 1, 'Complete native Git ancestry is required');
    return result.status === 0;
  };
  assert.ok(isAncestor(candidate), 'The live base must be an ancestor of the candidate');
  const chain = [];
  let encodedBytes = 3;
  let current = candidate;
  while (current !== base) {
    assert.ok(chain.length < MAX_ITEMS, 'Native commit chain exceeds 2048 items');
    const bytes = git('cat-file', 'commit', current);
    const object = createHash('sha1').update('commit ' + bytes.length + '\0').update(bytes).digest('hex');
    assert.equal(object, current, 'The native commit object must match its exact identifier');
    const encoded = bytes.toString('base64');
    encodedBytes += encoded.length + 2 + (chain.length ? 1 : 0);
    assert.ok(encodedBytes <= MAX_BYTES, 'Native git-chain.json exceeds 4000000 bytes');
    chain.push(encoded);
    const headers = bytes.subarray(0, bytes.indexOf('\n\n')).toString('utf8');
    const parents = [...headers.matchAll(/^parent ([a-f0-9]{40})$/gm)].map(match => match[1]);
    current = parents.find(parent => parent === base || isAncestor(parent));
    assert.ok(current, 'No complete parent path reaches the live base');
  }
  const output = Buffer.from(JSON.stringify(chain) + '\n');
  return { bytes: output, commits: chain.length };
}

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    console.log('node ops/studio-bridge-git-chain.mjs REPOSITORY LIVE_SOURCE CANDIDATE_SOURCE OUTPUT/git-chain.json');
    return;
  }
  assert.equal(args.length, 4, 'Need repository, full live source, full candidate source and output file');
  const [repository, base, candidate, file] = args;
  assert.equal(path.basename(file), 'git-chain.json');
  const output = path.resolve(file), result = createBridgeGitChain(repository, base, candidate);
  fs.writeFileSync(output, result.bytes, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ output, base, candidate, commits: result.commits, bytes: result.bytes.length }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(error.message + '\n'); process.exitCode = 1; }
}
