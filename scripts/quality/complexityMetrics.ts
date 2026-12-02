import { measured } from './artifactContracts.ts';

/** Observational summaries of existing ESLint/SonarJS results. No gate or threshold policy. */
type Measurement = { path: string; value: number };
const threshold = 15;
const bands = [[1, 1], [2, 5], [6, 10], [11, 15], [16, 20], [21, 30], [31, 50], [51, 100], [101, Infinity]] as const;

function measurements(value: unknown): Measurement[] {
  if (!Array.isArray(value)) throw new Error('Complexity measurement array is unavailable');
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object' || !('path' in item) || !('value' in item))
      throw new Error('Malformed complexity measurement');
    const { path, value: score } = item;
    if (typeof path !== 'string' || !path || typeof score !== 'number' || !Number.isSafeInteger(score) || score < 1)
      throw new Error('Complexity requires a path and a positive safe integer');
    return { path, value: score };
  });
}

function statistics(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b), count = sorted.length;
  const percentile = (p: number) => ({ rank: count ? Math.ceil(p * count) : null, value: count ? sorted[Math.ceil(p * count) - 1] ?? null : null });
  const total = sorted.reduce((n, value) => n + value, 0);
  const exceeded = sorted.filter(value => value > threshold).length;
  return {
    count, total, mean: count ? total / count : null,
    median: count ? ((sorted[Math.floor((count - 1) / 2)] ?? 0) + (sorted[Math.floor(count / 2)] ?? 0)) / 2 : null,
    p75: percentile(.75), p90: percentile(.90), p95: percentile(.95), p99: percentile(.99),
    max: sorted.at(-1) ?? null,
    aboveThreshold: { threshold, count: exceeded, percentage: count ? 100 * exceeded / count : null },
    distribution: bands.map(([min, max]) => ({ band: max === Infinity ? '101+' : min === max ? String(min) : `${min}-${max}`, count: sorted.filter(value => value >= min && value <= max).length })),
  };
}

