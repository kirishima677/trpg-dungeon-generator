import assert from "node:assert/strict";
import {
  encounterLineFixture,
  generationEntry,
  generationContent,
} from "./encounterGenerationFixture";
import { generateEncountersAndEntities } from "../../src/model/generation/encounters";
import type { GenerationInputSnapshot } from "../../src/model/generation/snapshot";
export async function scenarioFixture(
  n = 4,
  change?: (input: GenerationInputSnapshot) => void,
  seed = "scenario-fixture",
) {
  const x = await encounterLineFixture(
      n,
      (i) => {
        i.encounters[0].entries.push(
          generationEntry("contact", "npc", true),
          generationEntry("treasure", "treasure", false),
        );
        change?.(i);
      },
      seed,
    ),
    e = await generateEncountersAndEntities(
      x.context,
      x.composition,
      x.graph,
      x.placement,
      x.corridors,
      x.factions,
    );
  assert.equal(e.status, "success", JSON.stringify(e));
  if (e.status !== "success") throw Error();
  return { ...x, contents: e.plan };
}
export const emptyScenarioFixture = (n = 4, seed = "empty-scenario") =>
  scenarioFixture(
    n,
    (i) => {
      i.profileSnapshot.factions.enabled = false;
      i.profileSnapshot.encounters.enabled = false;
      i.profileSnapshot.contents.generateOptionalContents = false;
    },
    seed,
  );
