import assert from "node:assert/strict";
import {
  bareExplorationInput,
  ruinedCastleInput,
  undergroundRuinsInput,
} from "./scenarioFixture";
import { createGenerationRecipe } from "../../src/model/generation/recipe";
import { settingsOf } from "../../src/model/generation/profile";
import { buildGenerationContext } from "../../src/model/generation/context";
import { generateDungeonCandidate } from "../../src/application/generation";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
export const integratedTime = "2026-11-30T00:00:00.000Z";
export async function integratedRuinsInput() {
  const input = await undergroundRuinsInput();
  const cells = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
  ];
  const directions = [
    "north",
    "north",
    "north",
    "west",
    "west",
    "west",
    "east",
    "south",
  ] as const;
  const positions = [
    cells[0],
    cells[1],
    cells[2],
    cells[0],
    cells[3],
    cells[4],
    cells[2],
    cells[4],
  ];
  input.pieces = [
    {
      id: "ruins-room",
      name: "屈曲した遺跡区画",
      shape: "custom",
      cells,
      connectors: directions.map((direction, i) => ({
        id: `ruins-port-${i}`,
        position: { ...positions[i] },
        direction,
        kind: "door",
        width: 1,
      })),
    },
  ];
  return input;
}
export async function integratedContext(
  input: GenerationInputSnapshot,
  seed: string,
) {
  input.effectiveSettings = settingsOf(input.profileSnapshot);
  const recipe = await createGenerationRecipe(input, seed),
    p = await buildGenerationContext(recipe);
  assert.equal(p.status, "ready", JSON.stringify(p));
  if (p.status !== "ready") throw Error();
  return p.context;
}
export async function integratedFixture(
  sample: "empty" | "castle" | "ruins" = "castle",
  prefix = "generated",
  change?: (input: GenerationInputSnapshot) => void,
) {
  const input = await (sample === "castle"
    ? ruinedCastleInput()
    : sample === "ruins"
      ? integratedRuinsInput()
      : bareExplorationInput());
  change?.(input);
  const context = await integratedContext(
    input,
    sample === "castle" ? "castle-5" : `${sample}-0`,
  );
  const r = await generateDungeonCandidate(context.recipe, {
    documentName: sample,
    clock: () => integratedTime,
    idFactory: (kind, key) =>
      `${prefix}-${kind}-${Buffer.from(key).toString("hex").slice(0, 85)}`,
  });
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  return { context, candidate: r.candidate, input };
}
