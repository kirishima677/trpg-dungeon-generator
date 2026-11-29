import {
  randomInt,
  shuffle,
  weightedSampleWithoutReplacement,
} from "../../random";
import { compareIds } from "../canonical";
import { canMatchDistinctRequirements } from "../graph/connectorMatching";
import type { FactionModel, FactionCandidate } from "./model";
import { territoryDistances } from "./model";
import { FactionRun, FactionStop, factionIssue } from "./runtime";
import type { PlannedFaction, PlannedRoomControl } from "./types";
import { FACTION_LIMITS, FACTION_GENERATION_VERSION } from "./types";
import { territoryComponents } from "./plan";
export const factionStreamPath = (
  identity: string,
  attempt: number,
  ...parts: string[]
) => [
  "faction-generation",
  FACTION_GENERATION_VERSION,
  identity,
  `faction-attempt-${attempt}`,
  ...parts,
];
function canSeed(
  model: FactionModel,
  candidates: readonly FactionCandidate[],
  run: FactionRun,
  used: ReadonlySet<string> = new Set(),
) {
  run.metrics.matchingEvaluations++;
  return canMatchDistinctRequirements(
    candidates,
    model.graph.vertices
      .filter((v) => !used.has(v.roomKey))
      .map((v) => ({ id: v.roomKey })),
    (c, r) => c.eligible.has(r.id),
    run.tick,
  );
}
/** Coverage + distinct representative matching are the complete v1 hard feasibility conditions. */
export async function selectFactions(
  model: FactionModel,
  attempt: number,
  run: FactionRun,
): Promise<FactionCandidate[]> {
  const config = model.context.settings.factions,
    rooms = model.graph.vertices;
  if (!config.enabled) return [];
  const all = model.candidates,
    min = config.factionCount.min,
    max = Math.min(config.factionCount.max, rooms.length, all.length);
  const impossible = (code: string, message: string): never => {
    throw new FactionStop(
      "proven-impossible",
      factionIssue(code, message, {
        scope: "current-upstream-plans",
        retryRecommendation: "change-generation-settings",
      }),
    );
  };
  if (max < min)
    impossible(
      "FACTION_COUNT_INFEASIBLE",
      "固有Seedを持つFaction数の下限を確保できません。",
    );
  const rank: FactionCandidate[] = [];
  for (const c of all) {
    run.tick();
    if (rank.length >= min) break;
    if (canSeed(model, [...rank, c], run)) rank.push(c);
  }
  if (rank.length < min)
    impossible(
      "FACTION_SEED_ASSIGNMENT_INFEASIBLE",
      "全候補に対する緩和マッチングでも必要な固有Seed数を確保できません。",
    );
  if (
    !config.allowUnclaimedRooms &&
    rooms.some((r) => {
      run.tick(all.length);
      return !all.some((c) => c.eligible.has(r.roomKey));
    })
  )
    impossible(
      "FACTION_ROOM_INELIGIBLE",
      "未支配禁止ですが、全候補から除外される部屋があります。",
    );
  const countRng = run.random(
      await model.context.randomStreams.create(
        factionStreamPath(model.corridorIdentity, attempt, "count"),
      ),
    ),
    counts = shuffle(
      countRng,
      Array.from({ length: max - min + 1 }, (_, i) => min + i),
    );
  for (const count of counts) {
    run.tick();
    run.metrics.attempts++;
    if (count === 0) {
      run.selectionAttempt();
      if (config.allowUnclaimedRooms) return [];
      run.metrics.prunedBranches++;
      continue;
    }
    const rng = run.random(
      await model.context.randomStreams.create(
        factionStreamPath(
          model.corridorIdentity,
          attempt,
          "selection",
          String(count),
        ),
      ),
    );
    run.tick(all.length * all.length);
    const order = all.length
      ? weightedSampleWithoutReplacement(
          rng,
          all.map((c) => ({ value: c, weight: c.weight })),
          all.length,
        )
      : [];
    const selected: FactionCandidate[] = [];
    const visit = (start: number): FactionCandidate[] | undefined => {
      run.tick();
      if (selected.length === count) {
        run.selectionAttempt();
        if (!canSeed(model, selected, run)) {
          run.metrics.prunedBranches++;
          return;
        }
        if (
          !config.allowUnclaimedRooms &&
          rooms.some((r) => {
            run.tick(selected.length);
            return !selected.some((c) => c.eligible.has(r.roomKey));
          })
        ) {
          run.metrics.prunedBranches++;
          return;
        }
        return [...selected];
      }
      if (order.length - start < count - selected.length) return;
      // A missing room cannot be repaired by any remaining candidate: safe coverage prune.
      if (
        !config.allowUnclaimedRooms &&
        rooms.some((r) => {
          run.tick(selected.length + order.length - start);
          return (
            !selected.some((c) => c.eligible.has(r.roomKey)) &&
            !order.slice(start).some((c) => c.eligible.has(r.roomKey))
          );
        })
      ) {
        run.metrics.prunedBranches++;
        return;
      }
      for (let i = start; i <= order.length - (count - selected.length); i++) {
        run.tick();
        selected.push(order[i]);
        const result = visit(i + 1);
        if (result) return result;
        selected.pop();
        run.backtrack();
      }
    };
    const found = visit(0);
    if (found) return found;
  }
  return impossible(
    "FACTION_COUNT_INFEASIBLE",
    "範囲内の全Faction集合について、適合部屋の被覆と固有Seedの同時確保が成立しません。",
  );
}
export async function assignSeeds(
  model: FactionModel,
  selected: FactionCandidate[],
  attempt: number,
  run: FactionRun,
): Promise<PlannedFaction[]> {
  const stable = [...selected].sort((a, b) =>
      compareIds(a.definition.id, b.definition.id),
    ),
    key = new Map(
      stable.map((c, i) => [c, `faction-${String(i + 1).padStart(4, "0")}`]),
    ),
    pending = [...stable].sort(
      (a, b) =>
        a.eligible.size - b.eligible.size ||
        compareIds(a.definition.id, b.definition.id),
    ),
    assigned = new Map<FactionCandidate, string>(),
    used = new Set<string>(),
    commonCache = new Map<string, Map<string, number>>();
  const search = async (index: number): Promise<boolean> => {
    run.tick();
    if (index === pending.length) return true;
    const c = pending[index],
      rng = run.random(
        await model.context.randomStreams.create(
          factionStreamPath(
            model.corridorIdentity,
            attempt,
            "seeds",
            c.definition.id,
            String(index),
          ),
        ),
      ),
      order = shuffle(rng, [...c.eligible].sort(compareIds)),
      scores = new Map<string, number>();
    for (const room of order) {
      run.tick();
      run.metrics.seedCandidateEvaluations++;
      let separation = Infinity;
      for (const seed of used) {
        run.tick();
        let d = commonCache.get(seed);
        if (!d) {
          d = territoryDistances(model, seed, run);
          commonCache.set(seed, d);
        }
        separation = Math.min(separation, d.get(room) ?? 0);
      }
      const v = model.graph.vertices.find((v) => v.roomKey === room)!;
      scores.set(
        room,
        (Number.isFinite(separation) ? separation : 0) * 100 +
          v.occupiedCellCount +
          v.normalDegree,
      );
    }
    order.sort((a, b) => scores.get(b)! - scores.get(a)!);
    for (const room of order) {
      run.tick();
      if (used.has(room)) continue;
      run.metrics.seedAssignmentAttempts++;
      assigned.set(c, room);
      used.add(room);
      if (
        canSeed(model, pending.slice(index + 1), run, used) &&
        (await search(index + 1))
      )
        return true;
      used.delete(room);
      assigned.delete(c);
      run.backtrack();
    }
    return false;
  };
  if (!(await search(0)))
    throw new FactionStop(
      "search-exhausted",
      factionIssue(
        "FACTION_SEARCH_EXHAUSTED",
        "Seed割り当てを発見できませんでした。",
        { retryRecommendation: "retry-faction" },
      ),
    );
  return stable.map((c) => ({
    key: key.get(c)!,
    factionDefinitionId: c.definition.id,
    territorySeedRoomKeys: [assigned.get(c)!],
    headquartersRoomKey: assigned.get(c)!,
  }));
}
export async function expandTerritories(
  model: FactionModel,
  factions: PlannedFaction[],
  attempt: number,
  run: FactionRun,
): Promise<PlannedRoomControl[]> {
  const controls = new Map<string, PlannedRoomControl>(),
    byFaction = new Map(
      factions.map((f) => [
        f.key,
        model.candidates.find(
          (c) => c.definition.id === f.factionDefinitionId,
        )!,
      ]),
    ),
    distances = new Map<string, Map<string, number>>(),
    sizes = new Map<string, number>(),
    config = model.context.settings.factions,
    preference = config.territoryPreference;
  for (const f of factions) {
    run.tick();
    const seed = f.territorySeedRoomKeys[0];
    controls.set(seed, {
      roomKey: seed,
      status: "controlled",
      controllerFactionKey: f.key,
    });
    sizes.set(
      f.key,
      model.graph.vertices.find((v) => v.roomKey === seed)!.occupiedCellCount,
    );
    distances.set(
      f.key,
      territoryDistances(model, seed, run, byFaction.get(f.key)!.eligible),
    );
  }
  const rng = run.random(
      await model.context.randomStreams.create(
        factionStreamPath(model.corridorIdentity, attempt, "expansion"),
      ),
    ),
    contestedRng = run.random(
      await model.context.randomStreams.create(
        factionStreamPath(model.corridorIdentity, attempt, "contested"),
      ),
    ),
    tie = new Map(
      shuffle(
        rng,
        model.graph.vertices.map((v) => v.roomKey),
      ).map((k, i) => [k, i]),
    );
  const ownNeighbors = (room: string, faction: string) => {
    let count = 0;
    for (const e of model.adjacency.get(room)!) {
      run.tick();
      const c = controls.get(e.roomKey);
      if (c?.status === "controlled" && c.controllerFactionKey === faction)
        count++;
    }
    return count;
  };
  while (controls.size < model.graph.vertices.length) {
    run.tick();
    const rows = model.graph.vertices
      .filter((v) => !controls.has(v.roomKey))
      .map((v) => {
        run.tick();
        const eligible = factions.filter((f) => {
            run.tick();
            run.metrics.expansionCandidates++;
            return byFaction.get(f.key)!.eligible.has(v.roomKey);
          }),
          choices = eligible.map((f) => {
            const d = distances.get(f.key)!.get(v.roomKey),
              neighbors = ownNeighbors(v.roomKey, f.key),
              size = sizes.get(f.key)!;
            const score =
              preference === "compact"
                ? (d ?? 100000000) - 20 * neighbors
                : preference === "distributed"
                  ? size * 1000 - (d ?? 100000)
                  : size * 30 + (d ?? 100000000) - 10 * neighbors;
            return { f, d, neighbors, score };
          });
        choices.sort(
          (a, b) => a.score - b.score || compareIds(a.f.key, b.f.key),
        );
        return { v, choices, frontier: choices.some((c) => c.neighbors > 0) };
      });
    rows.sort(
      (a, b) =>
        Number(b.frontier) - Number(a.frontier) ||
        a.choices.length - b.choices.length ||
        (a.choices[0]?.score ?? 0) - (b.choices[0]?.score ?? 0) ||
        tie.get(a.v.roomKey)! - tie.get(b.v.roomKey)!,
    );
    const { v, choices } = rows[0];
    let control: PlannedRoomControl;
    const first = choices[0],
      second = choices[1];
    if (!first || (config.allowUnclaimedRooms && first.d === undefined))
      control = { roomKey: v.roomKey, status: "unclaimed" };
    else if (
      config.allowContestedRooms &&
      second &&
      first.neighbors > 0 &&
      second.neighbors > 0 &&
      first.d !== undefined &&
      first.d === second.d &&
      randomInt(contestedRng, 0, 1) === 0
    )
      control = {
        roomKey: v.roomKey,
        status: "contested",
        contenderFactionKeys: [first.f.key, second.f.key].sort(compareIds),
      };
    else
      control = {
        roomKey: v.roomKey,
        status: "controlled",
        controllerFactionKey: first.f.key,
      };
    if (
      control.status === "unclaimed" &&
      config.enabled &&
      !config.allowUnclaimedRooms
    )
      throw new FactionStop(
        "search-exhausted",
        factionIssue(
          "FACTION_ROOM_UNASSIGNED",
          "適合Factionを割り当てられません。",
        ),
      );
    controls.set(v.roomKey, control);
    run.metrics.roomAssignmentAttempts++;
    if (control.status === "controlled")
      sizes.set(
        control.controllerFactionKey,
        sizes.get(control.controllerFactionKey)! + v.occupiedCellCount,
      );
  }
  repairTerritories(model, factions, controls, run);
  return [...controls.values()];
}

