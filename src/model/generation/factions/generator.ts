import type { GenerationContext } from "../context";
import { isGenerationContext } from "../context";
import type { RoomCompositionPlan } from "../composition/types";
import type { DungeonGraphPlan } from "../graph/types";
import type { RoomPlacementPlan } from "../placement/types";
import type { CorridorPlan } from "../corridors/types";
import { isGenerationWorkBudget } from "../workBudget";
import { record } from "../profile";
import { deepFreeze } from "../canonical";
import { RandomError } from "../../random";
import { FactionRun, FactionStop, factionIssue } from "./runtime";
import { prepareFactionModel } from "./model";
import { selectFactions, assignSeeds, expandTerritories } from "./search";
import { finalizeFactionPlan } from "./plan";
import { validateFactionsUsingModel } from "./validation";
import type {
  FactionGenerationOptions,
  FactionGenerationResult,
} from "./types";
export async function generateFactionTerritories(
  context: GenerationContext,
  composition: RoomCompositionPlan,
  graph: DungeonGraphPlan,
  placement: RoomPlacementPlan,
  corridors: CorridorPlan,
  options: FactionGenerationOptions = {},
): Promise<FactionGenerationResult> {
  const run = new FactionRun(context, options);
  try {
    if (!isGenerationContext(context))
      throw new FactionStop(
        "invalid-input",
        factionIssue(
          "FACTION_INVALID_CONTEXT",
          "構築済みGeneration Contextが必要です。",
        ),
      );
    const raw = record(options, ["attemptIndex", "budget", "signal"]),
      attempt = raw.attemptIndex ?? 0;
    if (
      !Number.isSafeInteger(attempt) ||
      (attempt as number) < 0 ||
      (raw.budget !== undefined && !isGenerationWorkBudget(raw.budget)) ||
      (raw.signal !== undefined &&
        (!raw.signal ||
          typeof (raw.signal as { aborted: unknown }).aborted !== "boolean"))
    )
      throw new FactionStop(
        "invalid-input",
        factionIssue(
          "FACTION_INVALID_OPTIONS",
          "試行番号・共有予算・中断指定が不正です。",
        ),
      );
    run.tick();
    const model = await prepareFactionModel(
        context,
        composition,
        graph,
        placement,
        corridors,
        run,
      ),
      selected = await selectFactions(model, attempt as number, run),
      factions = await assignSeeds(model, selected, attempt as number, run),
      controls = factions.length
        ? await expandTerritories(model, factions, attempt as number, run)
        : model.graph.vertices.map((v) => ({
            roomKey: v.roomKey,
            status: "unclaimed" as const,
          })),
      plan = finalizeFactionPlan(
        model,
        factions,
        [],
        controls,
        attempt as number,
        run,
      ),
      issue = validateFactionsUsingModel(model, plan, run, true);
    if (issue) throw new FactionStop("invalid-input", issue);
    for (const f of plan.statistics.factionStatistics) {
      if (f.territoryComponentCount > 1)
        run.report(
          factionIssue(
            "FACTION_TERRITORY_DISCONNECTED",
            "通常の自勢力支配部屋だけでは領域が分断されています。",
            { factionKey: f.factionKey, components: f.territoryComponentCount },
          ),
        );
      if (f.unreachableControlledRoomCount)
        run.report(
          factionIssue(
            "FACTION_ELIGIBLE_REGION_UNREACHABLE",
            "他勢力支配・不適合部屋等を通過せずSeedから到達できない支配部屋があります。",
            {
              factionKey: f.factionKey,
              count: f.unreachableControlledRoomCount,
            },
          ),
        );
    }
    if (
      plan.statistics.controlledRoomCountSpread >
      Math.max(2, plan.statistics.roomCount / 2)
    )
      run.report(
        factionIssue(
          "FACTION_TERRITORY_IMBALANCE",
          "支配部屋数に偏りがあります。",
          { spread: plan.statistics.controlledRoomCountSpread },
        ),
      );
    if (plan.statistics.contestedRoomCount)
      run.report(
        factionIssue(
          "FACTION_CONTESTED_UNKNOWN_RELATION",
          "係争は支配権の競合です。外交関係が不明なことを敵対関係へ変換していません。",
          { count: plan.statistics.contestedRoomCount },
        ),
      );
    run.report(
      factionIssue(
        "FACTION_GENERATED",
        "勢力・固有Seed・全部屋支配・通常物理グラフ・境界・統計を検証しました。",
        {
          factionCount: factions.length,
          unclaimed: plan.statistics.unclaimedRoomCount,
        },
      ),
      "info",
    );
    return deepFreeze({
      status: "success",
      plan,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    });
  } catch (e) {
    const stop =
      e instanceof FactionStop
        ? e
        : new FactionStop(
            e instanceof RandomError && e.code === "RANDOM_RETRY_LIMIT_EXCEEDED"
              ? "search-exhausted"
              : "invalid-input",
            factionIssue(
              e instanceof RandomError
                ? `FACTION_${e.code}`
                : "FACTION_INVALID_INPUT",
              e instanceof Error ? e.message : "勢力圏生成の入力が不正です。",
            ),
          );
    run.report(
      stop.issue,
      "error",
      true,
      stop.status === "proven-impossible"
        ? "PROVEN_IMPOSSIBLE"
        : stop.status === "invalid-input"
          ? "INVALID"
          : "NOT_EVALUATED",
    );
    return deepFreeze({
      status: stop.status,
      diagnostics: run.diagnostics,
      metrics: run.metrics,
    });
  }
}
