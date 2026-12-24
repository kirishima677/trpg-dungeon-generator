import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { writeRelease } from '../scripts/release/artifact.ts';
import { parseArgs, parseTarget, remoteCommand } from '../scripts/deploy/aws.ts';

const target = {
  account_id: '123456789012',
  region: 'ap-northeast-1',
  instance_id: 'i-' + 'a'.repeat(17),
  bucket: 'trpg-releases-abc',
  url: 'http://127.0.0.1:8080',
};

test('deployment needs an explicit release approval and a well-formed Terraform target', () => {
  assert.throws(() => parseArgs(['infra/terraform/sandbox', 'release']), /approve-release/);
  assert.throws(() => parseArgs(['infra/terraform/sandbox', 'release', '--apply']), /approve-release/);
  assert.ok(parseArgs(['infra/terraform/sandbox', 'release', '--approve-release']).releaseDir.endsWith('/release'));
  assert.deepEqual(parseTarget(target), target);
  for (const invalid of [
    { ...target, account_id: 'wrong' },
    { ...target, bucket: 'other-bucket' },
    { ...target, instance_id: 'i-abc; echo hi' },
    { ...target, region: '--profile other' },
    { ...target, url: 'http://public.test' },
  ]) assert.throws(() => parseTarget(invalid), /Invalid Terraform deployment_target/);
});

test('SSM shell command only accepts restricted identifiers', () => {
  const sha = 'a'.repeat(64);
  const id = '01234567-89ab-4def-8123-456789abcdef';
  assert.equal(remoteCommand(sha, id), 'cloud-init status --wait && /usr/local/sbin/trpg-deploy ' + sha + ' ' + id);
  assert.throws(() => remoteCommand(sha + '; whoami', id), /Invalid deployment identifier/);
  assert.throws(() => remoteCommand(sha, '$(id)'), /Invalid deployment identifier/);
});

test('mock AWS deployment verifies candidate and account before uploads, then checks SSM status', () => {
  const root = mkdtempSync(join(tmpdir(), 'deploy-cli-test-'));
  try {
    const bin = join(root, 'bin');
    const dist = join(root, 'dist');
    const log = join(root, 'calls');
    mkdirSync(bin);
    mkdirSync(dist);
    writeFileSync(join(dist, 'index.html'), '<html>test</html>');
    const candidate = writeRelease(dist, join(root, 'out'), {
      name: 'trpg-dungeon-generator', version: '0.1.0', commit: 'a'.repeat(40),
      sourceDate: '2026-12-25T00:00:00Z', node: '26.13.1', npm: '11.20.0',
      platform: 'test', arch: 'test', lockSha256: 'b'.repeat(64),
    }, Buffer.from('{"bomFormat":"CycloneDX","components":[]}'));
    writeFileSync(join(bin, 'terraform'), '#!/usr/bin/env node\nconsole.log(' + JSON.stringify(JSON.stringify(target)) + ');\n', { mode: 0o755 });
    writeFileSync(join(bin, 'aws'), [
      '#!/usr/bin/env node',
      "const fs = require('node:fs'); const args = process.argv.slice(2);",
      "fs.appendFileSync(process.env.TEST_LOG, JSON.stringify(args) + '\\n');",
      "const op = args.slice(0, 2).join(' ');",
      "if (op === 'sts get-caller-identity') console.log(JSON.stringify({Account:process.env.TEST_ACCOUNT}));",
      "else if (op === 's3api put-object') console.log('{}');",
      "else if (op === 'ssm send-command') console.log(JSON.stringify({Command:{CommandId:'01234567-89ab-4def-8123-456789abcdef'}}));",
      "else if (op === 'ssm list-command-invocations') console.log(JSON.stringify({CommandInvocations:[{Status:process.env.TEST_STATUS}]}));",
      "else process.exit(4);",
    ].join('\n'), { mode: 0o755 });
    const invoke = (account: string, status: string, release = candidate) => {
      writeFileSync(log, '');
      const result = spawnSync(process.execPath, [resolve('scripts/deploy/aws.ts'), root, release, '--approve-release'], {
        encoding: 'utf8', env: { ...process.env, PATH: bin + delimiter + (process.env.PATH ?? ''),
          TEST_LOG: log, TEST_ACCOUNT: account, TEST_STATUS: status }, timeout: 30_000,
      });
      const calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean)
        .map(line => JSON.parse(line) as string[]);
      return { result, calls };
    };
    const mismatch = invoke('999999999999', 'Success');
    assert.notEqual(mismatch.result.status, 0);
    assert.match(mismatch.result.stderr, /AWS account does not match/);
    assert.deepEqual(mismatch.calls.map(args => args.slice(0, 2)), [['sts', 'get-caller-identity']]);
    const success = invoke(target.account_id, 'Success');
    assert.equal(success.result.status, 0, success.result.stderr);
    assert.equal(success.calls.filter(args => args[1] === 'put-object').length, 4);
    for (const args of success.calls.filter(args => args[1] === 'put-object')) {
      assert.equal(args[args.indexOf('--if-none-match') + 1], '*');
      assert.equal(args[args.indexOf('--expected-bucket-owner') + 1], target.account_id);
      assert.match(args[args.indexOf('--key') + 1], /^releases\/[a-f0-9]{64}\/[a-f0-9-]{36}\//);
    }
    assert.deepEqual(success.calls.at(-2)?.slice(0, 2), ['ssm', 'send-command']);
    assert.deepEqual(success.calls.at(-1)?.slice(0, 2), ['ssm', 'list-command-invocations']);
    const failed = invoke(target.account_id, 'Failed');
    assert.notEqual(failed.result.status, 0);
    assert.match(failed.result.stderr, /SSM deployment failed/);
    writeFileSync(join(candidate, 'SHA256SUMS'), 'tampered');
    const tampered = invoke(target.account_id, 'Success');
    assert.notEqual(tampered.result.status, 0);
    assert.equal(tampered.calls.length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
