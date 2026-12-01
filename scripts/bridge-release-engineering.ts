import './server-runtime.cjs';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

async function main() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  process.env.SD2B_RULES_PUBKEY = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const { parseBridgeRelease, BRIDGE_RELEASE_BASE } = await import('../src/lib/bridge/releases');
  const version = '0.6.100';
  const artifact = (suffix: string) => ({ url: `${BRIDGE_RELEASE_BASE}${version}/${suffix}.zip`, sha256: 'a'.repeat(64), size: 1024 });
  const release = { schema: 1, version, publishedAt: new Date().toISOString(), notes: 'fixture',
    extensions: [{ ...artifact('transition'), key: '' }, { ...artifact('stable'), key: 'existing-fixed-key' }],
    desktop: [['darwin', 'arm64'], ['darwin', 'x64'], ['win32', 'x64']].map(([platform, arch]) => ({ ...artifact(`${platform}-${arch}`), platform, arch })) };
  const envelope = (value: unknown) => { const payload = JSON.stringify(value); return { payload,
    sig: sign(null, Buffer.from(`sd2b-release\n${payload}`), privateKey).toString('base64') }; };
  const parsed = parseBridgeRelease(envelope(release));
  assert.equal(parsed.version, version);
  assert.equal(parsed.extension.url, release.extensions[1].url);
  assert.deepEqual(parsed.desktop.map(a => a.url), release.desktop.map(a => a.url));
  const [appleSilicon, intel, windows] = release.desktop;
  const windowsOnly = parseBridgeRelease(envelope({ ...release, extensions: [release.extensions[1]], desktop: [windows] }));
  assert.deepEqual(windowsOnly.desktop, [windows]);
  assert.equal(windowsOnly.extension.url, release.extensions[1].url);
  for (const mac of [appleSilicon, intel]) {
    const parsed = parseBridgeRelease(envelope({ ...release, desktop: [windows, mac] }));
    assert.deepEqual(parsed.desktop, [mac, windows]);
  }
  const signed = envelope(release);
  assert.throws(() => parseBridgeRelease({ ...signed, payload: signed.payload.replace('fixture', 'tampered') }));
  assert.throws(() => parseBridgeRelease(envelope({ ...release, desktop: [appleSilicon, intel] })));
  for (const duplicate of release.desktop) {
    assert.throws(() => parseBridgeRelease(envelope({ ...release, desktop: [...release.desktop, duplicate] })));
  }
  for (const url of ['https://example.invalid/evil.zip', `${BRIDGE_RELEASE_BASE}${version}/../evil.zip`, `${release.extensions[1].url}?redirect=1`]) {
    assert.throws(() => parseBridgeRelease(envelope({ ...release, extensions: [{ ...release.extensions[1], url }] })));
  }
  const checks = ['five_artifact_manifest_selects_fixed_id_extension_and_each_desktop_arch',
    'version_and_urls_follow_manifest', 'windows_and_chrome_only', 'optional_mac_architectures_are_independent',
    'tampering_rejected', 'missing_windows_rejected', 'duplicate_supported_platform_rejected',
    'foreign_origin_rejected', 'path_traversal_rejected', 'query_redirect_rejected'];
  console.log(JSON.stringify({ passed: checks.length, checks, networkCalls: 0, generatedTasks: 0 }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
