import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { visualizer } from 'rollup-plugin-visualizer';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import {
  root,
  cache,
  execute,
  result,
  statusOf,
  save,
  filesFor,
  version,
  local,
  finding,
} from './core.mjs';

export function externalBin(name) {
  return (
    process.env[`${name.toUpperCase()}_BIN`] ||
    (existsSync(resolve(root, 'node_modules/.cache/quality-cli/bin', name))
      ? resolve(root, 'node_modules/.cache/quality-cli/bin', name)
      : name)
  );
}
export function loc() {
  const outputs = [];
  for (const scope of ['src', 'tests', 'docs']) {
    const paths = filesFor(
      scope === 'src'
        ? /^src\//
        : scope === 'tests'
          ? /^tests\/(?!fixtures\/).*\.ts$/
          : /^docs\/.*\.md$/,
    );
    const file = resolve(cache, `loc-${scope}-files.txt`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, paths.join('\n') + '\n');
    for (const tool of ['cloc', 'tokei']) {
      const id = `${tool}-${scope}`;
      const args =
        tool === 'cloc'
          ? ['--json', '--by-file', '--skip-uniqueness', '--list-file=' + file]
          : ['--output', 'json', ...paths];
      const r = execute(id, externalBin(tool), args);
      let metrics = {};
      try {
        metrics = JSON.parse(r.stdout);
      } catch {
        /* Tool status remains explicit. */
      }
      outputs.push(
        result(r, {
          version:
            execute(`${tool}-version`, externalBin(tool), [
              '--version',
            ]).stdout.trim() || null,
          metrics,
          status:
            statusOf(r) === 'success' && !Object.keys(metrics).length
              ? 'configuration-error'
              : statusOf(r),
        }),
      );
    }
  }
  return outputs;
}
export async function bundle() {
  const start = performance.now();
  const previousNodeEnv = process.env.NODE_ENV;
  try {
    const r = await build({
      logLevel: 'silent',
      plugins: [
        visualizer({
          filename: resolve(cache, 'bundle/treemap.html'),
          gzipSize: true,
          brotliSize: true,
          projectRoot: root,
        }),
      ],
      worker: {
        plugins: () => [
          visualizer({
            filename: resolve(cache, 'bundle/worker-treemap.html'),
            gzipSize: true,
            brotliSize: true,
            projectRoot: root,
          }),
        ],
      },
      build: { write: false },
    });
    if (Array.isArray(r) || !('output' in r))
      throw Error('Expected a single Vite build result');
    const chunks = r.output
      .filter((c) => c.type === 'chunk')
      .map((c) => ({
        file: c.fileName,
        raw: Buffer.byteLength(c.code),
        gzip: gzipSync(c.code).length,
        brotli: brotliCompressSync(c.code).length,
        dynamic: c.isDynamicEntry,
        imports: c.imports,
        dynamicImports: c.dynamicImports,
        modules: Object.entries(c.modules).map(([path, m]) => ({
          path: local(path),
          renderedLength: m.renderedLength,
        })),
      }));
    save('bundle/chunks.json', chunks);
    return {
      id: 'bundle',
      mode: 'metrics',
      status: 'success',
      exitCode: 0,
      elapsedMs: performance.now() - start,
      version: version('rollup-plugin-visualizer'),
      findings: [],
      metrics: {
        chunks: chunks.length,
        raw: chunks.reduce((n, c) => n + c.raw, 0),
        gzip: chunks.reduce((n, c) => n + c.gzip, 0),
        brotli: chunks.reduce((n, c) => n + c.brotli, 0),
        largest: [...chunks].sort((a, b) => b.raw - a.raw).slice(0, 8),
        mainTreemap: 'bundle/treemap.html',
        workerTreemap: 'bundle/worker-treemap.html',
      },
      limitations: [
        'Compressed chunk sums are not first-screen HTTP transfer; module renderedLength is not compressed package size. Worker pipeline has a separate treemap.',
      ],
    };
  } catch (e) {
    return {
      id: 'bundle',
      mode: 'metrics',
      status: 'execution-error',
      exitCode: 1,
      elapsedMs: performance.now() - start,
      error: String(e),
      findings: [],
      metrics: {},
    };
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
}
export function hotspots() {
  const r = execute('git-hotspots', 'git', [
    'log',
    '--format=commit:%H',
    '--numstat',
    '--no-renames',
    '--',
    'src',
  ]);
  const files = {};
  for (const line of r.stdout.split('\n')) {
    const m = line.match(/^(\d+)\t(\d+)\t(.+)$/);
    if (!m) continue;
    const f = (files[m[3]] ??= { path: m[3], revisions: 0, churn: 0 });
    f.revisions++;
    f.churn += +m[1] + +m[2];
  }
  return result(r, {
    metrics: {
      top: Object.values(files)
        .sort((a, b) => b.churn - a.churn)
        .slice(0, 40),
      historicalScope:
        'all reachable Git commits, merge/AI burst history is not independent user-change frequency',
    },
  });
}
export function codeql() {
  const command =
    process.env.CODEQL_BIN ||
    (existsSync(
      resolve(root, 'node_modules/.cache/quality-codeql/codeql/codeql'),
    )
      ? resolve(root, 'node_modules/.cache/quality-codeql/codeql/codeql')
      : 'codeql');
  const probe = execute('codeql-version', command, [
    'version',
    '--format=json',
  ]);
  if (statusOf(probe) !== 'success')
    return result(
      { ...probe, id: 'codeql' },
      {
        status: statusOf(probe),
        limitations: [
          'CodeQL requires a separately installed CLI/query pack and eligible repository/license; the public-repository workflow is provided separately. No results are inferred.',
        ],
      },
    );
  const database = resolve(cache, 'codeql-database');
  const create = execute(
    'codeql-create',
    command,
    [
      'database',
      'create',
      database,
      '--language=javascript-typescript',
      '--source-root=' + root,
      '--codescanning-config=' +
        resolve(root, 'tools/quality/configs/codeql.yml'),
      '--overwrite',
    ],
    { timeout: 300000 },
  );
  if (statusOf(create) !== 'success')
    return result({ ...create, id: 'codeql' });
  rmSync(resolve(cache, 'codeql.sarif'), { force: true });
  const analysis = execute(
    'codeql',
    command,
    [
      'database',
      'analyze',
      database,
      'codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls',
      '--format=sarif-latest',
      '--output=' + resolve(cache, 'codeql.sarif'),
      '--threads=2',
    ],
    { timeout: 600000 },
  );
  // Native SARIF is retained; no lossy translation or automatic upload.
  let metrics = {},
    findings = [];
  if (existsSync(resolve(cache, 'codeql.sarif'))) {
    const sarif = JSON.parse(
      readFileSync(resolve(cache, 'codeql.sarif'), 'utf8'),
    );
    metrics = {
      sarif: 'codeql.sarif',
      results: sarif.runs?.reduce(
        (n, run) => n + (run.results?.length ?? 0),
        0,
      ),
    };
    findings = (sarif.runs ?? []).flatMap((run) =>
      (run.results ?? []).map((r) => {
        const p = r.locations?.[0]?.physicalLocation;
        return finding({
          tool: 'codeql',
          ruleId: r.ruleId,
          path: p?.artifactLocation?.uri,
          line: p?.region?.startLine,
          column: p?.region?.startColumn,
          message: r.message.text,
          severity: r.level === 'error' ? 'high' : 'medium',
          identity: r.partialFingerprints ?? r.fingerprints,
          trace: r.codeFlows ?? null,
        });
      }),
    );
  }
  return result(
    {
      ...analysis,
      elapsedMs: probe.elapsedMs + create.elapsedMs + analysis.elapsedMs,
    },
    {
      metrics: {
        ...metrics,
        phases: {
          versionMs: probe.elapsedMs,
          createMs: create.elapsedMs,
          analyzeMs: analysis.elapsedMs,
        },
      },
      findings,
      status:
        !existsSync(resolve(cache, 'codeql.sarif')) &&
        statusOf(analysis) === 'success'
          ? 'configuration-error'
          : statusOf(analysis),
      version: JSON.parse(probe.stdout).version,
    },
  );
}
export function externalLinks() {
  const r = execute(
    'lychee',
    externalBin('lychee'),
    [
      '--format',
      'json',
      '--no-progress',
      '--exclude-all-private',
      '--scheme',
      'https',
      '--scheme',
      'http',
      '--timeout',
      '15',
      '--max-retries',
      '0',
      ...filesFor(/\.md$/),
    ],
    { timeout: 180000 },
  );
  let metrics;
  try {
    metrics = JSON.parse(r.stdout);
  } catch {
    return result(r, {
      status:
        statusOf(r, [0, 2]) === 'success'
          ? 'configuration-error'
          : statusOf(r, [0, 2]),
    });
  }
  const findings = [];
  for (const [kind, entries] of [
    ['external-link-error', metrics.error_map ?? {}],
    ['network-timeout', metrics.timeout_map ?? {}],
  ])
    for (const [path, errors] of Object.entries(entries))
      for (const error of errors) {
        const code = error.status?.code;
        const ruleId =
          code === 429
            ? 'rate-limited'
            : [401, 403].includes(code)
              ? 'authentication-required'
              : kind;
        findings.push(
          finding({
            tool: 'lychee',
            ruleId,
            path,
            line: error.span?.line,
            column: error.span?.column,
            message: `${error.url}: ${JSON.stringify(error.status)}`,
            identity: { url: error.url, status: ruleId },
            severity: 'low',
          }),
        );
      }
  return result(r, {
    status: r.exitCode === 2 ? 'findings-detected' : statusOf(r),
    version:
      execute('lychee-version', externalBin('lychee'), [
        '--version',
      ]).stdout.trim() || null,
    findings,
    metrics: { ...metrics, scope: 'http-https-public' },
    limitations: [
      'Optional network observation; rate-limited/authentication/timeout responses are not proof that a URL is permanently broken',
    ],
  });
}

export function prose() {
  const r = execute('textlint', 'node_modules/.bin/textlint', [
    '--format',
    'json',
    ...filesFor(/^docs\/.*\.md$/),
  ]);
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, {
      status:
        statusOf(r, [0, 1]) === 'success'
          ? 'configuration-error'
          : statusOf(r, [0, 1]),
    });
  }
  if (!Array.isArray(data)) return result(r, { status: 'configuration-error' });
  const findings = data.flatMap((file) =>
    (file.messages ?? []).map((m) =>
      finding({
        tool: 'textlint',
        ruleId: m.ruleId,
        path: file.filePath,
        line: m.line,
        column: m.column,
        message: m.message,
        severity: 'low',
      }),
    ),
  );
  return result(r, {
    findings,
    status: statusOf(r, [0, 1]),
    version: version('textlint'),
    metrics: { files: data.length, scope: 'documentation-prose' },
    limitations: [
      'Japanese language guidance; code, quotations and symbols can produce false positives; no bulk rewriting',
    ],
  });
}

