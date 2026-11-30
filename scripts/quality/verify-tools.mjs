import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
  rmSync,
  existsSync,
  mkdtempSync,
} from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { dependencyConfig } from '../../tools/quality/configs/dependencies.mjs';
import { root, cache, bin, execute, save } from './core.mjs';
import { workerEdges } from './worker-edges.mjs';
import ts from 'typescript';
import { adrSections, checkDocuments } from './documents.mjs';
import { coverage } from './coverage.mjs';

const full = !process.argv.includes('--mandatory');
const start = performance.now(),
  rows = [];
const temp = mkdtempSync(join(tmpdir(), 'dungeon-quality-fixtures-'));
process.once('exit', () => rmSync(temp, { recursive: true, force: true }));
function project(name) {
  const dest = resolve(temp, name);
  cpSync(resolve(root, 'tools/quality/fixtures', name), dest, {
    recursive: true,
  });
  symlinkSync(
    resolve(root, 'node_modules'),
    resolve(dest, 'node_modules'),
    'dir',
  );
  return dest;
}
async function verify(id, expected, fn) {
  const t = performance.now();
  try {
    const evidence = await fn();
    rows.push({
      id,
      expected,
      status: 'passed',
      elapsedMs: performance.now() - t,
      evidence,
    });
  } catch (e) {
    rows.push({
      id,
      expected,
      status: 'failed',
      elapsedMs: performance.now() - t,
      error: String(e),
    });
  }
  console.log(`${id}: ${rows.at(-1).status}`);
}
const valid = project('valid'),
  invalid = project('invalid-types'),
  lint = project('invalid-lint'),
  dependency = project('dependencies');
