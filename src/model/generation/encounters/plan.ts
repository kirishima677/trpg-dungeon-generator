import { CONTENT_KINDS } from "../../content";
import { deepFreeze, compareIds } from "../canonical";
import type { EncounterModel } from "./model";
import type { EncounterRun } from "./runtime";
import type {
  EncounterEntityPlan,
  PlannedEntity,
  PlannedEncounter,
  EncounterRoomDecision,
  OptionalContentDecision,
  SkippedEncounterEntry,
} from "./types";
import {
  ENCOUNTER_ENTITY_SCHEMA_VERSION,
  ENCOUNTER_ENTITY_GENERATION_VERSION,
} from "./types";
export function finalizeEncounterEntityPlan(
  model: EncounterModel,
  encounters: readonly PlannedEncounter[],
  entities: readonly PlannedEntity[],
  decisions: readonly EncounterRoomDecision[],
  optional: readonly OptionalContentDecision[],
  skipped: readonly SkippedEncounterEntry[],
  attempt: number,
  run: EncounterRun,
): EncounterEntityPlan {
  const es = entities
      .map((e) => ({
        key: e.key,
        roomKey: e.roomKey,
        contentDefinitionId: e.contentDefinitionId,
        kind: e.kind,
        quantity: e.quantity,
        factionKey: e.factionKey,
        customName: e.customName,
        publicDescription: e.publicDescription,
        gmNotes: e.gmNotes,
        visibility: e.visibility,
        origin: structuredClone(e.origin),
      }))
      .sort((a, b) => compareIds(a.key, b.key)),
    cs = encounters
      .map((e) => ({
        key: e.key,
        roomKey: e.roomKey,
        encounterTemplateId: e.encounterTemplateId,
        roleBindings: e.roleBindings
          .map((b) => ({ roleId: b.roleId, factionKey: b.factionKey }))
          .sort((a, b) => compareIds(a.roleId, b.roleId)),
        entityKeys: [...e.entityKeys].sort(compareIds),
        origin: { kind: "generated" as const, slotIndex: e.origin.slotIndex },
        visibility: e.visibility,
        publicDescription: e.publicDescription,
      }))
      .sort((a, b) => compareIds(a.key, b.key));
  const ds = decisions
      .map((d) => ({
        roomKey: d.roomKey,
        chanceSelected: d.chanceSelected,
        requested: d.requested,
        generated: d.generated,
        status: d.status,
      }))
      .sort((a, b) => compareIds(a.roomKey, b.roomKey)),
    os = optional
      .map((d) => ({
        roomKey: d.roomKey,
        kind: d.kind,
        chanceSelected: d.chanceSelected,
        requested: d.requested,
        generated: d.generated,
        status: d.status,
      }))
      .sort(
        (a, b) =>
          compareIds(a.roomKey, b.roomKey) || compareIds(a.kind, b.kind),
      ),
    ss = skipped
      .map((s) => ({
        encounterKey: s.encounterKey,
        entryId: s.entryId,
        reason: s.reason,
      }))
      .sort(
        (a, b) =>
          compareIds(a.encounterKey, b.encounterKey) ||
          compareIds(a.entryId, b.entryId),
      );
  const roomSummaries = model.rooms.map((room) => {
    run.tick(cs.length + es.length);
    const local = es.filter((e) => e.roomKey === room.roomKey),
      keys = (kind: PlannedEntity["origin"]["kind"]) =>
        local.filter((e) => e.origin.kind === kind).map((e) => e.key);
    return {
      roomKey: room.roomKey,
      encounterKeys: cs
        .filter((e) => e.roomKey === room.roomKey)
        .map((e) => e.key),
      requiredEntityKeys: keys("room-theme-required"),
      encounterEntityKeys: keys("encounter-entry"),
      optionalEntityKeys: keys("optional-generated"),
      entityGroupCount: local.length,
      totalQuantity: local.reduce((n, e) => n + e.quantity, 0),
    };
  });
  const total = (origin: PlannedEntity["origin"]["kind"]) =>
    es.filter((e) => e.origin.kind === origin).length;
  const contentKindStatistics = CONTENT_KINDS.map((kind) => {
    run.tick(es.length);
    const local = es.filter((e) => e.kind === kind);
    return {
      kind,
      entityGroupCount: local.length,
      totalQuantity: local.reduce((n, e) => n + e.quantity, 0),
      roomCount: new Set(local.map((e) => e.roomKey)).size,
      required: local.filter((e) => e.origin.kind === "room-theme-required")
        .length,
      encounter: local.filter((e) => e.origin.kind === "encounter-entry")
        .length,
      optional: local.filter((e) => e.origin.kind === "optional-generated")
        .length,
      affiliated: local.filter((e) => e.factionKey !== null).length,
      private: local.filter((e) => e.visibility === "gm-only").length,
    };
  });
  const controlMap = new Map(
    model.factions.roomControls.map((c) => [c.roomKey, c]),
  );
  const factionStatistics = model.factions.factions.map((f) => {
    run.tick(es.length);
    const local = es.filter((e) => e.factionKey === f.key),
      location = (kind: string) =>
        local.filter((e) => {
          const c = controlMap.get(e.roomKey)!;
          return kind === "own"
            ? c.status === "controlled" && c.controllerFactionKey === f.key
            : kind === "other"
              ? c.status === "controlled" && c.controllerFactionKey !== f.key
              : c.status === kind;
        }).length;
    return {
      factionKey: f.key,
      monsterGroups: local.filter((e) => e.kind === "monster").length,
      npcGroups: local.filter((e) => e.kind === "npc").length,
      monsterQuantity: local
        .filter((e) => e.kind === "monster")
        .reduce((n, e) => n + e.quantity, 0),
      npcQuantity: local
        .filter((e) => e.kind === "npc")
        .reduce((n, e) => n + e.quantity, 0),
      roomCount: new Set(local.map((e) => e.roomKey)).size,
      ownTerritory: location("own"),
      otherTerritory: location("other"),
      contested: location("contested"),
      unclaimed: location("unclaimed"),
    };
  });
  const templates = new Map<string, number>(),
    themes = new Map<string | null, number>(),
    controls = new Map<string, number>(),
    hq = new Set(
      model.factions.factions.flatMap((f) =>
        f.headquartersRoomKey ? [f.headquartersRoomKey] : [],
      ),
    ),
    frontier = new Set(
      model.factions.frontiers.flatMap((f) => [
        f.sourceRoomKey,
        f.targetRoomKey,
      ]),
    );
  for (const e of cs) {
    run.tick();
    const r = model.byRoom.get(e.roomKey)!,
      status = r.facts.roomControl!.status;
    templates.set(
      e.encounterTemplateId,
      (templates.get(e.encounterTemplateId) ?? 0) + 1,
    );
    themes.set(r.roomThemeId, (themes.get(r.roomThemeId) ?? 0) + 1);
    controls.set(status, (controls.get(status) ?? 0) + 1);
  }
  run.tick(es.length + cs.length + ds.length + ss.length);
  return deepFreeze({
    schemaVersion: ENCOUNTER_ENTITY_SCHEMA_VERSION,
    encounterGenerationVersion: ENCOUNTER_ENTITY_GENERATION_VERSION,
    inputFingerprint: { ...model.context.recipe.inputFingerprint },
    compositionIdentity: model.factions.compositionIdentity,
    graphIdentity: model.factions.graphIdentity,
    placementIdentity: model.factions.placementIdentity,
    corridorIdentity: model.factions.corridorIdentity,
    factionIdentity: model.factionIdentity,
    execution: {
      ...model.factions.execution,
      encounterGenerationVersion: ENCOUNTER_ENTITY_GENERATION_VERSION,
      encounterAttemptIndex: attempt,
    },
    encounters: cs,
    entities: es,
    roomSummaries,
    encounterDecisions: ds,
    optionalDecisions: os,
    skippedEntries: ss,
    statistics: {
      roomCount: model.rooms.length,
      encounterCount: cs.length,
      roomsWithEncounters: new Set(cs.map((e) => e.roomKey)).size,
      roomsWithEntities: new Set(es.map((e) => e.roomKey)).size,
      requiredEntityGroupCount: total("room-theme-required"),
      encounterEntityGroupCount: total("encounter-entry"),
      optionalEntityGroupCount: total("optional-generated"),
      totalEntityGroupCount: es.length,
      totalQuantity: es.reduce((n, e) => n + e.quantity, 0),
      affiliatedEntityGroupCount: es.filter((e) => e.factionKey !== null)
        .length,
      unaffiliatedEntityGroupCount: es.filter((e) => e.factionKey === null)
        .length,
      chanceSelectedRoomCount: ds.filter((d) => d.chanceSelected).length,
      requestedEncounterCount: ds.reduce((n, d) => n + d.requested, 0),
      skippedEncounterCount: ds.reduce(
        (n, d) => n + d.requested - d.generated,
        0,
      ),
      skippedOptionalEntryCount: ss.length,
      contentKindStatistics,
      factionStatistics,
      encounterDensity: {
        emptyRoomCount:
          model.rooms.length - new Set(cs.map((e) => e.roomKey)).size,
        encountersPerRoom: cs.length / model.rooms.length,
        templateCounts: [...templates]
          .sort((a, b) => compareIds(a[0], b[0]))
          .map(([id, count]) => ({ id, count })),
        roomThemeCounts: [...themes]
          .sort((a, b) => compareIds(a[0] ?? "", b[0] ?? ""))
          .map(([id, count]) => ({ id, count })),
        controlCounts: [...controls]
          .sort((a, b) => compareIds(a[0], b[0]))
          .map(([status, count]) => ({ status, count })),
        headquartersEncounters: cs.filter((e) => hq.has(e.roomKey)).length,
        frontierRoomEncounters: cs.filter((e) => frontier.has(e.roomKey))
          .length,
      },
    },
    constraintEvaluation: {
      requiredContents: "verified",
      roles: "verified",
      origins: "verified",
      affiliation: "verified",
      capacity: "groups",
      quantity: "integer-range",
      connectionConditions: "successful-logical-all-types",
      documentApplication: "not-evaluated",
    },
  });
}
