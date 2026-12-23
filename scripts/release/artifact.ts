import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unzipSync, zipSync, type Zippable } from 'fflate';

export interface ReleaseIdentity {
  name: string;
  version: string;
  commit: string;
  sourceDate: string;
  node: string;
  npm: string;
  platform: string;
  arch: string;
  lockSha256: string;
}

interface FileDigest {
  path: string;
  bytes: number;
  sha256: string;
}

export interface ReleaseManifest {
  schemaVersion: 1;
  source: ReleaseIdentity;
  sbomScope: 'npm-lockfile-runtime-dependencies';
  archive: FileDigest;
  sbom: FileDigest;
  files: FileDigest[];
}

const ARCHIVE = 'dist.zip';
const SBOM = 'sbom.cdx.json';
const MANIFEST = 'release-manifest.json';
const SUMS = 'SHA256SUMS';
const MAX_BYTES = 128 * 1024 * 1024;
const MAX_FILES = 10_000;

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function digest(path: string, bytes: Uint8Array): FileDigest {
  return { path, bytes: bytes.length, sha256: sha256(bytes) };
}

export function releaseName(source: ReleaseIdentity): string {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(source.name)
      || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(source.version)
      || !/^[a-f0-9]{40}$/.test(source.commit)) {
    throw new Error('Unsafe release identity');
  }
  return `${source.name}-v${source.version}-${source.commit}`;
}

function checkPath(path: string): void {
  if (!path || /[\\:\u0000-\u001f\u007f]/.test(path)
      || path.split('/').some(part => ['', '.', '..', '__proto__', 'prototype', 'constructor'].includes(part))) {
    throw new Error(`Invalid archive path: ${path}`);
  }
}

function readRegular(path: string): Buffer {
  const info = lstatSync(path);
  if (!info.isFile() || info.size > MAX_BYTES) throw new Error(`Invalid file: ${path}`);
  return readFileSync(path);
}

function readDist(directory: string): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  let total = 0;
  function walk(prefix: string): void {
    const current = join(directory, prefix);
    if (!lstatSync(current).isDirectory()) throw new Error(`Not a directory: ${current}`);
    for (const name of readdirSync(current).sort()) {
      const path = prefix ? `${prefix}/${name}` : name;
      checkPath(path);
      const full = join(directory, path);
      if (lstatSync(full).isDirectory()) {
        walk(path);
      } else {
        const bytes = readRegular(full);
        total += bytes.length;
        if (total > MAX_BYTES || files.size >= MAX_FILES) throw new Error('Release size limit exceeded');
        files.set(path, bytes);
      }
    }
  }
  walk('');
  if (!files.has('index.html')) throw new Error('Missing dist/index.html');
  return files;
}

function fileDigests(files: Map<string, Uint8Array>): FileDigest[] {
  return [...files.keys()].sort().map(path => {
    const bytes = files.get(path);
    if (!bytes) throw new Error('Missing archive entry');
    return digest(path, bytes);
  });
}

function archiveDist(files: Map<string, Uint8Array>): Uint8Array {
  const entries: Zippable = Object.create(null) as Zippable;
  // ZIP stores DOS local time; using fixed local calendar fields also avoids timezone differences.
  const mtime = new Date(1980, 0, 1);
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path);
    if (!bytes) throw new Error('Missing archive entry');
    entries[path] = [bytes, { mtime, os: 3, attrs: 0o100644 << 16 }];
  }
  return zipSync(entries, { level: 6 });
}

function checksumText(entries: FileDigest[]): string {
  return entries.map(entry => `${entry.sha256}  ${entry.path}\n`).join('');
}

