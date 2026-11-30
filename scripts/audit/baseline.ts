import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { cpus, totalmem, release, platform, arch } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { summarizeCoverage } from "./coverage";
import {
  root,
  resolve,
  argument,
  target,
  git,
  readTree,
  sha,
  write,
  stamp,
} from "./common";
const logDir = resolve(root, "node_modules/.cache/codebase-audit");
mkdirSync(logDir, { recursive: true });
const sourceDiff = git([
  "diff",
  "--name-only",
  target,
  "--",
  "src",
  "tests",
  "e2e",
])
  .toString()
  .trim()
  .split("\n")
  .filter((p) => p && p !== "tests/auditTooling.test.ts")
  .join("\n");
if (sourceDiff)
  throw new Error(
    "Baseline target differs from the working product/fixture tree: " +
      sourceDiff,
  );
const originalTestFiles = readTree()
  .filter((f) => /^tests\/[^/]+\.test\.ts$/.test(f.path))
  .map((f) => f.path);
const results: Record<string, unknown>[] = [];
function run(
  name: string,
  cmd: string,
  args: string[],
  extraEnv: Record<string, string> = {},
) {
  const start = performance.now(),
    r = spawnSync(cmd, args, {
      cwd: root,
      env: { ...process.env, ...extraEnv },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  writeFileSync(
    resolve(logDir, name + ".log"),
    (r.stdout ?? "") + (r.stderr ?? ""),
  );
  const entry = {
    name,
    command: [cmd, ...args],
    exitCode: r.status,
    error: r.error?.message ?? null,
    elapsedMs: performance.now() - start,
    log: "node_modules/.cache/codebase-audit/" + name + ".log",
  };
  results.push(entry);
  process.stderr.write(
    `${name}: ${r.status} (${Math.round(entry.elapsedMs)} ms)\n`,
  );
  return r;
}
const mode = argument("--mode", "quality");
if (mode === "quality") {
  run("typecheck", "npx", ["tsc", "-b", "--force"]);
  run("lint", "npm", ["run", "lint"]);
  const r = run(
    "tests",
    "node",
    [
      "--import",
      "tsx",
      "--test",
      "--test-reporter=./scripts/audit/test-reporter.mjs",
      ...originalTestFiles,
    ],
    { TSX_TSCONFIG_PATH: "tsconfig.app.json" },
  );
  try {
    write("test-results.json", JSON.parse(r.stdout));
  } catch {
    write("test-results.json", {
      status: "unavailable",
      reason: "test reporter output could not be parsed",
    });
  }
  run("build", "npm", ["run", "build"]);
  run("diff-check", "git", ["diff", "--check"]);
} else if (mode === "compatibility") {
  const files = [
    "contentMigration",
    "themeMigration",
    "roomThemeMigration",
    "roomInformation",
    "dungeonValidation",
    "dungeonCommands",
    "integratedAssembly",
    "integratedPersistence",
    "integratedRouting",
    "integratedPrivacy",
    "integratedScenario",
    "scenarioPrivacy",
    "package",
    "publishing",
  ].map((n) => "tests/" + n + ".test.ts");
  const r = run(
    "compatibility",
    "node",
    [
      "--import",
      "tsx",
      "--test",
      "--test-reporter=./scripts/audit/test-reporter.mjs",
      ...files,
    ],
    { TSX_TSCONFIG_PATH: "tsconfig.app.json" },
  );
  try {
    write("compatibility.json", {
      ...stamp(),
      source: "existing tests in the verified working tree",
      suites: files,
      result: JSON.parse(r.stdout),
      scope: [
        "legacy import/migration",
        "export/import round trip",
        "indexedDB create/rollback/reload",
        "geometry/fixed routes",
        "faction/encounter/entity references",
        "origin/snapshot/markdown",
        "Undo/Redo commands",
        "GM/Player projections and package exports",
      ],
    });
  } catch {
    write("compatibility.json", { status: "unavailable", exitCode: r.status });
    process.exitCode = 1;
  }
} else if (mode === "coverage") {
  const r = run(
    "coverage",
    "node",
    [
      "--import",
      "tsx",
      "--test",
      "--experimental-test-coverage",
      "--test-coverage-include=src/**",
      "--test-coverage-include-all",
      "--test-reporter=./scripts/audit/test-reporter.mjs",
      ...originalTestFiles,
    ],
    { TSX_TSCONFIG_PATH: "tsconfig.app.json" },
  );
  try {
    const report = JSON.parse(r.stdout);
    if (report.coverage?.workingDirectory)
      delete report.coverage.workingDirectory;
    for (const file of report.coverage?.files ?? [])
      if (file.path) file.path = file.path.replace(root + "/", "");
    write("coverage.json", summarizeCoverage(report));
  } catch {
    write("coverage.json", {
      status: "unavailable",
      exitCode: r.status,
      reason: r.error?.message ?? "native coverage output could not be parsed",
    });
  }
} else if (mode === "packages") {
  for (const [name, args] of [
    ["package-tree", ["ls", "--all", "--json"]],
    ["npm-audit", ["--cache", logDir + "/npm-cache", "audit", "--json"]],
    ["npm-outdated", ["--cache", logDir + "/npm-cache", "outdated", "--json"]],
  ] as const) {
    const r = run(name, "npm", [...args]);
    try {
      write(name + ".json", JSON.parse(r.stdout));
    } catch {
      write(name + ".json", {
        status: "unavailable",
        exitCode: r.status,
        error: r.stderr,
      });
    }
  }
} else if (mode === "e2e") {
  run(
    "e2e",
    "npm",
    ["run", "test:e2e"],
    process.env.PLAYWRIGHT_BROWSERS_PATH
      ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH }
      : {},
  );
} else throw new Error("unknown baseline mode");
const name =
  mode === "quality" ? "baseline-manifest.json" : mode + "-execution.json";
write(name, {
  ...stamp(),
  source:
    "commands executed in the working tree; src/tests/fixtures/e2e verified equal to the recorded commit",
  workingTree: git(["status", "--short"])
    .toString()
    .trim()
    .split("\n")
    .filter(Boolean),
  environment: {
    os: platform(),
    release: release(),
    arch: arch(),
    cpu: cpus()[0]?.model,
    logicalCpus: cpus().length,
    memoryBytes: totalmem(),
    npm: spawnSync("npm", ["--version"], { encoding: "utf8" }).stdout.trim(),
    lockfileSha256: sha(readFileSync(resolve(root, "package-lock.json"))),
  },
  conditions: {
    runs: 1,
    warmup: 0,
    concurrentAuditCommands:
      "commands within this runner are sequential; external process load is not controlled",
    nativeTestConcurrency: "Node default; see test summary",
    mode,
  },
  results,
});
if (results.some((r) => r.exitCode !== 0) && mode !== "packages")
  process.exitCode = 1;
