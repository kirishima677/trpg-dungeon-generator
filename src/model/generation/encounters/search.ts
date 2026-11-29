import {
  chance,
  randomInt,
  resolveQuantity,
  shuffle,
  weightedPick,
  weightedSampleWithoutReplacement,
} from "../../random";
import { compareIds } from "../canonical";
import { ENTITY_LIMITS, normalizeEntityEdits } from "../../entity";
import type { EntityEdits } from "../../entity";
import { ENCOUNTER_LIMITS } from "../../encounter/template";
import type { EncounterTemplate } from "../../encounter/template";
import { canMatchDistinctRequirements } from "../graph/connectorMatching";
import type { EncounterModel, GenerationRoomContext } from "./model";
import {
  encounterWeight,
  resolveGenerationEncounter,
  weightedEntryCandidates,
} from "./model";
import { EncounterRun, EncounterStop, encounterIssue } from "./runtime";
import type {
  PlannedEntity,
  PlannedEntityOrigin,
  PlannedEncounter,
  PlannedEncounterRoleBinding,
  EncounterRoomDecision,
  OptionalContentDecision,
  SkippedEncounterEntry,
} from "./types";
import { ENCOUNTER_ENTITY_GENERATION_VERSION } from "./types";
import { CONTENT_KINDS } from "../../content";
import type { ContentDefinition } from "../../content";
export const encounterStreamPath = (
  identity: string,
  attempt: number,
  ...parts: string[]
) => [
  "encounter-entity",
  ENCOUNTER_ENTITY_GENERATION_VERSION,
  identity,
  `encounter-attempt-${attempt}`,
  ...parts,
];
export class EncounterSearchState {
  readonly model: EncounterModel;
  readonly run: EncounterRun;
  readonly encounters: PlannedEncounter[] = [];
  readonly entities: PlannedEntity[] = [];
  readonly encounterDecisions: EncounterRoomDecision[] = [];
  readonly optionalDecisions: OptionalContentDecision[] = [];
  readonly skippedEntries: SkippedEncounterEntry[] = [];
  private readonly counts = new Map<string, number>();
  private readonly resolutionCache = new Map<
    string,
    ReturnType<typeof resolveGenerationEncounter>
  >();
  resolution(encounter: PlannedEncounter) {
    let r = this.resolutionCache.get(encounter.key);
    if (!r) {
      r = resolveGenerationEncounter(
        this.model,
        this.model.byRoom.get(encounter.roomKey)!,
        this.model.context.catalogs.encounters.get(
          encounter.encounterTemplateId,
        )!,
        encounter.roleBindings,
        this.run,
      );
      this.resolutionCache.set(encounter.key, r);
    }
    return r;
  }

