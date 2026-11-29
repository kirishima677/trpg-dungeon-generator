import assert from "node:assert/strict";
import {
  compositionContext,
  type CompositionFixtureChange,
} from "./compositionFixture";
import { generateRoomComposition } from "../../src/model/generation/composition";
import { generateDungeonGraph } from "../../src/model/generation/graph";
export async function placementFixture(
  change?: CompositionFixtureChange,
  seed = "placement-test",
) {
  const context = await compositionContext((p, i) => {
    p.scale.roomCount = { min: 5, max: 5 };
    p.scale.maxMapWidthCells = 24;
    p.scale.maxMapHeightCells = 24;
    p.topology.additionalConnectionCount = { min: 0, max: 1 };
    change?.(p, i);
  }, seed);
  const composition = await generateRoomComposition(context);
  assert.equal(composition.status, "success", JSON.stringify(composition));
  if (composition.status !== "success") throw Error();
  const graph = await generateDungeonGraph(context, composition.plan);
  assert.equal(graph.status, "success", JSON.stringify(graph));
  if (graph.status !== "success") throw Error();
  return { context, composition: composition.plan, graph: graph.plan };
}
