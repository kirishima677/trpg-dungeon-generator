import type { GenerationContext } from "../../../model/generation/context";
import type { IntegratedDungeonPlan } from "../../../model/generation/integrated";
import {
  createDungeonDocument,
  createPlacedRoom,
  createConnection,
} from "../../../model/dungeonFactory";
import { createThemeAssignment } from "../../../model/dungeonTheme";
import { createRoomThemeAssignment } from "../../../model/roomTheme";
import { emptyRoomInformation } from "../../../model/roomInformation";
import {
  createFactionInstance,
  emptyRoomFaction,
  normalizeFactionState,
} from "../../../model/factionState";
import { createEntityInstance, normalizeEntity } from "../../../model/entity";
import { normalizeEncounters } from "../../../model/encounter/state";
import {
  canonicalSerialize,
  compareIds,
} from "../../../model/generation/canonical";
import {
  buildGmScenarioProjection,
  buildPlayerBriefingProjection,
  renderGmScenarioMarkdown,
  renderPlayerBriefingMarkdown,
} from "../../../model/generation/scenario";
import type { GeneratedIdMapping, GeneratedScenarioDocuments } from "./types";
import { relationKey } from "./idMapping";
export function generatedScenarioDocuments(
  c: GenerationContext,
  p: IntegratedDungeonPlan,
): GeneratedScenarioDocuments {
  return {
    gmMarkdown: renderGmScenarioMarkdown(
      buildGmScenarioProjection(
        c,
        p.plans.scenario,
        p.plans["encounter-entity"],
        p.plans.faction,
      ),
    ),
    playerMarkdown: renderPlayerBriefingMarkdown(
      buildPlayerBriefingProjection(
        p.plans.scenario,
        p.plans["encounter-entity"],
      ),
    ),
  };
}
/** Two passes: the full typed mapping already exists before any cross-reference or Snapshot is assembled. */
export function assembleDocumentDraft(
  context: GenerationContext,
  plan: IntegratedDungeonPlan,
  m: GeneratedIdMapping,
  name: string,
  time: string,
  tick: (units?: number) => void = () => {},
) {
  const p = plan.plans,
    document = createDungeonDocument({ id: m.document, name, createdAt: time });
  const copied = (value: unknown) =>
    tick(1 + Math.ceil(canonicalSerialize(value).length / 1024));
  const theme = context.recipe.inputSnapshot.dungeonThemeSnapshot;
  if (theme) {
    copied(theme);
    document.theme = createThemeAssignment(theme);
  }
  for (const [index, r] of [...p.placement.rooms]
    .sort((a, b) => compareIds(a.roomKey, b.roomKey))
    .entries()) {
    const piece = context.catalogs.pieces.get(r.pieceId)!;
    copied(piece);
    const information = emptyRoomInformation(
        String(index + 1).padStart(2, "0"),
      ),
      roomTheme = r.roomThemeId
        ? context.catalogs.roomThemes.get(r.roomThemeId)
        : undefined;
    if (roomTheme) {
      information.name = roomTheme.name;
      information.gmNotes = [
        roomTheme.purpose,
        roomTheme.description,
        roomTheme.gmNotes,
      ]
        .filter(Boolean)
        .join("\n\n");
    }
    const room = createPlacedRoom(
      piece,
      { x: r.x, y: r.y },
      document.rooms,
      r.rotation,
      m.rooms[r.roomKey],
      information,
    );
    if (roomTheme) {
      copied(roomTheme);
      room.roomTheme = createRoomThemeAssignment(roomTheme);
    }
    document.rooms.push(room);
  }
  for (const r of p.routing.connections) {
    tick(1);
    const connection = createConnection(
      document.rooms,
      document.connections,
      { roomId: m.rooms[r.sourceRoomKey], connectorId: r.sourceConnectorId },
      { roomId: m.rooms[r.targetRoomKey], connectorId: r.targetConnectorId },
      r.type,
      m.connections[r.edgeKey],
    );
    connection.fixedRoute =
      r.geometry.kind === "direct"
        ? { version: "1", kind: "direct" }
        : {
            version: "1",
            kind: "cells",
            cells: r.geometry.cells.map((c) => ({ ...c })),
          };
    document.connections.push(connection);
  }
  document.factions = p.faction.factions.map((f, index) => {
    const definition = context.catalogs.factions.get(f.factionDefinitionId)!;
    copied(definition);
    return createFactionInstance(definition, index, m.factions[f.key]);
  });
  document.factionRelations = p.faction.relations.map((r) => ({
    id: m.relations[relationKey(r.sourceFactionKey, r.targetFactionKey)],
    factionAId: m.factions[r.sourceFactionKey],
    factionBId: m.factions[r.targetFactionKey],
    kind: r.relation,
    gmNotes: "",
  }));
  document.roomFactionAssignments = p.faction.roomControls.map((c) => ({
    ...emptyRoomFaction(m.rooms[c.roomKey]),
    status: c.status,
    ...(c.status === "controlled"
      ? { controllingFactionId: m.factions[c.controllerFactionKey] }
      : {}),
    contestingFactionIds:
      c.status === "contested"
        ? c.contenderFactionKeys.map((f) => m.factions[f])
        : [],
  }));
  const roomIds = new Set(document.rooms.map((r) => r.id));
  document.entities = p["encounter-entity"].entities.map((e) => {
    const definition = context.catalogs.contents.get(e.contentDefinitionId)!;
    copied(definition);
    const base = createEntityInstance(
        m.rooms[e.roomKey],
        definition,
        document.rooms,
        e.quantity,
        m.entities[e.key],
      ),
      o = e.origin;
    const origin =
      o.kind === "room-theme-required"
        ? {
            type: "room-theme-required" as const,
            sourceRoomThemeId: o.roomThemeId,
            requiredEntryId: o.requiredEntryId,
          }
        : o.kind === "encounter-entry"
          ? {
              type: "encounter" as const,
              encounterInstanceId: m.encounters[o.encounterKey],
              entryId: o.encounterEntryId,
            }
          : {
              type: "optional-generated" as const,
              generationRuleKey: o.generationRuleKey,
              slotIndex: o.slotIndex,
            };
    return normalizeEntity(
      {
        ...base,
        customName: e.customName,
        gmNotes: e.gmNotes,
        publicDescription: e.publicDescription,
        visibility: e.visibility,
        origin,
        ...(e.factionKey ? { factionId: m.factions[e.factionKey] } : {}),
      },
      roomIds,
    );
  });
  Object.assign(
    document,
    normalizeFactionState(document, document.rooms, document.entities),
  );
  document.encounters = normalizeEncounters(
    p["encounter-entity"].encounters.map((e) => {
      const snapshot = context.catalogs.encounters.get(e.encounterTemplateId)!;
      copied(snapshot);
      return {
        id: m.encounters[e.key],
        roomId: m.rooms[e.roomKey],
        sourceEncounterId: snapshot.id,
        encounterSnapshot: snapshot,
        factionBindings: e.roleBindings.map((b) => ({
          roleId: b.roleId,
          factionId: m.factions[b.factionKey],
        })),
        customName: "",
        situation: "",
        objectives: "",
        gmNotes: "",
        visibility: e.visibility,
        publicDescription: e.publicDescription,
        acceptedWarnings: [],
      };
    }),
    document.rooms,
    document.factions,
    document.entities,
  );
  const scenarioDocuments = generatedScenarioDocuments(context, plan);
  copied(scenarioDocuments);
  document.markdown = scenarioDocuments.gmMarkdown;
  return { document, scenarioDocuments };
}
