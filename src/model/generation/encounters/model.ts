import type { GenerationContext } from "../context";
import { canonicalSerialize, compareIds, deepFreeze } from "../canonical";
import { sha256 } from "../../random";
import { FactionRun, FactionStop } from "../factions/runtime";
import { prepareFactionModel } from "../factions/model";
import type { FactionModel } from "../factions/model";
import {
  normalizeFactionOrder,
  validateFactionsUsingModel,
} from "../factions/validation";
import type { FactionTerritoryPlan } from "../factions";
import { resolveEncounterFacts } from "../../encounter/resolver";
import type {
  EncounterResolutionFacts,
  EncounterFactionReference,
} from "../../encounter/resolver";
import type { EncounterTemplate } from "../../encounter/template";
import type { ContentDefinition, ContentKind } from "../../content";
import { normalizeEntityContentSnapshot } from "../../entity";
import type { RequiredContentEntry } from "../../roomTheme";
import { EncounterRun, EncounterStop, encounterIssue } from "./runtime";
import type { PlannedEncounterRoleBinding } from "./types";
export interface GenerationRoomContext {
  roomKey: string;
  roomThemeId: string | null;
  pieceId: string;
  occupiedCellCount: number;
  logicalDegree: number;
  normalLogicalDegree: number;
  physicalAdjacencyCount: number;
  frontierCount: number;
  facts: EncounterResolutionFacts<EncounterFactionReference>;
  required: RequiredContentEntry[];
  optional: Record<
    ContentKind,
    { definition: ContentDefinition; weight: number }[]
  >;
}
export interface EncounterModel {
  context: GenerationContext;
  upstream: FactionModel;
  factions: FactionTerritoryPlan;
  factionIdentity: string;
  streamIdentity: string;
  rooms: GenerationRoomContext[];
  byRoom: Map<string, GenerationRoomContext>;
  entityCompatible: ReadonlySet<string>;
}
export const contentWeight = (model: EncounterModel, c: ContentDefinition) =>
  model.context.settings.contents.contentWeights.find(
    (w) => w.definitionId === c.id,
  )?.weight ??
  model.context.settings.contents.optionalContentsByKind[c.kind].defaultWeight;
export const encounterWeight = (model: EncounterModel, t: EncounterTemplate) =>
  model.context.settings.encounters.encounterWeights.find(
    (w) => w.definitionId === t.id,
  )?.weight ?? model.context.settings.encounters.defaultEncounterWeight;
