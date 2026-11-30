import { readFileSync } from "node:fs";
import { argument, resolve, root, write } from "./common";
const before = argument("--before"),
  after = argument("--after");
if (!before || !after)
  throw Error(
    "Use --before <report-directory> --after <report-directory>; no baseline is overwritten.",
  );
const read = (dir: string, name: string) => {
  try {
    return JSON.parse(readFileSync(resolve(root, dir, name + ".json"), "utf8"));
  } catch {
    return null;
  }
};
const a = read(before, "metrics"),
  b = read(after, "metrics"),
  ca = read(before, "complexity"),
  cb = read(after, "complexity"),
  da = read(before, "dependencies"),
  db = read(after, "dependencies"),
  dupa = read(before, "duplicates"),
  dupb = read(after, "duplicates"),
  ba = read(before, "baseline-manifest"),
  bb = read(after, "baseline-manifest"),
  ga = read(before, "generation-baseline"),
  gb = read(after, "generation-baseline"),
  bua = read(before, "bundle"),
  bub = read(after, "bundle");
const delta = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null
    ? { before: a ?? null, after: b ?? null, delta: null }
    : { before: a, after: b, delta: b - a };
const symbolsA = read(before, "symbols"),
  symbolsB = read(after, "symbols"),
  generationA = read(before, "generation-performance"),
  generationB = read(after, "generation-performance");
const result = {
  schemaVersion: 1,
  measuredAt: new Date().toISOString(),
  comparisonKind:
    a?.commit && a.commit === b?.commit
      ? "same-commit repeat (not a post-refactor regression verdict)"
      : "before-after",
  directories: { before, after },
  before: a?.commit ?? null,
  after: b?.commit ?? null,
  warnings: [
    ...(!a || !b ? ["Metrics report missing; no zero substitution"] : []),
    ...(JSON.stringify(a?.toolVersions) !== JSON.stringify(b?.toolVersions)
      ? ["Tool versions differ; complexity/LOC may not be directly comparable"]
      : []),
    ...(JSON.stringify(ba?.environment) !== JSON.stringify(bb?.environment)
      ? [
          "Environment or lockfile differs; timings are observations, not a regression verdict",
        ]
      : []),
  ],
  metrics: {
    files: delta(a?.totals.files, b?.totals.files),
    giantProductionFiles: delta(
      a?.fileMetrics.filter(
        (f: any) => f.category === "Production Source" && f.physical > 500,
      ).length,
      b?.fileMetrics.filter(
        (f: any) => f.category === "Production Source" && f.physical > 500,
      ).length,
    ),
    exports: delta(symbolsA?.totals.exports, symbolsB?.totals.exports),
    productionSloc: delta(
      a?.categories["Production Source"]?.sloc,
      b?.categories["Production Source"]?.sloc,
    ),
    testSloc: delta(
      a?.categories["Test Source"]?.sloc,
      b?.categories["Test Source"]?.sloc,
    ),
    productionCC: delta(
      ca?.productionDistribution.mean,
      cb?.productionDistribution.mean,
    ),
    productionCCMax: delta(
      ca?.productionDistribution.max,
      cb?.productionDistribution.max,
    ),
    runtimeCycles: delta(
      da?.cycles.runtimeStatic.length,
      db?.cycles.runtimeStatic.length,
    ),
    unusedExportCandidates: delta(
      da?.unused.exportCandidates.length,
      db?.unused.exportCandidates.length,
    ),
    productionDuplicateTokensPct: delta(
      dupa?.results[0]?.duplicateTokenPercent,
      dupb?.results[0]?.duplicateTokenPercent,
    ),
    bundleRaw: delta(bua?.totals.javascriptRaw, bub?.totals.javascriptRaw),
  },
  coverage: {
    before: read(before, "coverage")?.normalized ?? null,
    after: read(after, "coverage")?.normalized ?? null,
  },
  timings: {
    before: ba?.results ?? null,
    after: bb?.results ?? null,
    generationBefore: generationA?.cases ?? null,
    generationAfter: generationB?.cases ?? null,
  },
  generation: {
    before: ga?.fingerprint ?? null,
    after: gb?.fingerprint ?? null,
    equal: ga && gb ? ga.fingerprint === gb.fingerprint : null,
  },
  limitations: [
    "candidate counts and token duplicates do not prove removability or semantic duplication",
    "comparison never changes golden inputs or reports; missing metrics remain null",
  ],
};
write("comparison.json", result);
if (result.generation.equal === false) process.exitCode = 1;
process.stdout.write(JSON.stringify(result.metrics) + "\n");
