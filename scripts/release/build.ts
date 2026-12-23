import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function outputRoot(args: string[]): string {
  if (args.length === 0) return join(root, 'release-artifacts');
  if (args.length === 2 && args[0] === '--out' && args[1]) return resolve(root, args[1]);
  throw new Error('Usage: npm run release:build -- [--out directory]');
}

function main(): void {
  const output = outputRoot(process.argv.slice(2));
  if (git('status', '--porcelain', '--untracked-files=all')) throw new Error('Release requires a clean committed checkout');
  if (Object.keys(process.env).some(key => key.startsWith('VITE_'))) throw new Error('VITE_* environment overrides are not permitted for releases');
  const commit = git('rev-parse', 'HEAD');
  const sourceDate = git('show', '-s', '--format=%cI', commit);
  const epoch = git('show', '-s', '--format=%ct', commit);
  const temp = mkdtempSync(join(tmpdir(), 'trpg-release-build-'));
  const stage = join(temp, 'trpg-dungeon-generator');
  mkdirSync(stage);
  try {
    // No ignored files, existing dist, or stale node_modules from the caller enter the build.
    const source = execFileSync('git', ['archive', '--format=tar', commit], { cwd: root, maxBuffer: 128 * 1024 * 1024 });
    execFileSync('tar', ['-xf', '-', '-C', stage], { input: source });
    const pkg = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8')) as { name: string; version: string; packageManager?: string };
    const lock = JSON.parse(readFileSync(join(stage, 'package-lock.json'), 'utf8')) as { name: string; version: string; packages?: Record<string, { name?: string; version?: string }> };
    if (lock.name !== pkg.name || lock.version !== pkg.version
        || lock.packages?.['']?.name !== pkg.name || lock.packages[''].version !== pkg.version) {
      throw new Error('package.json and package-lock.json release identity do not match');
    }
    const node = readFileSync(join(stage, '.node-version'), 'utf8').trim();
    const version = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
    if (node !== process.versions.node || pkg.packageManager !== `npm@${version}`) {
      throw new Error(`Pinned toolchain required: Node ${node}, ${pkg.packageManager}; found Node ${process.versions.node}, npm ${version}`);
    }
    const env = { ...process.env, TZ: 'UTC', SOURCE_DATE_EPOCH: epoch };
    console.log(`Building ${commit} with Node ${node}, npm ${version}`);
    execFileSync('npm', ['ci', '--include=dev', '--no-audit', '--no-fund'], { cwd: stage, env, stdio: 'inherit' });
    execFileSync('npm', ['run', 'build'], { cwd: stage, env: { ...env, NODE_ENV: 'production' }, stdio: 'inherit' });
    execFileSync(process.execPath, ['scripts/release/package.ts', output, commit, sourceDate, version], { cwd: stage, env, stdio: 'inherit' });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

main();
