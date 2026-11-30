import { tokens, comments, lines } from "./lexical";
import { functionNode, line, analyzeFunction } from "./functionMetrics";
import { measureDuplicates } from "./duplicates";
import { collectHistory } from "./history";
import {
  ts,
  root,
  resolve,
  relative,
  dirname,
  readTree,
  isCode,
  parse,
  distribution,
  stamp,
  write,
  target,
} from "./common";
import { pathToFileURL } from "node:url";
import type { TrackedFile } from "./common";
export function collectAnalysis(files: TrackedFile[]) {
  const reports: Record<string, unknown> = {};
  const write = (name: string, value: unknown) => {
    reports[name] = value;
  };
  const code = files.filter((f) => f.text !== null && isCode(f)),
    byPath = new Map(files.map((f) => [f.path, f]));
  const sourceFiles = new Map(code.map((f) => [f.path, parse(f)]));
  const functionMetrics: any[] = [],
    symbols: any[] = [],
    testDeclarations: any[] = [],
    debt: any[] = [],
    typeSafety: any[] = [],
    edges: any[] = [],
    parseDiagnostics: any[] = [];
  function addEdge(
    from: string,
    specifier: string,
    kind: string,
    names: string[] = [],
    pos = 1,
  ) {
    let resolved: string | null = null,
      external: string | null = null;
    if (specifier.startsWith(".")) {
      const base = relative(
        root,
        resolve(root, dirname(from), specifier),
      ).replaceAll("\\", "/");
      resolved =
        [
          base,
          ...[".ts", ".tsx", ".js", ".mjs", ".json", ".css", ".svg"].map(
            (e) => base + e,
          ),
          ...["/index.ts", "/index.tsx", "/index.js"].map((e) => base + e),
        ].find((p) => byPath.has(p)) ?? null;
    } else {
      const config = ts.parseJsonConfigFileContent(
        ts.parseConfigFileTextToJson(
          "tsconfig.app.json",
          byPath.get("tsconfig.app.json")?.text ?? "{}",
        ).config,
        ts.sys,
        root,
      ).options;
      const r = ts.resolveModuleName(specifier, resolve(root, from), config, {
        fileExists: (p) =>
          byPath.has(relative(root, p).replaceAll("\\", "/")) ||
          ts.sys.fileExists(p),
        readFile: (p) =>
          byPath.get(relative(root, p).replaceAll("\\", "/"))?.text ??
          ts.sys.readFile(p),
        directoryExists: (p) =>
          [...byPath.keys()].some((k) =>
            k.startsWith(relative(root, p).replaceAll("\\", "/") + "/"),
          ) || ts.sys.directoryExists(p),
      }).resolvedModule;
      if (r && !r.isExternalLibraryImport) {
        const path = relative(root, r.resolvedFileName).replaceAll("\\", "/");
        if (byPath.has(path)) resolved = path;
      }
      if (!resolved)
        external = specifier.startsWith("@")
          ? specifier.split("/").slice(0, 2).join("/")
          : specifier.split("/")[0];
    }
    edges.push({
      from,
      to: resolved,
      specifier,
      kind,
      names,
      line: pos,
      external,
      unresolved: !resolved && !external,
    });
  }
  for (const f of code) {
    const sf = sourceFiles.get(f.path)!;
    for (const d of (
      sf as ts.SourceFile & { parseDiagnostics: ts.Diagnostic[] }
    ).parseDiagnostics)
      parseDiagnostics.push({
        path: f.path,
        start: d.start,
        message: ts.flattenDiagnosticMessageText(d.messageText, " "),
      });
    const testBindings = new Set<string>();
    for (const statement of sf.statements)
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        ["node:test", "@playwright/test"].includes(
          statement.moduleSpecifier.text,
        )
      ) {
        if (statement.importClause?.name)
          testBindings.add(statement.importClause.name.text);
        const b = statement.importClause?.namedBindings;
        if (b && ts.isNamedImports(b))
          for (const element of b.elements)
            if (
              ["test", "it"].includes(
                element.propertyName?.text ?? element.name.text,
              )
            )
              testBindings.add(element.name.text);
      }
    const flags = {
      any: 0,
      unknown: 0,
      assertions: 0,
      nonNull: 0,
      readonly: 0,
      optional: 0,
      unions: 0,
      interfaces: 0,
      typeAliases: 0,
      classes: 0,
      genericUses: 0,
    };
    const visit = (n: ts.Node) => {
      if (functionNode(n)) functionMetrics.push(analyzeFunction(n, f, sf));
      if (n.kind === ts.SyntaxKind.AnyKeyword) flags.any++;
      if (n.kind === ts.SyntaxKind.UnknownKeyword) flags.unknown++;
      if (ts.isAsExpression(n) || ts.isTypeAssertionExpression(n))
        flags.assertions++;
      if (ts.isNonNullExpression(n)) flags.nonNull++;
      if (n.kind === ts.SyntaxKind.ReadonlyKeyword) flags.readonly++;
      if ("questionToken" in n && n.questionToken) flags.optional++;
      if (ts.isUnionTypeNode(n)) flags.unions++;
      if (ts.isInterfaceDeclaration(n)) flags.interfaces++;
      if (ts.isTypeAliasDeclaration(n)) flags.typeAliases++;
      if (ts.isClassDeclaration(n) || ts.isClassExpression(n)) flags.classes++;
      if (ts.isTypeReferenceNode(n) && n.typeArguments?.length)
        flags.genericUses++;
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
        const c = n.importClause;
        if (!c)
          addEdge(
            f.path,
            n.moduleSpecifier.text,
            "runtime-static",
            [],
            line(sf, n),
          );
        else {
          const bindings = c.namedBindings,
            typeNames: string[] = [],
            valueNames: string[] = [];
          if (c.name) (c.isTypeOnly ? typeNames : valueNames).push("default");
          if (bindings) {
            if (ts.isNamespaceImport(bindings))
              (c.isTypeOnly ? typeNames : valueNames).push("*");
            else
              for (const el of bindings.elements)
                (c.isTypeOnly || el.isTypeOnly ? typeNames : valueNames).push(
                  el.propertyName?.text ?? el.name.text,
                );
          }
          if (typeNames.length)
            addEdge(
              f.path,
              n.moduleSpecifier.text,
              "type",
              typeNames,
              line(sf, n),
            );
          if (valueNames.length)
            addEdge(
              f.path,
              n.moduleSpecifier.text,
              "runtime-static",
              valueNames,
              line(sf, n),
            );
        }
      }
      if (
        ts.isExportDeclaration(n) &&
        n.moduleSpecifier &&
        ts.isStringLiteral(n.moduleSpecifier)
      ) {
        if (!n.exportClause)
          addEdge(
            f.path,
            n.moduleSpecifier.text,
            n.isTypeOnly ? "type" : "runtime-static",
            ["*"],
            line(sf, n),
          );
        else if (ts.isNamedExports(n.exportClause)) {
          for (const el of n.exportClause.elements)
            addEdge(
              f.path,
              n.moduleSpecifier.text,
              n.isTypeOnly || el.isTypeOnly ? "type" : "runtime-static",
              [el.propertyName?.text ?? el.name.text],
              line(sf, n),
            );
        }
      }
      if (
        ts.isImportTypeNode(n) &&
        ts.isLiteralTypeNode(n.argument) &&
        ts.isStringLiteral(n.argument.literal)
      )
        addEdge(f.path, n.argument.literal.text, "type", [], line(sf, n));
      if (
        ts.isCallExpression(n) &&
        n.arguments[0] &&
        ts.isStringLiteralLike(n.arguments[0])
      ) {
        const name = n.expression.getText(sf);
        if (
          n.expression.kind === ts.SyntaxKind.ImportKeyword ||
          ["require", "tsImport"].includes(name)
        )
          addEdge(
            f.path,
            n.arguments[0].text,
            name === "require" ? "runtime-static" : "dynamic",
            [],
            line(sf, n),
          );
      }
      if (
        ts.isNewExpression(n) &&
        n.expression.getText(sf) === "URL" &&
        n.arguments?.[0] &&
        ts.isStringLiteralLike(n.arguments[0])
      ) {
        const parent = n.parent;
        if (["..", ".", "../", "./"].includes(n.arguments[0].text)) return;
        addEdge(
          f.path,
          n.arguments[0].text,
          ts.isNewExpression(parent) &&
            parent.expression.getText(sf).endsWith("Worker")
            ? "worker"
            : "asset",
          [],
          line(sf, n),
        );
      }
      if (ts.isCallExpression(n)) {
        const expr = n.expression.getText(sf);
        if (
          testBindings.has(expr) ||
          ["skip", "todo", "only"].some((mode) =>
            [...testBindings].some((binding) => expr === binding + "." + mode),
          )
        ) {
          const first = n.arguments[0];
          testDeclarations.push({
            path: f.path,
            line: line(sf, n),
            call: expr,
            name:
              first && ts.isStringLiteralLike(first)
                ? first.text
                : "<computed>",
            mode: expr.endsWith(".skip")
              ? "skip"
              : expr.endsWith(".todo")
                ? "todo"
                : expr.endsWith(".only")
                  ? "only"
                  : "normal",
          });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    for (const statement of sf.statements) {
      if (ts.isExportDeclaration(statement)) {
        if (statement.exportClause && ts.isNamedExports(statement.exportClause))
          for (const el of statement.exportClause.elements)
            symbols.push({
              path: f.path,
              name: el.name.text,
              line: line(sf, statement),
              kind:
                statement.isTypeOnly || el.isTypeOnly
                  ? "type-export"
                  : "reexport",
            });
        else
          symbols.push({
            path: f.path,
            name: "*",
            line: line(sf, statement),
            kind: "barrel",
          });
      } else if (ts.isExportAssignment(statement))
        symbols.push({
          path: f.path,
          name: "default",
          line: line(sf, statement),
          kind: "default-export",
        });
      else if (
        ts.canHaveModifiers(statement) &&
        ts
          .getModifiers(statement)
          ?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        if (ts.isVariableStatement(statement))
          for (const d of statement.declarationList.declarations)
            symbols.push({
              path: f.path,
              name: d.name.getText(sf),
              line: line(sf, d),
              kind: "variable",
            });
        else
          symbols.push({
            path: f.path,
            name: ts
              .getModifiers(statement)
              ?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
              ? "default"
              : ((statement as ts.NamedDeclaration).name?.getText(sf) ??
                "default"),
            line: line(sf, statement),
            kind: ts.SyntaxKind[statement.kind],
          });
      }
    }
    const sourceComments = tokens(f.text!, f.path.endsWith(".tsx")).filter(
      (t) => comments.has(t.kind),
    );
    for (const c of sourceComments)
      if (
        /TODO|FIXME|HACK|XXX|@deprecated|暫定|未対応|互換|compatib|legacy|backward|temporary|unimplemented|unsupported/i.test(
          c.text,
        )
      )
        debt.push({
          path: f.path,
          line: sf.getLineAndCharacterOfPosition(c.start).line + 1,
          text: c.text.slice(0, 500),
        });
    typeSafety.push({
      path: f.path,
      category: f.category,
      ...flags,
      tsIgnore: sourceComments.filter((c) => /@ts-ignore/.test(c.text)).length,
      tsExpectError: sourceComments.filter((c) =>
        /@ts-expect-error/.test(c.text),
      ).length,
    });
  }
  // HTML/CSS asset links are separate edges and are never mistaken for runtime TypeScript imports.
  for (const f of files.filter(
    (f) => ["HTML", "CSS"].includes(f.language) && f.text,
  ))
    for (const match of f.text!.matchAll(
      /(?:src|href)=["']([^"']+)["']|url\(["']?([^)'"\s]+)["']?\)/g,
    )) {
      let spec = match[1] ?? match[2];
      if (/^(?:https?:|data:|#)/.test(spec)) continue;
      if (spec.startsWith("/")) spec = relative(dirname(f.path), spec.slice(1));
      if (!spec.startsWith(".")) spec = "./" + spec;
      addEdge(f.path, spec, "asset");
    }
  for (const f of files.filter((f) => f.language === "Markdown" && f.text))
    for (const m of f.text!.matchAll(
      /!?\[[^\]]*\]\(([^\s)]+)(?:\s+[^)]*)?\)/g,
    )) {
      let spec = m[1].split(/[?#]/)[0];
      if (!spec || /^(?:[a-z]+:|#)/i.test(spec)) continue;
      if (spec.startsWith("/")) spec = relative(dirname(f.path), spec.slice(1));
      if (!spec.startsWith(".")) spec = "./" + spec;
      addEdge(f.path, spec, "documentation");
    }
  const fileMetrics = files.map((f) => ({
    path: f.path,
    category: f.category,
    language: f.language,
    module: f.module,
    bytes: f.bytes.length,
    binary: f.text === null,
    symlink: f.mode === "120000",
    ...lines(f),
  }));
  function grouped(
    key: "category" | "language" | "module",
    source = fileMetrics,
  ) {
    return Object.fromEntries(
      [...new Set(source.map((f) => f[key]))].sort().map((k) => {
        const list = source.filter((f) => f[key] === k);
        return [
          k,
          {
            files: list.length,
            codeModules: list.filter(
              (f) => /\.(?:tsx?|[cm]?js)$/.test(f.path) && !f.binary,
            ).length,
            productionSloc: list
              .filter((f) => f.category === "Production Source")
              .reduce((n, f) => n + (f.sloc ?? 0), 0),
            testSloc: list
              .filter((f) => f.category === "Test Source")
              .reduce((n, f) => n + (f.sloc ?? 0), 0),
            fixtureSloc: list
              .filter((f) => f.category === "Test Fixture")
              .reduce((n, f) => n + (f.sloc ?? 0), 0),
            documentationPhysical: list
              .filter((f) => f.category === "Documentation")
              .reduce((n, f) => n + f.physical, 0),
            bytes: list.reduce((n, f) => n + f.bytes, 0),
            physical: list.reduce((n, f) => n + f.physical, 0),
            blank: list.reduce((n, f) => n + f.blank, 0),
            comment: list.reduce((n, f) => n + f.comment, 0),
            sloc: list.some((f) => f.sloc !== null)
              ? list.reduce((n, f) => n + (f.sloc ?? 0), 0)
              : null,
            largest: [...list].sort((a, b) => b.physical - a.physical)[0]?.path,
            distribution: distribution(
              list.filter((f) => !f.binary).map((f) => f.physical),
            ),
          },
        ];
      }),
    );
  }
  function scc(kinds: string[]) {
    const adjacency = new Map<string, string[]>();
    for (const f of code) adjacency.set(f.path, []);
    for (const e of edges)
      if (e.to && kinds.includes(e.kind) && adjacency.has(e.to))
        adjacency.get(e.from)?.push(e.to);
    let clock = 0;
    const index = new Map<string, number>(),
      low = new Map<string, number>(),
      stack: string[] = [],
      active = new Set<string>(),
      groups: string[][] = [];
    function visit(v: string) {
      index.set(v, clock);
      low.set(v, clock++);
      stack.push(v);
      active.add(v);
      for (const w of adjacency.get(v) ?? []) {
        if (!index.has(w)) {
          visit(w);
          low.set(v, Math.min(low.get(v)!, low.get(w)!));
        } else if (active.has(w))
          low.set(v, Math.min(low.get(v)!, index.get(w)!));
      }
      if (low.get(v) === index.get(v)) {
        const group: string[] = [];
        let w: string;
        do {
          w = stack.pop()!;
          active.delete(w);
          group.push(w);
        } while (w !== v);
        if (group.length > 1 || adjacency.get(v)?.includes(v))
          groups.push(group.sort());
      }
    }
    for (const v of adjacency.keys()) if (!index.has(v)) visit(v);
    return groups;
  }
  const resolvedEdges = edges.filter((e) => e.to),
    matrix: Record<string, Record<string, number>> = {};
  for (const e of resolvedEdges) {
    if (["type", "asset", "documentation"].includes(e.kind)) continue;
    const a = byPath.get(e.from)!.module,
      b = byPath.get(e.to)!.module;
    (matrix[a] ??= {})[b] = ((matrix[a] ??= {})[b] ?? 0) + 1;
  }
  const coupling = code.map((f) => {
    const incoming = new Set(
        resolvedEdges.filter((e) => e.to === f.path).map((e) => e.from),
      ),
      outgoing = new Set(
        resolvedEdges.filter((e) => e.from === f.path).map((e) => e.to),
      );
    return {
      path: f.path,
      fanIn: incoming.size,
      fanOut: outgoing.size,
      instability:
        incoming.size + outgoing.size
          ? outgoing.size / (incoming.size + outgoing.size)
          : null,
      exports: symbols.filter((s) => s.path === f.path).length,
    };
  });
  const entries = code
      .filter(
        (f) =>
          f.path === "src/main.tsx" ||
          f.path.endsWith(".worker.ts") ||
          /^(tests\/.*\.test\.ts|e2e\/.*\.spec\.ts|scripts\/|.*config\.[cm]?ts$)/.test(
            f.path,
          ) ||
          f.path === "e2e/previewHarness.tsx",
      )
      .map((f) => f.path),
    reachable = new Set<string>();
  const reach = (path: string) => {
    if (reachable.has(path)) return;
    reachable.add(path);
    for (const e of resolvedEdges.filter((e) => e.from === path)) reach(e.to);
  };
  entries.forEach(reach);
  const unusedExports = symbols.filter(
    (s) =>
      s.name !== "*" &&
      !entries.includes(s.path) &&
      !resolvedEdges.some(
        (e) =>
          e.to === s.path &&
          (e.names.includes(s.name) ||
            e.names.includes("*") ||
            ["dynamic", "worker"].includes(e.kind)),
      ),
  );
  const external = Object.fromEntries(
    [...new Set(edges.filter((e) => e.external).map((e) => e.external))]
      .sort()
      .map((p) => [
        p,
        edges
          .filter((e) => e.external === p)
          .map((e) => ({ from: e.from, kind: e.kind })),
      ]),
  );
  // Exact, identifier-preserving token windows. Coverage is a union per file, never sum of overlapping clones.
  const packageJson = JSON.parse(byPath.get("package.json")!.text!),
    lock = JSON.parse(byPath.get("package-lock.json")!.text!);
  const packages = Object.entries(lock.packages ?? {})
    .filter(([p]) => p)
    .map(([path, v]) => {
      const p = v as any;
      return {
        path,
        name: path.split("node_modules/").at(-1),
        version: p.version,
        dev: p.dev ?? false,
        license: p.license ?? null,
        resolved: p.resolved?.startsWith("https://")
          ? new URL(p.resolved).hostname
          : null,
      };
    });
  const declared = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };
  const metrics = {
    ...stamp(),
    definitions: {
      physical:
        "LF-separated physical lines; trailing final LF is not another blank line",
      sloc: "nonblank, non-comment-only physical lines for code languages; mixed comment/code lines count as code",
      comments:
        "TypeScript lexical scanner, CSS/HTML comment stripping; JSX/templates/regex/CSS strings can be approximate",
      classification:
        "one primary category per tracked blob; symlinks are counted as their Git blob, never followed",
      percentiles: "nearest rank; median averages two middle values",
      baselineProtection:
        "analysis reads immutable Git blobs, not its own newly generated untracked reports",
    },
    totals: {
      files: files.length,
      text: fileMetrics.filter((f) => !f.binary).length,
      binary: fileMetrics.filter((f) => f.binary).length,
      bytes: fileMetrics.reduce((n, f) => n + f.bytes, 0),
      physical: fileMetrics.reduce((n, f) => n + f.physical, 0),
      distribution: distribution(
        fileMetrics.filter((f) => !f.binary).map((f) => f.physical),
      ),
    },
    categories: grouped("category"),
    languages: grouped("language"),
    modules: grouped("module"),
    directories: Object.fromEntries(
      [...new Set(fileMetrics.map((f) => dirname(f.path)))]
        .sort()
        .map((dir) => [
          dir,
          {
            files: fileMetrics.filter((f) => dirname(f.path) === dir).length,
            physical: fileMetrics
              .filter((f) => dirname(f.path) === dir)
              .reduce((n, f) => n + f.physical, 0),
          },
        ]),
    ),
    fileMetrics,
    excludedTracked: fileMetrics.filter((f) => f.category === "Excluded"),
    parseDiagnostics,
  };
  write("metrics.json", metrics);
  write("symbols.json", {
    ...stamp(),
    symbols,
    types: typeSafety,
    testDeclarations,
    debt,
    documentationTasks: files
      .filter((f) => f.language === "Markdown" && f.text)
      .flatMap((f) =>
        f
          .text!.split("\n")
          .flatMap((text, i) =>
            text.startsWith("- [ ]")
              ? [{ path: f.path, line: i + 1, text }]
              : [],
          ),
      ),
    totals: {
      functions: functionMetrics.length,
      classes: typeSafety.reduce((n, f) => n + f.classes, 0),
      interfaces: typeSafety.reduce((n, f) => n + f.interfaces, 0),
      typeAliases: typeSafety.reduce((n, f) => n + f.typeAliases, 0),
      components: functionMetrics.filter((f) => f.component).length,
      hooks: functionMetrics.filter((f) => f.hook).length,
      exports: symbols.length,
    },
    limitations: [
      "Component/hook counts are naming/JSX AST heuristics",
      "export stars are declarations, not the expanded public API",
      "test declarations are AST call sites, not runtime parametrized test cases",
    ],
  });
  write("complexity.json", {
    ...stamp(),
    method:
      "AST own-function CC = 1 + if/loop/case/catch/conditional/&&/||/??; nested function bodies excluded; switch default and optional chaining add no decisions",
    cognitiveComplexity: null,
    cognitiveLimitation:
      "Formal Cognitive Complexity not measured. Nesting/returns/assignment counts are auxiliary metrics only.",
    functions: functionMetrics,
    productionDistribution: distribution(
      functionMetrics
        .filter((f) => f.category === "Production Source")
        .map((f) => f.cyclomatic),
    ),
    productionFunctionLoc: distribution(
      functionMetrics
        .filter((f) => f.category === "Production Source")
        .map((f) => f.loc),
    ),
  });
  write("dependencies.json", {
    ...stamp(),
    edges,
    matrix,
    coupling,
    moduleCoupling: Object.fromEntries(
      [
        ...new Set(
          Object.entries(matrix).flatMap(([from, to]) => [
            from,
            ...Object.keys(to),
          ]),
        ),
      ]
        .sort()
        .map((module) => {
          const efferent = Object.keys(matrix[module] ?? {}).filter(
              (k) => k !== module,
            ).length,
            afferent = Object.entries(matrix).filter(
              ([from, to]) => from !== module && to[module],
            ).length;
          return [
            module,
            {
              afferent,
              efferent,
              instability:
                afferent + efferent ? efferent / (afferent + efferent) : null,
            },
          ];
        }),
    ),
    entries,
    cycles: {
      runtimeStatic: scc(["runtime-static"]),
      runtimeIncludingDynamic: scc(["runtime-static", "dynamic", "worker"]),
      typeOnly: scc(["type"]),
      combined: scc(["type", "runtime-static", "dynamic", "worker"]),
    },
    unused: {
      unreachableFiles: code
        .filter((f) => !reachable.has(f.path))
        .map((f) => f.path),
      exportCandidates: unusedExports,
      assetCandidates: files
        .filter(
          (f) =>
            f.category === "Static Asset" &&
            !resolvedEdges.some((e) => e.to === f.path) &&
            !files.some(
              (o) =>
                o.text?.includes(f.path) ||
                o.text?.includes(f.path.replace(/^public\//, "")),
            ),
        )
        .map((f) => f.path),
      limitations: [
        "unused exports are import-name candidates, not proven dead code; implicit/public API/config/reflection must be reviewed",
        "entry points include every CLI and test; dynamic computed imports remain unresolved",
        "type graph SCCs are separate; combined cycles are not necessarily runtime initialization cycles",
      ],
    },
    external,
    unresolved: edges.filter((e) => e.unresolved),
  });
  write("duplicates.json", {
    ...stamp(),
    results: ["Production Source", "Test Source", "Test Fixture"].map((scope) =>
      measureDuplicates(code, scope),
    ),
  });
  write("packages.json", {
    ...stamp(),
    declared,
    packages,
    productionDeclared: Object.keys(packageJson.dependencies),
    developmentDeclared: Object.keys(packageJson.devDependencies),
    unusedDeclaredCandidates: Object.keys(declared).filter(
      (p) =>
        !edges.some((e) => e.external === p) &&
        !Object.values(packageJson.scripts).some((s: any) =>
          s.includes(
            p
              .replace("@playwright/test", "playwright")
              .replace("typescript", "tsc"),
          ),
        ),
    ),
    limitations: [
      "CLI/tool package usage may be implicit; transitive lock entries are not identical to unique packages",
      "outdated/audit registry results are separate network observations; no dependency changes are made",
    ],
  });
  return reports;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const reports = collectAnalysis(readTree());
  for (const [name, value] of Object.entries(reports)) write(name, value);
  write("history.json", collectHistory());
  const metrics = reports["metrics.json"] as { parseDiagnostics: unknown[] };
  if (metrics.parseDiagnostics.length) process.exitCode = 1;
  process.stdout.write(
    JSON.stringify({ commit: target, outputs: Object.keys(reports) }) + "\n",
  );
}