export function writeRelease(
  dist: string, outputRoot: string, source: ReleaseIdentity, sbom: Uint8Array,
): string {
  const output = resolve(outputRoot, releaseName(source));
  const files = readDist(dist);
  const archive = archiveDist(files);
  const manifest: ReleaseManifest = {
    schemaVersion: 1, source, sbomScope: 'npm-lockfile-runtime-dependencies',
    archive: digest(ARCHIVE, archive), sbom: digest(SBOM, sbom), files: fileDigests(files),
  };
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  mkdirSync(outputRoot, { recursive: true });
  // Exclusive creation: an existing version/commit artifact is never overwritten.
  mkdirSync(output);
  try {
    writeFileSync(join(output, ARCHIVE), archive, { flag: 'wx' });
    writeFileSync(join(output, SBOM), sbom, { flag: 'wx' });
    writeFileSync(join(output, MANIFEST), manifestBytes, { flag: 'wx' });
    writeFileSync(join(output, SUMS), checksumText([manifest.archive, manifest.sbom, digest(MANIFEST, manifestBytes)]), { flag: 'wx' });
    verifyRelease(output);
    return output;
  } catch (error) {
    rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

function readZip(archive: Uint8Array): Map<string, Uint8Array> {
  const seen = new Set<string>();
  let total = 0;
  const entries = unzipSync(archive, {
    filter: file => {
      checkPath(file.name);
      if (seen.has(file.name)) throw new Error('Duplicate ZIP entry');
      seen.add(file.name);
      total += file.originalSize;
      if (total > MAX_BYTES || seen.size > MAX_FILES) throw new Error('Release size limit exceeded');
      return true;
    },
  });
  if (!Object.hasOwn(entries, 'index.html')) throw new Error('Missing dist/index.html');
  return new Map(Object.entries(entries));
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Invalid release manifest object');
  }
  return value as Record<string, unknown>;
}

function readSource(value: unknown): ReleaseIdentity {
  const source = object(value);
  const keys = ['name', 'version', 'commit', 'sourceDate', 'node', 'npm', 'platform', 'arch', 'lockSha256'] as const;
  for (const key of keys) {
    if (typeof source[key] !== 'string' || source[key] === '') throw new Error(`Invalid release source: ${key}`);
  }
  const identity = source as unknown as ReleaseIdentity;
  releaseName(identity);
  if (!/^[a-f0-9]{64}$/.test(identity.lockSha256) || !Number.isFinite(Date.parse(identity.sourceDate))) {
    throw new Error('Invalid release source hash or date');
  }
  return identity;
}

function sameDigest(expected: FileDigest, raw: unknown): boolean {
  const entry = object(raw);
  return entry.path === expected.path && entry.bytes === expected.bytes && entry.sha256 === expected.sha256;
}

export function verifyRelease(directory: string): ReleaseManifest {
  const archive = readRegular(join(directory, ARCHIVE));
  const sbom = readRegular(join(directory, SBOM));
  const manifestBytes = readRegular(join(directory, MANIFEST));
  const raw = object(JSON.parse(manifestBytes.toString('utf8')) as unknown);
  const source = readSource(raw.source);
  const sbomDocument = object(JSON.parse(sbom.toString('utf8')) as unknown);
  if (sbomDocument.bomFormat !== 'CycloneDX' || !Array.isArray(sbomDocument.components)) {
    throw new Error('Invalid CycloneDX SBOM');
  }
  const manifest: ReleaseManifest = {
    schemaVersion: 1, source, sbomScope: 'npm-lockfile-runtime-dependencies',
    archive: digest(ARCHIVE, archive), sbom: digest(SBOM, sbom),
    files: [],
  };
  if (raw.schemaVersion !== 1 || raw.sbomScope !== manifest.sbomScope
      || !sameDigest(manifest.archive, raw.archive) || !sameDigest(manifest.sbom, raw.sbom)) {
    throw new Error('Release artifact digest or schema mismatch');
  }
  const expectedChecksums = checksumText([manifest.archive, manifest.sbom, digest(MANIFEST, manifestBytes)]);
  if (readRegular(join(directory, SUMS)).toString('utf8') !== expectedChecksums) throw new Error('Release checksum mismatch');
  manifest.files = fileDigests(readZip(archive));
  if (!Array.isArray(raw.files) || raw.files.length !== manifest.files.length
      || manifest.files.some((entry, i) => !sameDigest(entry, (raw.files as unknown[])[i]))) {
    throw new Error('Release ZIP content mismatch');
  }
  return manifest;
}
