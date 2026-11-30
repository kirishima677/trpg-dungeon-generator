import { root, readTree, isCode } from "./common";
/** Native tsx/worker module URLs can map back to the same path. Never publish their duplicated denominator as authored-source coverage. */
export function summarizeCoverage(report: any) {
  if (!report.coverage)
    return {
      schemaVersion: 1,
      status: "unavailable",
      summary: report.summary ?? null,
      normalized: null,
      reason: "Node emitted no coverage event",
    };
  const byPath = new Map<string, any[]>();
  for (const f of report.coverage.files ?? []) {
    const path = f.path.replaceAll(root + "/", "");
    const list = byPath.get(path) ?? [];
    list.push(f);
    byPath.set(path, list);
  }
  const sourceFiles = readTree()
    .filter((f) => f.category === "Production Source" && isCode(f))
    .map((f) => f.path);
  const files = [...byPath].map(([path, list]) => ({
    path,
    moduleUrlCopies: list.length,
    lineCounts: [...new Set(list.map((f) => f.totalLineCount))],
    nativeLinePercentRange: [
      Math.min(...list.map((f) => f.coveredLinePercent)),
      Math.max(...list.map((f) => f.coveredLinePercent)),
    ],
    nativeBranchPercentRange: [
      Math.min(...list.map((f) => f.coveredBranchPercent)),
      Math.max(...list.map((f) => f.coveredBranchPercent)),
    ],
  }));
  return {
    schemaVersion: 1,
    status: "partial",
    summary: report.summary,
    normalized: {
      authoredLineCoverage: null,
      authoredBranchCoverage: null,
      authoredFunctionCoverage: null,
      statementCoverage: null,
      reason:
        "Native Node + tsx reports multiple instrumented module URLs for the same source path. Generated helpers and nonuniform branch layouts prevent a proven authored-branch merge. No duplicated native percentage is advertised as production coverage.",
      sourceCodeFiles: sourceFiles.length,
      uniqueReportedPaths: byPath.size,
      instrumentedModuleUrls: report.coverage.files.length,
      duplicatePathOccurrences: report.coverage.files.length - byPath.size,
      missingPaths: sourceFiles.filter((p) => !byPath.has(p)),
    },
    nativeTotals: report.coverage.totals,
    files,
    slowTests: report.slowTests,
    raw: "node_modules/.cache/codebase-audit/coverage.log (not committed)",
    limitations: [
      "nativeTotals describe instrumented URLs, not unique authored source",
      "test files, dependencies and audit scripts were filtered by --test-coverage-include=src/**",
      "missing source paths are not silently reported as 0% covered",
      "no existing coverage infrastructure or package is replaced in this audit",
    ],
  };
}
