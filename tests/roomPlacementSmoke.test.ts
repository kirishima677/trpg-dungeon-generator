import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI Request/Recipe/Composition/Graph/Placement pipeline replays in a fresh process", () => {
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/room-placement-smoke.ts"],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        timeout: 30000,
      },
    ),
  );
  assert.equal(result.status, "success");
  assert.equal(result.restoredIdentically, true);
  assert.deepEqual(result.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
  assert.ok(result.statistics.roomCount >= 5);
});
