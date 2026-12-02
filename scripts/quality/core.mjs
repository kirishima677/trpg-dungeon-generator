import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { checkedBaseline, measured, requiredResultFailures } from './artifactContracts.ts';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const cache = resolve(
  root,
  process.env.QUALITY_OUT || 'node_modules/.cache/quality',
);
export const hash = (value) =>
  createHash('sha256')
    .update(
      typeof value === 'string' || Buffer.isBuffer(value)
        ? value
        : JSON.stringify(value),
    )
    .digest('hex');
export const read = (path) =>
  JSON.parse(readFileSync(resolve(root, path), 'utf8'));
export const local = (path) =>
  relative(root, resolve(root, path)).replaceAll('\\', '/');
export function save(path, value) {
  const dest = resolve(cache, path);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(
    dest,
    typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n',
  );
}
export function git(...args) {
  const r = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) throw Error(r.stderr || 'git failed');
  return r.stdout.trim();
}
export function trackedAndNew() {
  return [
    ...new Set(
      git('ls-files', '--cached', '--others', '--exclude-standard', '-z')
        .split('\0')
        .filter(Boolean),
    ),
  ].sort();
}
export const filesFor = (extensions) =>
  trackedAndNew().filter(
    (p) =>
      extensions.test(p) &&
      !/^(node_modules|dist|reports|test-results|tools\/quality\/fixtures)\//.test(
        p,
      ),
  );
export const bin = (name) => resolve(root, 'node_modules/.bin', name);
export function version(name) {
  try {
    return read(`node_modules/${name}/package.json`).version;
  } catch {
    return null;
  }
}
export const toolVersions = () =>
  Object.fromEntries(
    [
      'typescript',
      'eslint',
      'typescript-eslint',
      'eslint-plugin-react-hooks',
      'dependency-cruiser',
      'madge',
      'knip',
      'jscpd',
      'eslint-plugin-sonarjs',
      'c8',
      'istanbul-lib-instrument',
      'esbuild',
      'github-slugger',
      'rollup-plugin-visualizer',
      'markdownlint-cli2',
      'textlint',
      'mermaid',
    ].map((p) => [p, version(p)]),
  );
export function configuration() {
  const files = [
    'eslint.config.mjs',
    '.oxlintrc.json',
    'tsconfig.app.json',
    'tsconfig.node.json',
    'tsconfig.quality.json',
    'tools/quality/configs/runtime-dependencies.mjs',
    'tools/quality/configs/layers.mjs',
    'tools/quality/configs/dependencies.mjs',
    'tools/quality/configs/knip.json',
    'tools/quality/configs/markdownlint.mjs',
    '.c8rc.json',
  ];
  const inputs = Object.fromEntries(
    files.map((p) => [
      p,
      existsSync(resolve(root, p))
        ? hash(readFileSync(resolve(root, p)))
        : null,
    ]),
  );
  return {
    fingerprint: hash({
      method: 'quality-v2',
      inputs,
      tools: toolVersions(),
      scope:
        'tracked+nonignored new; production/tests/e2e/tooling; isolated negative fixtures excluded',
    }),
    inputs,
  };
}
export function execute(id, command, args = [], options = {}) {
  const start = performance.now();
  const r = spawnSync(command, args, {
    cwd: root,
    env: {
      ...process.env,
      NO_COLOR: '1',
      SEMGREP_SEND_METRICS: 'off',
      SEMGREP_ENABLE_VERSION_CHECK: '0',
      SEMGREP_LOG_FILE: resolve(cache, 'semgrep.log'),
      SEMGREP_SETTINGS_FILE: resolve(cache, 'semgrep-settings.yml'),
      SEMGREP_VERSION_CACHE_PATH: resolve(cache, 'semgrep-version'),
      ...options.env,
    },
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
    timeout: options.timeout ?? 180000,
    ...options.spawn,
  });
  const clean = (s) =>
    (s ?? '').replaceAll(root + '/', '').replaceAll(root, '.');
  save(`raw/${id}.stdout`, clean(r.stdout));
  save(`raw/${id}.stderr`, clean(r.stderr));
  return {
    id,
    command: [
      local(command).startsWith('node_modules/') ? local(command) : command,
      ...args.map(clean),
    ],
    exitCode: r.status,
    signal: r.signal,
    elapsedMs: performance.now() - start,
    error: r.error?.message ?? null,
    stdout: r.stdout ?? '',
    stderr: r.stderr ?? '',
    raw: [`raw/${id}.stdout`, `raw/${id}.stderr`],
  };
}
/** @param {{error?: string|null, signal?: string|null, exitCode: number|null}} r */
export function statusOf(r, accepted = [0]) {
  if (r.error?.includes('ENOENT')) return 'unavailable';
  if (r.error?.includes('ETIMEDOUT'))
    return 'timeout';
  if (r.error || r.signal || !accepted.includes(r.exitCode))
    return 'execution-error';
  return 'success';
}
/** @param {ReturnType<typeof execute>} r
 * @param {{findings?: import('./artifactContracts.ts').FindingIdentity[], metrics?: Record<string, unknown>,
 *   status?: string, mode?: string, version?: string|null, limitations?: string[], evaluatedPaths?: string[]}} options */
