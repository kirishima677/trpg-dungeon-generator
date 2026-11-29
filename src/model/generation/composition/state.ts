import type { GenerationContext } from "../context";
import type { CompositionModel, CompositionCandidate } from "./candidates";
import { themePairKey } from "./candidates";
import type { RoomSelectionReason, CompositionIssue } from "./types";
import { CompositionRun } from "./runtime";
export interface CompositionSlot {
  candidate: CompositionCandidate;
  reason: RoomSelectionReason;
}
export class CompositionState {
  readonly counts: number[];
  readonly slots: CompositionSlot[] = [];
  minimumArea = 0;
  entities = 0;
  endpoints = 0;
  readonly model: CompositionModel;
  readonly context: GenerationContext;
  readonly run: CompositionRun;
  constructor(
    model: CompositionModel,
    context: GenerationContext,
    run: CompositionRun,
  ) {
    this.model = model;
    this.context = context;
    this.run = run;
    this.counts = model.candidates.map(() => 0);
  }
  add(
    candidate: CompositionCandidate,
    reason: RoomSelectionReason,
  ): CompositionIssue | undefined {
    this.run.tick();
    if (this.slots.length >= this.model.roomCount)
      return {
        code: "COMPOSITION_REQUIRED_COUNT_OVERFLOW",
        message: "依存条件に必要な部屋が残り枠を超えています。",
      };
    if (this.counts[candidate.index] >= candidate.maxCount)
      return {
        code: "COMPOSITION_MAX_COUNT_EXHAUSTED",
        message: "Room Themeの最大出現数に達しています。",
        context: { roomThemeId: candidate.roomThemeId ?? "(unthemed)" },
      };
    this.slots.push({ candidate, reason });
    this.counts[candidate.index]++;
    this.minimumArea += candidate.capabilities.minOccupiedCells;
    this.entities += candidate.requiredContents.length;
    this.endpoints += candidate.capabilities.maxDegree;
  }
  rollback(size: number) {
    while (this.slots.length > size) {
      this.run.tick();
      const slot = this.slots.pop()!;
      this.counts[slot.candidate.index]--;
      this.minimumArea -= slot.candidate.capabilities.minOccupiedCells;
      this.entities -= slot.candidate.requiredContents.length;
      this.endpoints -= slot.candidate.capabilities.maxDegree;
    }
  }
  initialize(): CompositionIssue | undefined {
    // Check all original minima, including definitions removed by geometry/connector checks.
    for (const rule of this.context.settings.roomComposition.roomThemeRules) {
      this.run.tick();
      if (rule.minCount && !this.model.byTheme.has(rule.roomThemeId))
        return {
          code: "COMPOSITION_REQUIRED_THEME_UNAVAILABLE",
          message: "必須Room Themeに利用可能なPiece候補がありません。",
          context: { roomThemeId: rule.roomThemeId, ruleId: rule.id },
        };
    }
    for (const c of this.model.candidates)
      for (let k = 0; k < c.minCount; k++) {
        const error = this.add(c, {
          type: "minimum-count",
          ruleId: c.requiredRuleId!,
        });
        if (error) return error;
      }
    return this.closeDependencies();
  }
  closeDependencies(): CompositionIssue | undefined {
    let changed = true;
    while (changed) {
      changed = false;
      // Target groups count each source room once, even if several rules share a target.
      const groups = new Map<
        number,
        { sources: Set<number>; ruleIds: string[] }
      >();
      for (const rule of this.model.requiredRules) {
        this.run.tick();
        this.run.metrics.dependencyExpansions++;
        const source = this.model.byTheme.get(rule.sourceRoomThemeId);
        if (!source || !this.counts[source.index]) continue;
        const target = this.model.byTheme.get(rule.targetRoomThemeId);
        if (!target)
          return {
            code: "COMPOSITION_ADJACENCY_TARGET_MISSING",
            message: "必須隣接先に適格な部屋候補がありません。",
            context: { roomThemeId: rule.targetRoomThemeId, ruleId: rule.id },
          };
        if (
          this.model.forbiddenPairs.has(
            themePairKey(rule.sourceRoomThemeId, rule.targetRoomThemeId),
          )
        )
          return {
            code: "COMPOSITION_ADJACENCY_CONFLICT",
            message: "出現した部屋の隣接必須条件が隣接禁止と衝突しています。",
            context: { ruleId: rule.id },
          };
        let group = groups.get(target.index);
        if (!group) {
          group = { sources: new Set(), ruleIds: [] };
          groups.set(target.index, group);
        }
        group.sources.add(source.index);
        group.ruleIds.push(rule.id);
      }
      for (const [index, group] of groups) {
        this.run.tick(
          group.sources.size +
            this.model.candidates[index].requiredTargets.size +
            1,
        );
        const target = this.model.candidates[index],
          sourceThemes = new Set(
            [...group.sources].map((i) => this.model.candidates[i].roomThemeId),
          );
        const reserved = [...target.requiredTargets].filter(
          (id) => !sourceThemes.has(id),
        ).length;
        const capacity = target.capabilities.maxDegree - reserved;
        if (capacity <= 0)
          return {
            code: "COMPOSITION_INSUFFICIENT_CONNECTOR_CAPACITY",
            message: "隣接先に必要な接続能力がありません。",
            context: { roomThemeId: target.roomThemeId! },
          };
        const demand = [...group.sources].reduce(
          (sum, i) => sum + this.counts[i],
          0,
        );
        const required = Math.max(
          group.sources.has(index) ? 2 : 1,
          Math.ceil(demand / capacity),
        );
        while (this.counts[index] < required) {
          const error = this.add(target, {
            type: "required-adjacency",
            ruleIds: [...group.ruleIds],
          });
          if (error) return error;
          changed = true;
        }
      }
    }
  }
  partialIssue(extra?: CompositionCandidate): CompositionIssue | undefined {
    this.run.tick();
    const remaining =
        this.model.roomCount - this.slots.length - (extra ? 1 : 0),
      s = this.context.settings;
    if (this.model.capacity < this.model.roomCount)
      return {
        code: "COMPOSITION_MAX_COUNT_EXHAUSTED",
        message: "出現数の上限では指定部屋数を満たせません。",
      };
    if (
      this.minimumArea +
        (extra?.capabilities.minOccupiedCells ?? 0) +
        (remaining ? remaining * this.model.minimumArea : 0) >
      Math.min(
        s.scale.maxTotalOccupiedRoomCells ?? Infinity,
        s.scale.maxMapWidthCells * s.scale.maxMapHeightCells,
      )
    )
      return {
        code: "COMPOSITION_OCCUPIED_CELL_LIMIT",
        message: "部屋の占有セル数の下限が上限を超えています。",
      };
    if (
      this.entities +
        (extra?.requiredContents.length ?? 0) +
        (remaining ? remaining * this.model.minimumEntities : 0) >
      s.limits.maxTotalEntities
    )
      return {
        code: "COMPOSITION_REQUIRED_ENTITY_LIMIT",
        message: "必須ContentのEntityグループ数が上限を超えています。",
      };
    const edges =
      this.model.roomCount - 1 + s.topology.additionalConnectionCount.min;
    if (
      edges > (this.model.roomCount * (this.model.roomCount - 1)) / 2 ||
      this.endpoints +
        (extra?.capabilities.maxDegree ?? 0) +
        remaining * this.model.maximumDegree <
        2 * edges
    )
      return {
        code: "COMPOSITION_INSUFFICIENT_CONNECTOR_CAPACITY",
        message:
          "連結性と最低追加接続数に必要なConnector端点数を確保できません。",
      };
  }
}