/** Recompute every connectivity check; no search cache or budget is restored by a repair. */
export function repairTerritories(
  model: FactionModel,
  factions: PlannedFaction[],
  controls: Map<string, PlannedRoomControl>,
  run: FactionRun,
): void {
  const seeds = new Set(factions.flatMap((f) => f.territorySeedRoomKeys)),
    byFaction = new Map(
      factions.map((f) => [
        f.key,
        model.candidates.find(
          (c) => c.definition.id === f.factionDefinitionId,
        )!,
      ]),
    );
  const ownNeighbors = (room: string, faction: string) => {
    let count = 0;
    for (const e of model.adjacency.get(room)!) {
      run.tick();
      const c = controls.get(e.roomKey);
      if (c?.status === "controlled" && c.controllerFactionKey === faction)
        count++;
    }
    return count;
  };
  // Two bounded passes. A move must strictly lower the stated local energy and not split the donor.
  if (model.context.settings.factions.territoryPreference !== "distributed")
    for (let pass = 0; pass < FACTION_LIMITS.repairPasses; pass++)
      for (const v of model.graph.vertices) {
        run.tick();
        const current = controls.get(v.roomKey)!;
        if (seeds.has(v.roomKey) || current.status !== "controlled") continue;
        const old = current.controllerFactionKey,
          oldNeighbors = ownNeighbors(v.roomKey, old);
        if (oldNeighbors > 0) continue;
        const donors = new Set(
            [...controls.values()]
              .filter(
                (c) =>
                  c.status === "controlled" && c.controllerFactionKey === old,
              )
              .map((c) => c.roomKey),
          ),
          before = territoryComponents(model, donors, run);
        donors.delete(v.roomKey);
        if (territoryComponents(model, donors, run) > before) continue;
        const candidates = factions
          .filter(
            (f) =>
              f.key !== old && byFaction.get(f.key)!.eligible.has(v.roomKey),
          )
          .map((f) => ({
            key: f.key,
            neighbors: ownNeighbors(v.roomKey, f.key),
          }))
          .filter((f) => f.neighbors > oldNeighbors)
          .sort(
            (a, b) => b.neighbors - a.neighbors || compareIds(a.key, b.key),
          );
        run.tick(factions.length);
        if (!candidates.length) continue;
        controls.set(v.roomKey, {
          roomKey: v.roomKey,
          status: "controlled",
          controllerFactionKey: candidates[0].key,
        });
        run.metrics.territoryRepairs++;
      }
}