export function result(
  r,
  {
    findings = [],
    metrics = {},
    status,
    mode = 'advisory',
    version: toolVersion = null,
    limitations = [],
    evaluatedPaths,
  } = {},
) {
  // Raw streams are persisted separately, not duplicated in the normalized manifest.
  const { stdout: _stdout, stderr: _stderr, ...run } = r;
  const state = status ?? statusOf(r);
  return {
    ...run,
    status:
      state === 'success' && findings.length ? 'findings-detected' : state,
    mode,
    version: toolVersion,
    findings,
    metrics,
    limitations,
    ...(measured(state) && evaluatedPaths !== undefined ? { evaluatedPaths } : {}),
  };
}
function syntaxContext(path, line = 1, column = 1) {
  if (!path || !existsSync(resolve(root, path)))
    return { symbol: null, snippet: '' };
  const text = readFileSync(resolve(root, path), 'utf8');
  if (!/\.(?:[cm]?js|tsx?)$/.test(path))
    return {
      symbol: null,
      snippet: text.split(/\r?\n/)[line - 1]?.trim() ?? '',
    };
  const sf = ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const starts = sf.getLineStarts();
  const pos = Math.min(text.length, (starts[line - 1] ?? 0) + column - 1);
  let ancestors = [sf];
  function walk(n, chain = []) {
    if (n.getStart(sf) <= pos && n.end > pos) {
      const currentChain = [...chain, n];
      ancestors = currentChain;
      ts.forEachChild(n, (child) => walk(child, currentChain));
    }
  }
  walk(sf);
  const names = ancestors
    .filter(
      (n) =>
        ts.isFunctionLike(n) ||
        ts.isClassDeclaration(n) ||
        ts.isInterfaceDeclaration(n),
    )
    .map((n) => {
      if (n.name) return n.name.getText(sf);
      if (
        ts.isVariableDeclaration(n.parent) ||
        ts.isPropertyAssignment(n.parent)
      )
        return n.parent.name.getText(sf);
      if (ts.isCallExpression(n.parent)) {
        const label = n.parent.arguments[0];
        return (
          'callback:' +
          n.parent.expression.getText(sf) +
          (label && ts.isStringLiteralLike(label) ? ':' + label.text : '')
        );
      }
      return 'callback';
    });
  const symbol = names.length ? names.join('/') : null;
  const relevant = (n) =>
    ts.isVariableDeclaration(n) ||
    ts.isPropertyAssignment(n) ||
    ts.isPropertyDeclaration(n) ||
    (ts.isStatement(n) && !ts.isBlock(n));
  const construct = [...ancestors].reverse().find(relevant) ?? ancestors.at(-1);
  const printer = ts.createPrinter({ removeComments: true });
  const print = (node) =>
    printer.printNode(ts.EmitHint.Unspecified, node, sf).trim();
  const controls = ancestors
    .filter(
      (n) =>
        n !== construct &&
        (ts.isIfStatement(n) ||
          ts.isCaseClause(n) ||
          ts.isIterationStatement(n, false)),
    )
    .map((n) => ({
      kind: n.kind,
      condition: n.expression
        ? print(n.expression)
        : n.condition
          ? print(n.condition)
          : '',
      branch: ts.isIfStatement(n)
        ? pos < n.thenStatement.end
          ? 'then'
          : 'else'
        : '',
    }));
  // Canonical AST printing preserves literal contents and whole operations. No truncation or blanket whitespace collapse.
  return {
    symbol,
    snippet: JSON.stringify({ construct: print(construct), controls }),
  };
}
export function finding({
  tool,
  ruleId,
  path,
  line,
  column,
  symbol,
  message,
  severity = 'medium',
  confidence = 'suspected',
  gate = 'advisory',
  identity,
  ...extra
}) {
  path = path ? local(path) : undefined;
  const ctx = syntaxContext(path, line, column);
  const fingerprint = hash({
    tool,
    ruleId,
    path,
    symbol: symbol ?? ctx.symbol,
    evidence: identity ?? ctx.snippet ?? message,
  });
  return {
    id: `${tool}:${fingerprint.slice(0, 16)}`,
    tool,
    ruleId,
    category: tool,
    path,
    line,
    column,
    symbol: symbol ?? ctx.symbol,
    message,
    severity,
    confidence,
    gate,
    fingerprint,
    baselineStatus: 'unknown',
    ...extra,
  };
}
/** @param {readonly import('./artifactContracts.ts').FindingIdentity[]} current
 * @param {readonly import('./artifactContracts.ts').FindingIdentity[]} before
 * @param {(finding: import('./artifactContracts.ts').FindingIdentity) => boolean} [canResolve] */
