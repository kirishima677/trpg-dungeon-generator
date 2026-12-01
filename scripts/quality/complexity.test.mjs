import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeComplexity, compareComplexity, compareReportComplexity, complexityValues } from './complexityMetrics.ts';

/** @param {number[]} values */
const records = values => values.map(value => ({ path: 'src/application/example.ts', value }));
/** @param {number[]} values */
const metrics = values => ({ cyclomatic: records(values), cognitiveAboveZero: records([2, 7]) });

test('a split adds base CC without inventing new decision elements', () => {
  const result = compareComplexity(metrics([5]), metrics([2, 4])).scopes.production;
  assert.equal(result.functionDelta, 1);
  assert.equal(result.totalDelta, 1);
  assert.equal(result.adjustedDelta, 0);
  assert.equal(result.investigationTriggers.adjustedIncreased, false);
});

test('nearest-rank boundaries explain a changed p95 instead of assuming regression', () => {
  const oldValues = [...Array.from({ length: 19 }, () => 9), 10];
  const newValues = [...oldValues, 10];
  const result = compareComplexity(metrics(oldValues), metrics(newValues)).scopes.production;
  assert.deepEqual(result.p95Boundary, { beforeRank: 19, afterRank: 20, beforeValue: 9, afterValue: 10, afterAtMostBeforeValue: 19 });
  assert.equal(result.investigationTriggers.p95Increased, true);
});

test('production, test and tooling scopes stay distinct and do not mutate inputs', () => {
  const value = { cyclomatic: [{ path: 'src/repository/a.ts', value: 16 }, { path: 'tests/a.test.ts', value: 80 }, { path: 'scripts/a.mjs', value: 5 }], cognitiveAboveZero: [] };
  const before = structuredClone(value), result = summarizeComplexity(value);
  assert.equal(result.scopes.production.cyclomatic.total, 16);
  assert.equal(result.scopes.repository.cyclomatic.aboveThreshold.count, 1);
  assert.equal(result.scopes.tests.cyclomatic.total, 80);
  assert.equal(result.scopes.tooling.cyclomatic.total, 5);
  assert.deepEqual(value, before);
});

test('legitimately empty scopes have null percentiles, while unavailable input is rejected', () => {
  const result = summarizeComplexity({ cyclomatic: [], cognitiveAboveZero: [] });
  assert.equal(result.scopes.production.cyclomatic.count, 0);
  assert.equal(result.scopes.production.cyclomatic.p95.value, null);
  assert.equal(result.scopes.production.cognitiveAllFunctionMean, null);
  assert.throws(() => summarizeComplexity({}), /required/);
  assert.throws(() => summarizeComplexity({ cyclomatic: null, cognitiveAboveZero: [] }), /unavailable/);
});

test('invalid scores are not converted into successful zero findings', () => {
  for (const value of [NaN, -1, 0, 1.5, Infinity]) assert.throws(() => summarizeComplexity({ cyclomatic: records([value]), cognitiveAboveZero: [] }), /positive safe integer/);
  assert.throws(() => summarizeComplexity({ cyclomatic: [{}], cognitiveAboveZero: [] }), /Malformed/);
});

test('threshold counts use strict greater-than and retain full distributions', () => {
  const result = summarizeComplexity(metrics([1, 5, 15, 16, 101])).scopes.production;
  assert.equal(result.cyclomatic.aboveThreshold.count, 2);
  assert.equal(result.cyclomatic.aboveThreshold.percentage, 40);
  assert.equal(result.cyclomatic.distribution.reduce((n, row) => n + row.count, 0), 5);
  assert.equal(result.cognitivePositive.count, 2);
  assert.equal(result.cognitiveAllFunctionPercentiles, null);
});

test('report comparison skips missing or mismatched tools explicitly', () => {
  assert.equal(compareReportComplexity({}, {}, true).status, 'not-evaluated');
  const report = { tools: [{ id: 'complexity', metrics: metrics([2, 5]) }] };
  assert.equal(compareReportComplexity(report, report, false).status, 'not-evaluated');
  assert.equal(compareReportComplexity(report, report, true).status, 'evaluated');
});

test('coordinate extraction preserves colliding callback names and rejects missing values', () => {
  const rows = [4, 20].map(column => ({ path: 'src/a.ts', symbol: 'callback', line: 10, column, ruleId: 'complexity', message: 'Function has a complexity of 2. Maximum allowed is 0.' }));
  const actual = complexityValues(rows, 'complexity');
  assert.deepEqual(actual.map(row => row.column), [4, 20]);
  assert.equal(actual.length, 2);
  assert.throws(() => complexityValues([{ ...rows[0], message: 'unsupported message' }], 'complexity'), /unavailable/);
});
