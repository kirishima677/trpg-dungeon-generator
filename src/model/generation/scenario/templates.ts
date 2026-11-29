import { deepFreeze, compareIds } from "../canonical";
import type { ScenarioModel } from "./model";
import { referenceKey, sortedReferences } from "./model";
import type { ScenarioObjectiveKind, ScenarioReference } from "./types";
import type { ScenarioRun } from "./runtime";
export interface ScenarioTemplate {
  id: string;
  version: "1";
  weight: number;
  kind: ScenarioObjectiveKind | null;
  minRooms: number;
  restriction?: string;
}
export const SCENARIO_TEMPLATES: readonly ScenarioTemplate[] = deepFreeze([
  {
    id: "exploration",
    version: "1",
    weight: 1,
    kind: "explore-location",
    minRooms: 1,
  },
  {
    id: "retrieval",
    version: "1",
    weight: 3,
    kind: "retrieve-content",
    minRooms: 1,
  },
  {
    id: "investigation",
    version: "1",
    weight: 2,
    kind: "investigate-target",
    minRooms: 1,
  },
  {
    id: "contact",
    version: "1",
    weight: 3,
    kind: "contact-character",
    minRooms: 1,
  },
  {
    id: "threat-resolution",
    version: "1",
    weight: 2,
    kind: "resolve-encounter",
    minRooms: 1,
  },
  {
    id: "faction-intervention",
    version: "1",
    weight: 2,
    kind: "intervene-faction-conflict",
    minRooms: 1,
  },
  {
    id: "location-discovery",
    version: "1",
    weight: 1,
    kind: "discover-location",
    minRooms: 2,
  },
  {
    id: "secret-discovery",
    version: "1",
    weight: 1,
    kind: "discover-secret",
    minRooms: 1,
  },
  {
    id: "combined",
    version: "1",
    weight: 1,
    kind: "explore-location",
    minRooms: 2,
  },
  {
    id: "rescue-proposal",
    version: "1",
    weight: 0,
    kind: null,
    minRooms: 1,
    restriction:
      "捕虜・拘束状態が未定義。通常候補外。GMが前提を設定する将来の提案型。",
  },
  {
    id: "escort-planning",
    version: "1",
    weight: 0,
    kind: null,
    minRooms: 1,
    restriction: "護衛対象・移動条件が未定義。通常候補外。",
  },
]);
export interface ObjectiveTargetCandidate {
  templateId: string;
  kind: ScenarioObjectiveKind;
  targets: ScenarioReference[];
  roomKey: string;
  score: number;
  requiresGmAssumption: boolean;
}
export const candidateKey = (
  c: Pick<ObjectiveTargetCandidate, "kind" | "targets">,
) => JSON.stringify([c.kind, c.targets.map(referenceKey)]);
export function resolveObjectiveCandidates(
  m: ScenarioModel,
  t: ScenarioTemplate,
  run: ScenarioRun,
): ObjectiveTargetCandidate[] {
  run.tick();
  run.metrics.templateEvaluations++;
  if (!t.kind || m.facts.roomsByKey.size < t.minRooms) return [];
  const candidates: ObjectiveTargetCandidate[] = [],
    add = (targets: ScenarioReference[], roomKey: string, gm = false) => {
      run.tick(1 + m.facts.factionsByKey.size);
      run.metrics.objectiveTargetEvaluations++;
      const room = m.facts.roomsByKey.get(roomKey)!;
      candidates.push({
        templateId: t.id,
        kind: t.kind!,
        targets: sortedReferences(targets),
        roomKey,
        requiresGmAssumption: gm,
        score:
          room.occupiedCellCount +
          room.normalLogicalDegree * 2 +
          room.frontierCount * 3 +
          (m.facts.encountersByRoom.get(roomKey)?.length ?? 0) * 4 +
          Number(
            m.upstream.factions.factions.some(
              (f) => f.headquartersRoomKey === roomKey,
            ),
          ) *
            8,
      });
    };
  if (t.kind === "explore-location" || t.kind === "discover-location")
    for (const room of m.facts.roomsByKey.values())
      add([{ kind: "room", roomKey: room.roomKey }], room.roomKey);
  if (t.kind === "retrieve-content" || t.kind === "contact-character")
    for (const e of m.facts.entitiesByKey.values()) {
      run.tick();
      if (
        t.kind === "retrieve-content" ? e.kind === "treasure" : e.kind === "npc"
      )
        add(
          [
            { kind: "entity", entityKey: e.key },
            { kind: "room", roomKey: e.roomKey },
          ],
          e.roomKey,
          t.kind === "retrieve-content",
        );
    }
  if (t.kind === "investigate-target") {
    for (const e of m.facts.encountersByKey.values())
      add(
        [
          { kind: "encounter", encounterKey: e.key },
          { kind: "room", roomKey: e.roomKey },
        ],
        e.roomKey,
        true,
      );
    for (const f of m.facts.factionsByKey.values())
      for (const room of m.upstream.factions.roomControls) {
        run.tick();
        if (room.status === "controlled" && room.controllerFactionKey === f.key)
          add(
            [
              { kind: "faction", factionKey: f.key },
              { kind: "room", roomKey: room.roomKey },
            ],
            room.roomKey,
            true,
          );
      }
  }
  if (t.kind === "resolve-encounter")
    for (const e of m.facts.encountersByKey.values())
      add(
        [
          { kind: "encounter", encounterKey: e.key },
          { kind: "room", roomKey: e.roomKey },
        ],
        e.roomKey,
        true,
      );
  if (t.kind === "intervene-faction-conflict") {
    for (const room of m.upstream.factions.roomControls) {
      run.tick();
      if (room.status === "contested")
        add(
          [
            { kind: "room", roomKey: room.roomKey },
            ...room.contenderFactionKeys.map((f) => ({
              kind: "faction" as const,
              factionKey: f,
            })),
          ],
          room.roomKey,
          true,
        );
    }
    for (const relation of m.upstream.factions.relations) {
      run.tick();
      if (relation.relation !== "hostile" && relation.relation !== "rival")
        continue;
      for (const room of m.upstream.factions.roomControls) {
        run.tick();
        if (
          room.status === "controlled" &&
          (room.controllerFactionKey === relation.sourceFactionKey ||
            room.controllerFactionKey === relation.targetFactionKey)
        )
          add(
            [
              { kind: "room", roomKey: room.roomKey },
              { kind: "faction", factionKey: relation.sourceFactionKey },
              { kind: "faction", factionKey: relation.targetFactionKey },
            ],
            room.roomKey,
            true,
          );
      }
    }
  }
  if (t.kind === "discover-secret")
    for (const e of m.facts.connectionsByKey.values()) {
      run.tick();
      if (e.type === "secret")
        add(
          [
            { kind: "connection", edgeKey: e.edgeKey },
            { kind: "room", roomKey: e.sourceRoomKey },
            { kind: "room", roomKey: e.targetRoomKey },
          ],
          e.sourceRoomKey,
          true,
        );
    }
  const unique = new Map(candidates.map((c) => [candidateKey(c), c]));
  return [...unique.values()].sort((a, b) =>
    compareIds(candidateKey(a), candidateKey(b)),
  );
}
