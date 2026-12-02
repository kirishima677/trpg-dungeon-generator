import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import GithubSlugger from 'github-slugger';
import ts from 'typescript';
import { checkWorkflows } from './workflows.mjs';
import markdownConfig from '../../tools/quality/configs/markdownlint.mjs';
import {
  root,
  filesFor,
  execute,
  bin,
  result,
  finding,
  version,
  statusOf,
  strongComponents,
  documentContext,
} from './core.mjs';

export const adrSections = [
  'Context',
  'Problem',
  'Constraints',
  'Decision Drivers',
  'Considered Options',
  'Decision',
  'Rationale',
  'Consequences',
  'Invariants',
  'Verification',
  'Reconsideration Criteria',
  'Evidence',
  'Open Questions',
];
const statuses = [
  'Proposed',
  'Accepted',
  'Rejected',
  'Deprecated',
  'Superseded',
  'Historical',
];
function markdownTokens(text) {
  const tokens = [];
  void marked.walkTokens(marked.lexer(text), (t) => tokens.push(t));
  return tokens;
}
function plain(tokens) {
  return tokens
    .map((t) => (t.tokens ? plain(t.tokens) : (t.text ?? '')))
    .join('');
}
function anchors(text) {
  const slugger = new GithubSlugger();
  const ids = markdownTokens(text)
    .filter((t) => t.type === 'heading')
    .map((t) => slugger.slug(plain(t.tokens)));
  for (const m of text.matchAll(
    /<(?:a|h[1-6])\b[^>]*\b(?:id|name)=["']([^"']+)["']/gi,
  ))
    ids.push(m[1]);
  return new Set(ids);
}
function exactCase(path) {
  const rel = relative(root, path);
  if (rel.startsWith('..')) return false;
  let current = root;
  for (const segment of rel.split('/').filter(Boolean)) {
    if (!readdirSync(current).includes(segment)) return false;
    current = resolve(current, segment);
  }
  return true;
}
let mermaidPromise;
async function parser() {
  mermaidPromise ??= (async () => {
    const { JSDOM } = await import('jsdom');
    const dom = new JSDOM('<!doctype html><body></body>');
    Object.assign(globalThis, {
      window: dom.window,
      document: dom.window.document,
      DOMParser: dom.window.DOMParser,
    });
    const m = (await import('mermaid')).default;
    m.initialize({ startOnLoad: false, securityLevel: 'strict' });
    return m;
  })();
  return mermaidPromise;
}
export async function checkDocuments({
  base = root,
  paths,
  modes = ['links', 'mermaid', 'references', 'adr', 'workflows'],
} = {}) {
  paths ??= filesFor(/\.md$/);
  const findings = [],
    metadata = [],
    metrics = {
      documents: paths.length,
      links: 0,
      diagrams: 0,
      references: 0,
      adrs: 0,
    };
  const add = (ruleId, path, line, message, identity) =>
    findings.push(
      finding({
        tool: 'documents',
        ruleId,
        path: resolve(base, path),
        line,
        message,
        severity: 'high',
        gate: 'mandatory',
        identity: identity ?? message,
      }),
    );
  let program;
  for (const path of paths) {
    const absolute = resolve(base, path),
      text = readFileSync(absolute, 'utf8'),
      tokens = markdownTokens(text);
    if (modes.includes('links'))
      for (const token of tokens.filter((t) =>
        ['link', 'image'].includes(t.type),
      )) {
        const href = token.href;
        if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//'))
          continue;
        metrics.links++;
        let target, anchor;
        try {
          const [file, ...hash] = href.split('#');
          target = file
            ? resolve(dirname(absolute), decodeURIComponent(file.split('?')[0]))
            : absolute;
          anchor = hash.length ? decodeURIComponent(hash.join('#')) : '';
        } catch {
          add('invalid-link-encoding', path, 1, `Invalid URI: ${href}`, href);
          continue;
        }
        if (!existsSync(target))
          add('broken-relative-link', path, 1, `Missing link: ${href}`, href);
        else if (base === root && !exactCase(target))
          add(
            'link-path-case',
            path,
            1,
            `Path escapes repository or case differs: ${href}`,
            href,
          );
        else if (
          anchor &&
          target.endsWith('.md') &&
          !anchors(readFileSync(target, 'utf8')).has(anchor)
        )
          add(
            'broken-anchor',
            path,
            1,
            `Missing Markdown anchor: ${href}`,
            href,
          );
      }
    if (modes.includes('mermaid'))
      for (const token of tokens.filter(
        (t) => t.type === 'code' && t.lang === 'mermaid',
      )) {
        metrics.diagrams++;
        try {
          await (await parser()).parse(token.text);
        } catch (e) {
          add(
            'invalid-mermaid',
            path,
            text.slice(0, text.indexOf(token.raw)).split('\n').length,
            String(e).slice(0, 500),
            token.text,
          );
        }
      }
    if (modes.includes('references'))
      for (const m of text.matchAll(
        /<!--\s*code-ref:\s*([^\s#]+)(?:#([^\s]+))?\s*-->/g,
      )) {
        metrics.references++;
        const ref = resolve(base, m[1]),
          name = m[2],
          line = text.slice(0, m.index).split('\n').length;
        if (!existsSync(ref)) {
          add(
            'missing-code-file',
            path,
            line,
            `Missing code reference: ${m[1]}`,
            m[1],
          );
          continue;
        }
        if (!name) continue;
        if (!program) {
          const configPath = existsSync(resolve(base, 'tsconfig.quality.json'))
            ? resolve(base, 'tsconfig.quality.json')
            : ts.findConfigFile(base, ts.sys.fileExists, 'tsconfig.json');
          const parsed = configPath
            ? ts.getParsedCommandLineOfConfigFile(
                configPath,
                {},
                { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
              )
            : undefined;
          program = ts.createProgram(
            parsed?.fileNames ??
              paths
                .filter((p) => /\.tsx?$/.test(p))
                .map((p) => resolve(base, p)),
            parsed?.options ?? { noEmit: true },
          );
        }
        const sf = program.getSourceFile(ref),
          checker = program.getTypeChecker();
        const module = sf && checker.getSymbolAtLocation(sf);
        const exported =
          module &&
          checker.getExportsOfModule(module).some((s) => s.name === name);
        const declared =
          sf &&
          checker
            .getSymbolsInScope(sf, ts.SymbolFlags.Value | ts.SymbolFlags.Type)
            .some(
              (s) =>
                s.name === name &&
                s.declarations?.some(
                  (d) => d.getSourceFile().fileName === sf.fileName,
                ),
            );
        if (!exported && !declared)
          add(
            'missing-code-symbol',
            path,
            line,
            `Missing symbol: ${m[1]}#${name}`,
            `${m[1]}#${name}`,
          );
      }
    if (modes.includes('adr') && /^docs\/adr\/\d{4}-.*\.md$/.test(path)) {
      metrics.adrs++;
      const title = text.match(/^# ADR-(\d{4}): (.+)$/m),
        id = path.match(/\/(\d{4})-/)?.[1];
      const meta = Object.fromEntries(
        [...text.matchAll(/^- ([A-Za-z ]+):\s*(.*)$/gm)].map((m) => [
          m[1],
          m[2],
        ]),
      );
      if (!title || title[1] !== id)
        add('adr-title', path, 1, 'ADR title/filename ID mismatch', path);
      for (const key of [
        'Status',
        'Date',
        'Decision Date',
        'Record Type',
        'Subsystem',
        'Related Issues',
        'Related Pull Requests',
        'Related Documents',
        'Supersedes',
        'Superseded By',
      ])
        if (!meta[key])
          add('adr-metadata', path, 1, `Required metadata: ${key}`, key);
      if (!statuses.includes(meta.Status))
        add(
          'adr-status',
          path,
          1,
          `Invalid status: ${meta.Status}`,
          meta.Status,
        );
      if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.Date ?? ''))
        add('adr-date', path, 1, 'Date must be YYYY-MM-DD', 'Date');
      if (!['Contemporary', 'Retrospective'].includes(meta['Record Type']))
        add('adr-record-type', path, 1, 'Invalid record type', 'Record Type');
      for (const section of adrSections)
        if (!text.includes(`\n## ${section}\n`))
          add('adr-section', path, 1, `Required section: ${section}`, section);
      metadata.push({ id, path, ...meta });
    }
  }
  if (modes.includes('adr')) {
    const index = resolve(base, 'docs/adr/README.md');
    const indexText = existsSync(index) ? readFileSync(index, 'utf8') : '';
    const ids = new Set();
    for (const adr of metadata) {
      if (ids.has(adr.id))
        add('adr-duplicate-id', adr.path, 1, `Duplicate ADR-${adr.id}`, adr.id);
      ids.add(adr.id);
      const indexRow = indexText
        .split('\n')
        .find(
          (row) =>
            row.startsWith('| ADR-' + adr.id + ' |') &&
            row.includes(adr.path.split('/').at(-1)),
        );
      if (!indexRow)
        add('adr-index', adr.path, 1, 'ADR missing from index', adr.id);
      else {
        const cells = indexRow
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());
        if (
          cells[2] !== adr.Status ||
          cells[3] !== adr.Date ||
          cells[4] !== adr['Record Type'] ||
          cells[5] !== adr.Subsystem
        )
          add(
            'adr-index-metadata',
            adr.path,
            1,
            'ADR index metadata differs',
            adr.id,
          );
      }
      for (const [key, inverse] of [
        ['Supersedes', 'Superseded By'],
        ['Superseded By', 'Supersedes'],
      ])
        for (const match of adr[key]?.matchAll(/ADR-(\d{4})/g) ?? []) {
          const other = metadata.find((a) => a.id === match[1]);
          if (
            !other ||
            other === adr ||
            !other[inverse]?.includes(`ADR-${adr.id}`)
          )
            add(
              'adr-supersedes',
              adr.path,
              1,
              `Invalid reciprocal ${key}: ADR-${match[1]}`,
              `${key}:${match[1]}`,
            );
        }
      if (
        adr.Status === 'Superseded' &&
        !/ADR-\d{4}/.test(adr['Superseded By'] ?? '')
      )
        add(
          'adr-superseded-status',
          adr.path,
          1,
          'Superseded ADR requires successor',
          adr.id,
        );
    }
    const cycles = strongComponents(
      metadata.flatMap((a) =>
        [...(a.Supersedes?.matchAll(/ADR-(\d{4})/g) ?? [])].map((m) => ({
          from: a.id,
          to: m[1],
        })),
      ),
    );
    for (const cycle of cycles)
      add(
        'adr-supersedes-cycle',
        'docs/adr/README.md',
        1,
        'Supersedes cycle: ' + cycle.join(','),
        cycle,
      );
    for (const match of indexText.matchAll(/\]\((\d{4}-[^)]+\.md)\)/g))
      if (!metadata.some((a) => a.path.endsWith('/' + match[1])))
        add(
          'adr-stale-index',
          'docs/adr/README.md',
          1,
          `Index target absent: ${match[1]}`,
          match[1],
        );
  }
  if (modes.includes('workflows')) findings.push(...checkWorkflows(base));
  return { findings, metrics };
}
export async function documents(modes) {
  const start = performance.now();
  try {
    const checked = await checkDocuments({ modes });
    return {
      id: 'documents',
      mode: 'mandatory',
      version: version('mermaid'),
      status: checked.findings.length ? 'findings-detected' : 'success',
      exitCode: checked.findings.length ? 1 : 0,
      elapsedMs: performance.now() - start,
      ...checked,
    };
  } catch (e) {
    return {
      id: 'documents',
      mode: 'mandatory',
      status: 'configuration-error',
      exitCode: 1,
      elapsedMs: performance.now() - start,
      error: String(e),
      findings: [],
      metrics: {},
    };
  }
}
export function markdown() {
  const paths = filesFor(/\.md$/);
  const r = execute('markdownlint', bin('markdownlint-cli2'), [
    '--config',
    'tools/quality/configs/markdownlint-json.mjs',
    ...paths.map((p) => ':' + p),
  ]);
  let data;
  try {
    data = JSON.parse(r.stdout);
  } catch {
    return result(r, { status: 'configuration-error', mode: 'mandatory' });
  }
  const findings = data.map((m) =>
    finding({
      tool: 'markdownlint',
      ruleId: m.ruleNames?.[0] ?? 'unknown',
      path: m.fileName,
      line: m.lineNumber,
      message: `${m.ruleDescription}: ${m.errorDetail ?? ''}`,
      identity: {
        rule: m.ruleNames?.[0],
        document: documentContext(
          readFileSync(resolve(root, m.fileName), 'utf8'),
          m.lineNumber,
        ),
        context:
          m.errorContext ??
          readFileSync(resolve(root, m.fileName), 'utf8')
            .split('\n')
            [m.lineNumber - 1]?.trim(),
      },
      severity: 'low',
      gate: 'mandatory',
    }),
  );
  return result(r, {
    findings,
    mode: 'mandatory',
    version: version('markdownlint-cli2'),
    status: statusOf(r, [0, 1]),
    evaluatedPaths: paths.filter(path => !markdownConfig.ignores.some(dir => path.startsWith(dir + '/'))),
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const mode = process.argv[2] ?? 'all';
  const checked =
    mode === 'lint'
      ? markdown()
      : await documents(mode === 'all' ? undefined : [mode]);
  const { save, read, evaluateGate, configuration } = await import(
    './core.mjs'
  );
  let baseline;
  try {
    baseline = read('reports/quality/baseline/quality-baseline.json');
  } catch {
    /* Gate reports missing baseline. */
  }
  const gate = evaluateGate([checked], baseline, configuration().fingerprint);
  save(`docs-${mode}.json`, { ...checked, gate });
  console.log(
    JSON.stringify({
      mode,
      status: checked.status,
      findings: checked.findings.length,
      metrics: checked.metrics,
      gate: gate.passed,
    }),
  );
  if (!gate.passed) process.exitCode = 1;
}
