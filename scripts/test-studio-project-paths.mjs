import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { packageSeamlessCandidates, sameRepository } from '../ops/release-engine/v1/package-candidates.mjs';

const project = fs.realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const git = (repo, ...args) => execFileSync('/usr/bin/git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let temporary, linked, foreign, linkedPackaging;

before(async () => {
  temporary = fs.mkdtempSync(path.join(process.env.BUILD_TMP || os.tmpdir(), 'sd2-studio-paths-'));
  linked = path.join(temporary, 'linked');
  foreign = path.join(temporary, 'foreign');
  git(project, 'worktree', 'add', '--detach', '-q', linked, 'HEAD');
  for (const file of ['scripts/sd2-feedback-cx.py', 'ops/release-engine/v1/package-candidates.mjs']) {
    fs.copyFileSync(path.join(project, file), path.join(linked, file));
  }
  fs.mkdirSync(foreign);
  git(foreign, 'init', '-q');
  git(foreign, 'remote', 'add', 'origin', 'https://github.com/goukiyang/seedance-api-debugger.git');
  linkedPackaging = await import(pathToFileURL(path.join(linked, 'ops/release-engine/v1/package-candidates.mjs')));
});

after(() => {
  if (linked && fs.existsSync(linked)) git(project, 'worktree', 'remove', '--force', linked);
  if (temporary) fs.rmSync(temporary, { recursive: true, force: true });
});

test('candidate packaging accepts the source repository without a fixed disk path', () => {
  assert.equal(sameRepository(project), project);
});

test('candidate packaging accepts linked worktrees, including a module loaded from a worktree', () => {
  assert.equal(sameRepository(linked), linked);
  assert.equal(linkedPackaging.sameRepository(project), project);
});

test('candidate packaging rejects a different repository even with the same remote', () => {
  for (const verify of [sameRepository, linkedPackaging.sameRepository]) {
    assert.throws(() => verify(foreign), /different project repository/);
  }
});

test('candidate packaging still requires an actual repository root', () => {
  assert.throws(() => sameRepository(path.join(project, 'ops')), /repository root/);
});

const feedbackCheck = String.raw`
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('sd2_feedback_path_check', sys.argv[1])
relay = importlib.util.module_from_spec(spec)
spec.loader.exec_module(relay)
assert relay.PROJECT == Path(sys.argv[1]).resolve().parent.parent
status = dict(ok=True, threadId=relay.THREAD, archived=False, cwd=sys.argv[2])
def cx(route, data=None):
    assert route == '/api/turn_status' and data == dict(tid=relay.THREAD)
    return status
def no_delivery(*args, **kwargs):
    raise AssertionError('Path checks must not deliver messages or access credentials')
relay.cx = cx
relay.sd2 = no_delivery
if sys.argv[3] == 'reject-thread':
    status['threadId'] = 'unrelated-thread'
elif sys.argv[3] == 'reject-archived':
    status['archived'] = True
with tempfile.TemporaryDirectory(dir=sys.argv[4]) as temporary:
    relay.ROOT = Path(temporary)
    try:
        result = relay.target(bind=True)
    except ValueError as error:
        assert sys.argv[3] in ('reject-project', 'reject-thread', 'reject-archived'), str(error)
        assert str(error) == ('目标项目变更' if sys.argv[3] == 'reject-project' else '目标对话不可用')
        assert not (relay.ROOT / 'verified-worktree').exists()
    else:
        assert sys.argv[3] in ('accept', 'reject-changed-binding') and result == status
        assert (relay.ROOT / 'verified-worktree').read_text() == status['cwd']
        relay.git_common_dir = no_delivery
        if sys.argv[3] == 'reject-changed-binding':
            status['cwd'] += '/changed'
            try:
                relay.target()
            except ValueError as error:
                assert str(error) == '目标工作树已变更，需要重新绑定'
            else:
                raise AssertionError('Changed binding must be rejected')
        else:
            assert relay.target() == status
print(json.dumps(dict(passed=True)))
`;

function checkFeedback(source, target, expectation) {
  const output = execFileSync('/usr/bin/python3', ['-c', feedbackCheck,
    path.join(source, 'scripts/sd2-feedback-cx.py'), target, expectation, temporary], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(JSON.parse(output).passed, true);
}

test('feedback relay derives its project from the actual source location', () => {
  checkFeedback(project, project, 'accept');
});

test('feedback relay accepts the same common Git directory across linked worktrees', () => {
  checkFeedback(project, linked, 'accept');
  checkFeedback(linked, project, 'accept');
});

test('feedback relay rejects a different common Git directory', () => {
  checkFeedback(project, foreign, 'reject-project');
  checkFeedback(linked, foreign, 'reject-project');
});

test('feedback relay retains target-thread and archive checks', () => {
  checkFeedback(project, project, 'reject-thread');
  checkFeedback(project, project, 'reject-archived');
});

test('feedback relay requires rebinding when the original conversation changes its worktree', () => {
  checkFeedback(project, project, 'reject-changed-binding');
});

test('the current seamless packager still archives the selected committed source', async () => {
  const source = git(project, 'rev-parse', 'HEAD');
  const required = 'src/lib/release.ts';
  const startupDependencies = { schema: 'sd2-startup-dependencies.v1', main: source, guard: source, files: [required] };
  const result = await packageSeamlessCandidates({ repoRoot: project, outputRoot: path.join(temporary, 'package'),
    mainSource: source, startupDependencies });
  const manifest = JSON.parse(fs.readFileSync(result.main.sourceManifest));
  assert.equal(manifest.source, source);
  assert.equal(manifest.schema, 'sd2-seamless-source-manifest.v1');
  assert.deepEqual(manifest.startupDependencies, startupDependencies);
  const bytes = execFileSync('/usr/bin/git', ['-C', project, 'show', source + ':' + required]);
  assert.equal(manifest.files[required], createHash('sha256').update(bytes).digest('hex'));
});
