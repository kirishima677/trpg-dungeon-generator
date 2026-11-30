import assert from "node:assert/strict";
import { test } from "node:test";
import { collectAnalysis } from "../scripts/audit/analyze";
import {
  category,
  language,
  moduleOf,
  readTree,
  target,
} from "../scripts/audit/common";
import type { TrackedFile } from "../scripts/audit/common";
const file = (path: string, text: string): TrackedFile => ({
  path,
  text,
  bytes: Buffer.from(text),
  mode: "100644",
  oid: "fixture",
  category: category(path),
  language: language(path),
  module: moduleOf(path),
});
const metadata = [
  file(
    "package.json",
    JSON.stringify({
      dependencies: { react: "1" },
      devDependencies: {},
      scripts: { test: "node --test" },
    }),
  ),
  file("package-lock.json", JSON.stringify({ packages: {} })),
  file(
    "tsconfig.app.json",
    JSON.stringify({
      compilerOptions: {
        baseUrl: ".",
        paths: { "@domain/*": ["src/model/*"] },
      },
    }),
  ),
];
function inspect(extra: TrackedFile[]) {
  return collectAnalysis([...metadata, ...extra]) as any;
}
test("audit classifies each immutable Git blob once and reconciles physical lines without counting strings as comments", () => {
  const result = inspect([
    file(
      "src/model/a.ts",
      '// comment\nexport const url="https://example.test"; // mixed\n\n/* block\ncomment */\n',
    ),
    file("tests/fixtures/a.ts", "export const f=1;\n"),
  ]);
  const metrics = result["metrics.json"];
  assert.equal(metrics.totals.files, 5);
  assert.equal(
    Object.values(metrics.categories).reduce(
      (n: number, c: any) => n + c.files,
      0,
    ),
    5,
  );
  const a = metrics.fileMetrics.find((f: any) => f.path === "src/model/a.ts");
  assert.equal(a.physical, 5);
  assert.equal(a.blank, 1);
  assert.equal(a.comment, 3);
  assert.equal(a.sloc, 1);
  assert.equal(a.blank + a.comment + a.content, a.physical);
  const baseline = readTree(target);
  assert.equal(new Set(baseline.map((f) => f.path)).size, baseline.length);
  assert.ok(!baseline.some((f) => f.path.includes("node_modules/")));
});
test("audit computes own-function decisions independently from nested callbacks", () => {
  const report = inspect([
    file(
      "src/model/a.ts",
      "export function outer(x:boolean){if(x){return [1].map(n=>n?1:0);}return 0;}",
    ),
  ])["complexity.json"];
  const outer = report.functions.find((f: any) => f.name === "outer");
  assert.equal(outer.cyclomatic, 2);
  assert.equal(outer.localFunctions, 1);
  assert.equal(
    report.functions.find((f: any) => f.name !== "outer").cyclomatic,
    2,
  );
  assert.equal(report.cognitiveComplexity, null);
});
test("audit distinguishes type, dynamic, Worker, alias, barrel and runtime dependencies and their cycles", () => {
  const report = inspect([
    file(
      "src/main.tsx",
      'import type {A} from "./model/a"; import("./lazy"); new Worker(new URL("./job.worker.ts",import.meta.url)); import {b} from "@domain/b"; export {b} from "./model/b";',
    ),
    file("src/model/a.ts", 'import type {B} from "./b"; export type A=B;'),
    file(
      "src/model/b.ts",
      'import type {A} from "./a"; export type B=A; export const b=1;',
    ),
    file("src/lazy.ts", "export const lazy=1;"),
    file("src/job.worker.ts", "export const worker=1;"),
  ])["dependencies.json"];
  assert.equal(report.unresolved.length, 0);
  assert.ok(
    report.edges.some(
      (e: any) => e.specifier === "@domain/b" && e.to === "src/model/b.ts",
    ),
  );
  assert.ok(report.edges.some((e: any) => e.kind === "worker"));
  assert.ok(report.edges.some((e: any) => e.kind === "dynamic"));
  assert.equal(report.cycles.runtimeStatic.length, 0);
  assert.equal(report.cycles.typeOnly.length, 1);
});
test("audit duplication uses union coverage rather than adding overlapping matches; Markdown image links are resolved", () => {
  const text =
    "export function long(){" +
    Array.from({ length: 30 }, (_, i) => `const value${i}=${i};`).join("") +
    "return 1;}";
  const r = inspect([
    file("src/a.ts", text),
    file("src/b.ts", text),
    file("docs/readme.md", "![image](images/a.svg)\n"),
    file("docs/images/a.svg", "<svg/>"),
  ]);
  const d = r["duplicates.json"].results[0];
  assert.ok(d.coveredTokens <= d.totalTokens);
  assert.equal(d.duplicateTokenPercent, 100);
  assert.ok(
    !r["dependencies.json"].unused.assetCandidates.includes(
      "docs/images/a.svg",
    ),
  );
});
test("audit counts imported test bindings rather than arbitrary RegExp.test calls", () => {
  const r = inspect([
    file(
      "tests/a.test.ts",
      'import {test as check} from "node:test"; check("real",()=>{/example/.test("x")}); check.skip("later",()=>{}); const object={test(){}}; object.test();',
    ),
  ])["symbols.json"];
  assert.equal(r.testDeclarations.length, 2);
  assert.equal(r.testDeclarations[0].name, "real");
  assert.equal(r.testDeclarations[1].mode, "skip");
});
test("native coverage with duplicate module paths never becomes a fabricated source percentage", async () => {
  const { summarizeCoverage } = await import("../scripts/audit/coverage");
  const f = {
    path: "src/model/types.ts",
    totalLineCount: 10,
    coveredLinePercent: 50,
    coveredBranchPercent: 30,
  };
  const report = summarizeCoverage({
    summary: { success: true },
    coverage: { files: [f, f], totals: { coveredBranchPercent: 30 } },
  });
  assert.equal(report.status, "partial");
  assert.ok(report.normalized);
  assert.equal(report.normalized.authoredBranchCoverage, null);
  assert.equal(report.normalized.duplicatePathOccurrences, 1);
  assert.equal(report.nativeTotals.coveredBranchPercent, 30);
});
test("comparison reports changed metrics, keeps missing values null, fails golden mismatch and never edits its inputs", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } =
      await import("node:fs"),
    { tmpdir } = await import("node:os"),
    { join } = await import("node:path"),
    { spawnSync } = await import("node:child_process");
  const temp = mkdtempSync(join(tmpdir(), "dungeon-audit-test-")),
    before = join(temp, "before"),
    after = join(temp, "after"),
    out = join(temp, "result");
  mkdirSync(before);
  mkdirSync(after);
  const metrics = (sloc: number) => ({
    commit: "fixture",
    toolVersions: { method: "test" },
    totals: { files: 1 },
    fileMetrics: [{ category: "Production Source", physical: 20 }],
    categories: { "Production Source": { sloc }, "Test Source": { sloc: 0 } },
  });
  try {
    writeFileSync(join(before, "metrics.json"), JSON.stringify(metrics(10)));
    writeFileSync(join(after, "metrics.json"), JSON.stringify(metrics(11)));
    writeFileSync(
      join(before, "generation-baseline.json"),
      JSON.stringify({ fingerprint: "before" }),
    );
    writeFileSync(
      join(after, "generation-baseline.json"),
      JSON.stringify({ fingerprint: "after" }),
    );
    const unchanged = readFileSync(join(before, "metrics.json"), "utf8");
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/audit/compare.ts",
        "--before",
        before,
        "--after",
        after,
        "--out",
        out,
      ],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(
      readFileSync(join(out, "comparison.json"), "utf8"),
    );
    assert.equal(report.metrics.productionSloc.delta, 1);
    assert.equal(report.metrics.productionCC.delta, null);
    assert.equal(report.generation.equal, false);
    assert.equal(readFileSync(join(before, "metrics.json"), "utf8"), unchanged);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
