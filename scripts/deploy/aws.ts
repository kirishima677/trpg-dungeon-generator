import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { verifyRelease } from '../release/artifact.ts';

const files = ['dist.zip', 'sbom.cdx.json', 'release-manifest.json', 'SHA256SUMS'];

export interface DeploymentTarget {
  account_id: string;
  region: string;
  instance_id: string;
  bucket: string;
  url: string;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid CLI JSON');
  return value as Record<string, unknown>;
}

export function parseTarget(value: unknown): DeploymentTarget {
  const target = object(value);
  const patterns = {
    account_id: /^\d{12}$/,
    region: /^[a-z]{2}(?:-[a-z]+)+-\d+$/,
    instance_id: /^i-[a-f0-9]{17}$/,
    bucket: /^trpg-releases-[a-z0-9-]+$/,
    url: /^(?:http:\/\/127\.0\.0\.1:8080|https:\/\/[a-z0-9.-]+)$/,
  } as const;
  for (const [key, pattern] of Object.entries(patterns)) {
    if (typeof target[key] !== 'string' || !pattern.test(target[key])) {
      throw new Error('Invalid Terraform deployment_target: ' + key);
    }
  }
  return target as unknown as DeploymentTarget;
}

function json(command: string, args: string[]): unknown {
  return JSON.parse(execFileSync(command, args, {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000,
    env: { ...process.env, AWS_PAGER: '', AWS_CLI_AUTO_PROMPT: 'off' },
  })) as unknown;
}

export function remoteCommand(manifestSha: string, upload: string): string {
  if (!/^[a-f0-9]{64}$/.test(manifestSha) || !/^[a-f0-9-]{36}$/.test(upload)) {
    throw new Error('Invalid deployment identifier');
  }
  return 'cloud-init status --wait && /usr/local/sbin/trpg-deploy ' + manifestSha + ' ' + upload;
}

export function parseArgs(args: string[]): { terraformDir: string; releaseDir: string } {
  if (args.length !== 3 || args[2] !== '--approve-release' || !args[0] || !args[1]) {
    throw new Error('Usage: npm run deploy:aws -- <terraform-dir> <release-dir> --approve-release');
  }
  return { terraformDir: resolve(args[0]), releaseDir: resolve(args[1]) };
}

function snapshotRelease(source: string, destination: string): void {
  for (const file of files) {
    const info = lstatSync(join(source, file));
    if (!info.isFile() || info.size > 128 * 1024 * 1024) throw new Error('Invalid release file: ' + file);
    copyFileSync(join(source, file), join(destination, file));
  }
}

async function deploy(args: string[]): Promise<void> {
  const { terraformDir, releaseDir } = parseArgs(args);
  const snapshot = mkdtempSync(join(tmpdir(), 'trpg-deploy-'));
  try {
    snapshotRelease(releaseDir, snapshot);
    const manifest = verifyRelease(snapshot);
    const manifestSha = createHash('sha256').update(readFileSync(join(snapshot, 'release-manifest.json'))).digest('hex');
    const target = parseTarget(json('terraform', ['-chdir=' + terraformDir, 'output', '-json', 'deployment_target']));
    const aws = (...options: string[]): unknown => json('aws', [
      ...options, '--region', target.region, '--output', 'json', '--no-cli-pager',
    ]);
    const identity = object(aws('sts', 'get-caller-identity'));
    if (identity.Account !== target.account_id) throw new Error('AWS account does not match Terraform target');
    const upload = randomUUID();
    const prefix = 'releases/' + manifestSha + '/' + upload;
    console.log(JSON.stringify({ target, commit: manifest.source.commit, manifestSha, prefix }));
    for (const name of files) {
      const path = join(snapshot, name);
      const checksum = createHash('sha256').update(readFileSync(path)).digest('base64');
      aws('s3api', 'put-object', '--bucket', target.bucket, '--expected-bucket-owner', target.account_id,
        '--key', prefix + '/' + name, '--body', path, '--if-none-match', '*', '--checksum-sha256', checksum);
    }
    const sent = object(aws('ssm', 'send-command', '--instance-ids', target.instance_id,
      '--document-name', 'AWS-RunShellScript', '--timeout-seconds', '600',
      '--parameters', JSON.stringify({ commands: [remoteCommand(manifestSha, upload)], executionTimeout: ['600'] })));
    const commandId = object(sent.Command).CommandId;
    if (typeof commandId !== 'string' || !/^[a-f0-9-]{36}$/.test(commandId)) throw new Error('Invalid SSM command ID');
    console.log('SSM command: ' + commandId);
    const deadline = Date.now() + 1_200_000;
    while (Date.now() < deadline) {
      // list-command-invocations returns an empty list until the invocation is visible.
      const result = object(aws('ssm', 'list-command-invocations', '--command-id', commandId,
        '--instance-id', target.instance_id, '--details'));
      if (!Array.isArray(result.CommandInvocations)) throw new Error('Invalid SSM invocation list');
      const invocation = result.CommandInvocations[0] as unknown;
      if (invocation !== undefined) {
        const status = object(invocation).Status;
        if (status === 'Success') {
          console.log(JSON.stringify(invocation));
          console.log('Instance HTTP smoke passed. Check the browser and schema compatibility at ' + target.url);
          return;
        }
        if (!['Pending', 'InProgress', 'Delayed', 'Cancelling'].includes(String(status))) {
          console.error(JSON.stringify(invocation));
          throw new Error('SSM deployment failed: ' + String(status) + '; inspect current, do not automatically roll back');
        }
      }
      await sleep(5_000);
    }
    throw new Error('SSM wait timed out; inspect command ' + commandId + ' and current before retrying');
  } finally {
    rmSync(snapshot, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await deploy(process.argv.slice(2));
}
