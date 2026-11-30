import { layerOf } from '../../tools/quality/configs/layers.mjs';
import ts from 'typescript';
import { workerEdges } from './worker-edges.mjs';
import { architectureRules } from '../../tools/quality/configs/dependencies.mjs';
import { mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  root,
  bin,
  cache,
  execute,
  statusOf,
  result,
  finding,
  version,
  save,
  filesFor,
  local,
  strongComponents,
} from './core.mjs';

export function compiler(project = 'tsconfig.quality.json', id = 'typescript') {
  const r = execute(id, bin('tsc'), [
    '--project',
    project,
    '--noEmit',
    '--pretty',
    'false',
  ]);
  const rows = [
    ...r.stdout.matchAll(/^(.+?)\((\d+),(\d+)\): error (TS\d+): (.+)$/gm),
  ];
  const findings = rows.map((m) =>
    finding({
      tool: 'typescript',
      ruleId: m[4],
      path: m[1],
      line: +m[2],
      column: +m[3],
      message: m[5],
      severity: 'high',
      gate: id === 'typescript' ? 'mandatory' : 'advisory',
    }),
  );
  const configurationError = /error TS\d+:/.test(r.stdout) && !rows.length;
  return result(r, {
    findings,
    mode: id === 'typescript' ? 'mandatory' : 'advisory',
    version: version('typescript'),
    status: configurationError
      ? 'configuration-error'
      : statusOf(r, rows.length ? [0, 2] : [0]),
  });
}
export function eslint(metrics = false) {
  const paths = filesFor(/\.(?:tsx?|[cm]?js)$/);
  const id = metrics ? 'complexity' : 'eslint';
  const r = execute(id, bin('eslint'), [
    '--config',
    metrics ? 'tools/quality/configs/complexity.mjs' : 'eslint.config.mjs',
    '--format',
    'json',
    ...paths,
  ]);
  let parsed;
  try {
    parsed = JSON.parse(r.stdout);
  } catch {
    return result(r, {
      status: statusOf(r) === 'success' ? 'configuration-error' : statusOf(r),
      mode: metrics ? 'advisory' : 'mandatory',
    });
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.length ||
    parsed.some(
      (f) => typeof f.filePath !== 'string' || !Array.isArray(f.messages),
    )
  )
    return result(r, {
      status: 'configuration-error',
      mode: metrics ? 'advisory' : 'mandatory',
    });
  const findings = parsed.flatMap((f) =>
    f.messages.map((m) =>
      finding({
        tool: metrics ? 'sonar-eslint' : 'eslint',
        ruleId: m.ruleId ?? 'parse-error',
        path: f.filePath,
        line: m.line,
        column: m.column,
        message: m.message,
        severity: m.severity === 2 ? 'high' : 'low',
        gate: !metrics && m.severity === 2 ? 'mandatory' : 'advisory',
        toolVersion: version(metrics ? 'eslint-plugin-sonarjs' : 'eslint'),
      }),
    ),
  );
  const fatal = parsed.some(
    (f) => f.fatalErrorCount || f.messages.some((m) => !m.ruleId),
  );
  const values = (rule) =>
    findings
      .filter((f) => f.ruleId === rule)
      .map((f) => ({
        path: f.path,
        symbol: f.symbol,
        line: f.line,
        value: +(
          f.message
            .match(/complexity of (\d+)|from (\d+) to/)
            ?.slice(1)
            .find(Boolean) ?? NaN
        ),
      }));
  return result(r, {
    findings,
    mode: metrics ? 'advisory' : 'mandatory',
    version: version(metrics ? 'eslint-plugin-sonarjs' : 'eslint'),
    status: fatal ? 'configuration-error' : statusOf(r, [0, 1]),
    metrics: metrics
      ? {
          cyclomatic: values('complexity'),
          cognitiveAboveZero: values('sonarjs/cognitive-complexity'),
          cognitiveThreshold: 0,
          cognitiveAllFunctionMean: null,
        }
      : {
          files: parsed.length,
          errors: findings.filter((f) => f.gate === 'mandatory').length,
          warnings: findings.filter((f) => f.gate !== 'mandatory').length,
        },
  });
}
export function dependencies(runtime = false) {
  const id = runtime ? 'runtime-dependencies' : 'architecture';
  const r = execute(id, bin('depcruise'), [
    '--config',
    runtime
      ? 'tools/quality/configs/runtime-dependencies.mjs'
      : 'tools/quality/configs/dependencies.mjs',
    '--output-type',
    'json',
    'src',
  ]);
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, { status: 'configuration-error', mode: 'mandatory' });
  }
  if (!Array.isArray(data.modules) || !Array.isArray(data.summary?.violations))
    return result(r, { status: 'configuration-error', mode: 'mandatory' });
  save(`${id}-graph.json`, data);
  const findings = (data.summary?.violations ?? []).map((v) =>
    finding({
      tool: 'dependency-cruiser',
      ruleId: v.rule.name,
      path: v.from,
      message: `${v.from} -> ${v.to}`,
      severity: 'high',
      gate: 'mandatory',
      identity: { to: v.to, cycle: v.cycle?.map((e) => e.name ?? e).sort() },
      importTarget: v.to,
    }),
  );
  const modules = data.modules ?? [];
  const edges = modules.flatMap((m) =>
    m.dependencies.map((d) => ({
      from: m.source,
      to: d.resolved,
      typeOnly: d.dependencyTypes?.includes('type-only') ?? false,
      preCompilationOnly: !!d.preCompilationOnly,
      dynamic: !!d.dynamic,
      types: d.dependencyTypes,
    })),
  );
  const config = ts.readConfigFile(
    resolve(root, 'tsconfig.app.json'),
    ts.sys.readFile,
  );
  const options = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    root,
  ).options;
  const supplemental = workerEdges(root, filesFor(/^src\/.*\.tsx?$/), options);
  for (const e of supplemental) {
    for (const rule of architectureRules) {
      const violates =
        rule.name === 'no-unresolved'
          ? e.unresolved
          : e.to &&
            (!rule.from.path || new RegExp(rule.from.path).test(e.from)) &&
            rule.to.path &&
            new RegExp(rule.to.path).test(e.to);
      if (violates)
        findings.push(
          finding({
            tool: 'worker-url-guard',
            ruleId: rule.name,
            path: e.from,
            line: e.line,
            message: `Worker target ${e.specifier}`,
            gate: 'mandatory',
            severity: 'high',
            identity: { to: e.to ?? e.specifier },
          }),
        );
    }
  }
  edges.push(...supplemental);
  const supplementalCycles = strongComponents(
    edges.filter(
      (e) => !e.typeOnly && !e.preCompilationOnly && e.to?.startsWith('src/'),
    ),
  );
  for (const cycle of supplementalCycles)
    if (
      supplemental.some((e) => cycle.includes(e.from) && cycle.includes(e.to))
    )
      findings.push(
        finding({
          tool: 'worker-url-guard',
          ruleId: 'no-runtime-cycle',
          path: cycle[0],
          message: 'Runtime cycle including a Worker URL edge',
          gate: 'mandatory',
          severity: 'high',
          identity: cycle,
        }),
      );
  save(`${id}-worker-edges.json`, supplemental);
  const matrix = {};
  const group = (p) => p?.split('/').slice(0, -1).join('/') ?? 'external';
  for (const e of edges.filter((e) => e.to?.startsWith('src/'))) {
    const a = group(e.from),
      b = group(e.to);
    matrix[a] ??= {};
    matrix[a][b] = (matrix[a][b] ?? 0) + 1;
  }
  save(`${id}-matrix.json`, matrix);
  const layerMatrix = {};
  for (const e of edges.filter((e) => e.to?.startsWith('src/'))) {
    const a = layerOf(e.from),
      b = layerOf(e.to);
    layerMatrix[a] ??= {};
    layerMatrix[a][b] = (layerMatrix[a][b] ?? 0) + 1;
  }
  save(`${id}-layer-matrix.json`, layerMatrix);
  for (const [kind, graph] of [
    ['directory', matrix],
    ['layer', layerMatrix],
  ])
    save(
      `${id}-${kind}.dot`,
      'digraph G {\n' +
        Object.entries(graph)
          .flatMap(([from, targets]) =>
            Object.entries(targets).map(
              ([to, count]) =>
                `  ${JSON.stringify(from)} -> ${JSON.stringify(to)} [label="${count}"];`,
            ),
          )
          .join('\n') +
        '\n}\n',
    );
  save(
    `${id}.dot`,
    'digraph G {\n' +
      edges
        .filter((e) => e.to?.startsWith('src/'))
        .map(
          (e) =>
            `  ${JSON.stringify(e.from)} -> ${JSON.stringify(e.to)} [style=${e.typeOnly ? 'dashed' : 'solid'}];`,
        )
        .join('\n') +
      '\n}\n',
  );
  return result(r, {
    findings,
    mode: 'mandatory',
    version: version('dependency-cruiser'),
    status: statusOf(r, [0, 1]),
    metrics: {
      modules: modules.length,
      dedicatedEdges: edges.length - supplemental.length,
      workerUrlEdges: supplemental.length,
      edges: edges.length,
      typeOnlyEdges: edges.filter((e) => e.typeOnly).length,
      dynamicEdges: edges.filter((e) => e.dynamic).length,
      runtimeScc: strongComponents(
        edges.filter(
          (e) =>
            !e.typeOnly && !e.preCompilationOnly && e.to?.startsWith('src/'),
        ),
      ),
      typeOnlyScc: strongComponents(
        edges.filter((e) => e.typeOnly && e.to?.startsWith('src/')),
      ),
      combinedScc: strongComponents(
        edges.filter((e) => e.to?.startsWith('src/')),
      ),
    },
    limitations: [
      'Worker new-URL edges are verified by fixtures and the independent audit graph; a static dependency rule is not an information-flow proof',
    ],
  });
}
export async function madgeAnalysis() {
  const start = performance.now();
  try {
    const madge = (await import('madge')).default;
    const options = {
      fileExtensions: ['ts', 'tsx'],
      tsConfig: 'tsconfig.app.json',
    };
    const combined = await madge('src', options);
    const runtime = await madge('src', {
      ...options,
      detectiveOptions: {
        ts: { skipTypeImports: true },
        tsx: { skipTypeImports: true },
      },
    });
    const graph = combined.obj();
    save('raw/madge-graph.json', graph);
    return {
      id: 'madge',
      mode: 'advisory',
      version: version('madge'),
      status: 'success',
      exitCode: 0,
      elapsedMs: performance.now() - start,
      command: ['madge programmatic API'],
      findings: [],
      metrics: {
        files: Object.keys(graph).length,
        edges: Object.values(graph).reduce((n, e) => n + e.length, 0),
        combinedCycles: combined.circular(),
        runtimeCycles: runtime.circular(),
        warnings: combined.warnings(),
      },
      limitations: [
        'Madge 8 TypeScript 5 peer is narrowly overridden to the existing TS6; supplemental, with fixtures',
        'CLI JSON on Node26 was truncated at 64 KiB on piped stdout; use the documented API and write its full graph to an artifact',
      ],
    };
  } catch (error) {
    return {
      id: 'madge',
      mode: 'advisory',
      version: version('madge'),
      status: 'execution-error',
      exitCode: null,
      elapsedMs: performance.now() - start,
      error: String(error),
      findings: [],
      metrics: {},
    };
  }
}

