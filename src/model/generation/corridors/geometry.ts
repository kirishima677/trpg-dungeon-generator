import type { ConnectionGeometry } from "../../../editor/connectors/connectionGeometry";
import { generateCorridorCells } from "../../../editor/connectors/corridor/corridorGeometry";
import type { CorridorCell } from "../../../editor/connectors/corridor/corridorGeometry";
import {
  simplifyRoutePoints,
  isDirectConnection,
} from "../../../editor/connectors/routing/routeUtils";
import type { ConnectionRoute } from "../../../editor/connectors/routing/types";
import type { CorridorModel, RoutingPair } from "./model";
import type { RoutedConnection, RoutingIssue } from "./types";
import { ROUTING_LIMITS } from "./types";
import { RoutingRun, routingIssue } from "./runtime";
export const connectionGeometryForPair = (
  p: RoutingPair,
): ConnectionGeometry => ({
  from: { position: p.source.boundary, direction: p.source.direction },
  to: { position: p.target.boundary, direction: p.target.direction },
});
export function routePoints(
  connection: RoutedConnection,
  pair: RoutingPair,
): ConnectionRoute {
  return {
    points:
      connection.geometry.kind === "direct"
        ? [{ ...pair.source.boundary }]
        : simplifyRoutePoints([
            pair.source.boundary,
            ...connection.geometry.cells.map((p) => ({
              x: p.x + 0.5,
              y: p.y + 0.5,
            })),
            pair.target.boundary,
          ]),
  };
}
export function connectionCells(
  model: CorridorModel,
  connection: RoutedConnection,
  pair: RoutingPair,
  run: RoutingRun,
): CorridorCell[] | RoutingIssue {
  const geometry = connectionGeometryForPair(pair);
  if (connection.geometry.kind === "direct") {
    run.tick();
    if (!pair.direct || !isDirectConnection(geometry))
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "直接接続のGeometryが一致しません。",
        { edgeKey: connection.edgeKey },
      );
    return [];
  }
  if (
    connection.geometry.kind !== "corridor-path" ||
    pair.direct ||
    !Array.isArray(connection.geometry.cells)
  )
    return routingIssue("ROUTING_PLAN_INVALID", "経路の物理種別が不正です。");
  const cells = connection.geometry.cells,
    limit =
      model.context.settings.routing.maxCorridorLengthCells ??
      ROUTING_LIMITS.pathCells;
  if (
    !cells.length ||
    cells.length > limit ||
    cells.length > ROUTING_LIMITS.pathCells
  )
    return routingIssue(
      "ROUTING_PATH_LENGTH_LIMIT",
      "経路セル数が接続単位の上限外です。",
      { edgeKey: connection.edgeKey, length: cells.length, limit },
    );
  const seen = new Set<string>();
  for (let i = 0; i < cells.length; i++) {
    run.tick();
    const p = cells[i],
      key = JSON.stringify([p.x, p.y]);
    if (
      !model.roomGrid.inBounds(p) ||
      model.roomGrid.isOccupied(p) ||
      seen.has(key)
    )
      return routingIssue(
        "ROUTING_ROOM_COLLISION",
        "領域外・部屋占有セル・同一セルの再訪が存在します。",
        { edgeKey: connection.edgeKey },
      );
    if (
      i &&
      Math.abs(p.x - cells[i - 1].x) + Math.abs(p.y - cells[i - 1].y) !== 1
    )
      return routingIssue(
        "ROUTING_PLAN_INVALID",
        "経路に不連続または斜め移動があります。",
      );
    seen.add(key);
  }
  const same = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    a.x === b.x && a.y === b.y;
  if (
    !same(cells[0], pair.source.outside) ||
    !same(cells.at(-1)!, pair.target.outside)
  )
    return routingIssue(
      "ROUTING_PLAN_INVALID",
      "経路の開始・終了セルがConnector外側セルと一致しません。",
    );
  run.tick(cells.length * 2 + 2);
  const result = generateCorridorCells(
    routePoints(connection, pair),
    geometry,
    model.roomObstacles,
    limit,
  );
  return result.status === "success"
    ? result.cells
    : routingIssue(
        "ROUTING_DIRECTION_MASK_INVALID",
        "既存Geometryの接続方向・セル形状に違反します。",
        { edgeKey: connection.edgeKey },
      );
}
