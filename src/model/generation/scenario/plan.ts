import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import type { ScenarioModel } from "./model";
import { normalDistances, referenceName, referenceRooms } from "./model";
import { gmText, proposal } from "./narrative";
import { analyzeProgression } from "./conditions";
import { publicBriefingFromContents } from "./projection";
import type {
  ScenarioCore,
  ScenarioPlan,
  ScenarioLocation,
  ScenarioCharacter,
  ScenarioRoomGuide,
} from "./types";
import { SCENARIO_SCHEMA_VERSION, SCENARIO_GENERATION_VERSION } from "./types";
import type { ScenarioRun } from "./runtime";
export function finalizeScenarioPlan(
  m: ScenarioModel,
  source: ScenarioCore,
  attempt: number,
  run: ScenarioRun,
): ScenarioPlan {
  const core = structuredClone(source);
  core.objectives.sort((a, b) => compareIds(a.key, b.key));
  core.clues.sort((a, b) => compareIds(a.key, b.key));
  core.events.sort((a, b) => compareIds(a.key, b.key));
  core.hooks.sort((a, b) => compareIds(a.key, b.key));
  core.resolutions.sort((a, b) => compareIds(a.key, b.key));
  const progression = analyzeProgression(m, core, run),
    reachable = [...normalDistances(m, core.startingRoomKey, run).keys()].sort(
      compareIds,
    ),
    primary = core.objectives.filter((o) => o.priority === "primary"),
    gm = primary.some((o) => !progression.withoutGmNodeKeys.includes(o.key)),
    hq = new Set(
      m.upstream.factions.factions.flatMap((f) =>
        f.headquartersRoomKey ? [f.headquartersRoomKey] : [],
      ),
    ),
    byObjectiveRoom = new Map(
      m.upstream.rooms.map((r) => [r.roomKey, [] as string[]]),
    );
  for (const o of core.objectives)
    for (const r of o.targets) {
      run.tick();
      for (const key of referenceRooms(m, r, run)) {
        const list = byObjectiveRoom.get(key)!;
        if (!list.includes(o.key)) list.push(o.key);
      }
    }
  const keyLocations: ScenarioLocation[] = [],
    roomGuides: ScenarioRoomGuide[] = [];
  for (const room of m.upstream.rooms) {
    run.tick(
      core.objectives.length +
        core.clues.length +
        core.events.length +
        m.facts.connectionsByKey.size,
    );
    const objectiveKeys = byObjectiveRoom.get(room.roomKey)!,
      clueKeys = core.clues
        .filter(
          (c) =>
            c.source.kind !== "gm-briefing" &&
            referenceRooms(m, c.source, run).includes(room.roomKey),
        )
        .map((c) => c.key),
      eventKeys = core.events
        .filter((e) =>
          e.references.some((r) =>
            referenceRooms(m, r, run).includes(room.roomKey),
          ),
        )
        .map((e) => e.key),
      connections = [...m.facts.connectionsByKey.values()].filter(
        (e) =>
          e.sourceRoomKey === room.roomKey || e.targetRoomKey === room.roomKey,
      ),
      encounters = m.facts.encountersByRoom.get(room.roomKey)!,
      entities = m.facts.entitiesByRoom.get(room.roomKey)!,
      c = room.facts.roomControl!,
      control: ScenarioRoomGuide["control"] =
        c.status === "controlled"
          ? { status: "controlled", factionKey: c.controllingFactionId! }
          : c.status === "contested"
            ? { status: "contested", factionKeys: [...c.contestingFactionIds] }
            : { status: "unclaimed" },
      ref = { kind: "room" as const, roomKey: room.roomKey };
    const roles: ScenarioLocation["roles"] = [];
    if (objectiveKeys.length) roles.push("objective-target");
    if (room.roomKey === core.startingRoomKey) roles.push("starting-location");
    if (hq.has(room.roomKey)) roles.push("faction-headquarters");
    if (c.status === "contested") roles.push("contested-location");
    if (clueKeys.length) roles.push("clue-location");
    if (encounters.length) roles.push("important-encounter");
    if (connections.some((e) => e.type === "secret"))
      roles.push("secret-location");
    if (roles.length)
      keyLocations.push({
        roomKey: room.roomKey,
        roles,
        relatedObjectiveKeys: objectiveKeys,
        relatedEncounterKeys: encounters.map((e) => e.key),
        importanceScore:
          room.occupiedCellCount +
          room.normalLogicalDegree * 2 +
          room.frontierCount * 3 +
          encounters.length * 4 +
          Number(hq.has(room.roomKey)) * 8,
        description: gmText(
          "location",
          [ref],
          `${referenceName(m, ref)} / ${roles.join(", ")}`,
        ),
      });
    roomGuides.push({
      roomKey: room.roomKey,
      roomThemeId: room.roomThemeId,
      occupiedCellCount: room.occupiedCellCount,
      control,
      overview: gmText(
        "room-overview",
        [ref],
        `${referenceName(m, ref)} / 実占有 ${room.occupiedCellCount}セル / ${canonicalSerialize(control)} / Encounter ${encounters.length} / Entity Group ${entities.length}`,
      ),
      encounterKeys: encounters.map((e) => e.key),
      entityKeys: entities.map((e) => e.key),
      objectiveKeys,
      clueKeys,
      eventKeys,
      normalConnectionKeys: connections
        .filter((e) => e.type !== "secret")
        .map((e) => e.edgeKey),
      secretConnectionKeys: connections
        .filter((e) => e.type === "secret")
        .map((e) => e.edgeKey),
      gmSuggestions:
        room.roomKey === core.startingRoomKey
          ? [
              proposal(
                `start-${room.roomKey}`,
                "シナリオ上の推奨開始部屋。外部入口や新しい通路があるという意味ではない。",
                [ref],
              ),
            ]
          : [],
    });
  }
  const keyCharacters: ScenarioCharacter[] = [];
  for (const e of m.contents.entities) {
    run.tick(core.objectives.length);
    if (!["npc", "monster"].includes(e.kind)) continue;
    const objectiveKeys = core.objectives
      .filter((o) =>
        o.targets.some((r) => r.kind === "entity" && r.entityKey === e.key),
      )
      .map((o) => o.key);
    if (e.kind !== "npc" && !objectiveKeys.length) continue;
    const ref = { kind: "entity" as const, entityKey: e.key },
      roles: ScenarioCharacter["roles"] = [];
    if (e.kind === "npc") roles.push("contact");
    if (objectiveKeys.length) roles.push("objective-target");
    if (e.origin.kind === "encounter-entry")
      roles.push("encounter-participant");
    keyCharacters.push({
      entityKey: e.key,
      roles,
      factionKey: e.factionKey,
      roomKey: e.roomKey,
      quantity: e.quantity,
      relatedObjectiveKeys: objectiveKeys,
      description: gmText(
        "character",
        [ref],
        `${referenceName(m, ref)} / ${e.roomKey} / ${e.factionKey ?? "未所属"}。Group参照を維持し、個人の名前・忠誠・捕虜状態を追加しない。`,
      ),
    });
  }
  const factionContexts = m.upstream.factions.factions.map((f) => {
    run.tick(
      m.upstream.factions.roomControls.length +
        keyCharacters.length +
        core.objectives.length,
    );
    return {
      factionKey: f.key,
      headquartersRoomKey: f.headquartersRoomKey,
      controlledRoomKeys: m.upstream.factions.roomControls
        .filter(
          (c) => c.status === "controlled" && c.controllerFactionKey === f.key,
        )
        .map((c) => c.roomKey),
      contestedRoomKeys: m.upstream.factions.roomControls
        .filter(
          (c) =>
            c.status === "contested" && c.contenderFactionKeys.includes(f.key),
        )
        .map((c) => c.roomKey),
      relatedCharacterKeys: keyCharacters
        .filter((c) => c.factionKey === f.key)
        .map((c) => c.entityKey),
      relatedObjectiveKeys: core.objectives
        .filter((o) =>
          o.targets.some((r) => r.kind === "faction" && r.factionKey === f.key),
        )
        .map((o) => o.key),
      existingObjectives: m.context.catalogs.factions.get(
        f.factionDefinitionId,
      )!.objectives,
      proposedMotivations: [],
    };
  });
  const proposals = [
      ...core.objectives.flatMap((o) => o.assumptions),
      ...core.hooks.flatMap((h) => h.assumptions),
      ...core.events.map((e) => e.suggestedOutcome),
      ...core.resolutions.flatMap((r) => r.suggestedConsequences),
      ...roomGuides.flatMap((g) => g.gmSuggestions),
    ],
    relatedEntities = new Set(
      core.objectives.flatMap((o) =>
        o.targets.flatMap((r) => (r.kind === "entity" ? [r.entityKey] : [])),
      ),
    ),
    elementRooms = roomGuides.filter(
      (g) => g.objectiveKeys.length || g.clueKeys.length || g.eventKeys.length,
    ).length,
    clueEdges = progression.dependencies.filter(
      (d) =>
        d.kind !== "informational" && d.prerequisiteNodeKey.startsWith("clue-"),
    );
  run.tick(
    proposals.length +
      progression.nodes.length +
      progression.dependencies.length,
  );
  const theme = m.context.recipe.inputSnapshot.dungeonThemeSnapshot,
    titleRefs = core.objectives[0].targets;
  return deepFreeze({
    schemaVersion: SCENARIO_SCHEMA_VERSION,
    scenarioGenerationVersion: SCENARIO_GENERATION_VERSION,
    inputFingerprint: { ...m.context.recipe.inputFingerprint },
    compositionIdentity: m.contents.compositionIdentity,
    graphIdentity: m.contents.graphIdentity,
    placementIdentity: m.contents.placementIdentity,
    corridorIdentity: m.contents.corridorIdentity,
    factionIdentity: m.contents.factionIdentity,
    encounterEntityIdentity: m.encounterEntityIdentity,
    execution: {
      ...m.contents.execution,
      scenarioGenerationVersion: SCENARIO_GENERATION_VERSION,
      scenarioAttemptIndex: attempt,
    },
    selectedTemplateId: core.selectedTemplateId,
    startingLocation: {
      roomKey: core.startingRoomKey,
      kind: "recommended-room",
      externalEntrance: false,
    },
    title: gmText(
      "scenario-title",
      titleRefs,
      `${theme?.name || "ダンジョン"}：${core.objectives[0].title.text}`,
    ),
    overview: gmText(
      "scenario-overview",
      titleRefs,
      `既存の${m.upstream.rooms.length}部屋、${m.upstream.factions.factions.length}勢力、${m.contents.encounters.length}Encounterを用いる。主要目的：${core.objectives[0].title.text}。歴史・事件・依頼人・報酬は追加事実として確定しない。`,
    ),
    hooks: core.hooks,
    objectives: core.objectives,
    keyLocations,
    keyCharacters,
    factionContexts,
    clues: core.clues,
    events: core.events,
    progression,
    resolutions: core.resolutions,
    roomGuides,
    playerBriefing: publicBriefingFromContents(m.contents),
    statistics: {
      objectiveCount: core.objectives.length,
      primaryObjectiveCount: primary.length,
      secondaryObjectiveCount: core.objectives.length - primary.length,
      keyLocationCount: keyLocations.length,
      keyCharacterCount: keyCharacters.length,
      clueCount: core.clues.length,
      eventCount: core.events.length,
      resolutionCount: core.resolutions.length,
      dependencyNodeCount: progression.nodes.length,
      dependencyEdgeCount: progression.dependencies.length,
      gmProposalCount:
        proposals.length +
        core.clues.filter((c) => c.reliability === "gm-proposal").length,
      roomsWithScenarioElements: elementRooms,
      maxDependencyDepth: progression.maxRequiredDepth,
      structurallyReachableObjectives: core.objectives.filter((o) =>
        progression.potentiallyAvailableNodeKeys.includes(o.key),
      ).length,
      gmAdjudicationObjectiveCount: core.objectives.filter(
        (o) => !progression.withoutGmNodeKeys.includes(o.key),
      ).length,
      alternativeClueCount: clueEdges.filter((e) => e.kind === "optional")
        .length,
      requiredClueCount: clueEdges.filter((e) => e.kind === "required").length,
      relatedEntityCount: relatedEntities.size,
    },
    constraintEvaluation: {
      feasibility: gm ? "requires-gm-adjudication" : "structurally-feasible",
      normalReachableRoomKeys: reachable,
      conditionScope: "static-possibility-not-session-success",
      resolutionPolicy:
        "gm-selects-success-first-partial-otherwise-failure-or-abandoned",
      externalEntrance: "not-defined",
      documentApplication: "not-evaluated",
    },
  });
}
