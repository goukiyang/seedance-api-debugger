#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const access = path.join(os.homedir(), '.local/share/studio-project-access');
const [target, command, ...values] = process.argv.slice(2);
const help = `Studio SD2 release readiness (no version switching):
  node ops/studio-release-access.mjs sd2|bridge status
  node ops/studio-release-access.mjs sd2|bridge archive IDENTIFIER
  node ops/studio-release-access.mjs sd2|bridge preflight IDENTIFIER
  node ops/studio-release-access.mjs sd2|bridge submit FILE.tar
  node ops/studio-release-access.mjs sd2|bridge inspect PACKAGE_SHA256 IDENTIFIER VERSION
  node ops/studio-release-access.mjs sd2|bridge plan publish|rollback CURRENT TARGET
  node ops/studio-release-access.mjs sd2 evidence STAGE fresh|immutable
  node ops/studio-release-access.mjs sd2 prepare-seamless publish|rollback CURRENT TARGET STAGE fresh|immutable CAPSULE_SHA256
  node ops/studio-release-access.mjs sd2 plan publish|rollback CURRENT TARGET RUN_ID PLAN_SHA256
  node ops/studio-release-access.mjs bridge plan publish CURRENT_INDEX TARGET_INDEX PACKAGE_SHA256 VERSION
Uses only the sd2-release identity and the controller-provided known_hosts.
submit streams an uncompressed tar into the isolated server inbox; it does not publish.
`;

async function main() {
  if (target === '--help') { process.stdout.write(help); return; }
  if (!['sd2', 'bridge'].includes(target)) throw new Error('Only the SD2 main site and production bridge are supported.');
  const counts = { status: 0, archive: 1, preflight: 1, inspect: 3, submit: 1 };
  if (command === 'plan') {
    const direction = ['publish', 'rollback'].includes(values[0]);
    const count = values.length === 3 || (values.length === 5 && (target === 'sd2' || values[0] === 'publish'));
    if (!direction || !count) throw new Error(help);
  } else if (command === 'evidence') {
    if (target !== 'sd2' || values.length !== 2 || !['fresh', 'immutable'].includes(values[1])) throw new Error(help);
  } else if (command === 'prepare-seamless') {
    if (target !== 'sd2' || values.length !== 6 || !['publish', 'rollback'].includes(values[0])
      || !['fresh', 'immutable'].includes(values[4])) throw new Error(help);
  } else if (!Object.hasOwn(counts, command) || values.length !== counts[command]) {
    throw new Error(help);
  }

  let input, remote = [target, command, ...values];
  if (command === 'submit') {
    input = path.resolve(values[0]);
    const digest = createHash('sha256');
    let size = 0;
    for await (const bytes of fs.createReadStream(input)) { digest.update(bytes); size += bytes.length; }
    remote = [target, command, digest.digest('hex'), String(size)];
  }
  if (remote.some(value => !/^[A-Za-z0-9._+-]+$/.test(value))) {
    throw new Error('The restricted entry accepts only documented single-token identifiers.');
  }
  const args = ['-B', 'en1', '-F', '/dev/null', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'IdentitiesOnly=yes', '-o', 'IdentityAgent=none', '-o', 'UserKnownHostsFile=' + path.join(access, 'known_hosts'),
    '-o', 'ConnectTimeout=14', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3',
    '-i', path.join(access, 'sd2-release'), '-T', 'sd2-release@42.193.221.253', remote.join(' ')];
  const descriptor = input ? fs.openSync(input, 'r') : undefined;
  try {
    const result = spawnSync('/usr/bin/ssh', args, { stdio: [descriptor ?? 'ignore', 'inherit', 'inherit'] });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

main().catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
