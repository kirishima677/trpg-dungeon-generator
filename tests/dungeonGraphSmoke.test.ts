import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI Request/Recipe/Composition/Graph pipeline runs and replays in a fresh process", () => {
  const output = execFileSync(
    process.execPath,
    ["--import", "tsx", "scripts/dungeon-graph-smoke.ts"],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
      timeout: 30000,
    },
  );
  const result = JSON.parse(output);
  assert.equal(result.status, "success");
  assert.equal(result.restoredIdentically, true);
  assert.deepEqual(result.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
  assert.equal(result.statistics.normalConnectedComponentCount, 1);
});
