import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
import assert from "node:assert/strict";
import type {
  Piece,
  Rotation,
  ConnectorDirection,
} from "../../src/model/types";
import type { GenerationProfile } from "../../src/model/generation/profile";
import type { GeneratedConnectionType } from "../../src/model/generation/graph";
import { compositionFixture } from "./compositionFixture";
import { settingsOf } from "../../src/model/generation/profile";
import { createGenerationRecipe } from "../../src/model/generation/recipe";
import { buildGenerationContext } from "../../src/model/generation/context";
import { generateRoomComposition } from "../../src/model/generation/composition";
import { GraphRun } from "../../src/model/generation/graph/runtime";
import { prepareGraphInput } from "../../src/model/generation/graph/input";
import { buildGraphModel } from "../../src/model/generation/graph/model";
import {
  GraphState,
  isGraphChange,
} from "../../src/model/generation/graph/state";
import { finalizeGraph } from "../../src/model/generation/graph/plan";
import {
  graphEdgeKey,
  validateDungeonGraphPlan,
} from "../../src/model/generation/graph";
import { PlacementRun } from "../../src/model/generation/placement/runtime";
import {
  preparePlacementModel,
  placePreparedVariant,
  variantKey,
} from "../../src/model/generation/placement/model";
import { PlacementOccupancyGrid } from "../../src/model/generation/placement/occupancy";
import {
  FreeSpaceConnectivity,
  evaluatePhysicalConnectors,
  isPhysicalEvaluation,
} from "../../src/model/generation/placement/connectors";
import { findConnectorAssignment } from "../../src/model/generation/placement/assignment";
import { finalizePlacement } from "../../src/model/generation/placement/plan";
import { validateRoomPlacementPlan } from "../../src/model/generation/placement";
export const singleCellPiece = (
  id: string,
  directions: ConnectorDirection[],
): Piece => ({
  id,
  name: id,
  shape: "custom",
  cells: [{ x: 0, y: 0 }],
  connectors: directions.map((direction) => ({
    id: direction,
    position: { x: 0, y: 0 },
    direction,
    kind: "door",
    width: 1,
  })),
  tags: [],
});
export async function fixedRoutingFixture(
  width: number,
  height: number,
  rooms: { piece: Piece; x: number; y: number; rotation?: Rotation }[],
  edges: [number, number, GeneratedConnectionType][],
  change?: (p: GenerationProfile) => void,
  seed = "fixed-routing",
  changeInput?: (input: GenerationInputSnapshot) => void,
) {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min: rooms.length, max: rooms.length };
  p.scale.maxMapWidthCells = width;
  p.scale.maxMapHeightCells = height;
  p.topology.additionalConnectionCount = {
    min: edges.length - rooms.length + 1,
    max: edges.length - rooms.length + 1,
  };
  p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 1 };
  p.placement.roomClearanceCells = 0;
  p.limits.maxTotalWorkUnits = 1000000;
  p.roomComposition.defaultRoomThemeWeight = 0;
  input.roomThemes = rooms.map((r, i) => ({
    ...structuredClone(input.roomThemes[0]),
    id: `theme-${i}`,
    name: `Theme ${i}`,
    pieceSelection: {
      mode: "explicit",
      includePieceIds: [r.piece.id],
      excludePieceIds: [],
      tags: { allOf: [], anyOf: [], noneOf: [] },
    },
  }));
  input.pieces = [...new Map(rooms.map((r) => [r.piece.id, r.piece])).values()];
  p.roomComposition.roomThemeRules = input.roomThemes.map((t, i) => ({
    id: `count-${String(i).padStart(3, "0")}`,
    roomThemeId: t.id,
    minCount: 1,
    maxCount: 1,
    weight: 0,
  }));
  change?.(p);
  changeInput?.(input);
  input.effectiveSettings = settingsOf(p);
  const c = await buildGenerationContext(
    await createGenerationRecipe(input, seed),
  );
  assert.equal(c.status, "ready", JSON.stringify(c));
  if (c.status !== "ready") throw Error();
  const context = c.context,
    composition = await generateRoomComposition(context);
  assert.equal(composition.status, "success", JSON.stringify(composition));
  if (composition.status !== "success") throw Error();
  const gr = new GraphRun(context),
    data = await prepareGraphInput(context, composition.plan, gr),
    gm = buildGraphModel(context, data.composition, data.identity, gr),
    gs = new GraphState(gm, edges.length, gr),
    key = (i: number) =>
      composition.plan.rooms.find((r) => r.roomThemeId === `theme-${i}`)!.key;
  for (const [a, b, type] of edges) {
    const candidate = gm.byKey.get(graphEdgeKey(key(a), key(b)))!;
    const change = gs.add(
      candidate,
      type,
      type === "secret" || gs.components().length === 1
        ? "additional-connection"
        : "connectivity",
    );
    assert.ok(isGraphChange(change), JSON.stringify(change));
  }
  const graph = finalizeGraph(gs, 0);
  assert.equal(
    (await validateDungeonGraphPlan(context, composition.plan, graph)).valid,
    true,
  );
  const pr = new PlacementRun(context),
    pm = await preparePlacementModel(context, composition.plan, graph, pr),
    grid = new PlacementOccupancyGrid(
      pm.bounds,
      p.placement.roomClearanceCells,
    ),
    placements = new Map(
      rooms.map((r, i) => {
        const placed = placePreparedVariant(
          pm.variants.get(variantKey(r.piece.id, r.rotation ?? 0))!,
          key(i),
          `theme-${i}`,
          r.x,
          r.y,
        );
        grid.occupy(placed.roomKey, placed.cells, pr.tick);
        return [placed.roomKey, placed];
      }),
    );
  const physical = evaluatePhysicalConnectors(
    pm,
    placements,
    grid,
    pr,
    new FreeSpaceConnectivity(grid),
  );
  assert.ok(isPhysicalEvaluation(physical), JSON.stringify(physical));
  if (!isPhysicalEvaluation(physical)) throw Error();
  const witness = findConnectorAssignment(physical.connections, pr);
  assert.ok(witness);
  const placement = finalizePlacement(pm, physical, witness!, 0, pr);
  assert.equal(
    (
      await validateRoomPlacementPlan(
        context,
        composition.plan,
        graph,
        placement,
      )
    ).valid,
    true,
  );
  return { context, composition: composition.plan, graph, placement };
}
export function greedyRoutingFixture(
  merge = false,
  seed = "greedy-routing",
  change?: (p: GenerationProfile) => void,
  changeInput?: (input: GenerationInputSnapshot) => void,
) {
  return fixedRoutingFixture(
    5,
    5,
    [
      { piece: singleCellPiece("a", ["south"]), x: 3, y: 0 },
      { piece: singleCellPiece("b", ["south", "east"]), x: 0, y: 0 },
      { piece: singleCellPiece("c", ["west", "east"]), x: 1, y: 0 },
      { piece: singleCellPiece("d", ["east"]), x: 1, y: 1 },
    ],
    [
      [0, 1, "corridor"],
      [1, 2, "corridor"],
      [2, 3, "corridor"],
    ],
    (p) => {
      p.routing.allowCorridorMerging = merge;
      p.routing.maxCorridorLengthCells = 7;
      change?.(p);
    },
    seed,
    changeInput,
  );
}
