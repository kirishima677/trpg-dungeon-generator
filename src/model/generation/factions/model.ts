import type { GenerationContext } from "../context";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import { RoutingRun, RoutingStop } from "../corridors/runtime";
import { prepareCorridorModel } from "../corridors/model";
import type { CorridorModel } from "../corridors/model";
import {
  normalizeCorridorOrder,
  validateCorridorsUsingModel,
} from "../corridors/validation";
import type { CorridorPlan } from "../corridors/types";
import type { FactionDefinition } from "../../faction";
import type { RoomThemeSelectionPolicy } from "../../themeSelection";
import { FactionRun, FactionStop, factionIssue } from "./runtime";
import type { TerritoryGraph } from "./types";
export interface FactionCandidate {
  definition: FactionDefinition;
  weight: number;
  eligible: Set<string>;
}
export interface FactionModel {
  context: GenerationContext;
  upstream: CorridorModel;
  corridors: CorridorPlan;
  corridorIdentity: string;
  candidates: FactionCandidate[];
  graph: TerritoryGraph;
  adjacency: Map<string, { roomKey: string; distance: number }[]>;
}
const coordinate = (p: { x: number; y: number }) => `${p.x},${p.y}`;
const directions = [
  [0, -1, 1, 4],
  [1, 0, 2, 8],
  [0, 1, 4, 1],
  [-1, 0, 8, 2],
];
/** No Room Theme semantics existed for null: allow only an unconstrained `all`. */
export const permitsUnthemedRoom = (p: RoomThemeSelectionPolicy) =>
  p.mode === "all" &&
  p.includeRoomThemeIds.length === 0 &&
  p.excludeRoomThemeIds.length === 0 &&
  Object.values(p.tags).every((t) => t.length === 0);
