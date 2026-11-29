import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI full Recipe pipeline generates all three origins, exports GM artifacts and reproduces every Plan in a new process", () => {
  const r = JSON.parse(
    execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/encounter-generation-smoke.ts"],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        timeout: 30000,
      },
    ),
  );
  assert.equal(r.status, "success");
  assert.equal(r.restoredIdentically, true);
  assert.equal(r.statistics.encounterCount, 5);
  assert.equal(r.statistics.requiredEntityGroupCount, 5);
  assert.equal(r.statistics.encounterEntityGroupCount, 10);
  assert.equal(r.statistics.optionalEntityGroupCount, 5);
  assert.equal(r.corridorStatistics.secretConnectionCount, 2);
  assert.deepEqual(r.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
});
