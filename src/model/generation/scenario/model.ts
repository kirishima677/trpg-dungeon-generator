import type { GenerationContext } from "../context";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import { EncounterRun, EncounterStop } from "../encounters/runtime";
import { prepareEncounterModel } from "../encounters/model";
import type {
  EncounterModel,
  GenerationRoomContext,
} from "../encounters/model";
import {
  normalizeEncounterEntityOrder,
  validateEncounterEntitiesUsingModel,
} from "../encounters/validation";
import type {
  EncounterEntityPlan,
  PlannedEntity,
  PlannedEncounter,
} from "../encounters";
import { FactionRun, FactionStop } from "../factions/runtime";
import { territoryDistances } from "../factions/model";
import type { PlannedFaction } from "../factions";
import type { RoutedConnection } from "../corridors";
import { ScenarioRun, ScenarioStop, scenarioIssue } from "./runtime";
import type { ScenarioReference } from "./types";
export interface ScenarioFactIndex {
  roomsByKey: ReadonlyMap<string, GenerationRoomContext>;
  factionsByKey: ReadonlyMap<string, PlannedFaction>;
  encountersByKey: ReadonlyMap<string, PlannedEncounter>;
  entitiesByKey: ReadonlyMap<string, PlannedEntity>;
  connectionsByKey: ReadonlyMap<string, RoutedConnection>;
  entitiesByRoom: ReadonlyMap<string, readonly PlannedEntity[]>;
  encountersByRoom: ReadonlyMap<string, readonly PlannedEncounter[]>;
}
export interface ScenarioModel {
  context: GenerationContext;
  upstream: EncounterModel;
  contents: EncounterEntityPlan;
  encounterEntityIdentity: string;
  streamIdentity: string;
  facts: ScenarioFactIndex;
  distanceCache: Map<string, Map<string, number>>;
}
export async function prepareScenarioModel(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
  contents: unknown,
  run: ScenarioRun,
): Promise<ScenarioModel> {
  const er = new EncounterRun(context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let upstream: EncounterModel, ep: EncounterEntityPlan;
  try {
    upstream = await prepareEncounterModel(
      context,
      composition,
      graph,
      placement,
      corridors,
      factions,
      er,
    );
    const issue = validateEncounterEntitiesUsingModel(upstream, contents, er);
    if (issue)
      throw new ScenarioStop(
        "invalid-input",
        scenarioIssue("SCENARIO_INVALID_ENCOUNTER_PLAN", issue.message, {
          upstreamCode: issue.code,
        }),
      );
    ep = deepFreeze(normalizeEncounterEntityOrder(contents));
  } catch (e) {
    if (e instanceof EncounterStop)
      throw new ScenarioStop(
        e.status === "cancelled" || e.status === "budget-exceeded"
          ? e.status
          : "invalid-input",
        scenarioIssue(`SCENARIO_${e.issue.code}`, e.message),
      );
    throw e;
  } finally {
    run.metrics.upstreamValidationUnits += er.metrics.workUnits;
  }
  const hash = async (v: unknown) => {
    const s = canonicalSerialize(v);
    run.tick(1 + Math.ceil(s.length / 1024));
    return Array.from(await sha256(new TextEncoder().encode(s)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  };
  const encounterEntityIdentity = await hash(ep),
    streamIdentity = await hash({
      execution: ep.execution,
      roomKeys: upstream.rooms.map((r) => r.roomKey),
    });
  const rooms = new Map(upstream.rooms.map((r) => [r.roomKey, r])),
    entitiesByRoom = new Map(
      upstream.rooms.map((r) => [r.roomKey, [] as PlannedEntity[]]),
    ),
    encountersByRoom = new Map(
      upstream.rooms.map((r) => [r.roomKey, [] as PlannedEncounter[]]),
    );
  for (const e of ep.entities) {
    run.tick();
    entitiesByRoom.get(e.roomKey)!.push(e);
  }
  for (const e of ep.encounters) {
    run.tick();
    encountersByRoom.get(e.roomKey)!.push(e);
  }
  const facts: ScenarioFactIndex = {
    roomsByKey: rooms,
    factionsByKey: new Map(upstream.factions.factions.map((f) => [f.key, f])),
    entitiesByKey: new Map(ep.entities.map((e) => [e.key, e])),
    encountersByKey: new Map(ep.encounters.map((e) => [e.key, e])),
    connectionsByKey: new Map(
      upstream.upstream.corridors.connections.map((e) => [e.edgeKey, e]),
    ),
    entitiesByRoom,
    encountersByRoom,
  };
  run.tick(rooms.size + facts.factionsByKey.size + facts.connectionsByKey.size);
  return {
    context,
    upstream,
    contents: ep,
    encounterEntityIdentity,
    streamIdentity,
    facts,
    distanceCache: new Map(),
  };
}
export const referenceKey = (r: ScenarioReference): string =>
  canonicalSerialize(r);
export function referenceExists(
  m: ScenarioModel,
  r: ScenarioReference,
): boolean {
  switch (r.kind) {
    case "room":
      return m.facts.roomsByKey.has(r.roomKey);
    case "faction":
      return m.facts.factionsByKey.has(r.factionKey);
    case "encounter":
      return m.facts.encountersByKey.has(r.encounterKey);
    case "entity":
      return m.facts.entitiesByKey.has(r.entityKey);
    case "connection":
      return m.facts.connectionsByKey.has(r.edgeKey);
    default:
      return false;
  }
}
export function referenceRooms(
  m: ScenarioModel,
  r: ScenarioReference,
  run?: ScenarioRun,
): string[] {
  switch (r.kind) {
    case "room":
      return [r.roomKey];
    case "entity":
      return m.facts.entitiesByKey.has(r.entityKey)
        ? [m.facts.entitiesByKey.get(r.entityKey)!.roomKey]
        : [];
    case "encounter":
      return m.facts.encountersByKey.has(r.encounterKey)
        ? [m.facts.encountersByKey.get(r.encounterKey)!.roomKey]
        : [];
    case "connection": {
      const e = m.facts.connectionsByKey.get(r.edgeKey);
      return e ? [e.sourceRoomKey, e.targetRoomKey] : [];
    }
    case "faction":
      run?.tick(m.upstream.factions.roomControls.length);
      return m.upstream.factions.roomControls
        .filter(
          (c) =>
            (c.status === "controlled" &&
              c.controllerFactionKey === r.factionKey) ||
            (c.status === "contested" &&
              c.contenderFactionKeys.includes(r.factionKey)),
        )
        .map((c) => c.roomKey);
  }
}
export function referenceName(m: ScenarioModel, r: ScenarioReference): string {
  switch (r.kind) {
    case "room": {
      const room = m.facts.roomsByKey.get(r.roomKey)!;
      return `${room.roomKey}${room.roomThemeId ? `（${m.context.catalogs.roomThemes.get(room.roomThemeId)!.name}）` : ""}`;
    }
    case "entity": {
      const e = m.facts.entitiesByKey.get(r.entityKey)!;
      return `${e.customName || m.context.catalogs.contents.get(e.contentDefinitionId)!.name} × ${e.quantity}`;
    }
    case "encounter":
      return m.context.catalogs.encounters.get(
        m.facts.encountersByKey.get(r.encounterKey)!.encounterTemplateId,
      )!.name;
    case "faction":
      return m.context.catalogs.factions.get(
        m.facts.factionsByKey.get(r.factionKey)!.factionDefinitionId,
      )!.name;
    case "connection": {
      const e = m.facts.connectionsByKey.get(r.edgeKey)!;
      return `${e.sourceRoomKey} ↔ ${e.targetRoomKey}（${e.type}）`;
    }
  }
}
/** Reuses the normal physical Territory Graph and weighted traversal; never follows secret edges. */
export function normalDistances(
  m: ScenarioModel,
  start: string,
  run: ScenarioRun,
): ReadonlyMap<string, number> {
  const cached = m.distanceCache.get(start);
  if (cached) return cached;
  const fr = new FactionRun(m.context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let d: Map<string, number>;
  try {
    d = territoryDistances(m.upstream.upstream, start, fr);
  } catch (e) {
    if (e instanceof FactionStop)
      throw new ScenarioStop(
        e.status,
        scenarioIssue("SCENARIO_REACHABILITY_STOPPED", e.message),
      );
    throw e;
  } finally {
    run.metrics.reachabilityVisitedVertices += fr.metrics.graphVisitedVertices;
    run.metrics.reachabilityVisitedEdges += fr.metrics.graphVisitedEdges;
  }
  m.distanceCache.set(start, d!);
  return d!;
}
export const sortedReferences = (rs: readonly ScenarioReference[]) =>
  [...rs].sort((a, b) => compareIds(referenceKey(a), referenceKey(b)));
