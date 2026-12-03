#!/usr/bin/env node
// One entry point for the offline regression suite (scripts/test-suite.json).
// Each test runs in its own process with a clean environment: no credentials,
// so no test can reach a paid provider. A test that fails and then passes on
// one retry is reported as flaky instead of hiding it.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import os from 'node:os';

const { tests } = JSON.parse(readFileSync(new URL('./test-suite.json', import.meta.url), 'utf8'));
const only = process.argv.slice(2);
const queue = only.length ? tests.filter(t => only.some(o => t.includes(o))) : [...tests];
const parallel = Math.max(1, Math.min(8, os.cpus().length));
const timeoutMs = 180_000;

function run(file) {
  const args = file.endsWith('.ts') ? ['--require', './scripts/server-runtime.cjs', '--import', 'tsx', file] : [file];
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(process.execPath, args, {
      env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'test', TZ: 'UTC' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', d => { output = (output + d).slice(-4000); });
    child.stderr.on('data', d => { output = (output + d).slice(-4000); });
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', code => { clearTimeout(timer); resolve({ file, code, ms: Date.now() - started, output }); });
  });
}

const results = [];
async function worker() {
  while (queue.length) {
    const file = queue.shift();
    let result = await run(file);
    if (result.code !== 0) {
      const retry = await run(file);
      if (retry.code === 0) result = { ...retry, flaky: true, firstOutput: result.output };
    }
    results.push(result);
    process.stdout.write(result.code === 0 ? (result.flaky ? 'F' : '.') : 'X');
  }
}
await Promise.all(Array.from({ length: parallel }, worker));
process.stdout.write('\n');
const failed = results.filter(r => r.code !== 0), flaky = results.filter(r => r.flaky);
for (const r of flaky) console.log(`FLAKY ${r.file}\n${r.firstOutput.split('\n').filter(l => !/^\s+at /.test(l)).slice(-6).join('\n')}\n`);
for (const r of failed) console.log(`FAIL ${r.file} (exit ${r.code})\n${r.output.split('\n').filter(l => !/^\s+at /.test(l)).slice(-12).join('\n')}\n`);
console.log(`${results.length - failed.length}/${results.length} passed, ${flaky.length} flaky, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
