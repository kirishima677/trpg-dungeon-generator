import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import { canonicalSerialize, compareIds } from "../canonical";
import { ENTITY_LIMITS, normalizeEntityEdits } from "../../entity";
import { CONTENT_KINDS } from "../../content";
import { ENCOUNTER_LIMITS } from "../../encounter/template";
import { EncounterRun, EncounterStop, encounterIssue } from "./runtime";
import {
  prepareEncounterModel,
  encounterWeight,
  resolveGenerationEncounter,
  weightedEntryCandidates,
} from "./model";
import type { EncounterModel } from "./model";
import { finalizeEncounterEntityPlan } from "./plan";
import { GENERATION_ENTITY_LIMITS } from "./types";
import type {
  EncounterEntityPlan,
  EncounterEntityValidationResult,
  EncounterIssue,
} from "./types";
const same = (a: unknown, b: unknown) =>
  canonicalSerialize(a) === canonicalSerialize(b);
export function normalizeEncounterEntityOrder(
  value: unknown,
): EncounterEntityPlan {
  const p = JSON.parse(canonicalSerialize(value)) as EncounterEntityPlan;
  p.encounters.sort((a, b) => compareIds(a.key, b.key));
  p.entities.sort((a, b) => compareIds(a.key, b.key));
  for (const e of p.encounters) {
    e.entityKeys.sort(compareIds);
    e.roleBindings.sort((a, b) => compareIds(a.roleId, b.roleId));
  }
  p.encounterDecisions.sort((a, b) => compareIds(a.roomKey, b.roomKey));
  p.optionalDecisions.sort(
    (a, b) => compareIds(a.roomKey, b.roomKey) || compareIds(a.kind, b.kind),
  );
  p.skippedEntries.sort(
    (a, b) =>
      compareIds(a.encounterKey, b.encounterKey) ||
      compareIds(a.entryId, b.entryId),
  );
  return p;
}
export function validateEncounterEntitiesUsingModel(
  model: EncounterModel,
  value: unknown,
  run: EncounterRun,
  generated = false,
): EncounterIssue | undefined {
  const invalid = (
    message: string,
    code = "ENCOUNTER_ENTITY_PLAN_INVALID",
  ): never => {
    throw new EncounterStop("invalid-input", encounterIssue(code, message));
  };
  try {
    const text = canonicalSerialize(value);
    run.tick(1 + Math.ceil(text.length / 1024));
    if (
      new TextEncoder().encode(text).length > GENERATION_ENTITY_LIMITS.planBytes
    ) {
      if (generated)
        throw new EncounterStop(
          "budget-exceeded",
          encounterIssue(
            "ENCOUNTER_PLAN_SIZE_LIMIT",
            "Planの12 MiB上限に達しました。",
          ),
        );
      return encounterIssue(
        "ENCOUNTER_PLAN_SIZE_LIMIT",
        "Planは12 MiBまでです。",
      );
    }
    const p = normalizeEncounterEntityOrder(value),
      config = model.context.settings.encounters,
      contentConfig = model.context.settings.contents;
    if (p.factionIdentity !== model.factionIdentity)
      invalid(
        "Faction Planの識別情報が一致しません。",
        "ENCOUNTER_FACTION_IDENTITY_MISMATCH",
      );
    if (
      !Number.isSafeInteger(p.execution.encounterAttemptIndex) ||
      p.execution.encounterAttemptIndex < 0
    )
      invalid("試行番号が不正です。");
    if (
      p.encounters.length >
        Math.min(
          ENCOUNTER_LIMITS.total,
          config.maxTotalEncounters ?? ENCOUNTER_LIMITS.total,
        ) ||
      (!config.enabled && p.encounters.length)
    )
      invalid("Encounter全体上限・有効設定が不正です。");
    if (
      p.entities.length >
      Math.min(
        ENTITY_LIMITS.total,
        model.context.settings.limits.maxTotalEntities,
      )
    )
      invalid("Entity Group全体上限を超えています。");
    const encounters = new Map(p.encounters.map((e) => [e.key, e])),
      entities = new Map(p.entities.map((e) => [e.key, e]));
    if (
      encounters.size !== p.encounters.length ||
      entities.size !== p.entities.length
    )
      invalid("Encounter/Entity Keyが重複しています。");
    const decisions = new Map(p.encounterDecisions.map((d) => [d.roomKey, d])),
      optional = new Map(
        p.optionalDecisions.map((d) => [
          JSON.stringify([d.roomKey, d.kind]),
          d,
        ]),
      );
    if (
      decisions.size !== model.rooms.length ||
      decisions.size !== p.encounterDecisions.length ||
      optional.size !== model.rooms.length * CONTENT_KINDS.length ||
      optional.size !== p.optionalDecisions.length
    )
      invalid("部屋ごとの抽選記録が不足・重複しています。");
    const resolutions = new Map<
        string,
        ReturnType<typeof resolveGenerationEncounter>
      >(),
      roomCounts = new Map<string, number>(),
      templates = new Set<string>(),
      slots = new Set<string>();
    for (const e of p.encounters) {
      run.tick();
      const room = model.byRoom.get(e.roomKey),
        t = model.context.catalogs.encounters.get(e.encounterTemplateId);
      if (
        !/^encounter-\d{4}$/.test(e.key) ||
        !room ||
        !t ||
        encounterWeight(model, t) <= 0 ||
        !model.context.preflight.candidates.encounters.some(
          (c) => c.definition.id === t.id,
        )
      )
        invalid("Encounterの参照・重み・候補が不正です。");
      const r = resolveGenerationEncounter(
        model,
        room!,
        t!,
        e.roleBindings,
        run,
      );
      if (r.errors.length || r.conditionWarnings.length)
        invalid(
          "Role・Relation・適用条件を満たしません。",
          "ENCOUNTER_APPLICABILITY_FAILED",
        );
      resolutions.set(e.key, r);
      const origin = { kind: "generated", slotIndex: e.origin.slotIndex },
        decision = decisions.get(e.roomKey),
        slot = JSON.stringify([e.roomKey, e.origin.slotIndex]),
        repeat = JSON.stringify([e.roomKey, e.encounterTemplateId]);
      if (
        !same(e.origin, origin) ||
        !Number.isSafeInteger(e.origin.slotIndex) ||
        e.origin.slotIndex < 0 ||
        !decision?.chanceSelected ||
        e.origin.slotIndex >= decision.requested ||
        slots.has(slot) ||
        (!config.allowRepeatedTemplates && templates.has(repeat))
      )
        invalid("Encounterの枠・重複・生成由来が不正です。");
      slots.add(slot);
      templates.add(repeat);
      roomCounts.set(e.roomKey, (roomCounts.get(e.roomKey) ?? 0) + 1);
      if (roomCounts.get(e.roomKey)! > ENCOUNTER_LIMITS.perRoom)
        invalid("一部屋のEncounter上限を超えています。");
      if (
        e.visibility !== "gm-only" ||
        e.publicDescription !== t!.publicDescription ||
        new Set(e.entityKeys).size !== e.entityKeys.length
      )
        invalid("Encounterの公開情報またはEntity参照が不正です。");
    }
    const originKeys = new Set<string>(),
      entityCounts = new Map<string, number>(),
      entryKeys = new Map<string, string>(),
      optionalCounts = new Map<string, number>();
    let snapshotPayloadBytes = 2;
    for (const e of p.entities) {
      run.tick();
      const room = model.byRoom.get(e.roomKey),
        content = model.context.catalogs.contents.get(e.contentDefinitionId);
      if (
        !/^entity-\d{4}$/.test(e.key) ||
        !room ||
        !content ||
        e.kind !== content.kind ||
        !model.entityCompatible.has(content.id)
      )
        invalid("Entityの参照・種別・Snapshotが不正です。");
      normalizeEntityEdits(e);
      if (
        e.factionKey !== null &&
        (!["monster", "npc"].includes(e.kind) ||
          !model.factions.factions.some((f) => f.key === e.factionKey))
      )
        invalid("Entityの所属が不正です。", "ENTITY_AFFILIATION_INVALID");
      entityCounts.set(e.roomKey, (entityCounts.get(e.roomKey) ?? 0) + 1);
      if (entityCounts.get(e.roomKey)! > ENTITY_LIMITS.perRoom)
        invalid("一部屋のEntity Group上限を超えています。");
      // The Plan pins IDs to the Recipe; guard the aggregate payload required for later Snapshot materialization too.
      const bytes = new TextEncoder().encode(
        JSON.stringify({ ...e, contentSnapshot: content }),
      ).length;
      snapshotPayloadBytes += bytes + 1;
      run.tick(1 + Math.ceil(bytes / 1024));
      const o = e.origin;
      if (o.kind === "room-theme-required") {
        const entry = room!.required.find((r) => r.id === o.requiredEntryId),
          expected = {
            kind: o.kind,
            roomThemeId: room!.roomThemeId,
            requiredEntryId: o.requiredEntryId,
          },
          key = JSON.stringify([
            "required",
            e.roomKey,
            o.roomThemeId,
            o.requiredEntryId,
          ]);
        if (
          !same(o, expected) ||
          !entry ||
          entry.contentId !== e.contentDefinitionId ||
          entry.expectedKind !== e.kind ||
          e.factionKey !== null ||
          !same(normalizeEntityEdits(e), normalizeEntityEdits(entry)) ||
          originKeys.has(key)
        )
          invalid(
            "必須Entryの内容・数量・由来・一意性が不正です。",
            "ENTITY_ORIGIN_INVALID",
          );
        originKeys.add(key);
      } else if (o.kind === "encounter-entry") {
        const encounter = encounters.get(o.encounterKey),
          r = resolutions.get(o.encounterKey),
          row = r?.entries.find((row) => row.entry.id === o.encounterEntryId),
          entry = row?.entry,
          role = entry?.factionRoleId
            ? encounter?.roleBindings.find(
                (b) => b.roleId === entry.factionRoleId,
              )
            : undefined,
          key = JSON.stringify([o.encounterKey, o.encounterEntryId]);
        if (
          !encounter ||
          encounter.roomKey !== e.roomKey ||
          !entry ||
          entryKeys.has(key) ||
          !encounter.entityKeys.includes(e.key)
        )
          invalid(
            "Encounter Entityの相互参照・部屋・Entryが不正です。",
            "ENTITY_ORIGIN_INVALID",
          );
        const expected = {
          kind: o.kind,
          encounterKey: o.encounterKey,
          encounterEntryId: o.encounterEntryId,
          ...(entry!.factionRoleId ? { roleId: entry!.factionRoleId } : {}),
        };
        if (
          !same(o, expected) ||
          e.factionKey !== (role?.factionKey ?? null) ||
          (entry!.factionRoleId && !role) ||
          e.quantity < entry!.quantity.min ||
          e.quantity > entry!.quantity.max ||
          !weightedEntryCandidates(model, entry!, row!.candidates, run).some(
            (c) => c.value.id === e.contentDefinitionId,
          ) ||
          !same(
            normalizeEntityEdits(e),
            normalizeEntityEdits({ ...entry, quantity: e.quantity }),
          )
        )
          invalid("Encounter Entryの候補・数量・所属・編集情報が不正です。");
        entryKeys.set(key, e.key);
      } else if (o.kind === "optional-generated") {
        const rule = contentConfig.optionalContentsByKind[e.kind],
          d = optional.get(JSON.stringify([e.roomKey, e.kind])),
          key = JSON.stringify([
            "optional-slot",
            e.roomKey,
            e.kind,
            o.slotIndex,
          ]),
          definitionKey = JSON.stringify([
            e.roomKey,
            e.kind,
            e.contentDefinitionId,
          ]);
        if (
          !contentConfig.generateOptionalContents ||
          !rule.enabled ||
          !d?.chanceSelected ||
          !Number.isSafeInteger(o.slotIndex) ||
          o.slotIndex < 0 ||
          o.slotIndex >= d.requested ||
          o.generationRuleKey !== e.kind ||
          originKeys.has(key) ||
          (!rule.allowRepeatedDefinitions && originKeys.has(definitionKey)) ||
          !room!.optional[e.kind].some(
            (c) => c.definition.id === e.contentDefinitionId && c.weight > 0,
          ) ||
          e.quantity < rule.quantityPerGroup.min ||
          e.quantity > rule.quantityPerGroup.max ||
          e.factionKey !== null ||
          e.customName !== "" ||
          e.publicDescription !== "" ||
          e.gmNotes !== "" ||
          e.visibility !== "gm-only" ||
          !same(o, {
            kind: o.kind,
            generationRuleKey: e.kind,
            slotIndex: o.slotIndex,
          })
        )
          invalid(
            "独立Optional Contentの設定・候補・数量・重複・所属が不正です。",
          );
        originKeys.add(key);
        originKeys.add(definitionKey);
        const group = JSON.stringify([e.roomKey, e.kind]);
        optionalCounts.set(group, (optionalCounts.get(group) ?? 0) + 1);
      } else invalid("Entity Originが不正です。", "ENTITY_ORIGIN_INVALID");
    }
    if (snapshotPayloadBytes > ENTITY_LIMITS.totalBytes) {
      if (generated)
        throw new EncounterStop(
          "budget-exceeded",
          encounterIssue(
            "ENTITY_SNAPSHOT_PAYLOAD_LIMIT",
            "後続Snapshot展開用のEntityデータが8 MiB上限に達しました。",
          ),
        );
      invalid("Entity Snapshot展開用データが8 MiBを超えています。");
    }
    for (const room of model.rooms) {
      run.tick();
      for (const entry of room.required) {
        run.tick();
        if (
          !originKeys.has(
            JSON.stringify([
              "required",
              room.roomKey,
              room.roomThemeId,
              entry.id,
            ]),
          )
        )
          invalid(
            "必須Room Contentが欠落しています。",
            "ENTITY_REQUIRED_CONTENT_MISSING",
          );
      }
      const d = decisions.get(room.roomKey);
      if (
        !d ||
        typeof d.chanceSelected !== "boolean" ||
        !Number.isSafeInteger(d.requested) ||
        !Number.isSafeInteger(d.generated) ||
        d.generated !== (roomCounts.get(room.roomKey) ?? 0) ||
        d.generated > d.requested ||
        d.requested < 0 ||
        ![
          "disabled",
          "chance-missed",
          "no-template",
          "generated",
          "unfilled",
          "total-limit",
          "capacity",
        ].includes(d.status)
      )
        invalid("Encounter抽選記録・希望数・実現数が不正です。");
      if (
        !config.enabled
          ? d!.chanceSelected || d!.requested !== 0 || d!.status !== "disabled"
          : d!.status === "disabled" ||
            (config.roomEncounterChance === 0 && d!.chanceSelected) ||
            (config.roomEncounterChance === 1 && !d!.chanceSelected) ||
            (!d!.chanceSelected &&
              (d!.requested !== 0 || d!.status !== "chance-missed")) ||
            (d!.chanceSelected &&
              (d!.requested < config.encountersPerSelectedRoom.min ||
                d!.requested > config.encountersPerSelectedRoom.max))
      )
        invalid("Encounter発生確率・有効設定・希望数に矛盾があります。");
      for (const kind of CONTENT_KINDS) {
        run.tick();
        const od = optional.get(JSON.stringify([room.roomKey, kind])),
          rule = contentConfig.optionalContentsByKind[kind],
          enabled = contentConfig.generateOptionalContents && rule.enabled;
        if (
          !od ||
          typeof od.chanceSelected !== "boolean" ||
          !Number.isSafeInteger(od.requested) ||
          !Number.isSafeInteger(od.generated) ||
          od.generated !==
            (optionalCounts.get(JSON.stringify([room.roomKey, kind])) ?? 0) ||
          od.generated > od.requested ||
          od.requested < 0 ||
          ![
            "disabled",
            "chance-missed",
            "no-candidate",
            "generated",
            "capacity",
            "candidate-shortage",
          ].includes(od.status)
        )
          invalid("Optional抽選記録が不正です。");
        if (
          !enabled
            ? od!.chanceSelected ||
              od!.requested !== 0 ||
              od!.status !== "disabled"
            : od!.status === "disabled" ||
              (rule.chancePerRoom === 0 && od!.chanceSelected) ||
              (rule.chancePerRoom === 1 && !od!.chanceSelected) ||
              (!od!.chanceSelected &&
                (od!.requested !== 0 || od!.status !== "chance-missed")) ||
              (od!.chanceSelected &&
                (od!.requested < rule.groupsPerSelectedRoom.min ||
                  od!.requested > rule.groupsPerSelectedRoom.max))
        )
          invalid("Optionalの発生確率・設定・希望数に矛盾があります。");
      }
    }
    const skipped = new Map<string, (typeof p.skippedEntries)[number]>();
    for (const s of p.skippedEntries) {
      run.tick();
      const key = JSON.stringify([s.encounterKey, s.entryId]),
        e = encounters.get(s.encounterKey),
        row = resolutions
          .get(s.encounterKey)
          ?.entries.find((r) => r.entry.id === s.entryId);
      if (
        skipped.has(key) ||
        !e ||
        !row ||
        row.entry.required ||
        entryKeys.has(key) ||
        !["unbound-role", "no-candidate", "capacity"].includes(s.reason)
      )
        invalid("任意Entryのスキップ記録が不正です。");
      const unbound =
        !!row!.entry.factionRoleId &&
        !e!.roleBindings.some((b) => b.roleId === row!.entry.factionRoleId);
      if (
        s.reason === "unbound-role"
          ? !unbound
          : s.reason === "no-candidate"
            ? unbound ||
              weightedEntryCandidates(model, row!.entry, row!.candidates, run)
                .length > 0
            : unbound ||
              !(
                p.entities.length >=
                  Math.min(
                    ENTITY_LIMITS.total,
                    model.context.settings.limits.maxTotalEntities,
                  ) ||
                (entityCounts.get(e!.roomKey) ?? 0) >= ENTITY_LIMITS.perRoom
              )
      )
        invalid("任意Entryのスキップ理由が不正です。");
      skipped.set(key, s);
    }
    for (const e of p.encounters) {
      run.tick(e.entityKeys.length);
      for (const key of e.entityKeys) {
        const entity = entities.get(key);
        if (
          !entity ||
          entity.origin.kind !== "encounter-entry" ||
          entity.origin.encounterKey !== e.key
        )
          invalid("Encounterが孤立・別Encounter由来Entityを参照しています。");
      }
      for (const row of resolutions.get(e.key)!.entries) {
        run.tick();
        const key = JSON.stringify([e.key, row.entry.id]);
        if (
          row.entry.required
            ? !entryKeys.has(key)
            : !entryKeys.has(key) && !skipped.has(key)
        )
          invalid(
            "Encounter Entryが欠落しています。",
            "ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED",
          );
      }
    }
    const expected = finalizeEncounterEntityPlan(
      model,
      p.encounters,
      p.entities,
      p.encounterDecisions,
      p.optionalDecisions,
      p.skippedEntries,
      p.execution.encounterAttemptIndex,
      run,
    );
    if (!same(p, expected))
      invalid(
        "識別情報・属性・部屋Summary・統計の独立再計算結果と一致しません。",
      );
  } catch (e) {
    if (e instanceof EncounterStop) {
      if (e.status !== "invalid-input") throw e;
      return e.issue;
    }
    return encounterIssue(
      "ENCOUNTER_ENTITY_PLAN_INVALID",
      e instanceof Error ? e.message : "Planが不正です。",
    );
  }
}
export async function validateEncounterEntityPlan(
  context: GenerationContext,
  composition: unknown,
  graph: unknown,
  placement: unknown,
  corridors: unknown,
  factions: unknown,
  plan: unknown,
): Promise<EncounterEntityValidationResult> {
  const run = new EncounterRun(context);
  try {
    if (!isGenerationContext(context))
      throw new EncounterStop(
        "invalid-input",
        encounterIssue(
          "ENCOUNTER_INVALID_CONTEXT",
          "構築済みContextが必要です。",
        ),
      );
    const model = await prepareEncounterModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        factions,
        run,
      ),
      issue = validateEncounterEntitiesUsingModel(model, plan, run);
    if (issue) run.report(issue, "error", true, "INVALID");
    return {
      valid: !issue,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    };
  } catch (e) {
    const stop =
      e instanceof EncounterStop
        ? e
        : new EncounterStop(
            "invalid-input",
            encounterIssue(
              "ENCOUNTER_INVALID_INPUT",
              e instanceof Error ? e.message : "入力が不正です。",
            ),
          );
    run.report(
      stop.issue,
      "error",
      true,
      stop.status === "invalid-input" ? "INVALID" : "NOT_EVALUATED",
    );
    return { valid: false, diagnostics: run.diagnostics, metrics: run.metrics };
  }
}