  constructor(model: EncounterModel, run: EncounterRun) {
    this.model = model;
    this.run = run;
  }
  remaining(roomKey: string) {
    return Math.min(
      this.model.context.settings.limits.maxTotalEntities,
      ENTITY_LIMITS.total,
    ) -
      this.entities.length >
      0
      ? Math.min(
          Math.min(
            this.model.context.settings.limits.maxTotalEntities,
            ENTITY_LIMITS.total,
          ) - this.entities.length,
          ENTITY_LIMITS.perRoom - (this.counts.get(roomKey) ?? 0),
        )
      : 0;
  }
  append(
    roomKey: string,
    content: ContentDefinition,
    quantity: number,
    edits: Omit<EntityEdits, "quantity">,
    origin: PlannedEntityOrigin,
    factionKey: string | null = null,
  ): PlannedEntity {
    this.run.tick();
    this.run.metrics.entityGenerationAttempts++;
    if (!this.remaining(roomKey))
      throw new EncounterStop(
        "budget-exceeded",
        encounterIssue(
          "ENTITY_CAPACITY_INTERNAL",
          "確保済みEntity容量を超えました。",
        ),
      );
    const entity: PlannedEntity = {
      key: `entity-${String(this.entities.length + 1).padStart(4, "0")}`,
      roomKey,
      contentDefinitionId: content.id,
      kind: content.kind,
      factionKey,
      ...normalizeEntityEdits({ ...edits, quantity }),
      origin: structuredClone(origin),
    };
    this.entities.push(entity);
    this.counts.set(roomKey, (this.counts.get(roomKey) ?? 0) + 1);
    return entity;
  }
}
export function generateRequiredEntities(state: EncounterSearchState) {
  const { model, run } = state;
  let total = 0;
  for (const room of model.rooms) {
    run.tick();
    total += room.required.length;
    if (room.required.length > ENTITY_LIMITS.perRoom)
      throw new EncounterStop(
        "proven-impossible",
        encounterIssue(
          "ENTITY_REQUIRED_CAPACITY_EXCEEDED",
          "必須Contentが一部屋のGroup上限を超えます。",
        ),
      );
  }
  if (
    total >
    Math.min(
      model.context.settings.limits.maxTotalEntities,
      ENTITY_LIMITS.total,
    )
  )
    throw new EncounterStop(
      "proven-impossible",
      encounterIssue(
        "ENTITY_REQUIRED_CAPACITY_EXCEEDED",
        "必須Contentだけで全体Group上限を超えます。",
      ),
    );
  for (const room of model.rooms)
    for (const entry of room.required) {
      run.tick();
      run.metrics.requiredEntryEvaluations++;
      const c = model.context.catalogs.contents.get(entry.contentId),
        resolved = model.context.preflight.candidates.rooms
          .find((r) => r.kind === "themed" && r.theme.id === room.roomThemeId)
          ?.requiredContents.find((r) => r.entry.id === entry.id);
      if (
        !c ||
        c.kind !== entry.expectedKind ||
        !resolved ||
        resolved.status !== "resolved" ||
        resolved.conflict ||
        !model.entityCompatible.has(c.id)
      )
        throw new EncounterStop(
          "proven-impossible",
          encounterIssue(
            "ENTITY_REQUIRED_CONTENT_UNAVAILABLE",
            "必須Contentの参照・種別・Selection・Snapshot条件を満たせません。",
            { roomKey: room.roomKey, entryId: entry.id },
          ),
        );
      state.append(room.roomKey, c, entry.quantity, entry, {
        kind: "room-theme-required",
        roomThemeId: room.roomThemeId!,
        requiredEntryId: entry.id,
      });
    }
}
export async function findEncounterBindings(
  model: EncounterModel,
  room: GenerationRoomContext,
  template: EncounterTemplate,
  attempt: number,
  slot: number,
  run: EncounterRun,
): Promise<PlannedEncounterRoleBinding[] | undefined> {
  const base = resolveGenerationEncounter(model, room, template, [], run);
  if (base.conditionWarnings.length) return;
  const roles = [...base.factionRoles].sort(
    (a, b) =>
      Number(b.role.required) - Number(a.role.required) ||
      a.candidates.length - b.candidates.length ||
      compareIds(a.role.id, b.role.id),
  );
  const required = roles.filter((r) => r.role.required);
  if (
    !canMatchDistinctRequirements(
      required,
      room.facts.factions.map((f) => ({ id: f.id })),
      (r, f) => r.candidates.some((c) => c.id === f.id),
      run.tick,
    )
  )
    return;
  const order = new Map<string, typeof room.facts.factions>();
  for (const r of roles) {
    const rng = run.random(
      await model.context.randomStreams.create(
        encounterStreamPath(
          model.streamIdentity,
          attempt,
          "encounters",
          room.roomKey,
          String(slot),
          template.id,
          "roles",
          r.role.id,
        ),
      ),
    );
    order.set(r.role.id, shuffle(rng, r.candidates));
  }
  const chosen: PlannedEncounterRoleBinding[] = [],
    used = new Set<string>();
  const visit = (index: number): PlannedEncounterRoleBinding[] | undefined => {
    run.tick();
    if (index === roles.length) {
      const resolved = resolveGenerationEncounter(
        model,
        room,
        template,
        chosen,
        run,
      );
      if (resolved.errors.length || resolved.conditionWarnings.length) return;
      for (const e of resolved.entries) {
        run.tick();
        if (
          e.entry.required &&
          (!weightedEntryCandidates(model, e.entry, e.candidates, run).length ||
            (e.entry.factionRoleId &&
              !chosen.some((b) => b.roleId === e.entry.factionRoleId)))
        )
          return;
      }
      return chosen.map((b) => ({ ...b }));
    }
    const row = roles[index];
    for (const f of order.get(row.role.id)!) {
      run.tick();
      run.metrics.roleBindingAttempts++;
      if (used.has(f.id)) continue;
      chosen.push({ roleId: row.role.id, factionKey: f.id });
      used.add(f.id);
      const result = visit(index + 1);
      if (result) return result;
      chosen.pop();
      used.delete(f.id);
      run.backtrack();
    }
    if (!row.role.required) return visit(index + 1);
  };
  return visit(0);
}
async function entryEntity(
  state: EncounterSearchState,
  room: GenerationRoomContext,
  encounter: PlannedEncounter,
  template: EncounterTemplate,
  entry: EncounterTemplate["entries"][number],
  attempt: number,
) {
  const { model, run } = state,
    role = entry.factionRoleId
      ? encounter.roleBindings.find((b) => b.roleId === entry.factionRoleId)
      : undefined;
  if (entry.factionRoleId && !role) return "unbound-role" as const;
  const result = state.resolution(encounter),
    row = result.entries.find((e) => e.entry.id === entry.id)!,
    candidates = weightedEntryCandidates(model, entry, row.candidates, run);
  if (!candidates.length) return "no-candidate" as const;
  if (!state.remaining(room.roomKey)) return "capacity" as const;
  const base = encounterStreamPath(
      model.streamIdentity,
      attempt,
      "encounters",
      room.roomKey,
      String(encounter.origin.slotIndex),
      template.id,
      "entry",
      entry.id,
    ),
    rng = run.random(
      await model.context.randomStreams.create([...base, "content"]),
    ),
    content = weightedPick(rng, candidates),
    qrng = run.random(
      await model.context.randomStreams.create([...base, "quantity"]),
    );
  run.metrics.quantityResolutions++;
  const q = resolveQuantity(qrng, entry.quantity),
    entity = state.append(
      room.roomKey,
      content,
      q,
      entry,
      {
        kind: "encounter-entry",
        encounterKey: encounter.key,
        encounterEntryId: entry.id,
        ...(entry.factionRoleId ? { roleId: entry.factionRoleId } : {}),
      },
      role?.factionKey ?? null,
    );
  encounter.entityKeys.push(entity.key);
}
export async function generateEncounterEntities(
  state: EncounterSearchState,
  attempt: number,
) {
  const { model, run } = state,
    config = model.context.settings.encounters,
    decisions = new Map<string, EncounterRoomDecision>();
  for (const room of model.rooms) {
    run.tick();
    let selected = false,
      requested = 0;
    if (config.enabled) {
      selected = chance(
        run.random(
          await model.context.randomStreams.create(
            encounterStreamPath(
              model.streamIdentity,
              attempt,
              "encounters",
              room.roomKey,
              "chance",
            ),
          ),
        ),
        config.roomEncounterChance,
      );
      if (selected)
        requested = randomInt(
          run.random(
            await model.context.randomStreams.create(
              encounterStreamPath(
                model.streamIdentity,
                attempt,
                "encounters",
                room.roomKey,
                "count",
              ),
            ),
          ),
          config.encountersPerSelectedRoom.min,
          config.encountersPerSelectedRoom.max,
        );
    }
    const d: EncounterRoomDecision = {
      roomKey: room.roomKey,
      chanceSelected: selected,
      requested,
      generated: 0,
      status: !config.enabled
        ? "disabled"
        : !selected
          ? "chance-missed"
          : "unfilled",
    };
    decisions.set(room.roomKey, d);
    state.encounterDecisions.push(d);
  }
  if (!config.enabled) return;
  const order = shuffle(
      run.random(
        await model.context.randomStreams.create(
          encounterStreamPath(model.streamIdentity, attempt, "allocation"),
        ),
      ),
      model.rooms.filter((r) => decisions.get(r.roomKey)!.requested > 0),
    ),
    used = new Map<string, Set<string>>(),
    infeasible = new Set<string>(),
    maximum = Math.max(0, ...state.encounterDecisions.map((d) => d.requested));
  for (let slot = 0; slot < maximum; slot++)
    for (const room of order) {
      run.tick();
      const decision = decisions.get(room.roomKey)!;
      if (slot >= decision.requested) continue;
      if (
        state.encounters.length >=
        Math.min(
          ENCOUNTER_LIMITS.total,
          config.maxTotalEncounters ?? ENCOUNTER_LIMITS.total,
        )
      ) {
        decision.status = "total-limit";
        continue;
      }
      if (decision.generated >= ENCOUNTER_LIMITS.perRoom) {
        decision.status = "total-limit";
        continue;
      }
      const previous = used.get(room.roomKey) ?? new Set<string>(),
        pool = model.context.preflight.candidates.encounters.filter(
          (c) =>
            !infeasible.has(JSON.stringify([room.roomKey, c.definition.id])) &&
            (config.allowRepeatedTemplates || !previous.has(c.definition.id)),
        );
      run.tick(model.context.preflight.candidates.encounters.length);
      run.tick(pool.length * pool.length);
      const rng = run.random(
          await model.context.randomStreams.create(
            encounterStreamPath(
              model.streamIdentity,
              attempt,
              "encounters",
              room.roomKey,
              String(slot),
              "template",
            ),
          ),
        ),
        candidates = pool.length
          ? weightedSampleWithoutReplacement(
              rng,
              pool.map((c) => ({
                value: c.definition,
                weight: encounterWeight(model, c.definition),
              })),
              pool.length,
            )
          : [];
      let accepted = false,
        capacity = false;
      for (const template of candidates) {
        run.encounterAttempt();
        run.metrics.encounterCandidateEvaluations++;
        const requiredCount = template.entries.filter((e) => e.required).length;
        if (requiredCount > state.remaining(room.roomKey)) {
          capacity = true;
          run.metrics.skippedCandidates++;
          continue;
        }
        const bindings = await findEncounterBindings(
          model,
          room,
          template,
          attempt,
          slot,
          run,
        );
        if (!bindings) {
          // Facts never change during this invocation; an exhausted exact search cannot improve in another slot.
          infeasible.add(JSON.stringify([room.roomKey, template.id]));
          run.metrics.skippedCandidates++;
          continue;
        }
        // All prerequisites are resolved before publishing any Entity. Capacity is reserved for the whole required block.
        const encounter: PlannedEncounter = {
          key: `encounter-${String(state.encounters.length + 1).padStart(4, "0")}`,
          roomKey: room.roomKey,
          encounterTemplateId: template.id,
          roleBindings: bindings.sort((a, b) => compareIds(a.roleId, b.roleId)),
          entityKeys: [],
          origin: { kind: "generated", slotIndex: slot },
          visibility: "gm-only",
          publicDescription: template.publicDescription,
        };
        for (const entry of template.entries.filter((e) => e.required)) {
          const skipped = await entryEntity(
            state,
            room,
            encounter,
            template,
            entry,
            attempt,
          );
          if (skipped)
            throw new EncounterStop(
              "invalid-input",
              encounterIssue(
                "ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED",
                "検証済み必須Entryを原子的に確定できませんでした。",
              ),
            );
        }
        state.encounters.push(encounter);
        previous.add(template.id);
        used.set(room.roomKey, previous);
        decision.generated++;
        decision.status = "generated";
        accepted = true;
        break;
      }
      if (!accepted)
        decision.status = capacity
          ? "capacity"
          : decision.generated
            ? "unfilled"
            : "no-template";
    }
  // Optional Encounter entries run only after all selected Encounters' required blocks.
  for (const encounter of state.encounters) {
    const template = model.context.catalogs.encounters.get(
        encounter.encounterTemplateId,
      )!,
      room = model.byRoom.get(encounter.roomKey)!;
    for (const entry of template.entries.filter((e) => !e.required)) {
      run.tick();
      const reason = await entryEntity(
        state,
        room,
        encounter,
        template,
        entry,
        attempt,
      );
      if (reason)
        state.skippedEntries.push({
          encounterKey: encounter.key,
          entryId: entry.id,
          reason,
        });
    }
  }
}
export async function generateOptionalContents(
  state: EncounterSearchState,
  attempt: number,
) {
  const { model, run } = state,
    config = model.context.settings.contents;
  // One stable shuffled room order, then rounds across all rooms/kinds for fair shared capacity.
  const requested: {
    room: GenerationRoomContext;
    decision: OptionalContentDecision;
    pool: { definition: ContentDefinition; weight: number }[];
    used: Set<string>;
  }[] = [];
  for (const room of model.rooms)
    for (const kind of CONTENT_KINDS) {
      run.tick();
      const rule = config.optionalContentsByKind[kind],
        base = encounterStreamPath(
          model.streamIdentity,
          attempt,
          "optional",
          room.roomKey,
          kind,
        ),
        enabled = config.generateOptionalContents && rule.enabled,
        selected =
          enabled &&
          chance(
            run.random(
              await model.context.randomStreams.create([...base, "chance"]),
            ),
            rule.chancePerRoom,
          ),
        count = selected
          ? randomInt(
              run.random(
                await model.context.randomStreams.create([...base, "count"]),
              ),
              rule.groupsPerSelectedRoom.min,
              rule.groupsPerSelectedRoom.max,
            )
          : 0;
      const d: OptionalContentDecision = {
        roomKey: room.roomKey,
        kind,
        chanceSelected: selected,
        requested: count,
        generated: 0,
        status: !enabled
          ? "disabled"
          : !selected
            ? "chance-missed"
            : "generated",
      };
      state.optionalDecisions.push(d);
      const pool = room.optional[kind].filter((c) =>
        model.entityCompatible.has(c.definition.id),
      );
      run.tick(pool.length);
      requested.push({ room, decision: d, pool, used: new Set() });
    }
  const order = shuffle(
      run.random(
        await model.context.randomStreams.create(
          encounterStreamPath(
            model.streamIdentity,
            attempt,
            "optional",
            "allocation",
          ),
        ),
      ),
      requested.filter((r) => r.decision.requested > 0),
    ),
    max = Math.max(0, ...order.map((r) => r.decision.requested));
  for (let slot = 0; slot < max; slot++)
    for (const r of order) {
      run.tick();
      if (slot >= r.decision.requested) continue;
      const { room, decision, pool, used } = r,
        rule = config.optionalContentsByKind[decision.kind],
        candidates = pool.filter(
          (c) => rule.allowRepeatedDefinitions || !used.has(c.definition.id),
        );
      run.tick(pool.length);
      run.metrics.contentCandidateEvaluations += pool.length;
      if (!candidates.length) {
        decision.status = pool.length ? "candidate-shortage" : "no-candidate";
        continue;
      }
      if (!state.remaining(room.roomKey)) {
        decision.status = "capacity";
        continue;
      }
      const base = encounterStreamPath(
          model.streamIdentity,
          attempt,
          "optional",
          room.roomKey,
          decision.kind,
          String(slot),
        ),
        content = weightedPick(
          run.random(
            await model.context.randomStreams.create([...base, "content"]),
          ),
          candidates.map((c) => ({ value: c.definition, weight: c.weight })),
        ),
        quantity = resolveQuantity(
          run.random(
            await model.context.randomStreams.create([...base, "quantity"]),
          ),
          rule.quantityPerGroup,
        );
      run.metrics.quantityResolutions++;
      state.append(
        room.roomKey,
        content,
        quantity,
        {
          customName: "",
          publicDescription: "",
          gmNotes: "",
          visibility: "gm-only",
        },
        {
          kind: "optional-generated",
          generationRuleKey: decision.kind,
          slotIndex: slot,
        },
      );
      used.add(content.id);
      decision.generated++;
    }
}
