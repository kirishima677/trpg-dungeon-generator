import { test } from 'node:test';
import assert from 'node:assert/strict';
import domainReview from '../../tools/quality/fixtures/complexity-history/domain-review.json' with { type: 'json' };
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
  const result = summarizeComplexity(metrics([1, 5, 14, 15, 16, 101])).scopes.production;
  assert.equal(result.cyclomatic.aboveThreshold.count, 2);
  assert.equal(result.cyclomatic.aboveThreshold.percentage, 100 * 2 / 6);
  assert.equal(result.cyclomatic.distribution.reduce((n, row) => n + row.count, 0), 6);
  assert.equal(result.cognitivePositive.count, 2);
  assert.equal(result.cognitiveAllFunctionPercentiles, null);
});

test('report comparison skips missing or mismatched tools explicitly', () => {
  assert.equal(compareReportComplexity({}, {}, true).status, 'not-evaluated');
  const report = { tools: [{ id: 'complexity', status: 'findings-detected', metrics: metrics([2, 5]) }] };
  assert.equal(compareReportComplexity(report, report, false).status, 'not-evaluated');
  assert.equal(compareReportComplexity(report, report, true).status, 'evaluated');
  const partial = { tools: [{ ...report.tools[0], status: 'timeout' }] };
  assert.equal(compareReportComplexity(report, partial, true).status, 'not-evaluated');
});

test('coordinate extraction preserves colliding callback names and rejects missing values', () => {
  const rows = [4, 20].map(column => ({ path: 'src/a.ts', symbol: 'callback', line: 10, column, ruleId: 'complexity', message: 'Function has a complexity of 2. Maximum allowed is 0.' }));
  const actual = complexityValues(rows, 'complexity');
  assert.deepEqual(actual.map(row => row.column), [4, 20]);
  assert.equal(actual.length, 2);
  assert.throws(() => complexityValues([{ ...rows[0], message: 'unsupported message' }], 'complexity'), /unavailable/);
});

test('nearest ranks on small unsorted, constant, empty and outlier populations match hand counts', () => {
  const cases = [
    { input: [], expected: { rank: null, value: null } },
    { input: [8], expected: { rank: 1, value: 8 } },
    { input: [9, 3], expected: { rank: 2, value: 9 } },
    { input: [7, 7, 7], expected: { rank: 3, value: 7 } },
    { input: [101, ...Array.from({ length: 19 }, () => 2)], expected: { rank: 19, value: 2 } },
  ];
  for (const { input, expected } of cases)
    assert.deepEqual(summarizeComplexity(metrics(input)).scopes.production.cyclomatic.p95, expected);
  const shrinking = compareComplexity(metrics(cases[4].input), metrics([9, 3])).scopes.production;
  assert.equal(shrinking.functionDelta, -18);
  assert.deepEqual(shrinking.p95Boundary, {
    beforeRank: 19, afterRank: 2, beforeValue: 2, afterValue: 9, afterAtMostBeforeValue: 0,
  });
});

test('historical 04-A replay reproduces the p95 increase, maximum drop, fixed cohort and positive Cognitive population', () => {
  /** @param {Record<string, number>} histogram */
  const expand = histogram => Object.entries(histogram).flatMap(([value, count]) =>
    Array.from({ length: count }, () => ({ path: 'src/replayed.ts', value: Number(value) })));
  /** @param {typeof domainReview.before.scoreHistogram | typeof domainReview.after.scoreHistogram} histogram */
  const population = histogram => ({
    cyclomatic: expand(histogram.cyclomatic), cognitiveAboveZero: expand(histogram.cognitiveAboveZero),
  });
  /** @param {ReturnType<typeof summarizeComplexity>['scopes'][string]} scope */
  const visible = scope => {
    assert.ok(scope);
    const select = (/** @type {typeof scope.cognitivePositive} */ metric) => ({
      n: metric.count, sum: metric.total, p95: metric.p95.value,
      p99: metric.p99.value, max: metric.max, above15: metric.aboveThreshold.count,
    });
    return { cc: { ...select(scope.cyclomatic), adjusted: scope.cyclomatic.adjustedTotal },
      cognitive: select(scope.cognitivePositive) };
  };
  for (const row of [domainReview.before, domainReview.after]) {
    const scope = summarizeComplexity(population(row.scoreHistogram)).scopes.production;
    assert.deepEqual(visible(scope), { cc: row.expected.cyclomatic, cognitive: row.expected.cognitiveAboveZero });
    const fixed = summarizeComplexity({ cyclomatic: expand(row.scoreHistogram.fixedCyclomatic),
      cognitiveAboveZero: [] }).scopes.production;
    const { adjusted, ...fixedCC } = visible(fixed).cc;
    assert.equal(adjusted, fixedCC.sum - fixedCC.n);
    assert.deepEqual(fixedCC, row.expected.fixedCyclomatic);
  }
  const comparison = compareComplexity(population(domainReview.before.scoreHistogram),
    population(domainReview.after.scoreHistogram)).scopes.production;
  assert.deepEqual(comparison.p95Boundary, domainReview.expectedP95Boundary);
  assert.equal(comparison.maxDelta, -98);
  assert.equal(comparison.adjustedDelta, 1);
});
