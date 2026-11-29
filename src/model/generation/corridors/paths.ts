import { aStarRoute } from "../../../editor/connectors/routing/aStarRouter";
import type { AStarWorkEvent } from "../../../editor/connectors/routing/aStarRouter";
import { shuffle } from "../../random";
import type { RandomSource } from "../../random";
import type { CorridorSearchState } from "./state";
import type { RoutingEdge, RoutingPair } from "./model";
import type { RoutedConnection, GridPoint } from "./types";
import { ROUTING_LIMITS } from "./types";
import { routingIssue } from "./runtime";
const neighbors = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];
export function* corridorPathCandidates(
  state: CorridorSearchState,
  edge: RoutingEdge,
  pair: RoutingPair,
  rng?: RandomSource,
): Generator<RoutedConnection> {
  const { model, run } = state,
    base = {
      edgeKey: edge.edgeKey,
      sourceRoomKey: edge.sourceRoomKey,
      targetRoomKey: edge.targetRoomKey,
      sourceConnectorId: pair.sourceConnectorId,
      targetConnectorId: pair.targetConnectorId,
      type: edge.type,
    };
  if (pair.direct) {
    run.pathAttempt();
    yield { ...base, geometry: { kind: "direct" } };
    return;
  }
  const order = rng ? shuffle(rng, neighbors) : neighbors,
    seen = new Set<string>(),
    queued = new Set<string>(["[]"]),
    queue: string[][] = [[]];
  let searches = 0,
    paths = 0;
  const key = (p: GridPoint) => `${p.x},${p.y}`;
  const onWork = (event: AStarWorkEvent) => {
    run.tick();
    if (event === "expand") run.metrics.aStarExpandedNodes++;
    else if (event === "neighbor") run.metrics.neighborEvaluations++;
    else if (event === "queue") run.metrics.priorityQueueOperations++;
  };
  for (
    let cursor = 0;
    cursor < queue.length &&
    searches < ROUTING_LIMITS.searchesPerPair &&
    paths < ROUTING_LIMITS.pathsPerPair;
    cursor++
  ) {
    run.pathAttempt();
    searches++;
    const avoided = new Set(queue[cursor]);
    const grid = {
      bounds: model.roomObstacles.bounds,
      size: model.roomGrid.size + state.occupancy.size,
      isOccupied: (p: GridPoint) =>
        model.roomGrid.isOccupied(p) ||
        !state.occupancy.canUse(p, edge.type) ||
        avoided.has(key(p)),
      intersectsSegment: model.roomObstacles.intersectsSegment.bind(
        model.roomObstacles,
      ),
    };
    const result = aStarRoute(pair.source.outside, pair.target.outside, grid, {
      bounds: {
        minX: 0,
        minY: 0,
        maxX: model.placement.mapBounds.width - 1,
        maxY: model.placement.mapBounds.height - 1,
      },
      maxExploredNodes: ROUTING_LIMITS.aStarNodes,
      maxPathCells:
        model.context.settings.routing.maxCorridorLengthCells ??
        ROUTING_LIMITS.pathCells,
      neighborOrder: order,
      onWork,
    });
    if (result.status !== "success") {
      run.metrics.failedPathSearches++;
      if (result.status === "limit-exceeded") run.metrics.limitedPathSearches++;
      run.report(
        routingIssue(
          "ROUTING_NO_PATH",
          "このConnectorペア・占有・一時回避条件で経路を発見できませんでした。",
          {
            edgeKey: edge.edgeKey,
            sourceConnectorId: pair.sourceConnectorId,
            targetConnectorId: pair.targetConnectorId,
            result: result.status,
          },
        ),
      );
      continue;
    }
    const signature = JSON.stringify(result.cells);
    run.tick(result.cells.length);
    if (seen.has(signature)) continue;
    seen.add(signature);
    if (paths++) run.metrics.alternativePathsGenerated++;
    // Derive finitely many child detours before yielding; they are searched lazily.
    if (queue[cursor].length < 2)
      for (const index of [
        Math.floor(result.cells.length / 2),
        Math.floor(result.cells.length / 3),
        Math.floor((2 * result.cells.length) / 3),
        1,
        result.cells.length - 2,
      ]) {
        run.tick();
        if (
          index < 1 ||
          index >= result.cells.length - 1 ||
          queue.length >= ROUTING_LIMITS.avoidanceQueue
        )
          continue;
        const avoid = [
            ...new Set([...queue[cursor], key(result.cells[index])]),
          ].sort(),
          id = JSON.stringify(avoid);
        if (!queued.has(id)) {
          queued.add(id);
          queue.push(avoid);
        }
      }
    yield { ...base, geometry: { kind: "corridor-path", cells: result.cells } };
  }
}