export function compareFindings(current, before, canResolve = () => true) {
  /** @type {Map<string, import('./artifactContracts.ts').FindingIdentity[]>} */
  const buckets = new Map();
  for (const f of before)
    buckets.set(f.fingerprint, [...(buckets.get(f.fingerprint) ?? []), f]);
  const changedSeverity = [];
  const findings = current.map((f) => {
    const previous = buckets.get(f.fingerprint)?.shift();
    if (previous && previous.severity !== f.severity)
      changedSeverity.push({
        fingerprint: f.fingerprint,
        before: previous.severity,
        after: f.severity,
      });
    return { ...f, baselineStatus: previous ? 'existing' : 'new' };
  });
  const resolved = [...buckets.values()]
    .flat()
    .filter(canResolve)
    .map((f) => ({ ...f, baselineStatus: 'resolved' }));
  return { findings, resolved, changedSeverity };
}
// These producers can inspect different files with the same tool version and config.
const fileScopedTools = new Set(['eslint', 'markdownlint', 'typescript', 'strict-options-probe']);

/** @param {readonly Pick<import('./artifactContracts.ts').ToolEvidence, 'id'|'status'|'evaluatedPaths'>[]} tools */
export function findingResolutionScope(tools, matchingReportScopes = false) {
  /** @type {Map<string, Set<string> | null>} */
  const paths = new Map();
  for (const tool of tools) {
    const usable = !paths.has(tool.id) && measured(tool.status) && tool.evaluatedPaths !== undefined;
    paths.set(tool.id, usable ? new Set(tool.evaluatedPaths) : null);
  }
  return (/** @type {import('./artifactContracts.ts').FindingIdentity} */ finding) => {
    const id = finding.tool === 'typescript' && finding.gate === 'advisory' ? 'strict-options-probe' : finding.tool;
    if (!id) return false;
    if (matchingReportScopes && !fileScopedTools.has(id)) return true;
    return !!finding.path && paths.get(id)?.has(finding.path) === true;
  };
}

/** @param {readonly Pick<import('./artifactContracts.ts').ToolEvidence, 'id'|'mode'|'status'|'findings'|'evaluatedPaths'>[]} tools
 * @param {unknown} baseline
 * @param {string} configFingerprint */
