import { compareReportComplexity } from './complexityMetrics.ts';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkedComparisonReport, checkedToolResults, compatibleMeasurements, matchingGolden } from './artifactContracts.ts';
import {
  compiler,
  eslint,
  dependencies,
  madgeAnalysis,
  unused,
  duplicates,
  semgrep,
} from './adapters.mjs';
import { documents, markdown } from './documents.mjs';
import { hasRequiredQualityGroups } from './workflows.mjs';
import { coverage } from './coverage.mjs';
import {
  loc,
  bundle,
  hotspots,
  codeql,
  externalLinks,
  npmAudit,
  prose,
} from './analyses.mjs';
import {
  execute,
  result,
  root,
  cache,
  save,
  read,
  git,
  report,
  configuration,
  compareFindings,
  findingResolutionScope,
  metricChanges,
} from './core.mjs';

const mode = process.argv[2] ?? 'fast';
const start = performance.now();
const baselinePath = 'reports/quality/baseline/quality-baseline.json';
/** @type {import('./artifactContracts.ts').ToolEvidence[]} */
const tools = [];
let mandatoryPhase = ['gate', 'fast', 'baseline', 'full'].includes(mode);
const command = (id, args, mode = 'mandatory', timeout = 300000, env = {}) =>
  result(execute(id, args[0], args.slice(1), { timeout, env }), { mode });
/** @param {() => unknown} fn */
async function add(fn) {
  let outputs;
  try {
    outputs = checkedToolResults(await fn());
  } catch (error) {
    outputs = [{
      id: fn.name || 'adapter',
      status: 'execution-error',
      mode: mandatoryPhase ? 'mandatory' : 'advisory',
      exitCode: null,
      elapsedMs: 0,
      error: String(error),
      findings: [],
      metrics: {},
    }];
  }
  for (const output of outputs) {
    tools.push(output);
    save(`tools/${output.id}.json`, output);
    console.log(
      `${output.id}: ${output.status} (${output.findings.length} findings; ${Math.round(output.elapsedMs)}ms)`,
    );
  }
}
/** @returns {unknown} Raw command output is recorded by the runner. */
function qualityUnitTests() {
  return command('quality-unit-tests', ['node', '--test', 'scripts/quality/core.test.mjs', 'scripts/quality/complexity.test.mjs', 'scripts/quality/artifactContracts.test.mjs']);
}

// Expected results are declared with each group, independently of what its runner emits.
const stages = {
  code: {
    required: ['source-typecheck', 'typescript', 'oxlint', 'eslint', 'architecture',
      'runtime-dependencies', 'quality-unit-tests', 'quality-fixtures'],
    run: async () => {
      await add(() =>
        command('source-typecheck', ['node_modules/.bin/tsc', '-b', '--force']),
      );
      await add(() => compiler());
      await add(() => command('oxlint', ['npm', 'run', 'lint']));
      await add(() => eslint());
      await add(() => dependencies());
      await add(() => dependencies(true));
      await add(qualityUnitTests);
      await add(() =>
        command('quality-fixtures', [
          'node',
          'scripts/quality/verify-tools.mjs',
          '--mandatory',
        ]),
      );
    },
  },
  tests: {
    required: ['tests'],
    run: async () => add(() => command('tests', ['npm', 'test'])),
  },
  regression: {
    required: ['compatibility', 'determinism'],
    run: async () => {
      const selected = [
        'contentMigration',
        'themeMigration',
        'roomThemeMigration',
        'roomInformation',
        'dungeonValidation',
        'dungeonCommands',
        'integratedAssembly',
        'integratedPersistence',
        'integratedRouting',
        'integratedPrivacy',
        'integratedScenario',
        'scenarioPrivacy',
        'package',
        'publishing',
      ];
      await add(() =>
        command(
          'compatibility',
          [
            'node',
            '--import',
            'tsx',
            '--test',
            ...selected.map((n) => `tests/${n}.test.ts`),
          ],
          'mandatory',
          300000,
          { TSX_TSCONFIG_PATH: 'tsconfig.app.json' },
        ),
      );
      const comparisonPath = resolve(cache, 'generation/generation-comparison.json');
      const goldenPath = 'reports/audit/generation-baseline.json';
      rmSync(comparisonPath, { force: true });
      await add(() =>
        command(
          'determinism',
          [
            'npm',
            'run',
            'audit:generation',
            '--',
            '--check',
            goldenPath,
            '--out',
            resolve(cache, 'generation'),
          ],
          'mandatory',
          300000,
        ),
      );
      if (!matchingGolden(readFileSafe(comparisonPath), readFileSafe(goldenPath), git('rev-parse', 'HEAD'))) {
        const last = tools.at(-1);
        if (!last) throw new Error('Golden command returned no result');
        last.status = 'execution-error';
        last.error = 'Golden comparison missing or unequal';
        save(`tools/${last.id}.json`, last);
      }
    },
  },
  build: {
    required: ['build'],
    run: async () => add(() => command('build', ['npm', 'run', 'build'])),
  },
  browser: {
    required: ['e2e'],
    run: async () => add(() => command('e2e', ['npm', 'run', 'test:e2e'], 'mandatory', 300000)),
  },
  docs: {
    required: ['markdownlint', 'documents'],
    run: async () => {
      await add(() => markdown());
      await add(() => documents());
    },
  },
};

