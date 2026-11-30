import { generateRoomComposition } from "../composition";
import { generateDungeonGraph } from "../graph";
import { generateRoomPlacement } from "../placement";
import { generateCorridors } from "../corridors";
import { generateFactionTerritories } from "../factions";
import { generateEncountersAndEntities } from "../encounters";
import { composeScenario } from "../scenario";
import { GENERATION_STAGES } from "./types";
import type { StageExecutor } from "./types";
export const GENERATION_STAGE_REGISTRY = Object.freeze(
  GENERATION_STAGES.map((stage, index) =>
    Object.freeze({
      stage,
      dependencies: Object.freeze(GENERATION_STAGES.slice(0, index)),
      retryable: true,
    }),
  ),
);
export const executeGenerationStage: StageExecutor = async (stage, c, p, o) => {
  switch (stage) {
    case "composition":
      return generateRoomComposition(c, o);
    case "graph":
      return generateDungeonGraph(c, p.composition!, o);
    case "placement":
      return generateRoomPlacement(c, p.composition!, p.graph!, o);
    case "routing":
      return generateCorridors(c, p.composition!, p.graph!, p.placement!, o);
    case "faction":
      return generateFactionTerritories(
        c,
        p.composition!,
        p.graph!,
        p.placement!,
        p.routing!,
        o,
      );
    case "encounter-entity":
      return generateEncountersAndEntities(
        c,
        p.composition!,
        p.graph!,
        p.placement!,
        p.routing!,
        p.faction!,
        o,
      );
    case "scenario":
      return composeScenario(
        c,
        p.composition!,
        p.graph!,
        p.placement!,
        p.routing!,
        p.faction!,
        p["encounter-entity"]!,
        o,
      );
  }
};
