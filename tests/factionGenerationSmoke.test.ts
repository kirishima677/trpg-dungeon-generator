import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI Recipe through Faction Territory smoke exports GM artifacts and reproduces every upstream Plan in a fresh process", () => {
  const r = JSON.parse(
    execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/faction-generation-smoke.ts"],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        timeout: 30000,
      },
    ),
  );
  assert.equal(r.status, "success");
  assert.equal(r.restoredIdentically, true);
  assert.equal(r.statistics.factionCount, 2);
  assert.equal(r.statistics.roomCount, 5);
  assert.equal(r.corridorStatistics.secretConnectionCount, 2);
  assert.deepEqual(r.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
});