if (!hasRequiredQualityGroups(Object.keys(stages))) throw Error('Incomplete mandatory stage registry');
const groupFlag = process.argv.indexOf('--group');
const group = groupFlag < 0 ? null : process.argv[groupFlag + 1];
if (groupFlag >= 0 && (mode !== 'gate' || !group || !Object.hasOwn(stages, group)))
  throw Error('Unknown or unsupported mandatory group: ' + group);

const complete = mode === 'full' || (mode === 'gate' && group === null);
const selectedStages = complete ? Object.values(stages)
  : mode === 'fast' ? [stages.code, stages.tests]
  : mode === 'gate' ? [stages[group]]
  : [];

/** @param {string} path @returns {unknown} */
function readFileSafe(path) {
  try {
    return read(path);
  } catch {
    return null;
  }
}
async function analyses() {
  mandatoryPhase = false;
  await add(() => compiler('tsconfig.audit.json', 'strict-options-probe'));
  await add(() => eslint(true));
  await add(madgeAnalysis);
  await add(unused);
  await add(() => duplicates('src'));
  await add(() => duplicates('tests'));
  await add(semgrep);
  await add(codeql);
  await add(loc);
  await add(coverage);
  await add(bundle);
  await add(hotspots);
  await add(npmAudit);
  await add(prose);
  if (mode === 'full') await add(externalLinks);
  await add(() =>
    command(
      'custom-audit',
      ['npm', 'run', 'audit:codebase', '--', '--out', resolve(cache, 'custom')],
      'metrics',
    ),
  );
}
let baseline = readFileSafe(baselinePath);
if (mode === 'baseline') {
  const reason = process.argv[process.argv.indexOf('--reason') + 1];
  if (
    !process.argv.includes('--capture') ||
    !process.argv.includes('--reason') ||
    !reason
  )
    throw Error(
      'Explicit --capture --reason <review rationale> required. Never updates a golden baseline.',
    );
  if (
    existsSync(resolve(root, baselinePath)) &&
    !process.argv.includes('--replace')
  )
    throw Error('Baseline exists. Use --replace only after explicit review.');
  await add(() => compiler());
  await add(() => eslint());
  await add(() => dependencies());
  await add(() => dependencies(true));
  await add(() => markdown());
  await add(() => documents());
  if (tools.some((t) => !['success', 'findings-detected'].includes(t.status)))
    throw Error('Cannot capture: mandatory tool failed');
  if (
    tools
      .filter((t) =>
        ['architecture', 'runtime-dependencies', 'documents'].includes(t.id),
      )
      .some((t) => t.findings.length)
  )
    throw Error(
      'Cannot baseline broken architecture/runtime cycles/document links/ADR',
    );
  const originalPaths = new Set(
    git('ls-tree', '-r', '--name-only', '7403d0c').split('\n'),
  );
  if (
    tools
      .flatMap((t) => t.findings)
      .some((f) => f.gate === 'mandatory' && !originalPaths.has(f.path))
  )
    throw Error(
      'Cannot accept mandatory debt introduced by the new tooling/docs; fix it first',
    );
  if (
    tools
      .find((t) => t.id === 'typescript')
      .findings.some((f) => f.path?.startsWith('src/'))
  )
    throw Error('Cannot baseline production type errors');
  baseline = {
    schemaVersion: 1,
    commit: git('rev-parse', 'HEAD'),
    capturedAt: new Date().toISOString(),
    configurationFingerprint: configuration().fingerprint,
    configuration: configuration(),
    reason,
    findings: tools.flatMap((t) => t.findings),
    policy:
      'Initial exact identities for legacy typed test/script diagnostics and new-rule lint/doc debt; new mandatory findings and changed severity fail. Generation golden remains untouched.',
  };
  mkdirSync(resolve(root, 'reports/quality/baseline'), { recursive: true });
  writeFileSync(
    resolve(root, baselinePath),
    JSON.stringify(baseline, null, 2) + '\n',
  );
} else if (selectedStages.length) {
  for (const stage of selectedStages) await stage.run();
  if (mode === 'full') await analyses();
} else if (mode === 'all') {
  await analyses();
} else if (mode === 'compare') {
  const before = process.argv[process.argv.indexOf('--before') + 1],
    after = process.argv[process.argv.indexOf('--after') + 1];
  if (!process.argv.includes('--before') || !process.argv.includes('--after'))
    throw Error(
      'Use --before <quality-report.json> --after <quality-report.json>',
    );
  try {
    const a = checkedComparisonReport(read(before));
    const b = checkedComparisonReport(read(after));
    const comparable = compatibleMeasurements(a, b);
    const diff = comparable ? compareFindings(b.findings, a.findings, findingResolutionScope(b.tools, true)) : null;
    save('comparison.json', {
      comparable,
      changedMetrics: comparable ? metricChanges(
        Object.fromEntries(a.tools.map(t => [t.id, t.metrics])),
        Object.fromEntries(b.tools.map(t => [t.id, t.metrics])),
      ) : null,
      reason: comparable ? null : 'tool/config/scope differs or measurement incomplete',
      ...diff,
      metrics: {
        before: a.tools.map(t => ({ id: t.id, status: t.status, metrics: t.metrics })),
        after: b.tools.map(t => ({ id: t.id, status: t.status, metrics: t.metrics })),
      },
      timingEnvironmentEqual: JSON.stringify(a.environment) === JSON.stringify(b.environment),
    });
    save('complexity-comparison.json', compareReportComplexity(a, b, comparable));
    console.log(JSON.stringify({ comparable }));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    save('comparison.json', { comparable: false, reason, changedMetrics: null });
    save('complexity-comparison.json', { status: 'not-evaluated', reason });
    console.error(reason);
    process.exitCode = 2;
  }
} else {
  const one = {
    dependencies: () => dependencies(),
    madge: madgeAnalysis,
    unused,
    duplicates: () => [duplicates('src'), duplicates('tests')],
    complexity: () => eslint(true),
    cognitive: () => eslint(true),
    semgrep,
    codeql,
    loc,
    coverage,
    bundle,
    hotspots,
    'external-links': externalLinks,
    textlint: prose,
  }[mode];
  if (!one) throw Error('Unknown quality mode: ' + mode);
  await add(one);
}
if (mode !== 'compare') {
  const requiredTools = selectedStages.flatMap(stage => stage.required);
  const output = report(tools, baseline, {
    scope: group ? mode + ':' + group : mode,
    requiredTools,
    complete,
  });
  const elapsedMs = performance.now() - start;
  save(`execution-${mode}.json`, {
    mode,
    elapsedMs,
    gate: output.gate.passed,
    toolStates: tools.map((t) => ({ id: t.id, status: t.status })),
    environment: output.environment,
  });
  if (
    ['gate', 'fast', 'baseline', 'full'].includes(mode) &&
    !output.gate.passed
  )
    process.exitCode = 1;
  else if (
    tools.some((t) => !['success', 'findings-detected'].includes(t.status))
  )
    process.exitCode = 2;
  console.log(
    JSON.stringify({
      mode,
      elapsedMs: Math.round(elapsedMs),
      gate: output.gate.passed,
      output: localCache(),
    }),
  );
}
function localCache() {
  return cache.startsWith(root) ? cache.slice(root.length + 1) : cache;
}
