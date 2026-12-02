import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareFindings,
  evaluateGate,
  findingResolutionScope,
  statusOf,
  finding,
  result,
  execute,
} from './core.mjs';

const f = (fingerprint, gate = 'mandatory', severity = 'high') => ({
  fingerprint,
  gate,
  severity,
  path: 'src/example.ts',
  tool: 'test',
  ruleId: 'example',
});
const tool = (findings = [], status = 'success', mode = 'mandatory') => ({
  id: 'test',
  status,
  mode,
  findings,
  evaluatedPaths: ['src/example.ts'],
});
/** @param {unknown[]} findings */
const baseline = (findings) => ({
  schemaVersion: 1,
  configurationFingerprint: 'config',
  findings,
});

test('gate fails closed on absent baseline, mandatory failure, timeout, unavailability, or changed configuration', () => {
  for (const state of [
    'execution-error',
    'configuration-error',
    'unavailable',
    'skipped',
    'timeout',
    'unsupported',
  ])
    assert.equal(
      evaluateGate([tool([], state)], baseline([]), 'config').passed,
      false,
    );
  assert.equal(evaluateGate([tool()], null, 'config').passed, false);
  assert.equal(evaluateGate([tool()], baseline([]), 'changed').passed, false);
});
test('identity ratchet rejects replacing one violation with another despite the same count', () => {
  const r = evaluateGate([tool([f('new')])], baseline([f('old')]), 'config');
  assert.equal(r.passed, false);
  assert.equal(r.findings[0].baselineStatus, 'new');
  assert.equal(r.resolved[0].fingerprint, 'old');
});
test('existing identities pass; resolved and changed severity are explicit; duplicate occurrences are not collapsed', () => {
  assert.equal(
    evaluateGate([tool([f('a')])], baseline([f('a')]), 'config').passed,
    true,
  );
  assert.equal(compareFindings([], [f('a')]).resolved.length, 1);
  assert.equal(
    evaluateGate([tool([f('a'), f('a')])], baseline([f('a')]), 'config').passed,
    false,
  );
  assert.equal(
    compareFindings([f('a', 'mandatory', 'critical')], [f('a')]).changedSeverity
      .length,
    1,
  );
});
test('only successful unique evidence for the applicable paths can resolve baseline findings', () => {
  const old = f('observed');
  const otherPath = { ...f('excluded'), path: 'src/excluded.ts' };
  const otherTool = { ...f('unrun'), tool: 'markdownlint', path: 'README.md' };
  const input = baseline([old, old, otherPath, otherTool]);
  const gate = evaluateGate([tool([old], 'findings-detected')], input, 'config');
  assert.equal(gate.passed, true);
  assert.equal(gate.findings[0].baselineStatus, 'existing');
  assert.deepEqual(gate.resolved.map(finding => finding.fingerprint), ['observed']);
  assert.deepEqual(evaluateGate([tool()], input, 'config').resolved.map(finding => finding.fingerprint), ['observed', 'observed']);

  for (const tools of [
    [],
    [tool([], 'execution-error')],
    [tool([], 'configuration-error')],
    [tool([], 'timeout')],
    [tool([], 'unavailable')],
    [{ ...tool(), evaluatedPaths: undefined }],
    [{ ...tool(), evaluatedPaths: [] }],
    [tool(), tool()],
  ]) {
    assert.deepEqual(evaluateGate(tools, input, 'config').resolved, [], JSON.stringify(tools));
  }
  const incompatible = evaluateGate([tool([old], 'findings-detected')], input, 'changed');
  assert.equal(incompatible.passed, false);
  assert.equal(incompatible.findings[0].baselineStatus, 'unknown');
  assert.deepEqual(incompatible.resolved, []);
});
test('saved report comparison requires current file evidence from the correct producer', () => {
  const tsFinding = { ...f('strict'), gate: 'advisory', tool: 'typescript' };
  const docFinding = { ...f('doc'), tool: 'markdownlint', path: 'README.md' };
  const before = [tsFinding, docFinding];
  const compiler = { ...tool(), id: 'typescript' };
  const markdown = { ...tool(), id: 'markdownlint', evaluatedPaths: undefined };
  assert.deepEqual(compareFindings([], before, findingResolutionScope([compiler, markdown], true)).resolved, []);
  const resolved = compareFindings([], before, findingResolutionScope([
    { ...compiler, id: 'strict-options-probe', mode: 'advisory' },
    { ...markdown, evaluatedPaths: ['README.md'] },
  ], true)).resolved;
  assert.deepEqual(resolved.map(finding => finding.fingerprint), ['strict', 'doc']);
});
test('advisory findings and optional tool failure never change mandatory verdict but stay visible', () => {
  const r = evaluateGate(
    [
      tool([f('a', 'advisory')], 'findings-detected', 'advisory'),
      tool([], 'unavailable', 'advisory'),
    ],
    baseline([]),
    'config',
  );
  assert.equal(r.passed, true);
  assert.equal(r.findings[0].baselineStatus, 'new');
});
test('tool exit states do not invent success or zero metrics', () => {
  assert.equal(
    statusOf({ exitCode: null, error: 'spawn ENOENT' }),
    'unavailable',
  );
  assert.equal(statusOf({ exitCode: null, error: 'ETIMEDOUT' }), 'timeout');
  assert.equal(statusOf({ exitCode: 2 }), 'execution-error');
  assert.equal(
    result(
      { id: 'x', exitCode: 0, stdout: '', stderr: '' },
      { findings: [f('a')] },
    ).status,
    'findings-detected',
  );
});
test('fingerprint ignores line movement when semantic identity is supplied and distinguishes import targets', () => {
  const a = finding({
    tool: 'dependency',
    ruleId: 'forbidden',
    path: 'src/a.ts',
    line: 1,
    message: 'old',
    identity: { to: 'b' },
  });
  const b = finding({
    tool: 'dependency',
    ruleId: 'forbidden',
    path: 'src/a.ts',
    line: 90,
    message: 'new',
    identity: { to: 'b' },
  });
  const c = finding({
    tool: 'dependency',
    ruleId: 'forbidden',
    path: 'src/a.ts',
    line: 1,
    message: 'old',
    identity: { to: 'c' },
  });
  assert.equal(a.fingerprint, b.fingerprint);
  assert.notEqual(a.fingerprint, c.fingerprint);
});
test('SCC analysis detects directed cycles, self-loops and isolated acyclic chains', async () => {
  const { strongComponents } = await import('./core.mjs');
  assert.deepEqual(
    strongComponents([
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
      { from: 'c', to: 'c' },
      { from: 'd', to: 'e' },
    ]),
    [['a', 'b'], ['c']],
  );
});
test('metric comparison keeps absent values null and CSV preserves quotes', async () => {
  const { metricChanges, csvCell } = await import('./core.mjs');
  assert.deepEqual(
    metricChanges({ lines: 10, branch: null }, { lines: 12, branch: 7 }),
    [
      { path: 'lines', before: 10, after: 12, delta: 2 },
      { path: 'branch', before: null, after: 7, delta: null },
    ],
  );
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
});
test('source fingerprints distinguish different operations on the same identifier and preserve string content', async () => {
  const { mkdtempSync, writeFileSync, rmSync, mkdirSync } = await import(
    'node:fs'
  );
  const { resolve } = await import('node:path');
  const { cache } = await import('./core.mjs');
  mkdirSync(cache, { recursive: true });
  const directory = mkdtempSync(resolve(cache, 'fingerprint-'));
  const path = resolve(directory, 'example.ts');
  const source =
    'export function example() {\n  sink("first value");\n  sink("second value");\n}\n';
  try {
    writeFileSync(path, source);
    const a = finding({
      tool: 'lint',
      ruleId: 'unsafe',
      path,
      line: 2,
      column: 3,
      message: 'bad',
    });
    const b = finding({
      tool: 'lint',
      ruleId: 'unsafe',
      path,
      line: 3,
      column: 3,
      message: 'bad',
    });
    assert.notEqual(a.fingerprint, b.fingerprint);
    writeFileSync(path, '\n\n' + source);
    const moved = finding({
      tool: 'lint',
      ruleId: 'unsafe',
      path,
      line: 4,
      column: 3,
      message: 'bad',
    });
    assert.equal(a.fingerprint, moved.fingerprint);
    writeFileSync(path, source.replace('first value', 'first  value'));
    const changed = finding({
      tool: 'lint',
      ruleId: 'unsafe',
      path,
      line: 2,
      column: 3,
      message: 'bad',
    });
    assert.notEqual(a.fingerprint, changed.fingerprint);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
test('bundle analysis restores NODE_ENV so later analyzers retain their intended scope', async () => {
  const { bundle } = await import('./analyses.mjs');
  const previous = process.env.NODE_ENV;
  try {
    delete process.env.NODE_ENV;
    const measured = await bundle();
    assert.equal(measured.status, 'success', measured.error);
    assert.equal(process.env.NODE_ENV, undefined);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
test('Markdown exceptions stay with their section, not merely the per-file violation count', async () => {
  const { documentContext } = await import('./core.mjs');
  const a = '# One\n\n**Impact**\n\nBody.\n';
  const b = '# Two\n\n**Impact**\n\nBody.\n';
  const fields = {
    tool: 'markdownlint',
    ruleId: 'MD036',
    path: 'docs/example.md',
    severity: 'low',
    gate: 'mandatory',
    message: 'Emphasis',
  };
  const old = finding({ ...fields, identity: documentContext(a, 3) });
  const replaced = finding({ ...fields, identity: documentContext(b, 3) });
  assert.notEqual(old.fingerprint, replaced.fingerprint);
  assert.equal(
    evaluateGate([tool([replaced])], baseline([old]), 'config').passed,
    false,
  );
  assert.deepEqual(documentContext(a, 3), documentContext('\n' + a, 4));
});

test('baseline shape is required even when the current tool reports zero findings', () => {
  for (const invalid of [
    { configurationFingerprint: 'config' },
    { ...baseline([]), schemaVersion: 2 },
    { ...baseline([]), findings: null },
    baseline([{}]),
  ]) {
    const gate = evaluateGate([tool()], invalid, 'config');
    assert.equal(gate.passed, false);
    assert.deepEqual(gate.errors, ['mandatory baseline malformed']);
  }
  assert.equal(evaluateGate([tool()], baseline([]), 'config').passed, true);
});

test('real child process failures preserve executable, timeout, signal and exit distinctions', () => {
  const missing = execute('control-executable', 'missing-phase07-tool-command');
  const timeout = execute('control-timeout', process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { timeout: 200 });
  const signal = execute('control-signal', process.execPath, ['-e', 'process.kill(process.pid, "SIGTERM")']);
  const findings = execute('control-findings', process.execPath, ['-e', 'process.exitCode = 1']);
  assert.equal(statusOf(missing), 'unavailable');
  assert.equal(statusOf(timeout), 'timeout');
  assert.equal(statusOf(signal), 'execution-error');
  assert.equal(statusOf(findings), 'execution-error');
  const classified = result(findings, {
    status: statusOf(findings, [0, 1]), findings: [f('detected')],
  });
  assert.equal(classified.status, 'findings-detected');
  for (const failed of [missing, timeout, signal]) {
    const evidence = result(failed, { evaluatedPaths: ['src/example.ts'] });
    assert.equal(evidence.evaluatedPaths, undefined);
    const gate = evaluateGate([{ ...evidence, id: 'test' }], baseline([f('observed')]), 'config');
    assert.deepEqual(gate.resolved, []);
  }
});
