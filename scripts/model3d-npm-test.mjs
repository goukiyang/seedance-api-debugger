import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';

// No service credentials or existing database are used by the default test entry.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'model3d-local-test-'));
const seed = path.join(root, 'schema.sqlite');
const env = { ...process.env, MODEL3D_DRY_RUN_ONLY: '1', NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: `file:${seed}`, MODEL3D_RUNNER_TOKEN: randomBytes(36).toString('hex'),
  SESSION_SECRET: randomBytes(36).toString('hex'), MODEL3D_STORAGE_ROOT: path.join(root, 'models') };
function run(args, overrides = {}, options = {}) {
  const result = spawnSync(process.execPath, args, {
    env: { ...env, ...overrides }, stdio: 'inherit', encoding: 'utf8', ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Test command failed: ${args.join(' ')} (${result.status ?? result.signal})`);
  return result.stdout;
}
try {
  fs.writeFileSync(seed, '', { mode: 0o600 });
  const schemaSql = run(['node_modules/prisma/build/index.js', 'migrate', 'diff', '--from-empty',
    '--to-schema-datamodel', 'prisma/schema.prisma', '--script'], {}, { stdio: ['ignore', 'pipe', 'inherit'] });
  run(['node_modules/prisma/build/index.js', 'db', 'execute', '--stdin', '--schema', 'prisma/schema.prisma'], {}, {
    input: `BEGIN;\n${schemaSql}\nCOMMIT;`, stdio: ['pipe', 'inherit', 'inherit'],
  });
  const base = path.join(root, 'model3d-local-base.db');
  const closure = path.join(root, 'model3d-local-closure.db');
  fs.copyFileSync(seed, base); fs.copyFileSync(seed, closure);
  run(['node_modules/tsx/dist/cli.mjs', 'scripts/model3d-engineering.ts'], {
    DATABASE_URL: `file:${base}`, MODEL3D_LOCAL_KEYS_FILE: path.join(root, 'base-keys.json') });
  const closureEnv = { DATABASE_URL: `file:${closure}`, MODEL3D_LOCAL_KEYS_FILE: path.join(root, 'closure-keys.json') };
  run(['node_modules/tsx/dist/cli.mjs', 'scripts/model3d-closure-engineering.ts'], closureEnv);
  run(['node_modules/tsx/dist/cli.mjs', 'scripts/model3d-closure-engineering.ts', '--paid-admission-only'], closureEnv);
  run(['scripts/model3d-runner-closure.mjs']);
  fs.rmSync(root, { recursive: true });
  console.log(JSON.stringify({ model3dBase: 'PASS', costEvidence: 'PASS', defaultDryAdmission: 'PASS',
    runnerFaults: 'PASS', providerCalls: 0, productionDataUsed: false }));
} catch (error) {
  console.error('Isolated fixture retained for diagnosis:', root);
  console.error(error); process.exitCode = 1;
}