export function evaluateGate(tools, baseline, configFingerprint) {
  const mandatory = tools.filter((t) => t.mode === 'mandatory');
  const errors = mandatory
    .filter((t) => !measured(t.status))
    .map((t) => `${t.id}: ${t.status}`);
  const checked = checkedBaseline(baseline);
  const comparable = checked?.configurationFingerprint === configFingerprint;
  if (!baseline) errors.push('mandatory baseline missing');
  else if (!checked) errors.push('mandatory baseline malformed');
  else if (!comparable)
    errors.push(
      'configuration/tool versions differ: baseline is not comparable; explicit review required',
    );
  const diff = compareFindings(
    tools.flatMap((t) => t.findings),
    checked?.findings ?? [],
    comparable ? findingResolutionScope(tools) : () => false,
  );
  const violations = diff.findings.filter(
    (f) =>
      f.gate === 'mandatory' &&
      (f.baselineStatus === 'new' ||
        diff.changedSeverity.some((c) => c.fingerprint === f.fingerprint)),
  );
  if (violations.length)
    errors.push(`${violations.length} new/changed mandatory findings`);
  return {
    passed: !errors.length,
    comparable,
    errors,
    ...diff,
    findings: comparable ? diff.findings : diff.findings.map(f => ({ ...f, baselineStatus: 'unknown' })),
  };
}
/** @param {readonly import('./artifactContracts.ts').ToolEvidence[]} tools
 * @param {unknown} baseline
 * @param {{scope?: string, requiredTools?: readonly string[], complete?: boolean}} options */
