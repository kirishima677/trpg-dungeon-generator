import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeRelease } from './artifact.ts';

// Internal stage executed in the isolated, freshly installed source snapshot.
const [output, commit, sourceDate, npm] = process.argv.slice(2);
if (!output || !commit || !sourceDate || !npm || process.argv.length !== 6) {
  throw new Error('Use npm run release:build');
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { name: string; version: string };
const sbom = execFileSync('npm', ['sbom', '--package-lock-only', '--omit=dev', '--sbom-format=cyclonedx', '--sbom-type=application'], {
  maxBuffer: 16 * 1024 * 1024,
});
const directory = writeRelease(resolve('dist'), output, {
  name: pkg.name, version: pkg.version, commit, sourceDate,
  node: process.versions.node, npm, platform: process.platform, arch: process.arch,
  lockSha256: createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'),
}, sbom);
console.log(`Verified release: ${directory}`);
