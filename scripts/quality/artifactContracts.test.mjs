import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import YAML from 'yaml';
import { checkedComparisonReport, checkedToolResults, compatibleMeasurements, matchingGolden, requiredResultFailures } from './artifactContracts.ts';
import { checkWorkflows, hasRequiredQualityGroups } from './workflows.mjs';

const tool = { id: 'complexity', mode: 'advisory', status: 'success', version: '1.0', metrics: {} };
const source = {
  schemaVersion: 1, commit: 'before', analysisScopeFingerprint: 'scope',
  configuration: { fingerprint: 'config' }, findings: [], tools: [tool],
};

test('comparison separates measured zero from broken, unsupported, partial and different equipment', () => {
  const before = checkedComparisonReport(source);
  assert.equal(compatibleMeasurements(before, checkedComparisonReport({ ...source, commit: 'after' })), true);
  for (const after of [
    { ...source, analysisScopeFingerprint: 'different' },
    { ...source, configuration: { fingerprint: 'changed' } },
    { ...source, tools: [{ ...tool, version: '2.0' }] },
    ...['timeout', 'unsupported', 'unavailable', 'skipped', 'execution-error'].map(status =>
      ({ ...source, tools: [{ ...tool, status }] })),
  ]) {
    assert.equal(compatibleMeasurements(before, checkedComparisonReport(after)), false);
  }
  for (const invalid of [
    null, {}, { ...source, schemaVersion: 2 }, { ...source, findings: null },
    { ...source, tools: [] }, { ...source, tools: [tool, tool] },
    { ...source, tools: [{ ...tool, metrics: null }] },
    { ...source, tools: [{ ...tool, evaluatedPaths: [null] }] },
  ]) {
    assert.throws(() => checkedComparisonReport(invalid), /quality report/i);
  }
});

test('tool evidence must be complete before the runner can publish success', () => {
  const complete = { ...tool, elapsedMs: 0, findings: [] };
  assert.deepEqual(checkedToolResults(complete), [complete]);
  for (const invalid of [null, [], tool, { ...complete, elapsedMs: -1 },
    { ...complete, elapsedMs: NaN }, { ...complete, findings: [{ fingerprint: '' }] },
    { ...complete, evaluatedPaths: 'README.md' }]) {
    assert.throws(() => checkedToolResults(invalid), /incomplete evidence/);
  }
});

test('a required result must appear exactly once with mandatory status', () => {
  const mandatory = { id: 'regression', mode: 'mandatory' };
  assert.deepEqual(requiredResultFailures([mandatory], ['regression']), []);
  assert.deepEqual(requiredResultFailures([], ['regression']), ['missing mandatory result: regression']);
  assert.deepEqual(requiredResultFailures([tool], ['complexity']), ['missing mandatory result: complexity']);
  assert.deepEqual(requiredResultFailures([mandatory, mandatory], ['regression']), ['duplicate mandatory result: regression']);
});

test('the independent group contract rejects missing, repeated and unknown CI groups', () => {
  const expected = ['code', 'tests', 'regression', 'build', 'browser', 'docs'];
  const original = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const workflow = YAML.parse(original);
  const dir = mkdtempSync(join(tmpdir(), 'quality-workflow-input-'));
  const workflows = join(dir, '.github', 'workflows');
  try {
    mkdirSync(workflows, { recursive: true });
    const path = join(workflows, 'ci.yml');
    writeFileSync(path, original);
    assert.deepEqual(checkWorkflows(dir), []);
    assert.equal(hasRequiredQualityGroups(expected), true);
    for (const groups of [expected.slice(1), [...expected.slice(1), 'tests'], [...expected.slice(1), 'unknown']]) {
      assert.equal(hasRequiredQualityGroups(groups), false);
      workflow.jobs.checks.strategy.matrix.group = groups;
      writeFileSync(path, YAML.stringify(workflow));
      assert.ok(checkWorkflows(dir).some(finding => finding.ruleId === 'missing-required-group'));
    }
    workflow.jobs.checks.strategy.matrix.group = expected;
    workflow.jobs.gate.steps[0].run = 'exit 0';
    writeFileSync(path, YAML.stringify(workflow));
    assert.ok(checkWorkflows(dir).some(finding => finding.ruleId === 'aggregate-failure-policy'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the gate CLI rejects unregistered and missing group arguments before running checks', () => {
  for (const args of [['--group', 'unknown'], ['--group']]) {
    const run = spawnSync(process.execPath, ['scripts/quality/run.mjs', 'gate', ...args], {
      encoding: 'utf8', timeout: 10000,
    });
    assert.equal(run.status, 1, run.stderr);
    assert.match(run.stderr, /Unknown or unsupported mandatory group/);
    assert.equal(run.stdout, '');
  }
});

test('golden evidence rejects stale commits, partial results, missing files and guessed fingerprints', () => {
  const baseline = { fingerprint: 'recorded' };
  const complete = {
    schemaVersion: 1, commit: 'current', equal: true,
    expectedFingerprint: 'recorded', actualFingerprint: 'recorded', differences: [],
  };
  assert.equal(matchingGolden(complete, baseline, 'current'), true);
  for (const invalid of [
    undefined, null, { equal: true }, { ...complete, commit: 'previous' },
    { ...complete, schemaVersion: 2 }, { ...complete, equal: false },
    { ...complete, expectedFingerprint: 'other' }, { ...complete, actualFingerprint: 'other' },
    { ...complete, differences: ['changed case'] },
  ]) {
    assert.equal(matchingGolden(invalid, baseline, 'current'), false);
  }
  assert.equal(matchingGolden(complete, null, 'current'), false);
});

test('compare CLI overwrites stale success evidence when JSON fails to parse', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quality-compare-input-'));
  const before = join(dir, 'before.json');
  const after = join(dir, 'after.json');
  try {
    writeFileSync(before, JSON.stringify(source));
    writeFileSync(after, '{"schemaVersion":1,');
    writeFileSync(join(dir, 'comparison.json'), '{"comparable":true}');
    writeFileSync(join(dir, 'complexity-comparison.json'), '{"status":"evaluated"}');
    const run = spawnSync(process.execPath, ['scripts/quality/run.mjs', 'compare', '--before', before, '--after', after], {
      env: { ...process.env, QUALITY_OUT: dir },
      encoding: 'utf8', timeout: 10000,
    });
    assert.equal(run.status, 2, run.stderr);
    assert.match(readFileSync(join(dir, 'comparison.json'), 'utf8'), /"comparable": false/);
    assert.match(readFileSync(join(dir, 'complexity-comparison.json'), 'utf8'), /"status": "not-evaluated"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
