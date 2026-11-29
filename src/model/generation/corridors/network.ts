import { buildCorridorNetwork } from "../../../editor/connectors/corridor/corridorNetwork";
import {
  DIRECTION_BITS,
  NORTH,
  EAST,
  SOUTH,
  WEST,
} from "../../../editor/connectors/corridor/directions";
import { oppositeDirection } from "../../../utils/geometry";
import { compareIds } from "../canonical";
import type { CorridorModel } from "./model";
import { pairKey } from "./model";
import type { CorridorCell } from "../../../editor/connectors/corridor/corridorGeometry";
import type {
  RoutedConnection,
  GeneratedCorridorNetwork,
  PhysicalRoomAdjacency,
  RoutingIssue,
} from "./types";
import { RoutingRun, RoutingStop, routingIssue } from "./runtime";
import { connectionCells } from "./geometry";
const directions = [
  { dx: 0, dy: -1, bit: NORTH, opposite: SOUTH },
  { dx: 1, dy: 0, bit: EAST, opposite: WEST },
  { dx: 0, dy: 1, bit: SOUTH, opposite: NORTH },
  { dx: -1, dy: 0, bit: WEST, opposite: EAST },
];
const coordinate = (p: { x: number; y: number }) => `${p.x},${p.y}`;
export function deriveCorridorNetwork(
  model: CorridorModel,
  routes: readonly RoutedConnection[],
  run: RoutingRun,
): {
  network: GeneratedCorridorNetwork;
  contributions: Map<string, CorridorCell[]>;
} {
  const contributions = new Map<string, CorridorCell[]>();
  for (const route of routes) {
    run.tick();
    const edge = model.byEdge.get(route.edgeKey),
      pair = edge?.candidates.find((p) => {
        run.tick();
        return pairKey(p) === pairKey(route);
      });
    if (
      !edge ||
      !pair ||
      contributions.has(route.edgeKey) ||
      route.type !== edge.type ||
      route.sourceRoomKey !== edge.sourceRoomKey ||
      route.targetRoomKey !== edge.targetRoomKey
    )
      throw new RoutingStop(
        "invalid-input",
        routingIssue(
          "ROUTING_PLAN_INVALID",
          "Network再構築の経路参照が不正です。",
        ),
      );
    const cells = connectionCells(model, route, pair, run);
    if (!Array.isArray(cells)) throw new RoutingStop("invalid-input", cells);
    contributions.set(route.edgeKey, cells);
  }
  run.metrics.networkRebuilds++;
  run.tick(
    routes.length +
      2 *
        routes.reduce(
          (n, r) => n + (contributions.get(r.edgeKey)?.length ?? 0),
          0,
        ),
  );
  const built = buildCorridorNetwork(
      routes.map((r) => ({
        connectionId: r.edgeKey,
        type: r.type,
        cells: contributions.get(r.edgeKey)!,
      })),
    ),
    openings: GeneratedCorridorNetwork["openings"] = [];
  for (const r of routes) {
    run.tick();
    if (r.geometry.kind === "direct") continue;
    const edge = model.byEdge.get(r.edgeKey)!,
      pair = edge.candidates.find((p) => pairKey(p) === pairKey(r))!;
    for (const c of [pair.source, pair.target])
      openings.push({
        edgeKey: r.edgeKey,
        roomKey: c.roomKey,
        connectorId: c.id,
        cell: { ...c.outside },
        directionMask: DIRECTION_BITS[oppositeDirection(c.direction)],
        layer: r.type === "secret" ? "secret" : "normal",
      });
  }
  return {
    contributions,
    network: {
      cells: built.cells.map((c) => ({
        ...c,
        layer: c.type === "secret" ? "secret" : "normal",
      })),
      openings: openings.sort(
        (a, b) =>
          compareIds(a.edgeKey, b.edgeKey) ||
          compareIds(a.roomKey, b.roomKey) ||
          compareIds(a.connectorId, b.connectorId),
      ),
    },
  };
}
export function rebuildCorridorNetwork(
  model: CorridorModel,
  routes: readonly RoutedConnection[],
  run: RoutingRun,
): GeneratedCorridorNetwork {
  return deriveCorridorNetwork(model, routes, run).network;
}
export interface PhysicalAnalysis {
  normalPhysicallyConnected: boolean;
  adjacency: PhysicalRoomAdjacency[];
}
/** Follow actual mask edges and named openings; cell proximity never adds an edge. */
export function analyzePhysicalNetwork(
  model: CorridorModel,
  routes: readonly RoutedConnection[],
  network: GeneratedCorridorNetwork,
  run: RoutingRun,
): PhysicalAnalysis | RoutingIssue {
  const cells = new Map(network.cells.map((c) => [coordinate(c), c])),
    adj = new Map(network.cells.map((c) => [coordinate(c), new Set<string>()])),
    openings = new Map<string, typeof network.openings>();
  for (const o of network.openings) {
    run.tick();
    const key = JSON.stringify([o.cell.x, o.cell.y, o.directionMask]),
      list = openings.get(key) ?? [];
    list.push(o);
    openings.set(key, list);
  }
  for (const c of network.cells) {
    run.tick();
    const key = coordinate(c);
    for (const d of directions) {
      run.tick();
      if (!(c.connections & d.bit)) continue;
      const p = { x: c.x + d.dx, y: c.y + d.dy },
        neighbor = cells.get(coordinate(p));
      if (neighbor) {
        const compatible =
          (c.type === "corridor" && neighbor.type === "corridor") ||
          (c.type === neighbor.type &&
            c.sourceConnectionIds[0] === neighbor.sourceConnectionIds[0]);
        if (!compatible || !(neighbor.connections & d.opposite))
          return routingIssue(
            "ROUTING_UNINTENDED_CONNECTION",
            "異なる通路レイヤーへの接続または非対称マスクです。",
            { x: c.x, y: c.y },
          );
        adj.get(key)!.add(coordinate(p));
      } else {
        const owner = model.roomGrid.getOwner(p),
          ports = openings.get(JSON.stringify([c.x, c.y, d.bit]));
        if (
          !owner ||
          !ports?.length ||
          ports.some((o) => o.roomKey !== owner || o.layer !== c.layer)
        )
          return routingIssue(
            "ROUTING_UNINTENDED_CONNECTION",
            "使用済みConnector以外への開口、壁侵入、孤立した方向マスクです。",
            { x: c.x, y: c.y },
          );
      }
    }
  }
  for (const o of network.openings) {
    run.tick();
    const c = cells.get(coordinate(o.cell));
    if (
      !c ||
      c.layer !== o.layer ||
      !(c.connections & o.directionMask) ||
      !c.sourceConnectionIds.includes(o.edgeKey)
    )
      return routingIssue(
        "ROUTING_DIRECTION_MASK_INVALID",
        "Connector開口が対応する通路マスク・所有者にありません。",
        { edgeKey: o.edgeKey },
      );
  }
  const physicalPairs = new Map<string, PhysicalRoomAdjacency>(),
    normalLogical = new Set(
      model.edges
        .filter((e) => e.type !== "secret")
        .map((e) => JSON.stringify([e.sourceRoomKey, e.targetRoomKey])),
    ),
    secretLogical = new Set(
      model.edges
        .filter((e) => e.type === "secret")
        .map((e) => JSON.stringify([e.sourceRoomKey, e.targetRoomKey])),
    );
  const addPair = (
    a: string,
    b: string,
    visibility: PhysicalRoomAdjacency["visibility"],
    via: PhysicalRoomAdjacency["via"],
  ) => {
    run.tick();
    if (a === b) return;
    const [sourceRoomKey, targetRoomKey] = [a, b].sort(compareIds),
      pair = JSON.stringify([sourceRoomKey, targetRoomKey]),
      key = JSON.stringify([sourceRoomKey, targetRoomKey, visibility]),
      existing = physicalPairs.get(key);
    if (existing) {
      if (via === "direct") existing.via = "direct";
      return;
    }
    const forbiddenRuleIds: string[] = [];
    for (const rule of model.upstream.composition.adjacencyRequirements) {
      run.tick();
      if (
        rule.relation === "forbidden" &&
        ((rule.sourceRoomKeys.includes(a) && rule.targetRoomKeys.includes(b)) ||
          (rule.sourceRoomKeys.includes(b) && rule.targetRoomKeys.includes(a)))
      )
        forbiddenRuleIds.push(rule.ruleId);
    }
    physicalPairs.set(key, {
      sourceRoomKey,
      targetRoomKey,
      visibility,
      via,
      logical: (visibility === "normal" ? normalLogical : secretLogical).has(
        pair,
      ),
      forbiddenRuleIds: forbiddenRuleIds.sort(compareIds),
    });
  };
  const cellPorts = new Map<string, Set<string>>();
  for (const o of network.openings) {
    const key = coordinate(o.cell),
      set = cellPorts.get(key) ?? new Set<string>();
    set.add(o.roomKey);
    cellPorts.set(key, set);
  }
  const seen = new Set<string>();
  for (const start of cells.keys()) {
    run.tick();
    if (seen.has(start)) continue;
    const queue = [start],
      rooms = new Set<string>();
    seen.add(start);
    for (let i = 0; i < queue.length; i++) {
      run.tick();
      run.metrics.floodFillVisitedCells++;
      for (const room of cellPorts.get(queue[i]) ?? []) rooms.add(room);
      for (const next of adj.get(queue[i])!) {
        run.tick();
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    if (rooms.size < 2)
      return routingIssue(
        "ROUTING_NORMAL_NETWORK_DISCONNECTED",
        "部屋端点を結ばない孤立通路領域があります。",
      );
    const keys = [...rooms].sort(compareIds),
      visibility =
        cells.get(start)!.layer === "secret" ? "secret-dependent" : "normal";
    for (let a = 0; a < keys.length; a++)
      for (let b = a + 1; b < keys.length; b++)
        addPair(keys[a], keys[b], visibility, "corridor-network");
  }
  for (const r of routes)
    if (r.geometry.kind === "direct")
      addPair(
        r.sourceRoomKey,
        r.targetRoomKey,
        r.type === "secret" ? "secret-dependent" : "normal",
        "direct",
      );
  // BFS across real normal cells, their openings and normal direct room joins.
  const roomNode = (key: string) => JSON.stringify(["room", key]),
    cellNode = (key: string) => JSON.stringify(["cell", key]),
    normal = new Map<string, Set<string>>();
  for (const room of model.rooms) normal.set(roomNode(room.roomKey), new Set());
  for (const c of network.cells)
    if (c.layer === "normal") normal.set(cellNode(coordinate(c)), new Set());
  const link = (a: string, b: string) => {
    normal.get(a)!.add(b);
    normal.get(b)!.add(a);
  };
  for (const c of network.cells)
    if (c.layer === "normal")
      for (const next of adj.get(coordinate(c))!) {
        run.tick();
        link(cellNode(coordinate(c)), cellNode(next));
      }
  for (const o of network.openings)
    if (o.layer === "normal") {
      run.tick();
      link(roomNode(o.roomKey), cellNode(coordinate(o.cell)));
    }
  for (const r of routes)
    if (r.type !== "secret" && r.geometry.kind === "direct") {
      run.tick();
      link(roomNode(r.sourceRoomKey), roomNode(r.targetRoomKey));
    }
  const roomNodes = new Set(model.rooms.map((r) => roomNode(r.roomKey)));
  const visited = new Set([roomNode(model.rooms[0].roomKey)]),
    queue = [...visited];
  for (let i = 0; i < queue.length; i++) {
    run.tick();
    if (!roomNodes.has(queue[i])) run.metrics.floodFillVisitedCells++;
    for (const next of normal.get(queue[i])!) {
      run.tick();
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return {
    normalPhysicallyConnected: model.rooms.every((r) =>
      visited.has(roomNode(r.roomKey)),
    ),
    adjacency: [...physicalPairs.values()].sort(
      (a, b) =>
        compareIds(a.sourceRoomKey, b.sourceRoomKey) ||
        compareIds(a.targetRoomKey, b.targetRoomKey) ||
        compareIds(a.visibility, b.visibility),
    ),
  };
}