export async function prepareEncounterModel(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
  run: EncounterRun,
): Promise<EncounterModel> {
  const fr = new FactionRun(context, {
    budget: run.upstreamBudget,
    signal: run.options.signal,
  });
  let upstream: FactionModel, fp: FactionTerritoryPlan;
  try {
    upstream = await prepareFactionModel(
      context,
      composition,
      graph,
      placement,
      corridors,
      fr,
    );
    const issue = validateFactionsUsingModel(upstream, factions, fr);
    if (issue)
      throw new EncounterStop(
        "invalid-input",
        encounterIssue("ENCOUNTER_INVALID_FACTIONS", issue.message, {
          upstreamCode: issue.code,
        }),
      );
    fp = deepFreeze(normalizeFactionOrder(factions));
  } catch (e) {
    if (e instanceof FactionStop)
      throw new EncounterStop(
        e.status === "cancelled" || e.status === "budget-exceeded"
          ? e.status
          : "invalid-input",
        encounterIssue(`ENCOUNTER_${e.issue.code}`, e.message),
      );
    throw e;
  } finally {
    run.metrics.upstreamValidationUnits += fr.metrics.workUnits;
  }
  const text = canonicalSerialize(fp);
  run.tick(1 + Math.ceil(text.length / 1024));
  const factionIdentity = Array.from(
    await sha256(new TextEncoder().encode(text)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  run.tick();
  const snapshot = context.recipe.inputSnapshot,
    controls = new Map(fp.roomControls.map((c) => [c.roomKey, c])),
    factionRefs = fp.factions.map((f) => ({
      id: f.key,
      factionSnapshot: context.catalogs.factions.get(f.factionDefinitionId)!,
    })),
    relations = fp.relations.map((r) => ({
      factionAId: r.sourceFactionKey,
      factionBId: r.targetFactionKey,
      kind: r.relation,
    }));
  const compatible = new Set<string>();
  for (const c of snapshot.contents) {
    run.tick();
    try {
      normalizeEntityContentSnapshot(c);
      compatible.add(c.id);
    } catch {
      run.report(
        encounterIssue(
          "ENTITY_SNAPSHOT_UNAVAILABLE",
          "Entity Snapshot上限に適合しないContentを自動候補から除外しました。",
          { contentDefinitionId: c.id },
        ),
      );
    }
  }
  const rooms = upstream.upstream.placement.rooms.map((p) => {
    run.tick();
    const theme = p.roomThemeId
        ? context.catalogs.roomThemes.get(p.roomThemeId)
        : undefined,
      control = controls.get(p.roomKey)!,
      vertex = upstream.upstream.upstream.graph.vertices.find(
        (v) => v.roomKey === p.roomKey,
      )!,
      materials = context.preflight.candidates.rooms.find((c) =>
        c.kind === "themed"
          ? c.theme.id === p.roomThemeId
          : p.roomThemeId === null,
      )!;
    const room: GenerationRoomContext = {
      roomKey: p.roomKey,
      roomThemeId: p.roomThemeId,
      pieceId: p.pieceId,
      occupiedCellCount: p.cells.length,
      logicalDegree: vertex.degree,
      normalLogicalDegree: vertex.normalDegree,
      physicalAdjacencyCount: fp.territoryGraph.edges.filter(
        (e) => e.sourceRoomKey === p.roomKey || e.targetRoomKey === p.roomKey,
      ).length,
      frontierCount: fp.frontiers.filter(
        (e) => e.sourceRoomKey === p.roomKey || e.targetRoomKey === p.roomKey,
      ).length,
      required: structuredClone(theme?.requiredContents ?? []),
      optional: materials.contents,
      facts: {
        room: {
          id: p.roomKey,
          piece: { cells: p.cells },
          ...(theme ? { roomTheme: { themeSnapshot: theme } } : {}),
        },
        ...(snapshot.dungeonThemeSnapshot
          ? { dungeonTheme: snapshot.dungeonThemeSnapshot }
          : {}),
        factions: factionRefs,
        roomControl: {
          status: control.status,
          ...(control.status === "controlled"
            ? { controllingFactionId: control.controllerFactionKey }
            : {}),
          contestingFactionIds:
            control.status === "contested" ? control.contenderFactionKeys : [],
        },
        factionRelations: relations,
        connectedRoomCount: vertex.degree,
        contents: snapshot.contents,
      },
    };
    run.tick(
      fp.territoryGraph.edges.length +
        fp.frontiers.length +
        room.required.length,
    );
    return room;
  });
  const scope = canonicalSerialize({
    execution: fp.execution,
    roomKeys: rooms.map((r) => r.roomKey),
  });
  run.tick(1 + Math.ceil(scope.length / 1024));
  const streamIdentity = Array.from(
    await sha256(new TextEncoder().encode(scope)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  return {
    context,
    upstream,
    factions: fp,
    factionIdentity,
    streamIdentity,
    rooms,
    byRoom: new Map(rooms.map((r) => [r.roomKey, r])),
    entityCompatible: compatible,
  };
}
export function resolveGenerationEncounter(
  _model: EncounterModel,
  room: GenerationRoomContext,
  template: EncounterTemplate,
  bindings: readonly PlannedEncounterRoleBinding[],
  run: EncounterRun,
) {
  run.tick();
  run.metrics.applicabilityEvaluations++;
  const result = resolveEncounterFacts(
    template,
    room.facts,
    bindings.map((b) => ({ roleId: b.roleId, factionId: b.factionKey })),
    [],
    run.tick,
  );
  for (const r of result.factionRoles)
    run.metrics.roleCandidateEvaluations += r.choices.length;
  for (const e of result.entries)
    run.metrics.contentCandidateEvaluations += e.choices.length;
  return result;
}
export function weightedEntryCandidates(
  model: EncounterModel,
  entry: EncounterTemplate["entries"][number],
  candidates: readonly ContentDefinition[],
  run: EncounterRun,
) {
  const result: { value: ContentDefinition; weight: number }[] = [];
  for (const c of candidates) {
    run.tick();
    run.metrics.contentCandidateEvaluations++;
    const weight = entry.source.mode === "fixed" ? 1 : contentWeight(model, c);
    if (model.entityCompatible.has(c.id) && weight > 0)
      result.push({ value: c, weight });
  }
  if (result.reduce((sum, c) => sum + c.weight, 0) > 2 ** 32)
    throw new EncounterStop(
      "invalid-input",
      encounterIssue(
        "ENCOUNTER_CONTENT_WEIGHT_INVALID",
        "Entry候補の合計重みは2^32までです。",
        { entryId: entry.id },
      ),
    );
  return result.sort((a, b) => compareIds(a.value.id, b.value.id));
}
