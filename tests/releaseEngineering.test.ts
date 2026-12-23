import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { releaseName, verifyRelease, writeRelease, type ReleaseIdentity } from '../scripts/release/artifact.ts';

const source: ReleaseIdentity = {
  name: 'trpg-dungeon-generator', version: '0.1.0', commit: 'a'.repeat(40), sourceDate: '2026-12-24T00:00:00Z',
  node: '26.13.1', npm: '11.20.0', platform: 'test', arch: 'test', lockSha256: 'b'.repeat(64),
};
const sbom = Buffer.from(JSON.stringify({ bomFormat: 'CycloneDX', components: [] }));
let root: string;
let dist: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'release-test-'));
  dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<html>release</html>');
  writeFileSync(join(dist, 'assets', 'z.js'), 'const a=1;');
  writeFileSync(join(dist, 'assets', 'a.js'), 'const b=2;');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function release(location = 'out'): string {
  return writeRelease(dist, join(root, location), source, sbom);
}

test('release artifact has stable paths, exact bytes and independently computed archive hash', () => {
  const output = release();
  const manifest = verifyRelease(output);
  assert.equal(manifest.source.commit, source.commit);
  assert.equal(manifest.source.version, source.version);
  assert.equal(manifest.sbomScope, 'npm-lockfile-runtime-dependencies');
  assert.deepEqual(manifest.files.map(file => file.path), ['assets/a.js', 'assets/z.js', 'index.html']);
  const zip = readFileSync(join(output, 'dist.zip'));
  assert.equal(manifest.archive.sha256, createHash('sha256').update(zip).digest('hex'));
  const entries = unzipSync(zip);
  assert.deepEqual(Buffer.from(entries['assets/a.js']), readFileSync(join(dist, 'assets', 'a.js')));
  assert.deepEqual(Buffer.from(entries['index.html']), readFileSync(join(dist, 'index.html')));

  // New filesystem mtime, separate build location, new SBOM evidence: same ZIP bytes.
  rmSync(join(dist, 'assets', 'a.js'));
  writeFileSync(join(dist, 'assets', 'a.js'), 'const b=2;');
  const second = writeRelease(dist, join(root, 'other'), source,
    Buffer.from(JSON.stringify({ bomFormat: 'CycloneDX', components: [], serialNumber: 'other' })));
  assert.deepEqual(readFileSync(join(second, 'dist.zip')), zip);
  assert.notEqual(verifyRelease(second).sbom.sha256, manifest.sbom.sha256);
});

test('a version and commit may not overwrite an existing release', () => {
  const output = release();
  const old = readFileSync(join(output, 'dist.zip'));
  writeFileSync(join(dist, 'index.html'), 'changed');
  assert.throws(() => release(), /EEXIST/);
  assert.deepEqual(readFileSync(join(output, 'dist.zip')), old);
});

test('rejects missing entrypoint, symlinked files and unsafe release names', () => {
  assert.throws(() => releaseName({ ...source, version: '../outside' }), /Unsafe release identity/);
  symlinkSync(join(root, 'outside'), join(dist, 'external'));
  assert.throws(() => release(), /Invalid file/);
  rmSync(join(dist, 'external'));
  rmSync(join(dist, 'index.html'));
  assert.throws(() => release(), /Missing dist\/index.html/);
});

test('rejects tampered archive, SBOM, checksum and manifest file inventory', () => {
  const a = release('archive');
  const archive = readFileSync(join(a, 'dist.zip'));
  archive[0] ^= 0xff;
  writeFileSync(join(a, 'dist.zip'), archive);
  assert.throws(() => verifyRelease(a), /digest or schema mismatch/);
  const b = release('sbom');
  writeFileSync(join(b, 'sbom.cdx.json'), '{}');
  assert.throws(() => verifyRelease(b), /Invalid CycloneDX SBOM/);
  const c = release('sums');
  writeFileSync(join(c, 'SHA256SUMS'), '');
  assert.throws(() => verifyRelease(c), /checksum mismatch/);
  const d = release('manifest');
  const manifest = verifyRelease(d);
  manifest.files[0].sha256 = '0'.repeat(64);
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(join(d, 'release-manifest.json'), bytes);
  const checksums = readFileSync(join(d, 'SHA256SUMS'), 'utf8').split('\n');
  checksums[2] = `${createHash('sha256').update(bytes).digest('hex')}  release-manifest.json`;
  writeFileSync(join(d, 'SHA256SUMS'), checksums.join('\n'));
  assert.throws(() => verifyRelease(d), /ZIP content mismatch/);
});