export function unused() {
  const r = execute('knip', bin('knip'), [
    '--config',
    'tools/quality/configs/knip.json',
    '--reporter',
    'json',
    '--no-progress',
  ]);
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, { status: 'configuration-error' });
  }
  if (!Array.isArray(data.issues))
    return result(r, { status: 'configuration-error' });
  const findings = (data.files ?? []).map((p) =>
    finding({
      tool: 'knip',
      ruleId: 'unused-file',
      path: p,
      message: 'Unreferenced file candidate',
      identity: 'file',
      classification: 'Unknown',
    }),
  );
  for (const issue of data.issues ?? [])
    for (const [kind, entries] of Object.entries(issue))
      if (kind !== 'file' && Array.isArray(entries))
        for (const entry of entries)
          findings.push(
            finding({
              tool: 'knip',
              ruleId: kind,
              path: issue.file,
              symbol: entry.name ?? entry,
              line: entry.line,
              message: `Candidate ${kind}: ${entry.name ?? entry}`,
              identity: entry.name ?? entry,
              classification: kind === 'exports' ? 'Unknown' : 'Likely Unused',
            }),
          );
  return result(r, {
    findings,
    version: version('knip'),
    status: statusOf(r, [0, 1]),
    metrics: {
      files:
        (data.files?.length ?? 0) +
        (data.issues ?? []).reduce((n, i) => n + (i.files?.length ?? 0), 0),
      issueFiles: data.issues?.length,
    },
    limitations: [
      'Candidates need public API/dynamic/framework/test-reference review; nothing is removed',
    ],
  });
}
export function duplicates(scope = 'src') {
  const id = `jscpd-${scope.replaceAll('/', '-')}`;
  const out = resolve(cache, id);
  mkdirSync(out, { recursive: true });
  rmSync(resolve(out, 'jscpd-report.json'), { force: true });
  const r = execute(id, bin('jscpd'), [
    scope,
    '--min-tokens',
    '50',
    '--min-lines',
    '5',
    '--mode',
    'weak',
    '--format',
    'typescript,tsx,javascript,css',
    '--ignore',
    '**/fixtures/**,**/*.d.ts',
    '--reporters',
    'json,sarif',
    '--output',
    out,
  ]);
  const path = resolve(out, 'jscpd-report.json');
  if (!existsSync(path))
    return result(r, {
      status: statusOf(r) === 'success' ? 'configuration-error' : statusOf(r),
    });
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(data.duplicates) || !data.statistics)
    return result(r, { status: 'configuration-error' });
  const findings = (data.duplicates ?? []).map((d) =>
    finding({
      tool: 'jscpd',
      ruleId: 'clone',
      path: d.firstFile?.name,
      line: d.firstFile?.start,
      message: `Clone candidate with ${local(d.secondFile?.name ?? '')}`,
      identity: { second: local(d.secondFile?.name ?? ''), code: d.fragment },
      classification: 'Unknown',
    }),
  );
  return result(r, {
    findings,
    version: version('jscpd'),
    metrics: {
      statistics: data.statistics,
      minTokens: 50,
      minLines: 5,
      mode: 'weak',
      scope,
    },
    limitations: [
      'Token/line denominator differs from the custom union metric; independent validators/reference models/projections are protected intentional duplication',
    ],
  });
}
export function semgrep() {
  const command =
    process.env.SEMGREP_BIN ||
    (existsSync(
      resolve(root, 'node_modules/.cache/quality-semgrep/bin/semgrep'),
    )
      ? resolve(root, 'node_modules/.cache/quality-semgrep/bin/semgrep')
      : 'semgrep');
  const r = execute(
    'semgrep',
    command,
    [
      'scan',
      '--config',
      'tools/quality/configs/semgrep.yml',
      '--json',
      '--sarif-output',
      resolve(cache, 'semgrep.sarif'),
      '--metrics=off',
      '--disable-version-check',
      '--no-git-ignore',
      'src',
    ],
    { env: { SEMGREP_SETTINGS_FILE: resolve(cache, 'semgrep-settings.yml') } },
  );
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, {
      status: statusOf(r) === 'success' ? 'configuration-error' : statusOf(r),
    });
  }
  if (!Array.isArray(data.results) || !Array.isArray(data.errors))
    return result(r, { status: 'configuration-error' });
  if (!existsSync(resolve(cache, 'semgrep.sarif')))
    return result(r, { status: 'configuration-error' });
  const findings = (data.results ?? []).map((f) =>
    finding({
      tool: 'semgrep',
      ruleId: f.check_id,
      path: f.path,
      line: f.start.line,
      column: f.start.col,
      message: f.extra.message,
      severity: f.extra.severity === 'ERROR' ? 'high' : 'medium',
      identity: f.extra.fingerprint,
      trace: f.extra.dataflow_trace ?? null,
    }),
  );
  return result(r, {
    findings,
    version: data.version,
    status: data.errors?.length ? 'configuration-error' : statusOf(r, [0, 1]),
    metrics: {
      scanned: data.paths?.scanned?.length,
      errors: data.errors ?? [],
    },
    limitations: [
      'Local CE rules only; no registry/source upload or metrics; intrafile taint and syntactic patterns do not prove complete GM/Player separation',
    ],
  });
}
