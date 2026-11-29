import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI Recipe→Composition→Graph→Placement→Corridors smoke replays all plans in a fresh process", () => {
  const r = JSON.parse(
    execFileSync(
      process.execPath,
      ["--import", "tsx", "scripts/corridor-generation-smoke.ts"],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        timeout: 30000,
      },
    ),
  );
  assert.equal(r.status, "success");
  assert.equal(r.restoredIdentically, true);
  assert.equal(r.statistics.normalPhysicallyConnected, true);
  assert.equal(r.statistics.secretConnectionCount, 2);
  assert.deepEqual(r.environment, {
    React: false,
    Zustand: false,
    IndexedDB: false,
  });
});