export async function prepareFactionModel(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  run: FactionRun,
): Promise<FactionModel> {
  const rr = new RoutingRun(context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let upstream: CorridorModel;
  let normalized: CorridorPlan;
  try {
    upstream = await prepareCorridorModel(
      context,
      composition,
      graph,
      placement,
      rr,
    );
    const issue = validateCorridorsUsingModel(upstream, corridors, rr);
    if (issue)
      throw new FactionStop(
        "invalid-input",
        factionIssue("FACTION_INVALID_CORRIDORS", issue.message, {
          upstreamCode: issue.code,
        }),
      );
    normalized = deepFreeze(normalizeCorridorOrder(corridors));
  } catch (e) {
    if (e instanceof RoutingStop)
      throw new FactionStop(
        e.status === "cancelled" || e.status === "budget-exceeded"
          ? e.status
          : "invalid-input",
        factionIssue(`FACTION_${e.issue.code}`, e.message),
      );
    throw e;
  } finally {
    run.metrics.upstreamValidationUnits += rr.metrics.workUnits;
  }
  const text = canonicalSerialize(normalized);
  run.tick(1 + Math.ceil(text.length / 1024));
  const corridorIdentity = Array.from(
    await sha256(new TextEncoder().encode(text)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  run.tick();
  const candidates: FactionCandidate[] = [];
  if (context.settings.factions.enabled) {
    const theme = context.recipe.inputSnapshot.dungeonThemeSnapshot;
    for (const c of context.preflight.candidates.factions) {
      run.tick();
      run.metrics.factionCandidateEvaluations++;
      const themeIds = new Set(c.resolution.roomThemes.map((t) => t.id)),
        eligible = new Set<string>();
      for (const room of upstream.placement.rooms) {
        run.tick();
        run.metrics.eligibilityEvaluations++;
        if (
          room.roomThemeId === null
            ? permitsUnthemedRoom(c.definition.roomThemeSelection) &&
              (!theme || permitsUnthemedRoom(theme.roomThemeSelection))
            : themeIds.has(room.roomThemeId)
        )
          eligible.add(room.roomKey);
      }
      if (c.weight > 0 && eligible.size)
        candidates.push({
          definition: c.definition,
          weight: c.weight,
          eligible,
        });
    }
    candidates.sort((a, b) => compareIds(a.definition.id, b.definition.id));
  }
  const territoryGraph = buildTerritoryGraph(upstream, normalized, run),
    adjacency = new Map(
      territoryGraph.vertices.map((v) => [
        v.roomKey,
        [] as { roomKey: string; distance: number }[],
      ]),
    );
  for (const e of territoryGraph.edges) {
    run.tick();
    adjacency
      .get(e.sourceRoomKey)!
      .push({ roomKey: e.targetRoomKey, distance: e.distance });
    adjacency
      .get(e.targetRoomKey)!
      .push({ roomKey: e.sourceRoomKey, distance: e.distance });
  }
  for (const list of adjacency.values())
    list.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  return {
    context,
    upstream,
    corridors: normalized,
    corridorIdentity,
    candidates,
    graph: territoryGraph,
    adjacency,
  };
}
/** Per-source BFS never enters a room: shared-component shortcuts retain their actual cell distance. */
function buildTerritoryGraph(
  upstream: CorridorModel,
  corridors: CorridorPlan,
  run: FactionRun,
): TerritoryGraph {
  const cells = new Map(
    corridors.network.cells
      .filter((c) => c.layer === "normal")
      .map((c) => [coordinate(c), c]),
  );
  const neighbors = new Map<string, string[]>(),
    ports = new Map<string, Set<string>>(),
    starts = new Map<string, Set<string>>();
  for (const [key, c] of cells) {
    const list: string[] = [];
    for (const [dx, dy, bit, opposite] of directions) {
      run.tick();
      run.metrics.graphVisitedEdges++;
      if (!(c.connections & bit)) continue;
      const k = coordinate({ x: c.x + dx, y: c.y + dy }),
        n = cells.get(k);
      if (n && n.connections & opposite) list.push(k);
    }
    neighbors.set(key, list);
  }
  for (const o of corridors.network.openings) {
    run.tick();
    if (o.layer !== "normal") continue;
    const k = coordinate(o.cell),
      p = ports.get(k) ?? new Set<string>(),
      s = starts.get(o.roomKey) ?? new Set<string>();
    p.add(o.roomKey);
    ports.set(k, p);
    s.add(k);
    starts.set(o.roomKey, s);
  }
  const measured = new Map<string, Map<string, number>>();
  for (const room of upstream.placement.rooms) {
    run.tick();
    const distance = new Map<string, number>(),
      queue = [...(starts.get(room.roomKey) ?? [])],
      result = new Map<string, number>();
    for (const k of queue) distance.set(k, 1);
    for (let i = 0; i < queue.length; i++) {
      run.tick();
      run.metrics.graphVisitedVertices++;
      const k = queue[i],
        d = distance.get(k)!;
      for (const target of ports.get(k) ?? []) {
        run.tick();
        if (target !== room.roomKey)
          result.set(target, Math.min(result.get(target) ?? Infinity, 1 + d));
      }
      for (const n of neighbors.get(k)!) {
        run.tick();
        run.metrics.graphVisitedEdges++;
        if (!distance.has(n)) {
          distance.set(n, d + 1);
          queue.push(n);
        }
      }
    }
    measured.set(room.roomKey, result);
  }
  const edges = corridors.physicalAdjacency
    .filter((a) => a.visibility === "normal")
    .map((a) => {
      run.tick();
      const distance =
        a.via === "direct"
          ? 1
          : measured.get(a.sourceRoomKey)?.get(a.targetRoomKey);
      if (
        distance === undefined ||
        !Number.isSafeInteger(distance) ||
        distance < 1
      )
        throw new FactionStop(
          "invalid-input",
          factionIssue(
            "FACTION_PHYSICAL_DISTANCE_INVALID",
            "通常物理隣接の距離を再構築できません。",
          ),
        );
      return {
        sourceRoomKey: a.sourceRoomKey,
        targetRoomKey: a.targetRoomKey,
        distance,
        via: a.via,
      };
    });
  const vertices = upstream.placement.rooms.map((r) => ({
    roomKey: r.roomKey,
    roomThemeId: r.roomThemeId,
    occupiedCellCount: r.cells.length,
    normalDegree: 0,
  }));
  const byRoom = new Map(vertices.map((v) => [v.roomKey, v]));
  for (const e of edges) {
    run.tick();
    byRoom.get(e.sourceRoomKey)!.normalDegree++;
    byRoom.get(e.targetRoomKey)!.normalDegree++;
  }
  return {
    vertices,
    edges,
    distanceModel: "one-plus-normal-corridor-cells-v1",
  };
}
/** Distances through eligible rooms differ from common reachability and current owned-region reachability. */
export function territoryDistances(
  model: FactionModel,
  start: string,
  run: FactionRun,
  allowed?: ReadonlySet<string>,
): Map<string, number> {
  const distances = new Map([[start, 0]]),
    done = new Set<string>();
  for (;;) {
    let next: string | undefined,
      best = Infinity;
    for (const [key, d] of distances) {
      run.tick();
      if (!done.has(key) && d < best) {
        next = key;
        best = d;
      }
    }
    if (next === undefined) break;
    done.add(next);
    run.metrics.graphVisitedVertices++;
    for (const edge of model.adjacency.get(next)!) {
      run.tick();
      run.metrics.graphVisitedEdges++;
      if (allowed && !allowed.has(edge.roomKey)) continue;
      const d = best + edge.distance;
      if (d < (distances.get(edge.roomKey) ?? Infinity))
        distances.set(edge.roomKey, d);
    }
  }
  return distances;
}
