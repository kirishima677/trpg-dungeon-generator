import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, relative, extname, dirname } from "node:path";
import { createHash } from "node:crypto";
import ts from "typescript";
export { ts, resolve, relative, extname, dirname, existsSync, readFileSync };
export const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
  encoding: "utf8",
}).trim();
export const git = (args: string[], input?: string) =>
  execFileSync("git", args, { cwd: root, input, maxBuffer: 128 * 1024 * 1024 });
export const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
export function argument(name: string, fallback?: string) {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
}
export const target = git(["rev-parse", argument("--ref", "HEAD")!])
  .toString()
  .trim();
export const out = resolve(
  root,
  argument("--out", "node_modules/.cache/codebase-audit/reports")!,
);
export const write = (name: string, value: unknown) => {
  const destination = resolve(out, name),
    repoPath = relative(root, destination);
  if (
    !process.argv.includes("--replace") &&
    !repoPath.startsWith("..") &&
    git(["ls-files", "--", repoPath]).length
  )
    throw new Error(
      "Refusing to overwrite a tracked report; use a fresh --out directory or explicit --replace: " +
        repoPath,
    );
  mkdirSync(out, { recursive: true });
  if (typeof value !== "string")
    value = JSON.parse(
      JSON.stringify(value, (_key, v) =>
        typeof v === "string"
          ? v.replaceAll(root + "/", "").replaceAll(root, ".")
          : v,
      ),
    );
  writeFileSync(
    resolve(out, name),
    typeof value === "string"
      ? value
      : (["complexity.json", "dependencies.json", "symbols.json"].includes(name)
          ? JSON.stringify(value)
          : JSON.stringify(value, null, 2)) + "\n",
  );
};
export const readJson = (path: string) =>
  JSON.parse(readFileSync(resolve(root, path), "utf8"));
