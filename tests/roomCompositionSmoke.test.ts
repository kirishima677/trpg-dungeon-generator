import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

test("Request → Recipe → Context → Composition → restore runs in a fresh process without UI or IndexedDB", () => {
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/room-composition-smoke.ts"],
    {
      cwd: resolve(import.meta.dirname, ".."),
      encoding: "utf8",
      timeout: 20000,
      maxBuffer: 1024 * 1024,
    },
  );
  const report = JSON.parse(output);
  assert.equal(report.status, "success");
  assert.equal(report.restoredIdentically, true);
  assert.deepEqual(report.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
  assert.ok(report.roomCount >= 5 && report.roomCount <= 10);
});
