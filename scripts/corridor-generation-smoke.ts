import assert from "node:assert/strict";
import {
  generateCorridors,
  validateCorridorPlan,
  renderCorridorDebugSvg,
} from "../src/model/generation/corridors";
import { canConnect } from "../src/model/connections";
import type { Connection } from "../src/model/types";
import {
  generateRoomPlacement,
  validateRoomPlacementPlan,
} from "../src/model/generation/placement";
import { settingsOf } from "../src/model/generation/profile";
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
} from "../src/model/generation/graph";
import { prepareGeneration } from "../src/application/generation/prepareGeneration";
import {
  createGenerationRecipe,
  buildRecipeExport,
  parseRecipeJson,
} from "../src/model/generation/recipe";
import { buildGenerationContext } from "../src/model/generation/context";
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from "../src/model/generation/composition";
import { canonicalSerialize } from "../src/model/generation/canonical";
import { compositionFixture } from "../tests/fixtures/compositionFixture";

assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.indexedDB, "undefined");
const input = compositionFixture();
input.profileSnapshot.scale.roomCount = { min: 5, max: 5 };
input.profileSnapshot.limits.maxTotalWorkUnits = 300000;
input.profileSnapshot.topology.additionalConnectionCount = { min: 2, max: 2 };
input.profileSnapshot.topology.connectionTypeWeights = {
  corridor: 1,
  door: 1,
  secret: 100,
};
input.profileSnapshot.scale.maxMapWidthCells = 24;
input.profileSnapshot.scale.maxMapHeightCells = 24;
input.effectiveSettings = settingsOf(input.profileSnapshot);
const ready = await prepareGeneration(
  {
    generationProfileId: input.profileSnapshot.id,
    dungeonThemeId: input.dungeonThemeSnapshot!.id,
    seed: "secret-4",
  },
  {
    read: async () => ({
      profile: input.profileSnapshot,
      dungeonTheme: input.dungeonThemeSnapshot,
      pieces: input.pieces,
      contents: input.contents,
      roomThemes: input.roomThemes,
      factions: input.factions,
      encounters: input.encounters,
    }),
  },
);
assert.equal(ready.status, "ready");
if (ready.status !== "ready") throw new Error(JSON.stringify(ready));
const first = await generateRoomComposition(ready.context);
assert.equal(first.status, "success");
if (first.status !== "success") throw new Error(JSON.stringify(first));
assert.equal(
  validateRoomCompositionPlan(ready.context, first.plan).valid,
  true,
);
const graph = await generateDungeonGraph(ready.context, first.plan);
assert.equal(graph.status, "success");
if (graph.status !== "success") throw Error(JSON.stringify(graph));
assert.equal(
  (await validateDungeonGraphPlan(ready.context, first.plan, graph.plan)).valid,
  true,
);
const placement = await generateRoomPlacement(
  ready.context,
  first.plan,
  graph.plan,
);
assert.equal(placement.status, "success");
if (placement.status !== "success") throw Error(JSON.stringify(placement));
assert.equal(
  (
    await validateRoomPlacementPlan(
      ready.context,
      first.plan,
      graph.plan,
      placement.plan,
    )
  ).valid,
  true,
);
const corridors = await generateCorridors(
  ready.context,
  first.plan,
  graph.plan,
  placement.plan,
);
assert.equal(corridors.status, "success");
if (corridors.status !== "success") throw Error(JSON.stringify(corridors));
assert.equal(
  (
    await validateCorridorPlan(
      ready.context,
      first.plan,
      graph.plan,
      placement.plan,
      corridors.plan,
    )
  ).valid,
  true,
);
// Compatibility-only adapter; no Document/Factory/UUID or persistence is used.
const editorRooms = placement.plan.rooms.map((room) => ({
  id: room.roomKey,
  pieceId: room.pieceId,
  piece: ready.context.catalogs.pieces.get(room.pieceId)!,
  position: { x: room.x, y: room.y },
  rotation: room.rotation,
}));
const manualConnections: Connection[] = [];
for (const assignment of placement.plan.referenceAssignment) {
  const edge = placement.plan.connections.find(
    (e) => e.edgeKey === assignment.edgeKey,
  )!;
  const from = {
      roomId: edge.sourceRoomKey,
      connectorId: assignment.sourceConnectorId,
    },
    to = {
      roomId: edge.targetRoomKey,
      connectorId: assignment.targetConnectorId,
    };
  assert.equal(canConnect(editorRooms, manualConnections, from, to), true);
  manualConnections.push({
    id: edge.edgeKey,
    fromRoomId: from.roomId,
    fromConnectorId: from.connectorId,
    toRoomId: to.roomId,
    toConnectorId: to.connectorId,
    type: edge.type,
  });
}
const exported = JSON.stringify(await buildRecipeExport(ready.context.recipe));
// Source edits cannot affect the prepared Context or the standalone Recipe.
input.roomThemes = [];
input.pieces = [];
input.contents = [];
const restored = await buildGenerationContext(await parseRecipeJson(exported));
assert.equal(restored.status, "ready");
if (restored.status !== "ready") throw new Error(JSON.stringify(restored));
const repeated = await generateRoomComposition(restored.context);
assert.equal(repeated.status, "success");
if (repeated.status !== "success") throw new Error(JSON.stringify(repeated));
assert.equal(canonicalSerialize(first.plan), canonicalSerialize(repeated.plan));
const graphReplay = await generateDungeonGraph(restored.context, repeated.plan);
assert.equal(graphReplay.status, "success");
if (graphReplay.status !== "success") throw Error(JSON.stringify(graphReplay));
assert.equal(
  canonicalSerialize(graph.plan),
  canonicalSerialize(graphReplay.plan),
);
const placementReplay = await generateRoomPlacement(
  restored.context,
  repeated.plan,
  graphReplay.plan,
);
assert.equal(placementReplay.status, "success");
if (placementReplay.status !== "success")
  throw Error(JSON.stringify(placementReplay));
assert.equal(
  canonicalSerialize(placement.plan),
  canonicalSerialize(placementReplay.plan),
);
const corridorReplay = await generateCorridors(
  restored.context,
  repeated.plan,
  graphReplay.plan,
  placementReplay.plan,
);
assert.equal(corridorReplay.status, "success");
if (corridorReplay.status !== "success")
  throw Error(JSON.stringify(corridorReplay));
assert.equal(
  canonicalSerialize(corridors.plan),
  canonicalSerialize(corridorReplay.plan),
);
// Constructing Recipe input is also exposed independently of the Application.
assert.equal(
  (
    await createGenerationRecipe(
      ready.context.recipe.inputSnapshot,
      ready.context.recipe.seed,
    )
  ).inputFingerprint.value,
  first.plan.inputFingerprint.value,
);
if (process.argv.includes("--svg"))
  process.stdout.write(
    renderCorridorDebugSvg(ready.context, placement.plan, corridors.plan, {
      clearance: process.argv.includes("--clearance"),
      view: process.argv.includes("--full-map") ? "map" : "occupied",
    }) + "\n",
  );
else
  process.stdout.write(
    JSON.stringify(
      process.argv.includes("--json")
        ? {
            schemaVersion: "1.0.0",
            type: "corridor-plan-debug-gm-only",
            composition: first.plan,
            graph: graph.plan,
            placement: placement.plan,
            corridors: corridors.plan,
          }
        : {
            status: corridors.status,
            version: corridors.plan.routingVersion,
            statistics: corridors.plan.statistics,
            metrics: corridors.metrics,
            restoredIdentically: true,
            environment: { React: false, Zustand: false, IndexedDB: false },
          },
      null,
      2,
    ) + "\n",
  );
