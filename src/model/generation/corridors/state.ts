import { compareIds } from "../canonical";
import type { CorridorModel, RoutingEdge, RoutingPair } from "./model";
import { portKey, pairKey } from "./model";
import { RoutingRun, routingIssue } from "./runtime";
import { CorridorOccupancyGrid } from "./occupancy";
import { connectionCells } from "./geometry";
import { canMatchDistinctRequirements } from "../graph/connectorMatching";
import type { RoutedConnection, RoutingIssue } from "./types";
import { ROUTING_LIMITS } from "./types";
import type { CorridorCell } from "../../../editor/connectors/corridor/corridorGeometry";
export class CorridorSearchState {
  readonly model: CorridorModel;
  readonly run: RoutingRun;
  readonly routes = new Map<string, RoutedConnection>();
  readonly contributions = new Map<string, CorridorCell[]>();
  readonly usedPorts = new Map<string, string>();
  readonly occupancy: CorridorOccupancyGrid;
  constructor(model: CorridorModel, run: RoutingRun) {
    this.model = model;
    this.run = run;
    this.occupancy = new CorridorOccupancyGrid(
      model.context.settings.routing.allowCorridorMerging,
      model.context.settings.routing.maxTotalCorridorCells ??
        ROUTING_LIMITS.networkCells,
    );
  }
  livePairs(edge: RoutingEdge) {
    return edge.candidates.filter((p) => {
      this.run.tick();
      this.run.metrics.connectorPairEvaluations++;
      return (
        !this.usedPorts.has(portKey(edge.sourceRoomKey, p.sourceConnectorId)) &&
        !this.usedPorts.has(portKey(edge.targetRoomKey, p.targetConnectorId)) &&
        (p.direct ||
          (this.occupancy.canUse(p.source.outside, edge.type) &&
            this.occupancy.canUse(p.target.outside, edge.type)))
      );
    });
  }
  remainingChoices(): { edge: RoutingEdge; pairs: RoutingPair[] }[] {
    const rows = this.model.edges
      .filter((e) => !this.routes.has(e.edgeKey))
      .map((edge) => ({ edge, pairs: this.livePairs(edge) }));
    this.run.tick(this.model.edges.length);
    if (rows.some((r) => !r.pairs.length)) return [];
    const byRoom = new Map<
      string,
      { edge: RoutingEdge; ports: Set<string> }[]
    >();
    for (const row of rows)
      for (const source of [true, false]) {
        const key = source ? row.edge.sourceRoomKey : row.edge.targetRoomKey,
          list = byRoom.get(key) ?? [],
          ports = new Set<string>();
        for (const p of row.pairs) {
          this.run.tick();
          ports.add(source ? p.sourceConnectorId : p.targetConnectorId);
        }
        list.push({ edge: row.edge, ports });
        byRoom.set(key, list);
      }
    for (const [key, requirements] of byRoom) {
      this.run.metrics.connectorMatchingEvaluations++;
      const connectors = this.model.rooms
        .find((r) => r.roomKey === key)!
        .connectors.filter((c) => !this.usedPorts.has(portKey(key, c.id)));
      if (
        !canMatchDistinctRequirements(
          requirements,
          connectors,
          (r, c) => r.ports.has(c.id),
          this.run.tick,
        )
      )
        return [];
    }
    return rows.sort(
      (a, b) =>
        a.pairs.length - b.pairs.length ||
        Number(b.edge.type === "secret") - Number(a.edge.type === "secret") ||
        compareIds(a.edge.edgeKey, b.edge.edgeKey),
    );
  }
  register(connection: RoutedConnection): RoutingIssue | undefined {
    const edge = this.model.byEdge.get(connection.edgeKey);
    if (
      !edge ||
      this.routes.has(edge.edgeKey) ||
      connection.sourceRoomKey !== edge.sourceRoomKey ||
      connection.targetRoomKey !== edge.targetRoomKey ||
      connection.type !== edge.type
    )
      return routingIssue("ROUTING_PLAN_INVALID", "論理辺との対応が不正です。");
    const pair = edge.candidates.find((p) => {
      this.run.tick();
      return pairKey(p) === pairKey(connection);
    });
    if (!pair)
      return routingIssue(
        "ROUTING_NO_CONNECTOR_PAIR",
        "Placement PlanにないConnectorペアです。",
        { edgeKey: edge.edgeKey },
      );
    const a = portKey(edge.sourceRoomKey, pair.sourceConnectorId),
      b = portKey(edge.targetRoomKey, pair.targetConnectorId);
    if (this.usedPorts.has(a) || this.usedPorts.has(b))
      return routingIssue(
        "ROUTING_CONNECTOR_CONFLICT",
        "Connectorが重複使用されています。",
        { edgeKey: edge.edgeKey },
      );
    const cells = connectionCells(this.model, connection, pair, this.run);
    if (!Array.isArray(cells)) return cells;
    // Keep only the defined route fields; the Validator rejects unknown data.
    const canonical: RoutedConnection = {
      edgeKey: edge.edgeKey,
      sourceRoomKey: edge.sourceRoomKey,
      targetRoomKey: edge.targetRoomKey,
      sourceConnectorId: pair.sourceConnectorId,
      targetConnectorId: pair.targetConnectorId,
      type: edge.type,
      geometry:
        connection.geometry.kind === "direct"
          ? { kind: "direct" }
          : {
              kind: "corridor-path",
              cells: connection.geometry.cells.map((p) => ({ x: p.x, y: p.y })),
            },
    };
    this.run.tick(
      1 +
        (canonical.geometry.kind === "direct"
          ? 0
          : canonical.geometry.cells.length),
    );
    const issue = this.occupancy.register(
      edge.edgeKey,
      edge.type,
      cells,
      this.run.tick,
    );
    if (issue) return issue;
    this.routes.set(edge.edgeKey, canonical);
    this.contributions.set(edge.edgeKey, cells);
    this.usedPorts.set(a, edge.edgeKey);
    this.usedPorts.set(b, edge.edgeKey);
  }
  release(edgeKey: string) {
    const edge = this.routes.get(edgeKey);
    if (!edge) throw Error("経路が存在しません。");
    this.occupancy.release(edgeKey, this.run.tick);
    this.usedPorts.delete(portKey(edge.sourceRoomKey, edge.sourceConnectorId));
    this.usedPorts.delete(portKey(edge.targetRoomKey, edge.targetConnectorId));
    this.routes.delete(edgeKey);
    this.contributions.delete(edgeKey);
    this.run.metrics.releasedRouteCount++;
  }
}
