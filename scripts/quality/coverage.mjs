import { resolve, relative } from 'node:path';
import { readFileSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import instrument from 'istanbul-lib-instrument';
const { createInstrumenter } = instrument;
import libCoverage from 'istanbul-lib-coverage';
const { createCoverageMap } = libCoverage;
import libReport from 'istanbul-lib-report';
const { createContext } = libReport;
import reports from 'istanbul-reports';
import {
  execute,
  statusOf,
  result,
  root,
  cache,
  save,
  filesFor,
  version,
} from './core.mjs';

export function coverage({ fixture = false } = {}) {
  const id = fixture ? 'coverage-fixture' : 'coverage';
  const source = fixture ? 'tools/quality/fixtures/coverage' : 'src';
  const raw = resolve(cache, id + '-raw'),
    out = resolve(cache, id);
  rmSync(raw, { recursive: true, force: true });
  mkdirSync(raw, { recursive: true });
  mkdirSync(out, { recursive: true });
  const testFiles = filesFor(/^tests\/[^/]+\.test\.ts$/);
  const r = execute(
    id,
    process.execPath,
    [
      '--import',
      'tsx',
      '--import',
      './scripts/quality/coverage-register.mjs',
      ...(fixture ? [source + '/run.ts'] : ['--test', ...testFiles]),
    ],
    {
      timeout: 300000,
      env: {
        QUALITY_COVERAGE_SOURCE: resolve(root, source),
        QUALITY_COVERAGE_RAW: raw,
        TSX_TSCONFIG_PATH: 'tsconfig.app.json',
      },
    },
  );
  const paths = fixture
    ? ['source.ts', 'alias.ts', 'unseen.ts'].map((p) => source + '/' + p)
    : filesFor(/^src\/.*\.tsx?$/).filter((p) => !p.endsWith('.d.ts'));
  const map = createCoverageMap({});
  // Include all authored sources with empty counters, including never-imported modules.
  for (const path of paths) {
    const instrumenter = createInstrumenter({
      esModules: true,
      parserPlugins: ['typescript', ...(path.endsWith('.tsx') ? ['jsx'] : [])],
    });
    instrumenter.instrumentSync(
      readFileSync(resolve(root, path), 'utf8'),
      resolve(root, path),
    );
    map.addFileCoverage(instrumenter.lastFileCoverage());
  }
  let processes = 0;
  for (const file of readdirSync(raw).filter((p) => p.endsWith('.json'))) {
    map.merge(JSON.parse(readFileSync(resolve(raw, file), 'utf8')));
    processes++;
  }
  const normalized = createCoverageMap({});
  for (const path of map.files()) {
    if (!paths.some((p) => resolve(root, p) === path)) continue;
    const data = map.fileCoverageFor(path).toJSON();
    data.path = relative(root, path).replaceAll('\\', '/');
    normalized.addFileCoverage(data);
  }
  const context = createContext({ dir: out, coverageMap: normalized });
  for (const name of ['json', 'json-summary', 'html', 'lcovonly'])
    reports.create(name).execute(context);
  const modules = {};
  for (const path of normalized.files()) {
    const group = path.startsWith('src/model/generation/')
      ? 'Generation'
      : path.startsWith('src/model/')
        ? 'Domain'
        : path.startsWith('src/editor/')
          ? 'GeometryAndEditor'
          : path.startsWith('src/components/')
            ? 'React'
            : path.startsWith('src/generation/worker/')
              ? 'Worker'
              : path.startsWith('src/application/')
                ? 'Application'
                : path.startsWith('src/repository/') ||
                    path.startsWith('src/db/')
                  ? 'RepositoryAndDB'
                  : path.startsWith('src/publishing/')
                    ? 'Publication'
                    : 'Other';
    modules[group] ??= createCoverageMap({});
    modules[group].addFileCoverage(normalized.fileCoverageFor(path));
  }
  const summary = {
    provider: 'Istanbul AST before TypeScript lowering',
    instrumenterVersion: version('istanbul-lib-instrument'),
    sourceMap:
      'Counters use original TS/TSX AST locations before transpilation; generated helper code is never instrumented. Transpiled inline maps are for diagnostics only.',
    files: normalized.files().length,
    paths: normalized.files(),
    uniquePaths: new Set(normalized.files()).size,
    processReports: processes,
    totals: normalized.getCoverageSummary().toJSON(),
    modules: Object.fromEntries(
      Object.entries(modules).map(([name, m]) => [
        name,
        m.getCoverageSummary().toJSON(),
      ]),
    ),
    limitations: [
      'Node Unit/Integration coverage only; E2E is not merged; workers that replace execArgv and drop the audit loader are outside this measurement',
      'All authored .ts/.tsx included; declaration-only .d.ts is excluded; no percentage threshold is a mandatory gate',
    ],
  };
  save(`${id}-summary.json`, summary);
  return result(r, {
    mode: 'advisory',
    version: version('istanbul-lib-instrument'),
    status: statusOf(r),
    metrics: summary,
  });
}
