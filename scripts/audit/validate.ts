import { readdirSync, readFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";
import {
  root,
  resolve,
  dirname,
  relative,
  write,
  stamp,
  readJson,
  git,
} from "./common";
const entries = [
  "docs/architecture",
  "docs/audits/phase-3.5",
  "docs/development/codebase-audit-tools.md",
  "scripts/audit/README.md",
];
function walk(path: string): string[] {
  if (!existsSync(path)) return [];
  if (path.endsWith(".md")) return [path];
  return readdirSync(path, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? walk(resolve(path, e.name))
      : e.name.endsWith(".md")
        ? [resolve(path, e.name)]
        : [],
  );
}
const files = entries.flatMap((p) => walk(resolve(root, p))),
  broken: any[] = [],
  diagrams: any[] = [],
  referenceChecks: any[] = [];
let mermaid: any = null,
  mermaidVersion: string | null = null,
  mermaidError: string | null = null;
const pkg = resolve(
  root,
  "node_modules/.cache/audit-mermaid/node_modules/mermaid/package.json",
);
try {
  if (!existsSync(pkg))
    throw Error(
      "Install optional local parser as documented; Mermaid is not a production dependency.",
    );
  const dom = new JSDOM("<!doctype html><body></body>");
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    DOMParser: dom.window.DOMParser,
  });
  const metadata = JSON.parse(readFileSync(pkg, "utf8"));
  mermaidVersion = metadata.version;
  mermaid = (
    await import(pathToFileURL(resolve(dirname(pkg), metadata.module)).href)
  ).default;
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
} catch (e) {
  mermaidError = e instanceof Error ? e.message : String(e);
}
for (const path of files) {
  const text = readFileSync(path, "utf8"),
    local = relative(root, path).replaceAll("\\", "/");
  for (const m of text.matchAll(/!?\[[^\]]*\]\(([^\s)]+)(?:\s+[^)]*)?\)/g)) {
    const href = m[1];
    if (/^(?:[a-z]+:|#)/i.test(href)) continue;
    const file = href.split("#")[0];
    if (!file) continue;
    const target = resolve(dirname(path), decodeURIComponent(file));
    if (!existsSync(target)) broken.push({ path: local, href });
  }
  for (const [index, m] of [
    ...text.matchAll(/```mermaid\n([\s\S]*?)```/g),
  ].entries()) {
    try {
      if (!mermaid) throw Error(mermaidError ?? "parser unavailable");
      const result = await mermaid.parse(m[1]);
      diagrams.push({
        path: local,
        index,
        type: result.diagramType,
        status: "parsed",
      });
    } catch (e) {
      diagrams.push({
        path: local,
        index,
        status: "failed",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  }
  for (const m of text.matchAll(
    /`((?:src|tests|scripts)\/[A-Za-z0-9_./-]+\.(?:tsx?|mjs))(?:#[^`]+)?`/g,
  )) {
    if (!existsSync(resolve(root, m[1])))
      referenceChecks.push({ path: local, reference: m[1], status: "missing" });
  }
}
const reports = readdirSync(resolve(root, "reports/audit")).filter((p) =>
    p.endsWith(".json"),
  ),
  jsonErrors: any[] = [];
for (const name of reports) {
  try {
    JSON.parse(readFileSync(resolve(root, "reports/audit", name), "utf8"));
  } catch (e) {
    jsonErrors.push({ name, error: String(e) });
  }
}
const productDiff = git([
  "diff",
  "--name-only",
  "211d221",
  "--",
  "src",
  "e2e",
  "tests/fixtures",
  "package-lock.json",
  "tsconfig.app.json",
  "tsconfig.node.json",
  "vite.config.ts",
])
  .toString()
  .trim()
  .split("\n")
  .filter(Boolean);
const metrics = readJson("reports/audit/metrics.json"),
  history = readJson("reports/audit/history.json"),
  reconciliation = {
    categoryFiles:
      Object.values(metrics.categories).reduce(
        (n: number, r: any) => n + r.files,
        0,
      ) === metrics.totals.files,
    physicalFromHistory:
      history.commits.reduce(
        (n: number, c: any) => n + c.added - c.deleted,
        0,
      ) === metrics.totals.physical,
    uniqueFiles:
      new Set(metrics.fileMetrics.map((f: any) => f.path)).size ===
      metrics.totals.files,
  };
const failed =
  broken.length ||
  referenceChecks.length ||
  jsonErrors.length ||
  diagrams.some((d) => d.status === "failed") ||
  productDiff.length ||
  Object.values(reconciliation).some((v) => !v);
write("validation.json", {
  ...stamp(),
  source:
    "current audit documentation, report JSON and working tree checked against baseline 211d221",
  documents: files.length,
  links:
    "relative file targets checked; arbitrary remote URLs and GitHub anchor rendering are not fetched",
  brokenLinks: broken,
  codeReferences: referenceChecks,
  mermaid: {
    version: mermaidVersion,
    license: "MIT",
    parserLocation:
      "node_modules/.cache/audit-mermaid (optional local audit dependency)",
    error: mermaidError,
    diagrams,
  },
  jsonReports: reports.length,
  jsonErrors,
  productDiff,
  reconciliation,
  status: failed ? "failed" : "passed",
});
process.stdout.write(
  JSON.stringify({
    documents: files.length,
    brokenLinks: broken,
    missingCode: referenceChecks,
    mermaid: diagrams.filter((d) => d.status === "failed"),
    status: failed ? "failed" : "passed",
  }) + "\n",
);
if (failed) process.exitCode = 1;
