import assert from "node:assert/strict";
import { newFaction, normalizeFaction } from "../../src/model/faction";
import { compositionTimestamp } from "./compositionFixture";
import { fixedRoutingFixture, singleCellPiece } from "./fixedRoutingFixture";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
import { generateCorridors } from "../../src/model/generation/corridors";
import { settingsOf } from "../../src/model/generation/profile";
import { createGenerationRecipe } from "../../src/model/generation/recipe";
import { buildGenerationContext } from "../../src/model/generation/context";
import { generateRoomComposition } from "../../src/model/generation/composition";
import { generateDungeonGraph } from "../../src/model/generation/graph";
import { generateRoomPlacement } from "../../src/model/generation/placement";
export function generationFaction(id: string, themes?: string[]) {
  const f = {
    ...newFaction(),
    id,
    name: id,
    createdAt: compositionTimestamp,
    updatedAt: compositionTimestamp,
  };
  f.roomThemeSelection.mode = themes ? "explicit" : "all";
  f.roomThemeSelection.includeRoomThemeIds = themes ?? [];
  f.memberSelection.monster.mode = "all";
  f.memberSelection.npc.mode = "all";
  return normalizeFaction(f);
}
export function enableFactionInput(input: GenerationInputSnapshot, count = 2) {
  input.factions = Array.from({ length: count }, (_, i) =>
    generationFaction(`faction-def-${i}`),
  );
  input.dungeonThemeSnapshot!.factionSelection.mode = "all";
  Object.assign(input.profileSnapshot.factions, {
    enabled: true,
    factionCount: { min: count, max: count },
    allowUnclaimedRooms: false,
    allowContestedRooms: false,
  });
}
export async function factionLineFixture(
  n = 6,
  change?: (input: GenerationInputSnapshot) => void,
  seed = "faction-line",
) {
  const x = await fixedRoutingFixture(
    Math.max(1, 2 * n - 1),
    1,
    Array.from({ length: n }, (_, i) => ({
      piece: singleCellPiece(`piece-${i}`, [
        ...(i ? ["west" as const] : []),
        ...(i + 1 < n ? ["east" as const] : []),
      ]),
      x: i * 2,
      y: 0,
    })),
    Array.from(
      { length: n - 1 },
      (_, i) => [i, i + 1, "corridor"] as [number, number, "corridor"],
    ),
    (p) => {
      p.limits.maxTotalWorkUnits = 10000000;
    },
    seed,
    (input) => {
      enableFactionInput(input, Math.min(n, 2));
      change?.(input);
    },
  );
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return { ...x, corridors: r.plan };
}
export async function factionPipeline(
  input: GenerationInputSnapshot,
  seed: string,
) {
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  const ready = await buildGenerationContext(
    await createGenerationRecipe(input, seed),
  );
  if (ready.status !== "ready")
    return {
      stage: "preparation",
      status: ready.status,
      diagnostics: ready.diagnostics,
    } as const;
  const context = ready.context,
    c = await generateRoomComposition(context);
  if (c.status !== "success")
    return { stage: "composition", status: c.status } as const;
  const g = await generateDungeonGraph(context, c.plan);
  if (g.status !== "success")
    return { stage: "graph", status: g.status } as const;
  const p = await generateRoomPlacement(context, c.plan, g.plan);
  if (p.status !== "success")
    return { stage: "placement", status: p.status } as const;
  const r = await generateCorridors(context, c.plan, g.plan, p.plan);
  if (r.status !== "success")
    return { stage: "routing", status: r.status } as const;
  return {
    stage: "complete",
    status: "success",
    context,
    composition: c.plan,
    graph: g.plan,
    placement: p.plan,
    corridors: r.plan,
  } as const;
}
