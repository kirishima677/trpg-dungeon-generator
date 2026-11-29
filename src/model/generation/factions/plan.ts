import { deepFreeze, canonicalSerialize, compareIds } from "../canonical";
import type { FactionModel } from "./model";
import { territoryDistances } from "./model";
import type { FactionRun } from "./runtime";
import { FACTION_GENERATION_VERSION, FACTION_SCHEMA_VERSION } from "./types";
import type {
  FactionTerritoryPlan,
  PlannedFaction,
  PlannedFactionRelation,
  PlannedRoomControl,
  TerritoryFrontier,
} from "./types";
export const controlFactions = (c: PlannedRoomControl): string[] =>
  c.status === "controlled"
    ? [c.controllerFactionKey]
    : c.status === "contested"
      ? [...c.contenderFactionKeys].sort(compareIds)
      : [];
export function territoryComponents(
  model: FactionModel,
  rooms: ReadonlySet<string>,
  run: FactionRun,
): number {
  const seen = new Set<string>();
  let count = 0;
  for (const start of rooms) {
    run.tick();
    if (seen.has(start)) continue;
    count++;
    seen.add(start);
    const queue = [start];
    for (let i = 0; i < queue.length; i++)
      for (const e of model.adjacency.get(queue[i])!) {
        run.tick();
        if (rooms.has(e.roomKey) && !seen.has(e.roomKey)) {
          seen.add(e.roomKey);
          queue.push(e.roomKey);
        }
      }
  }
  return count;
}
/** Rebuild all derived data from immutable upstream geometry and explicit decisions, never search caches. */
export function finalizeFactionPlan(
  model: FactionModel,
  factions: PlannedFaction[],
  relations: PlannedFactionRelation[],
  controls: PlannedRoomControl[],
  attempt: number,
  run: FactionRun,
): FactionTerritoryPlan {
  const fs = factions
      .map((f) => ({
        key: f.key,
        factionDefinitionId: f.factionDefinitionId,
        territorySeedRoomKeys: [...f.territorySeedRoomKeys],
        headquartersRoomKey: f.headquartersRoomKey,
      }))
      .sort((a, b) => compareIds(a.key, b.key)),
    rs = relations
      .map((r) => ({
        sourceFactionKey: r.sourceFactionKey,
        targetFactionKey: r.targetFactionKey,
        relation: r.relation,
      }))
      .sort(
        (a, b) =>
          compareIds(a.sourceFactionKey, b.sourceFactionKey) ||
          compareIds(a.targetFactionKey, b.targetFactionKey),
      ),
    cs = structuredClone(controls).sort((a, b) =>
      compareIds(a.roomKey, b.roomKey),
    );
  for (const f of fs) f.territorySeedRoomKeys.sort(compareIds);
  for (const c of cs)
    if (c.status === "contested") c.contenderFactionKeys.sort(compareIds);
  const byRoom = new Map(cs.map((c) => [c.roomKey, c])),
    relationMap = new Map(
      rs.map((r) => [
        JSON.stringify([r.sourceFactionKey, r.targetFactionKey]),
        r.relation,
      ]),
    );
  const frontiers: TerritoryFrontier[] = [];
  if (fs.length)
    for (const edge of model.graph.edges) {
      run.tick();
      const a = byRoom.get(edge.sourceRoomKey)!,
        b = byRoom.get(edge.targetRoomKey)!,
        af = controlFactions(a),
        bf = controlFactions(b);
      if (canonicalSerialize(af) === canonicalSerialize(bf)) continue;
      const pair = [...new Set([...af, ...bf])].sort(compareIds);
      frontiers.push({
        ...edge,
        sourceFactionKeys: af,
        targetFactionKeys: bf,
        kind:
          a.status === "unclaimed" || b.status === "unclaimed"
            ? "unclaimed-boundary"
            : a.status === "contested" || b.status === "contested"
              ? "contested-boundary"
              : "faction-boundary",
        relation:
          pair.length === 2
            ? (relationMap.get(JSON.stringify(pair)) ?? "unknown")
            : null,
      });
    }
  const sum = {
    controlledRoomCount: 0,
    contestedRoomCount: 0,
    unclaimedRoomCount: 0,
    controlledRoomCellCount: 0,
    contestedRoomCellCount: 0,
    unclaimedRoomCellCount: 0,
    contestedParticipationCount: 0,
  };
  for (const vertex of model.graph.vertices) {
    run.tick();
    const c = byRoom.get(vertex.roomKey)!;
    if (c.status === "controlled") {
      sum.controlledRoomCount++;
      sum.controlledRoomCellCount += vertex.occupiedCellCount;
    }
    if (c.status === "unclaimed") {
      sum.unclaimedRoomCount++;
      sum.unclaimedRoomCellCount += vertex.occupiedCellCount;
    }
    if (c.status === "contested") {
      sum.contestedRoomCount++;
      sum.contestedRoomCellCount += vertex.occupiedCellCount;
      sum.contestedParticipationCount += c.contenderFactionKeys.length;
    }
  }
  const factionStatistics = fs.map((f) => {
    run.tick(frontiers.length);
    const owned = new Set<string>(),
      inclusive = new Set<string>();
    let controlledRoomCellCount = 0,
      contestedRoomCount = 0,
      contestedRoomCellCount = 0;
    for (const v of model.graph.vertices) {
      run.tick();
      const c = byRoom.get(v.roomKey)!;
      if (c.status === "controlled" && c.controllerFactionKey === f.key) {
        owned.add(v.roomKey);
        inclusive.add(v.roomKey);
        controlledRoomCellCount += v.occupiedCellCount;
      }
      if (c.status === "contested" && c.contenderFactionKeys.includes(f.key)) {
        inclusive.add(v.roomKey);
        contestedRoomCount++;
        contestedRoomCellCount += v.occupiedCellCount;
      }
    }
    const candidate = model.candidates.find(
        (c) => c.definition.id === f.factionDefinitionId,
      )!,
      distances = territoryDistances(
        model,
        f.territorySeedRoomKeys[0],
        run,
        candidate.eligible,
      ),
      values = [...owned].flatMap((k) =>
        distances.has(k) ? [distances.get(k)!] : [],
      );
    run.tick(owned.size);
    return {
      factionKey: f.key,
      controlledRoomCount: owned.size,
      controlledRoomCellCount,
      contestedRoomCount,
      contestedRoomCellCount,
      territoryComponentCount: territoryComponents(model, owned, run),
      componentsWithContested: territoryComponents(model, inclusive, run),
      frontierCount: frontiers.filter(
        (e) =>
          e.sourceFactionKeys.includes(f.key) ||
          e.targetFactionKeys.includes(f.key),
      ).length,
      averageSeedDistance: values.length
        ? values.reduce((a, b) => a + b, 0) / values.length
        : null,
      maxSeedDistance: values.length ? Math.max(...values) : null,
      unreachableControlledRoomCount: owned.size - values.length,
      headquartersRoomKey: f.headquartersRoomKey,
    };
  });
  const sizes = factionStatistics.map((f) => f.controlledRoomCount),
    config = model.context.settings.factions;
  return deepFreeze({
    schemaVersion: FACTION_SCHEMA_VERSION,
    factionGenerationVersion: FACTION_GENERATION_VERSION,
    inputFingerprint: { ...model.context.recipe.inputFingerprint },
    compositionIdentity: model.corridors.compositionIdentity,
    graphIdentity: model.corridors.graphIdentity,
    placementIdentity: model.corridors.placementIdentity,
    corridorIdentity: model.corridorIdentity,
    execution: {
      ...model.corridors.execution,
      factionGenerationVersion: FACTION_GENERATION_VERSION,
      factionAttemptIndex: attempt,
    },
    factions: fs,
    relations: rs,
    roomControls: cs,
    territoryGraph: structuredClone(model.graph),
    frontiers,
    statistics: {
      factionCount: fs.length,
      roomCount: cs.length,
      ...sum,
      frontierCount: frontiers.length,
      hostileFrontierCount: frontiers.filter((f) => f.relation === "hostile")
        .length,
      additionalPhysicalAdjacencyCount:
        model.corridors.statistics.additionalPhysicalAdjacencyCount,
      controlledRoomCountSpread: sizes.length
        ? Math.max(...sizes) - Math.min(...sizes)
        : 0,
      factionStatistics,
    },
    constraintEvaluation: {
      enabled: config.enabled,
      factionCount: "verified",
      eligibility: "verified",
      distinctControlledSeeds: "verified",
      completeRoomControls: "verified",
      unclaimedAllowed: config.allowUnclaimedRooms,
      contestedAllowed: config.allowContestedRooms,
      normalPhysicalAdjacency: "verified",
      connectivity: "soft",
      relations: "unknown-no-definition-rules",
      documentApplication: "not-evaluated",
    },
  });
}