export interface TrackedFile {
  path: string;
  mode: string;
  oid: string;
  bytes: Buffer;
  text: string | null;
  category: string;
  language: string;
  module: string;
}
export function category(path: string) {
  if (
    /(?:^|\/)(node_modules|dist|coverage|test-results|\.git|\.cache)\//.test(
      path,
    )
  )
    return "Excluded";
  if (
    /(?:^|\/)(package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(
      path,
    )
  )
    return "Dependency Metadata";
  if (/\.(?:png|jpe?g|gif|webp|ico|svg|woff2?)$/i.test(path))
    return "Static Asset";
  if (
    path.startsWith("reports/") ||
    /docs\/.*(?:baseline|performance|verification|browser-results|startup-browser).*\.json$/.test(
      path,
    ) ||
    /docs\/.*(?:sample-plan|pipeline-trace|sample-report|sample-gm|sample-player|scenario-.*-(?:gm|player)|scenario-progression)/.test(
      path,
    )
  )
    return "Generated Artifact";
  if (/docs\/.*(?:dungeon|recipe|sample).*\.json$/.test(path))
    return "Sample Data";
  if (path.startsWith("tests/fixtures/") || path === "e2e/preview.html")
    return "Test Fixture";
  if (path.startsWith("tests/") || path.startsWith("e2e/"))
    return "Test Source";
  if (path.startsWith("src/")) return "Production Source";
  if (path.startsWith("scripts/") && /(?:benchmark|performance)/.test(path))
    return "Benchmark";
  if (path.startsWith("scripts/")) return "Development Tool";
  if (path.endsWith(".md") || /^(LICENSE|NOTICE)/.test(path))
    return "Documentation";
  return "Configuration";
}
export function language(path: string) {
  const ext = extname(path).toLowerCase();
  return (
    (
      {
        ".ts": "TypeScript",
        ".tsx": "TSX",
        ".js": "JavaScript",
        ".mjs": "JavaScript",
        ".cjs": "JavaScript",
        ".css": "CSS",
        ".html": "HTML",
        ".json": "JSON",
        ".md": "Markdown",
        ".yml": "YAML",
        ".yaml": "YAML",
        ".sh": "Shell",
        ".svg": "SVG",
        ".txt": "Text",
        ".mmd": "Mermaid",
      } as Record<string, string>
    )[ext] ??
    (ext.slice(1) || "Text")
  );
}
export function moduleOf(path: string) {
  if (path.startsWith("src/model/generation/"))
    return (
      "Domain.Generation." +
      (path.split("/")[3]?.includes(".") ? "input" : path.split("/")[3])
    );
  for (const [prefix, name] of [
    ["src/model/random/", "Domain.Random"],
    ["src/model/", "Domain.Models"],
    ["src/application/", "Application"],
    ["src/repository/", "Repository"],
    ["src/db/", "Database"],
    ["src/components/", "Presentation"],
    ["src/generation/worker/", "Worker"],
    ["src/generation/workspace/", "Generation.State"],
    ["src/store/", "Editor.State"],
    ["src/editor/connectors/", "Geometry.Routing"],
    ["src/editor/", "Editor.Support"],
    ["src/utils/", "Utilities"],
    ["src/publishing/", "Publication"],
    ["src/generation/", "Generation.Support"],
    ["src/content/", "Library.Support"],
    ["src/themes/", "Library.Support"],
    ["src/factions/", "Library.Support"],
    ["src/encounters/", "Library.Support"],
    ["tests/fixtures/", "Fixtures"],
    ["tests/", "Tests"],
    ["e2e/", "E2E"],
    ["scripts/", "Tooling"],
    ["docs/", "Documentation"],
  ])
    if (path.startsWith(prefix)) return name;
  return path.startsWith("src/") ? "Presentation.Entry" : "Configuration";
}
export function readTree(ref = target): TrackedFile[] {
  const entries = git(["ls-tree", "-rz", ref])
    .toString()
    .split("\0")
    .filter(Boolean)
    .map((line) => {
      const [header, path] = line.split("\t");
      const [mode, type, oid] = header.split(" ");
      return { path, mode, type, oid };
    })
    .filter((e) => e.type === "blob");
  const batch = git(
    ["cat-file", "--batch"],
    entries.map((e) => e.oid).join("\n") + "\n",
  );
  let cursor = 0;
  return entries.map((e) => {
    const end = batch.indexOf(10, cursor),
      header = batch.subarray(cursor, end).toString(),
      size = Number(header.split(" ").at(-1));
    const bytes = batch.subarray(end + 1, end + 1 + size);
    cursor = end + 2 + size;
    let text: string | null = null;
    if (!bytes.includes(0)) {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        /* Binary or invalid UTF-8. */
      }
    }
    return {
      ...e,
      bytes,
      text,
      category: category(e.path),
      language: language(e.path),
      module: moduleOf(e.path),
    };
  });
}
export const isCode = (f: { path: string }) =>
  /\.(?:tsx?|[cm]?js)$/.test(f.path);
export const parse = (f: TrackedFile) =>
  ts.createSourceFile(
    f.path,
    f.text ?? "",
    ts.ScriptTarget.Latest,
    true,
    f.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
export function distribution(values: number[]) {
  const a = [...values].sort((a, b) => a - b),
    q = (p: number) =>
      a.length ? a[Math.max(0, Math.ceil(a.length * p) - 1)] : null;
  return {
    count: a.length,
    mean: a.length ? a.reduce((a, b) => a + b, 0) / a.length : null,
    median: a.length
      ? (a[Math.floor((a.length - 1) / 2)] + a[Math.ceil((a.length - 1) / 2)]) /
        2
      : null,
    p90: q(0.9),
    p95: q(0.95),
    p99: q(0.99),
    max: a.at(-1) ?? null,
  };
}
export function stamp() {
  return {
    schemaVersion: 1,
    commit: target,
    measuredAt: new Date().toISOString(),
    toolVersions: {
      node: process.version,
      typescript: ts.version,
      method: "codebase-audit-v1",
    },
    source:
      "immutable git blobs; working tree and untracked files are excluded",
  };
}