export { generationContent };
export async function scenarioFromLayout(
  x: Awaited<
    ReturnType<typeof import("./fixedRoutingFixture").fixedRoutingFixture>
  >,
) {
  const { generateCorridors } = await import(
    "../../src/model/generation/corridors"
  );
  const { generateFactionTerritories } = await import(
    "../../src/model/generation/factions"
  );
  const r = await generateCorridors(
    x.context,
    x.composition,
    x.graph,
    x.placement,
  );
  assert.equal(r.status, "success", JSON.stringify(r));
  if (r.status !== "success") throw Error();
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    r.plan,
  );
  assert.equal(f.status, "success");
  if (f.status !== "success") throw Error();
  const e = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    r.plan,
    f.plan,
  );
  assert.equal(e.status, "success");
  if (e.status !== "success") throw Error();
  return { ...x, corridors: r.plan, factions: f.plan, contents: e.plan };
}
export async function completeScenarioPipeline(
  input: GenerationInputSnapshot,
  seed: string,
) {
  const { factionPipeline } = await import("./factionGenerationFixture");
  const { generateFactionTerritories } = await import(
    "../../src/model/generation/factions"
  );
  const x = await factionPipeline(input, seed);
  if (x.stage !== "complete") return x;
  const f = await generateFactionTerritories(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
  );
  if (f.status !== "success")
    return { stage: "faction" as const, status: f.status };
  const e = await generateEncountersAndEntities(
    x.context,
    x.composition,
    x.graph,
    x.placement,
    x.corridors,
    f.plan,
  );
  if (e.status !== "success")
    return { stage: "encounter" as const, status: e.status };
  return { ...x, factions: f.plan, contents: e.plan };
}
export async function ruinedCastleInput() {
  const { sampleCompositionFixture, compositionPiece } = await import(
    "./compositionFixture"
  );
  const { enableFactionInput } = await import("./factionGenerationFixture");
  const { enableEncounterInput, generationEntry, generationRole } =
    await import("./encounterGenerationFixture");
  const input = sampleCompositionFixture(),
    p = input.profileSnapshot;
  enableFactionInput(input, 3);
  enableEncounterInput(input);
  input.dungeonThemeSnapshot!.name = "廃城";
  input.roomThemes.find((t) => t.name === "食堂")!.name = "中央広間";
  input.pieces = [compositionPiece("castle-room", 2, 2, 8)];
  for (const t of input.roomThemes)
    t.pieceSelection = {
      mode: "all",
      includePieceIds: [],
      excludePieceIds: [],
      tags: { allOf: [], anyOf: [], noneOf: [] },
    };
  p.scale.roomCount = { min: 8, max: 8 };
  for (const rule of p.roomComposition.roomThemeRules) {
    rule.minCount = 1;
    rule.maxCount = 1;
  }
  p.scale.maxMapWidthCells = 32;
  p.scale.maxMapHeightCells = 32;
  p.topology.additionalConnectionCount = { min: 2, max: 2 };
  p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
  p.limits.maxTotalWorkUnits = 1000000;
  p.factions.allowContestedRooms = true;
  ["残存騎士団", "盗賊団", "邪教団"].forEach(
    (name, i) => (input.factions[i].name = name),
  );
  input.factions[0].objectives = "城内に残る資料の保全。";
  input.factions[1].objectives = "城内での活動拠点の確保。";
  input.factions[2].objectives = "礼拝堂への立ち入り。";
  for (const c of input.contents) {
    if (c.kind === "npc") c.name = "城内の訪問者";
    if (c.kind === "monster") c.name = "武装した巡回者";
    if (c.kind === "treasure") c.name = "装飾された銀器";
  }
  const t = input.encounters[0];
  t.name = "巡回と訪問者";
  t.situation = "巡回者と訪問者が同じ部屋にいる。対立や協力の成立は未確定。";
  t.factionRoles = [
    generationRole("controller"),
    generationRole("visitor", "any-faction"),
  ];
  t.entries = [
    { ...generationEntry("guard"), factionRoleId: "controller" },
    { ...generationEntry("visitor", "npc"), factionRoleId: "visitor" },
    generationEntry("treasure", "treasure", false),
  ];
  return input;
}
export async function undergroundRuinsInput() {
  const { compositionFixture, compositionPiece } = await import(
    "./compositionFixture"
  );
  const { enableEncounterInput, generationEntry } = await import(
    "./encounterGenerationFixture"
  );
  const input = compositionFixture(),
    p = input.profileSnapshot;
  enableEncounterInput(input);
  p.factions.enabled = false;
  p.encounters.roomEncounterChance = 0.6;
  p.scale.roomCount = { min: 5, max: 5 };
  p.scale.maxMapWidthCells = 24;
  p.scale.maxMapHeightCells = 24;
  p.topology.additionalConnectionCount = { min: 1, max: 1 };
  p.topology.connectionTypeWeights = { corridor: 1, door: 1, secret: 100 };
  p.limits.maxTotalWorkUnits = 1000000;
  input.dungeonThemeSnapshot!.name = "地下遺跡";
  ["古代の広間", "崩壊区画", "保管室"].forEach(
    (name, i) => (input.roomThemes[i].name = name),
  );
  input.pieces = [compositionPiece("ruins-room", 2, 2, 8)];
  input.encounters[0].name = "遺跡の守護者";
  for (const c of input.contents) {
    if (c.kind === "monster") c.name = "遺跡の守護者";
    if (c.kind === "treasure") c.name = "刻印のある祭具";
    if (c.kind === "trap") c.name = "床の仕掛け";
  }
  input.encounters[0].entries = [
    generationEntry("guardian"),
    generationEntry("treasure", "treasure", false),
    generationEntry("trap", "trap", false),
  ];
  return input;
}
export async function bareExplorationInput() {
  const { compositionFixture } = await import("./compositionFixture");
  const input = compositionFixture(),
    p = input.profileSnapshot;
  delete input.dungeonThemeSnapshot;
  input.roomThemes = [];
  input.contents = [];
  input.factions = [];
  input.encounters = [];
  p.scale.roomCount = { min: 1, max: 1 };
  p.roomComposition.allowUnthemedRooms = true;
  p.roomComposition.defaultRoomThemeWeight = 0;
  p.roomComposition.unthemedRoomWeight = 1;
  p.factions.enabled = false;
  p.encounters.enabled = false;
  p.contents.generateOptionalContents = false;
  p.limits.maxTotalWorkUnits = 500000;
  return input;
}
