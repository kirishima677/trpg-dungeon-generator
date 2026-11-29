import assert from "node:assert/strict";
import { placementFixture } from "./placementFixture";
import type { CompositionFixtureChange } from "./compositionFixture";
import { generateRoomPlacement } from "../../src/model/generation/placement";
export async function corridorFixture(
  change?: CompositionFixtureChange,
  seed = "corridor-test",
) {
  const x = await placementFixture((p, i) => {
      p.limits.maxTotalWorkUnits = 300000;
      change?.(p, i);
    }, seed),
    p = await generateRoomPlacement(x.context, x.composition, x.graph);
  assert.equal(p.status, "success", JSON.stringify(p));
  if (p.status !== "success") throw Error();
  return { ...x, placement: p.plan };
}