export function npmAudit() {
  const r = execute('npm-audit', 'npm', [
    '--cache',
    resolve(cache, 'npm-cache'),
    'audit',
    '--include=dev',
    '--json',
  ]);
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, {
      status: statusOf(r) === 'success' ? 'configuration-error' : statusOf(r),
    });
  }
  if (!data.metadata || !data.vulnerabilities || data.error)
    return result(r, {
      status:
        statusOf(r, [0, 1]) === 'success' ? 'configuration-error' : statusOf(r),
    });
  const findings = Object.entries(data.vulnerabilities).map(([name, v]) =>
    finding({
      tool: 'npm-audit',
      ruleId: 'dependency-advisory',
      path: 'package-lock.json',
      symbol: name,
      message: `${name} ${v.range}: ${v.severity}`,
      severity: v.severity === 'moderate' ? 'medium' : v.severity,
      identity: {
        name,
        range: v.range,
        via: v.via.map((x) => (typeof x === 'string' ? x : x.source)),
      },
      affectedNodes: v.nodes,
      fixAvailable: v.fixAvailable,
    }),
  );
  return result(r, {
    findings,
    status: statusOf(r, [0, 1]),
    version: execute('npm-version', 'npm', ['--version']).stdout.trim() || null,
    metrics: { ...data.metadata, scope: 'all-including-dev' },
    limitations: [
      'Registry observation at execution time; advisory reachability and production exposure require review; no audit fix is run',
    ],
  });
}