export function report(
  tools,
  baseline = null,
  { scope = 'analysis subset', requiredTools = [], complete = false } = {},
) {
  const config = configuration();
  const gate = evaluateGate(tools, baseline, config.fingerprint);
  const integrity = requiredResultFailures(tools, requiredTools);
  gate.errors.push(...integrity);
  if (integrity.length) gate.passed = false;
  const mandatoryIds = tools
    .filter((t) => t.mode === 'mandatory')
    .map((t) => t.id);
  const ranGate = mandatoryIds.length > 0 || requiredTools.length > 0;
  const decision = {
    passed: ranGate ? gate.passed : null,
    status: ranGate
      ? gate.passed
        ? 'passed'
        : 'failed'
      : 'not-run',
    comparable: gate.comparable,
    errors: gate.errors,
    scope,
    complete,
    evaluatedMandatory: mandatoryIds,
    changedSeverity: gate.changedSeverity,
  };
  const analysisScopeFingerprint = hash({
    configuration: config.fingerprint,
    tools: tools
      .map((t) => ({
        id: t.id,
        mode: t.mode,
        version: t.version,
        provider: t.metrics?.provider,
        scope: t.metrics?.scope,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  });
  const output = {
    schemaVersion: 1,
    commit: git('rev-parse', 'HEAD'),
    workingTree: git('status', '--short').split('\n').filter(Boolean),
    measuredAt: new Date().toISOString(),
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
    },
    configuration: config,
    analysisScopeFingerprint,
    tools: tools.map((t) => ({
      ...t,
      findings: undefined,
      findingCount: t.findings.length,
    })),
    gate: decision,
    findings: gate.findings,
    resolved: gate.resolved,
  };
  save('quality-report.json', output);
  const counts = Object.fromEntries(
    ['new', 'existing', 'resolved'].map((s) => [
      s,
      s === 'resolved'
        ? gate.resolved.length
        : gate.findings.filter((f) => f.baselineStatus === s).length,
    ]),
  );
  const md = `# Quality report\n\nCommit: ${output.commit}\n\nGate (${scope}): **${decision.status.toUpperCase()}**; complete: ${decision.complete}; comparable: ${gate.comparable}.\n\n${gate.errors.map((e) => '- ' + e).join('\n')}\n\n| Tool | Mode | Status | Findings | ms |\n|---|---|---|---:|---:|\n${tools.map((t) => `| ${t.id} | ${t.mode} | ${t.status} | ${t.findings.length} | ${Math.round(t.elapsedMs)} |`).join('\n')}\n\nNew ${counts.new}; existing ${counts.existing}; resolved ${counts.resolved}. Full evidence: quality-report.json, raw/.\n\n${gate.findings
    .filter((f) => f.baselineStatus === 'new')
    .slice(0, 20)
    .map(
      (f) =>
        `- ${f.severity} ${f.ruleId}: ${f.path ?? ''} ${f.symbol ?? ''} (${f.id})`,
    )
    .join('\n')}\n`;
  save('summary.md', md);
  save('ai-summary.json', {
    commit: output.commit,
    configurationFingerprint: config.fingerprint,
    gate: decision,
    counts,
    newFindings: gate.findings
      .filter((f) => f.baselineStatus === 'new')
      .slice(0, 30),
    resolved: gate.resolved.slice(0, 30),
    important: gate.findings
      .filter((f) => ['critical', 'high'].includes(f.severity))
      .slice(0, 20),
    unavailable: tools
      .filter((t) => !['success', 'findings-detected'].includes(t.status))
      .map((t) => ({ id: t.id, status: t.status, error: t.error })),
  });
  save(
    'findings.csv',
    [
      'tool,rule,severity,path,symbol,status,fingerprint',
      ...[...gate.findings, ...gate.resolved].map((f) =>
        [
          f.tool,
          f.ruleId,
          f.severity,
          f.path,
          f.symbol,
          f.baselineStatus,
          f.fingerprint,
        ]
          .map((v) => csvCell(v))
          .join(','),
      ),
    ].join('\n') + '\n',
  );
  return output;
}

export function strongComponents(edges) {
  const graph = new Map();
  for (const { from, to } of edges) {
    if (!from || !to) continue;
    if (!graph.has(from)) graph.set(from, []);
    if (!graph.has(to)) graph.set(to, []);
    graph.get(from).push(to);
  }
  const index = new Map(),
    low = new Map(),
    stack = [],
    active = new Set(),
    groups = [];
  let n = 0;
  function visit(v) {
    index.set(v, n);
    low.set(v, n++);
    stack.push(v);
    active.add(v);
    for (const w of graph.get(v)) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (active.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) !== index.get(v)) return;
    const group = [];
    let w;
    do {
      w = stack.pop();
      active.delete(w);
      group.push(w);
    } while (w !== v);
    if (group.length > 1 || graph.get(v).includes(v)) groups.push(group.sort());
  }
  for (const v of graph.keys()) if (!index.has(v)) visit(v);
  return groups.sort((a, b) => a[0].localeCompare(b[0]));
}

export const csvCell = (value) =>
  '"' + String(value ?? '').replaceAll('"', '""') + '"';

/** @returns {{path: string, before: unknown, after: unknown, delta: number|null}[]} */
export function metricChanges(a, b, path = '') {
  const rows = [];
  if (typeof a === 'number' || typeof b === 'number') {
    if (a !== b)
      rows.push({
        path,
        before: a ?? null,
        after: b ?? null,
        delta: typeof a === 'number' && typeof b === 'number' ? b - a : null,
      });
  } else if (
    (a && typeof a === 'object' && !Array.isArray(a)) ||
    (b && typeof b === 'object' && !Array.isArray(b))
  )
    for (const key of new Set([
      ...Object.keys(a ?? {}),
      ...Object.keys(b ?? {}),
    ]))
      rows.push(
        ...metricChanges(a?.[key], b?.[key], path ? path + '.' + key : key),
      );
  return rows;
}

export function documentContext(text, line) {
  const lines = text.split(/\r?\n/);
  const headings = [];
  let fence = null;
  for (const value of lines.slice(0, Math.max(0, line - 1))) {
    const marker = value.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (!fence) fence = { character: marker[1][0], length: marker[1].length };
      else if (
        marker[1][0] === fence.character &&
        marker[1].length >= fence.length
      )
        fence = null;
      continue;
    }
    if (fence) continue;
    const heading = value.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      headings.length = heading[1].length - 1;
      headings[heading[1].length - 1] = heading[2];
    }
  }
  const content = lines[line - 1] ?? '';
  const before =
    lines
      .slice(0, line - 1)
      .reverse()
      .find((value) => value.trim()) ?? '';
  const after = lines.slice(line).find((value) => value.trim()) ?? '';
  return { headings: headings.filter(Boolean), content, before, after };
}