const scopes: readonly [string, (path: string) => boolean][] = [
  ['production', p => p.startsWith('src/')],
  ['application', p => p.startsWith('src/application/')],
  ['repository', p => p.startsWith('src/repository/')],
  ['generator', p => p.startsWith('src/model/generation/')],
  ['tests', p => /^(tests|e2e)\//.test(p)],
  ['tooling', p => !/^(src|tests|e2e)\//.test(p)],
];

function scopeSummary(cyclomatic: Measurement[], cognitive: Measurement[]) {
  const cc = statistics(cyclomatic.map(row => row.value));
  return {
    filesWithFunctions: new Set(cyclomatic.map(row => row.path)).size,
    cyclomatic: { ...cc, adjustedTotal: cc.total - cc.count },
    cognitivePositive: statistics(cognitive.map(row => row.value)),
    cognitiveAllFunctionMean: null,
    cognitiveAllFunctionPercentiles: null,
  };
}

function populations(value: unknown) {
  if (!value || typeof value !== 'object' || !('cyclomatic' in value) || !('cognitiveAboveZero' in value))
    throw new Error('Both complexity populations are required');
  return { cyclomatic: measurements(value.cyclomatic), cognitive: measurements(value.cognitiveAboveZero) };
}

function summarizePopulations({ cyclomatic, cognitive }: ReturnType<typeof populations>) {
  const grouped: Partial<Record<string, ReturnType<typeof scopeSummary>>> = {};
  for (const [name, includes] of scopes)
    grouped[name] = scopeSummary(cyclomatic.filter(row => includes(row.path)), cognitive.filter(row => includes(row.path)));
  return {
    schemaVersion: 1,
    definitions: {
      source: 'Existing ESLint classic CC and SonarJS own-function positive scores',
      percentiles: 'nearest rank; even median averages middle values',
      adjusted: 'sum(CC - 1); not total execution paths or essential complexity',
      threshold: 'strictly >15; observational, not a gate',
      cognitive: 'positive-only population; all-function statistics unavailable',
      scopes: 'production includes application/repository/generator; views overlap',
    },
    scopes: grouped,
  };
}

export function summarizeComplexity(value: unknown) {
  return summarizePopulations(populations(value));
}

function delta(before: number | null, after: number | null) {
  return before === null || after === null ? null : after - before;
}

function increased(before: number | null, after: number | null) {
  return before !== null && after !== null && after > before;
}

function compareScope(
  left: ReturnType<typeof scopeSummary>, right: ReturnType<typeof scopeSummary>,
  afterRows: Measurement[], includes: (path: string) => boolean,
) {
  const l = left.cyclomatic, r = right.cyclomatic;
  return {
    functionDelta: r.count - l.count, totalDelta: r.total - l.total,
    baseValueDelta: r.count - l.count, adjustedDelta: r.adjustedTotal - l.adjustedTotal,
    p95Delta: delta(l.p95.value, r.p95.value), p99Delta: delta(l.p99.value, r.p99.value),
    maxDelta: delta(l.max, r.max), thresholdDelta: r.aboveThreshold.count - l.aboveThreshold.count,
    cognitivePositiveTotalDelta: right.cognitivePositive.total - left.cognitivePositive.total,
    p95Boundary: {
      beforeRank: l.p95.rank, afterRank: r.p95.rank, beforeValue: l.p95.value, afterValue: r.p95.value,
      afterAtMostBeforeValue: l.p95.value === null ? null : afterRows.filter(row => includes(row.path) && row.value <= (l.p95.value ?? -1)).length,
    },
    investigationTriggers: {
      adjustedIncreased: r.adjustedTotal > l.adjustedTotal,
      p95Increased: increased(l.p95.value, r.p95.value), p99Increased: increased(l.p99.value, r.p99.value),
      maxIncreased: increased(l.max, r.max), thresholdCountIncreased: r.aboveThreshold.count > l.aboveThreshold.count,
      cognitivePositiveTotalIncreased: right.cognitivePositive.total > left.cognitivePositive.total,
    },
  };
}

export function compareComplexity(before: unknown, after: unknown) {
  const b = summarizeComplexity(before);
  const afterRows = populations(after);
  const a = summarizePopulations(afterRows);
  const comparison: Record<string, ReturnType<typeof compareScope>> = {};
  for (const [name, includes] of scopes) {
    const left = b.scopes[name], right = a.scopes[name];
    if (!left || !right) throw new Error('Complexity scope is unavailable');
    comparison[name] = compareScope(left, right, afterRows.cyclomatic, includes);
  }
  return { schemaVersion: 1, scopes: comparison, lineage: { status: 'not-evaluated', reason: 'Use path/line/column, Git and AST evidence; summaries do not establish function identity.' } };
}

function reportMetrics(report: unknown): unknown {
  if (!report || typeof report !== 'object' || !('tools' in report) || !Array.isArray(report.tools)) return undefined;
  const entries: unknown[] = report.tools;
  for (const entry of entries)
    if (entry && typeof entry === 'object' && 'id' in entry && entry.id === 'complexity'
      && 'status' in entry && measured(entry.status) && 'metrics' in entry) return entry.metrics;
  return undefined;
}

/** Missing tools or unequal comparison conditions are not successful zero measurements. */
export function compareReportComplexity(before: unknown, after: unknown, comparable: boolean) {
  if (!comparable) return { status: 'not-evaluated', reason: 'Tool/configuration/scope differs' };
  const left = reportMetrics(before), right = reportMetrics(after);
  if (left === undefined || right === undefined) return { status: 'not-evaluated', reason: 'Complexity tool output is unavailable' };
  return { status: 'evaluated', ...compareComplexity(left, right) };
}

/** Keep source coordinates: symbols and lines alone can collide for callbacks. */
export function complexityValues(value: unknown, rule: string) {
  if (!Array.isArray(value)) throw new Error('Complexity findings are unavailable');
  const entries: unknown[] = value;
  const output: { path: string; symbol: string | null; line: number | null; column: number | null; value: number }[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || !('ruleId' in entry)) throw new Error('Malformed complexity finding');
    if (entry.ruleId !== rule) continue;
    if (!('path' in entry) || typeof entry.path !== 'string' || !('message' in entry) || typeof entry.message !== 'string')
      throw new Error('Complexity finding lacks source or message');
    const number = entry.message.match(/complexity of (\d+)|from (\d+) to/)?.slice(1).find(Boolean);
    if (!number) throw new Error('Complexity value is unavailable');
    output.push({
      path: entry.path, symbol: 'symbol' in entry && typeof entry.symbol === 'string' ? entry.symbol : null,
      line: 'line' in entry && typeof entry.line === 'number' ? entry.line : null,
      column: 'column' in entry && typeof entry.column === 'number' ? entry.column : null,
      value: Number(number),
    });
  }
  return output;
}

/** Raw populations and their supplemental summaries share one extraction path. */
export function complexityMetricOutput(findings: unknown) {
  const populations = {
    cyclomatic: complexityValues(findings, 'complexity'),
    cognitiveAboveZero: complexityValues(findings, 'sonarjs/cognitive-complexity'),
  };
  return { ...populations, cognitiveThreshold: 0, cognitiveAllFunctionMean: null, summary: summarizeComplexity(populations) };
}
