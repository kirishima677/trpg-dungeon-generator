import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("non-UI castle, faction-free ruins and bare exploration smoke replay every upstream Plan and both Markdown outputs in new processes", () => {
  for (const flags of [[], ["--ruins"], ["--empty"]]) {
    const r = JSON.parse(
      execFileSync(
        process.execPath,
        ["--import", "tsx", "scripts/scenario-composer-smoke.ts", ...flags],
        {
          cwd: fileURLToPath(new URL("..", import.meta.url)),
          encoding: "utf8",
          timeout: 30000,
        },
      ),
    );
    assert.equal(r.status, "success");
    assert.equal(r.restoredIdentically, true);
    assert.equal(r.statistics.primaryObjectiveCount, 1);
    assert.ok(r.gmMarkdownBytes > r.playerMarkdownBytes);
    if (flags.includes("--empty")) assert.equal(r.template, "exploration");
    assert.deepEqual(r.environment, {
      React: false,
      Zustand: false,
      IndexedDB: false,
    });
  }
});