function command(id, cmd, args, cwd = root) {
  return execute('fixture-' + id, cmd, args, {
    spawn: { cwd },
    timeout: 180000,
  });
}
await verify('typescript-positive', 'no diagnostic', () => {
  const r = command(
    'ts-valid',
    bin('tsc'),
    ['--project', 'tsconfig.json', '--pretty', 'false'],
    valid,
  );
  assert.equal(r.exitCode, 0, r.stdout);
  return { exitCode: r.exitCode };
});
await verify(
  'typescript-negative',
  'assignment/null/argument/return errors',
  () => {
    const r = command(
      'ts-invalid',
      bin('tsc'),
      ['--project', 'tsconfig.json', '--pretty', 'false'],
      invalid,
    );
    assert.notEqual(r.exitCode, 0);
    assert.match(r.stdout, /TS2322/);
    assert.match(r.stdout, /TS2345/);
    return {
      exitCode: r.exitCode,
      diagnostics: r.stdout.split('\n').filter(Boolean),
    };
  },
);
const configURL = pathToFileURL(resolve(root, 'eslint.config.mjs')).href;
function lintFixture(directory, metrics = false) {
  writeFileSync(
    resolve(directory, 'eslint.config.mjs'),
    `import {qualityConfig} from ${JSON.stringify(configURL)};\nexport default qualityConfig({project:'./tsconfig.json',fixture:true,metrics:${metrics}});\n`,
  );
  const r = command(
    'eslint-' + directory.split('/').at(-1),
    bin('eslint'),
    ['--config', 'eslint.config.mjs', '--format', 'json', 'src'],
    directory,
  );
  assert.ok([0, 1].includes(r.exitCode), r.stderr);
  const files = JSON.parse(r.stdout);
  assert.ok(
    files.every((f) => !f.fatalErrorCount),
    r.stdout,
  );
  return { r, messages: files.flatMap((f) => f.messages) };
}
await verify('eslint-positive', 'valid typed code passes', () => {
  const { r, messages } = lintFixture(valid);
  assert.equal(r.exitCode, 0, JSON.stringify(messages));
  return { exitCode: 0 };
});
await verify(
  'eslint-negative',
  'floating/misused promise and incomplete switch',
  () => {
    const { r, messages } = lintFixture(lint);
    for (const rule of [
      'no-floating-promises',
      'no-misused-promises',
      'switch-exhaustiveness-check',
      'no-unsafe-assignment',
      'no-unsafe-return',
      'rules-of-hooks',
    ])
      assert.ok(
        messages.some((m) => m.ruleId.endsWith(rule)),
        rule,
      );
    return { exitCode: r.exitCode, rules: messages.map((m) => m.ruleId) };
  },
);
const configPath = resolve(dependency, 'depcruise.json');
const dependencyResults = {};
for (const runtime of [false, true]) {
  const config = dependencyConfig(
    resolve(dependency, 'tsconfig.json'),
    runtime,
  );
  config.options.exclude = { path: 'node_modules' };
  writeFileSync(configPath, JSON.stringify(config));
  const r = command(
    runtime ? 'dep-runtime' : 'dep-all',
    bin('depcruise'),
    ['--config', configPath, '--output-type', 'json', 'src'],
    dependency,
  );
  dependencyResults[runtime ? 'runtime' : 'combined'] = {
    r,
    data: JSON.parse(r.stdout),
  };
}
await verify(
  'dependency-negative',
  'forbidden layer, unresolved alias-aware edge, runtime/barrel cycle',
  () => {
    const { data } = dependencyResults.combined;
    const rules = data.summary.violations.map((v) => v.rule.name);
    assert.ok(rules.includes('domain-no-infrastructure'));
    assert.ok(rules.includes('no-unresolved'));
    assert.ok(
      data.modules.some(
        (m) =>
          m.source.endsWith('/alias.ts') &&
          m.dependencies.some((d) => d.resolved === 'src/components/ui.ts'),
      ),
    );
    assert.ok(
      dependencyResults.runtime.data.summary.violations.some(
        (v) => v.rule.name === 'no-runtime-cycle',
      ),
    );
    assert.ok(
      !dependencyResults.runtime.data.summary.violations.some(
        (v) => v.rule.name === 'no-runtime-cycle' && /types-/.test(v.from),
      ),
    );
    return {
      rules,
      runtimeCycles: dependencyResults.runtime.data.summary.violations.filter(
        (v) => v.rule.name === 'no-runtime-cycle',
      ),
    };
  },
);
await verify(
  'dependency-type-dynamic-worker',
  'types visible and removed from runtime; dynamic/Worker status recorded',
  () => {
    const all = dependencyResults.combined.data.modules.flatMap(
      (m) => m.dependencies,
    );
    const runtime = dependencyResults.runtime.data.modules.flatMap(
      (m) => m.dependencies,
    );
    assert.ok(all.some((d) => d.preCompilationOnly));
    assert.ok(!runtime.some((d) => d.preCompilationOnly));
    assert.ok(all.some((d) => d.dynamic));
    return {
      combinedEdges: all.length,
      runtimeEdges: runtime.length,
      typeEdges: all.filter((d) => d.preCompilationOnly).length,
      workerDetected: all.some((d) => d.resolved === 'src/job.worker.ts'),
      limitation:
        'new URL is not guaranteed to be understood by both graph tools; Worker entry and custom AST audit provide independent coverage',
    };
  },
);
await verify('dependency-positive', 'valid dependency passes', () => {
  const config = dependencyConfig(resolve(valid, 'tsconfig.json'), true);
  writeFileSync(resolve(valid, 'depcruise.json'), JSON.stringify(config));
  const r = command(
    'dep-valid',
    bin('depcruise'),
    ['--config', 'depcruise.json', '--output-type', 'json', 'src'],
    valid,
  );
  assert.equal(r.exitCode, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).summary.violations.length, 0);
  return { exitCode: 0 };
});
await verify('documents-positive', 'valid link and Mermaid pass', async () => {
  const r = await checkDocuments({
    base: resolve(root, 'tools/quality/fixtures/documentation'),
    paths: ['valid.md'],
    modes: ['links', 'mermaid'],
  });
  assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
  return r.metrics;
});
await verify(
  'documents-negative',
  'missing link, Mermaid and file reference fail',
  async () => {
    const r = await checkDocuments({
      base: resolve(root, 'tools/quality/fixtures/documentation'),
      paths: ['broken.md'],
      modes: ['links', 'mermaid', 'references'],
    });
    for (const rule of [
      'broken-relative-link',
      'invalid-mermaid',
      'missing-code-file',
    ])
      assert.ok(r.findings.some((f) => f.ruleId === rule));
    return { rules: r.findings.map((f) => f.ruleId) };
  },
);
await verify(
  'worker-supplement',
  'new-URL Worker edge recovered by independent AST resolver',
  () => {
    const raw = ts.readConfigFile(
      resolve(dependency, 'tsconfig.json'),
      ts.sys.readFile,
    );
    const options = ts.parseJsonConfigFileContent(
      raw.config,
      ts.sys,
      dependency,
    ).options;
    const edges = workerEdges(dependency, ['src/main.ts'], options);
    assert.equal(edges.length, 1);
    assert.equal(edges[0].to, 'src/job.worker.ts');
    return { edges };
  },
);
await verify(
  'document-symbols',
  'export symbol exists; missing symbol fails',
  async () => {
    writeFileSync(
      resolve(valid, 'refs.md'),
      '# Refs\n\n<!-- code-ref: src/model/value.ts#double -->\n<!-- code-ref: src/model/value.ts#DoesNotExist -->\n',
    );
    const r = await checkDocuments({
      base: valid,
      paths: ['refs.md'],
      modes: ['references'],
    });
    assert.equal(r.findings.length, 1, JSON.stringify(r.findings));
    assert.equal(r.findings[0].ruleId, 'missing-code-symbol');
    return { references: r.metrics.references, failures: r.findings.length };
  },
);
await verify(
  'adr-positive-negative',
  'valid structure/index; duplicate ID and missing metadata/section/reference fail',
  async () => {
    const base = resolve(temp, 'adr-test');
    mkdirSync(resolve(base, 'docs/adr'), { recursive: true });
    const head =
      '# ADR-0001: Example\n\n- Status: Accepted\n- Date: 2026-12-01\n- Decision Date: 2026-12-01\n- Record Type: Contemporary\n- Subsystem: Fixture\n- Related Issues: None\n- Related Pull Requests: None\n- Related Documents: None\n- Supersedes: None\n- Superseded By: None\n';
    const body =
      head + adrSections.map((s) => '\n## ' + s + '\n\nText.\n').join('');
    writeFileSync(resolve(base, 'docs/adr/0001-example.md'), body);
    writeFileSync(
      resolve(base, 'docs/adr/README.md'),
      '# ADR\n\n| ADR-0001 | [Example](0001-example.md) | Accepted | 2026-12-01 | Contemporary | Fixture | None |\n',
    );
    let r = await checkDocuments({
      base,
      paths: ['docs/adr/0001-example.md'],
      modes: ['adr'],
    });
    assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
    writeFileSync(
      resolve(base, 'docs/adr/0001-other.md'),
      body
        .replace('- Status: Accepted', '- Status: Invalid')
        .replace('## Context', '## Missing')
        .replace('- Supersedes: None', '- Supersedes: ADR-9999'),
    );
    r = await checkDocuments({
      base,
      paths: ['docs/adr/0001-example.md', 'docs/adr/0001-other.md'],
      modes: ['adr'],
    });
    for (const id of [
      'adr-duplicate-id',
      'adr-status',
      'adr-section',
      'adr-index',
      'adr-supersedes',
    ])
      assert.ok(
        r.findings.some((f) => f.ruleId === id),
        id,
      );
    return { rules: r.findings.map((f) => f.ruleId) };
  },
);
if (full) {
  await verify(
    'madge-dependencies',
    'independent runtime and type cycle detector compared with dependency-cruiser',
    async () => {
      const madge = (await import('madge')).default;
      const options = {
        baseDir: resolve(dependency, 'src'),
        fileExtensions: ['ts', 'tsx'],
        tsConfig: resolve(dependency, 'tsconfig.json'),
      };
      const combined = await madge(resolve(dependency, 'src'), options);
      const runtime = await madge(resolve(dependency, 'src'), {
        ...options,
        detectiveOptions: {
          ts: { skipTypeImports: true },
          tsx: { skipTypeImports: true },
        },
      });
      assert.ok(
        combined
          .circular()
          .some((cycle) => cycle.some((path) => path.includes('model/a.ts'))),
      );
      assert.ok(
        combined
          .circular()
          .some((cycle) => cycle.some((path) => path.includes('types-a.ts'))),
      );
      assert.ok(
        runtime
          .circular()
          .some((cycle) => cycle.some((path) => path.includes('model/a.ts'))),
      );
      assert.ok(
        !runtime
          .circular()
          .some((cycle) => cycle.some((path) => path.includes('types-a.ts'))),
      );
      return {
        combinedCycles: combined.circular(),
        runtimeCycles: runtime.circular(),
        warnings: combined.warnings(),
      };
    },
  );

  await verify(
    'complexity',
    'flat and nested same CC, distinct cognitive',
    () => {
      const dir = project('complexity');
      const { messages } = lintFixture(dir, true);
      const ccs = messages.filter((m) => m.ruleId === 'complexity');
      assert.equal(ccs.length, 4);
      assert.ok(
        ccs.filter((m) => /complexity of 3\./.test(m.message)).length >= 2,
      );
      const cognitive = messages.filter(
        (m) => m.ruleId === 'sonarjs/cognitive-complexity',
      );
      return {
        cyclomatic: ccs.map((m) => ({ line: m.line, message: m.message })),
        cognitive: cognitive.map((m) => ({ line: m.line, message: m.message })),
      };
    },
  );
  await verify(
    'unused',
    'orphan and unused export detected; dynamic/worker files retained',
    () => {
      const dir = project('unused');
      const r = command(
        'knip',
        bin('knip'),
        [
          '--config',
          'knip.json',
          '--reporter',
          'json',
          '--no-progress',
          '--no-gitignore',
        ],
        dir,
      );
      assert.ok([0, 1].includes(r.exitCode), r.stderr);
      const data = JSON.parse(r.stdout);
      const unusedFiles = [
        ...(data.files ?? []),
        ...(data.issues ?? []).flatMap((i) =>
          (i.files ?? []).map((f) => f.name),
        ),
      ];
      assert.ok(unusedFiles.some((f) => f.endsWith('orphan.ts')));
      assert.ok(!unusedFiles.some((f) => /lazy|worker/.test(f)));
      assert.ok(
        data.issues.some((i) => i.exports?.some((e) => e.name === 'unused')),
      );
      return data;
    },
  );
  await verify(
    'duplicates',
    'above-threshold exact/spacing/comment clones; small clone omitted',
    () => {
      const out = resolve(temp, 'jscpd');
      const r = command('jscpd', bin('jscpd'), [
        'tools/quality/fixtures/duplicates',
        '--min-tokens',
        '50',
        '--min-lines',
        '5',
        '--mode',
        'weak',
        '--reporters',
        'json',
        '--output',
        out,
      ]);
      assert.equal(r.exitCode, 0, r.stderr);
      const d = JSON.parse(
        readFileSync(resolve(out, 'jscpd-report.json'), 'utf8'),
      );
      assert.ok(d.duplicates.length > 0);
      assert.ok(
        !d.duplicates.some((e) =>
          [e.firstFile?.name, e.secondFile?.name].some((p) =>
            p?.endsWith('short.ts'),
          ),
        ),
      );
      return {
        statistics: d.statistics,
        pairs: d.duplicates.map((e) => [e.firstFile?.name, e.secondFile?.name]),
        limitation:
          'identifier-renamed and near-miss behavior is measured, not assumed from exact-match rate',
      };
    },
  );
  await verify(
    'coverage',
    'hand-calculated original-source counters including unseen module',
    () => {
      const r = coverage({ fixture: true });
      assert.equal(r.status, 'success', r.error);
      const expected = JSON.parse(
        readFileSync(
          resolve(root, 'tools/quality/fixtures/coverage/expected.json'),
          'utf8',
        ),
      );
      assert.equal(r.metrics.files, expected.files);
      for (const key of ['lines', 'statements', 'functions', 'branches'])
        for (const n of ['total', 'covered'])
          assert.equal(
            r.metrics.totals[key][n],
            expected[key][n],
            `${key}.${n}`,
          );
      return {
        totals: r.metrics.totals,
        paths: r.metrics.paths,
        provider: r.metrics.provider,
      };
    },
  );
  await verify(
    'security',
    'unsafe taint, safe sanitizer, eval, non-determinism',
    () => {
      const path = resolve(
        root,
        'node_modules/.cache/quality-semgrep/bin/semgrep',
      );
      const r = command(
        'semgrep',
        process.env.SEMGREP_BIN || (existsSync(path) ? path : 'semgrep'),
        [
          'scan',
          '--config',
          'tools/quality/configs/semgrep.yml',
          '--json',
          '--metrics=off',
          '--disable-version-check',
          '--no-git-ignore',
          'tools/quality/fixtures/security',
        ],
      );
      assert.equal(r.exitCode, 0, r.stderr);
      const data = JSON.parse(r.stdout);
      assert.equal(data.errors.length, 0, JSON.stringify(data.errors));
      assert.ok(
        data.results.some(
          (f) => f.check_id.endsWith('unsafe-html-flow') && f.start.line === 4,
        ),
      );
      assert.ok(
        !data.results.some(
          (f) => f.check_id.endsWith('unsafe-html-flow') && f.start.line === 5,
        ),
      );
      assert.ok(
        data.results.some((f) => f.check_id.endsWith('generator-no-random')),
      );
      assert.ok(
        data.results.some((f) => f.check_id.endsWith('dynamic-evaluation')),
      );
      assert.ok(
        data.results.some((f) => f.check_id.endsWith('javascript-url')),
      );
      return {
        rules: data.results.map((f) => ({
          rule: f.check_id,
          line: f.start.line,
          path: f.path,
        })),
      };
    },
  );
  await verify(
    'codeql-security',
    'Code injection detected; DOM/Generator-policy limits recorded',
    () => {
      const executable =
        process.env.CODEQL_BIN ||
        resolve(root, 'node_modules/.cache/quality-codeql/codeql/codeql');
      const database = resolve(cache, 'codeql-fixture-database'),
        sarif = resolve(cache, 'codeql-fixture.sarif');
      const created = command('codeql-create', executable, [
        'database',
        'create',
        database,
        '--language=javascript-typescript',
        '--source-root=' + resolve(root, 'tools/quality/fixtures/security'),
        '--overwrite',
      ]);
      assert.equal(created.exitCode, 0, created.stderr);
      rmSync(sarif, { force: true });
      const analyzed = command('codeql-analyze', executable, [
        'database',
        'analyze',
        database,
        'codeql/javascript-queries:codeql-suites/javascript-security-and-quality.qls',
        '--format=sarif-latest',
        '--output=' + sarif,
        '--threads=2',
      ]);
      assert.equal(analyzed.exitCode, 0, analyzed.stderr);
      const data = JSON.parse(readFileSync(sarif, 'utf8'));
      const detected = data.runs.flatMap((r) => r.results ?? []);
      assert.ok(detected.some((f) => f.ruleId === 'js/code-injection'));
      return {
        results: detected.map((f) => ({
          rule: f.ruleId,
          line: f.locations?.[0]?.physicalLocation?.region?.startLine,
        })),
        knownMiss:
          'DOM assignment in this isolated declaration-only fixture was not detected; sanitized case is not proof of sanitizer modeling',
        unsupported:
          'Generator determinism policy is checked by local Semgrep rules, not the standard CodeQL suite',
        elapsedMs: created.elapsedMs + analyzed.elapsedMs,
      };
    },
  );
}
save(
  full ? 'tool-verification-full.json' : 'tool-verification-mandatory.json',
  {
    schemaVersion: 1,
    commit: (await import('./core.mjs')).git('rev-parse', 'HEAD'),
    measuredAt: new Date().toISOString(),
    mode: full ? 'full' : 'mandatory',
    elapsedMs: performance.now() - start,
    fixtures: rows,
    passed: rows.every((r) => r.status === 'passed'),
  },
);
if (rows.some((r) => r.status === 'failed')) process.exitCode = 1;
