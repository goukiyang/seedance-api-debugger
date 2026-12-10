// Source-only local replay. This is not a production build or deployment certificate.
// Existing three-argument usage is retained; schema additions require the actual new/retained guard SHAs.
// node check.mjs <repo> <live sha> <new sha> [new guard sha] [retained guard sha]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const [inputRepo, OLD, NEW, NEW_GUARD, OLD_GUARD] = process.argv.slice(2);
const repo = fs.realpathSync(inputRepo);
for (const sha of [OLD, NEW, NEW_GUARD, OLD_GUARD].filter(Boolean)) assert.match(sha, /^[a-f0-9]{40}$/);
const git = (...args) => execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', repo, ...args], { maxBuffer: 1 << 30 });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
for (const file of ['seamless-policy.mjs', 'seamless-web.mjs', 'seamless-bridges.mjs']) {
  const name = `ops/release-engine/v1/${file}`;
  assert.equal(digest(fs.readFileSync(repo + '/' + name)), digest(git('show', `${NEW}:${name}`)), 'Replay implementation differs from the frozen candidate: ' + name);
}
const { assertSeamlessCompatible } = await import(repo + '/ops/release-engine/v1/seamless-policy.mjs');
const { remapStartupRelease } = await import(repo + '/ops/release-engine/v1/seamless-web.mjs');
const bridgeModule = await import(repo + '/ops/release-engine/v1/seamless-bridges.mjs');
const bridges = bridgeModule.bridges ?? bridgeModule.default ?? bridgeModule.SEAMLESS_BRIDGES;

// Hash every source blob once, including unchanged files; batching removes thousands of git processes.
const blobHashes = new Map(), entries = new Map();
function entry(sha) {
  if (entries.has(sha)) return entries.get(sha);
  const records = git('ls-tree', '-r', '-z', '--full-tree', sha).toString().split('\0').filter(Boolean);
  const files = records.map(record => {
    const tab = record.indexOf('\t'), [, type, oid] = record.slice(0, tab).split(' ');
    assert.equal(type, 'blob', 'Replay requires complete regular source blobs');
    return { name: record.slice(tab + 1), oid };
  });
  const needed = [...new Set(files.map(file => file.oid).filter(oid => !blobHashes.has(oid)))];
  if (needed.length) {
    const bytes = execFileSync('git', ['--no-optional-locks', '-C', repo, 'cat-file', '--batch'], {
      input: needed.join('\n') + '\n', maxBuffer: 1 << 30
    });
    let offset = 0;
    for (const oid of needed) {
      const end = bytes.indexOf(10, offset);
      const [actual, type, size] = bytes.subarray(offset, end).toString().split(' ');
      assert.equal(actual, oid); assert.equal(type, 'blob');
      const start = end + 1, finish = start + Number(size);
      assert.equal(bytes[finish], 10);
      blobHashes.set(oid, digest(bytes.subarray(start, finish))); offset = finish + 1;
    }
    assert.equal(offset, bytes.length);
  }
  const value = { root: 'R:' + sha, source: sha, version: JSON.parse(git('show', `${sha}:package.json`)).version,
    build: 'local-source-replay-only', sourceFiles: Object.fromEntries(files.map(file => [file.name, blobHashes.get(file.oid)])) };
  entries.set(sha, value); return value;
}
const read = file => {
  const match = file.match(/^R:([^/]+)\/(.*)$/); assert.ok(match);
  return git('show', `${match[1]}:${match[2]}`);
};
const old = entry(OLD), main = entry(NEW);
const retained = OLD_GUARD ? entry(OLD_GUARD) : { ...old, source: 'guard' };
const guard = NEW_GUARD ? entry(NEW_GUARD) : retained;
const previous = { releases: [old, retained] };
const admission = assertSeamlessCompatible(previous, main, guard, read, bridges, guard);
// A source-only replay must still reject the wrong recovery schema and unreviewed bytes.
if (NEW_GUARD) {
  assert.throws(() => assertSeamlessCompatible(previous, main, retained, read, bridges, retained),
    /fresh compatible recovery build/);
  const altered = { ...main, sourceFiles: { ...main.sourceFiles,
    'src/lib/model3d/tasks.ts': '0'.repeat(64) } };
  assert.throws(() => assertSeamlessCompatible(previous, altered, guard, read, bridges, guard),
    /Persisted server contract/);
  const unreviewedSchema = { ...main, sourceFiles: { ...main.sourceFiles,
    'prisma/migrations/unreviewed/migration.sql': '0'.repeat(64) } };
  assert.throws(() => assertSeamlessCompatible(previous, unreviewedSchema, guard, read, bridges, guard),
    /Only reviewed additive migrations/);
}
for (const file of Object.keys(main.sourceFiles).filter(name => name.startsWith('src/lib/model3d/')
  || name.startsWith('src/app/api/v1/3d/') || name.startsWith('src/app/api/internal/model3d-runner/'))) {
  assert.equal(guard.sourceFiles[file], main.sourceFiles[file], 'Compatible guard 3D reader/callback differs: ' + file);
}
const startup = remapStartupRelease({ sourceSha256: old.sourceFiles, root: old.root, source: OLD }, main);
if (NEW_GUARD) remapStartupRelease({ sourceSha256: retained.sourceFiles, root: retained.root, source: retained.source }, guard);
console.log(JSON.stringify({ ...admission, proofKind: 'exact-git-source-local-replay', productionCertificate: false,
  mainVersion: main.version, guardVersion: guard.version, allLiveFilesPresent: true,
  retainedLiveFiles: Object.keys(startup.sourceSha256).length, hashedUniqueBlobs: blobHashes.size }));
console.log('startup handoff ok:', Object.keys(startup.sourceSha256).length, 'live files all present');
