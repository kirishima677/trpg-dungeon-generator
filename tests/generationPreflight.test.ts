import assert from "node:assert/strict";
import { test } from "node:test";
import { preflightGeneration } from "../src/model/generation/preflight";
import {
  generationProfileFixture,
  generationSnapshotFixture,
} from "./fixtures/generationFixture";
import { normalizeInputSnapshot } from "../src/model/generation/snapshot";
import { roomThemeFixture } from "./fixtures/roomThemeFixture";
import { themeFixture } from "./fixtures/themeFixture";
import { buildGenerationContext } from "../src/model/generation/context";
import { createGenerationRecipe } from "../src/model/generation/recipe";
const roomId = roomThemeFixture().id;
const run = (
  change: (
    p: ReturnType<typeof generationProfileFixture>,
    s: ReturnType<typeof generationSnapshotFixture>,
  ) => void,
) => {
  const p = generationProfileFixture(),
    s = structuredClone(generationSnapshotFixture(p));
  change(p, s);
  s.profileSnapshot = p;
  const { settingsOf } = profileFunctions;
  s.effectiveSettings = settingsOf(p);
  return preflightGeneration(normalizeInputSnapshot(s));
};
import * as profileFunctions from "../src/model/generation/profile";
const has = (r: ReturnType<typeof run>, code: string, severity = "error") =>
  assert.ok(
    r.diagnostics.some((d) => d.code === code && d.severity === severity),
    JSON.stringify(r.diagnostics),
  );
test("required min above original min adjusts effective minimum without rejecting a valid range", () => {
  const r = run((p) => {
    p.roomComposition.roomThemeRules = [
      { id: "required", roomThemeId: roomId, minCount: 6, weight: 0 },
    ];
  });
  assert.equal(r.effectiveRoomCount.min, 6);
  assert.equal(r.requiredRoomCount, 6);
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
  assert.equal(r.candidates.rooms.find((r) => r.kind === "themed")?.weight, 0);
});
test("mandatory rooms overflow maximum even when weights are zero", () =>
  has(
    run((p) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 9, weight: 0 },
      ];
    }),
    "REQUIRED_ROOM_COUNT_OVERFLOW",
  ));
test("required missing/excluded themes are errors while optional missing references are warnings and saveable", () => {
  has(
    run((p) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: "missing", minCount: 1, weight: 1 },
      ];
    }),
    "MISSING_ROOM_THEME",
  );
  const r = run((p) => {
    p.roomComposition.roomThemeRules = [
      { id: "r", roomThemeId: "missing", minCount: 0, weight: 1 },
    ];
    p.placement.pieceWeights = [{ definitionId: "deleted-piece", weight: 99 }];
  });
  has(r, "MISSING_ROOM_THEME", "warning");
  has(r, "MISSING_PIECE", "warning");
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
  has(
    run((p, s) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, weight: 1 },
      ];
      s.dungeonThemeSnapshot = themeFixture();
      s.dungeonThemeSnapshot.roomThemeSelection.mode = "none";
    }),
    "REQUIRED_ROOM_THEME_EXCLUDED",
  );
});
test("piece eligibility, zero weights, rotations and mandatory required content are respected", () => {
  has(
    run((p) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, weight: 0 },
      ];
      p.placement.defaultPieceWeight = 0;
    }),
    "REQUIRED_ROOM_THEME_WITHOUT_PIECE",
  );
  has(
    run((p, s) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, weight: 1 },
      ];
      s.roomThemes[0].pieceConstraints = { minWidth: 6 };
      p.placement.allowedRotations = [90];
    }),
    "REQUIRED_ROOM_THEME_WITHOUT_PIECE",
  );
  has(
    run((p, s) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, weight: 1 },
      ];
      s.contents = [];
    }),
    "REQUIRED_CONTENT_UNAVAILABLE",
  );
  const r = run((p, s) => {
    p.contents.generateOptionalContents = false;
    p.contents.contentWeights = s.contents.map((c) => ({
      definitionId: c.id,
      weight: 0,
    }));
    p.roomComposition.roomThemeRules = [
      { id: "r", roomThemeId: roomId, minCount: 1, weight: 1 },
    ];
  });
  assert.ok(
    r.candidates.rooms.find((r) => r.kind === "themed")?.requiredContents
      .length,
  );
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
});
test("positive weights never resurrect excluded pieces and empty themed pools do not silently become unthemed", () => {
  const r = run((p, s) => {
    p.roomComposition.allowUnthemedRooms = false;
    s.roomThemes[0].pieceSelection.mode = "none";
    p.placement.pieceWeights = [{ definitionId: s.pieces[0].id, weight: 999 }];
  });
  has(r, "ZERO_TOTAL_WEIGHT");
  assert.equal(r.candidates.rooms.length, 0);
});
test("room maximum counts and zero optional weights cannot fill an impossible room minimum", () => {
  has(
    run((p) => {
      p.roomComposition.allowUnthemedRooms = false;
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, maxCount: 2, weight: 1 },
      ];
    }),
    "INSUFFICIENT_ROOM_CANDIDATES",
  );
  has(
    run((p) => {
      p.roomComposition.allowUnthemedRooms = false;
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, weight: 0 },
      ];
    }),
    "ZERO_TOTAL_WEIGHT",
  );
});
test("connected graph necessary bounds reject degree one, excessive additional edges and secret-only backbone", () => {
  for (const change of [
    (p: ReturnType<typeof generationProfileFixture>) =>
      (p.topology.maxRoomDegree = 1),
    (p: ReturnType<typeof generationProfileFixture>) =>
      (p.topology.additionalConnectionCount = { min: 100, max: 100 }),
    (p: ReturnType<typeof generationProfileFixture>) =>
      (p.topology.connectionTypeWeights = { corridor: 0, door: 0, secret: 1 }),
  ])
    has(run(change), "INVALID_GRAPH_CONSTRAINT");
  const r = run((p) => {
    p.scale.roomCount = { min: 1, max: 1 };
    p.topology.maxRoomDegree = 1;
    p.topology.connectionTypeWeights = { corridor: 0, door: 0, secret: 1 };
  });
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
});
test("soft topology conflict warns without claiming impossibility or solving graph search", () => {
  const r = run((p) => {
    p.topology.additionalConnectionCount = { min: 1, max: 1 };
  });
  has(r, "SOFT_TOPOLOGY_CONFLICT", "warning");
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
  has(r, "GENERATION_FEASIBILITY_NOT_EVALUATED", "info");
});
test("required adjacency is directional, forbidden symmetric, and same-theme requires another room", () => {
  has(
    run((p) => {
      p.roomComposition.adjacencyRules = [
        {
          id: "r",
          sourceRoomThemeId: "a",
          targetRoomThemeId: "b",
          relation: "required",
        },
        {
          id: "f",
          sourceRoomThemeId: "b",
          targetRoomThemeId: "a",
          relation: "forbidden",
        },
      ];
    }),
    "CONFLICTING_ADJACENCY_RULE",
    "warning",
  );
  has(
    run((p) => {
      p.roomComposition.roomThemeRules = [
        { id: "r", roomThemeId: roomId, minCount: 1, maxCount: 1, weight: 1 },
      ];
      p.roomComposition.adjacencyRules = [
        {
          id: "same",
          sourceRoomThemeId: roomId,
          targetRoomThemeId: roomId,
          relation: "required",
        },
      ];
    }),
    "ADJACENCY_TARGET_UNAVAILABLE",
  );
  const r = run((p) => {
    p.roomComposition.adjacencyRules = [
      {
        id: "r",
        sourceRoomThemeId: "not-required",
        targetRoomThemeId: "missing",
        relation: "required",
      },
    ];
  });
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
});
test("factions require distinct eligible positive-weight definitions; disabled stages skip availability checks", () => {
  has(
    run((p) => {
      p.factions.enabled = true;
      p.factions.factionCount = { min: 2, max: 2 };
    }),
    "INSUFFICIENT_FACTION_CANDIDATES",
  );
  has(
    run((p) => {
      p.factions.enabled = true;
      p.factions.defaultFactionWeight = 0;
    }),
    "ZERO_TOTAL_WEIGHT",
  );
  const r = run((p, s) => {
    p.factions.enabled = false;
    p.encounters.enabled = false;
    p.contents.generateOptionalContents = false;
    s.factions = [];
    s.encounters = [];
    s.contents = [];
    s.roomThemes = [];
  });
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
});
test("encounter candidates statically resolve entries, preserve required content despite optional toggle, and defer role/control conditions", () => {
  const r = run((p) => {
    p.encounters.enabled = true;
    p.contents.generateOptionalContents = false;
  });
  assert.equal(r.candidates.encounters.length, 1);
  assert.ok(!r.diagnostics.some((d) => d.severity === "error"));
  assert.equal(r.candidates.encounters[0].staticResolution.evaluated, false);
  has(r, "GENERATION_FEASIBILITY_NOT_EVALUATED", "info");
  has(
    run((p, s) => {
      p.encounters.enabled = true;
      s.contents = [];
    }),
    "ZERO_TOTAL_WEIGHT", "warning",
  );
  has(
    run((p) => {
      p.encounters.enabled = true;
      p.encounters.encountersPerSelectedRoom = { min: 2, max: 2 };
    }),
    "INSUFFICIENT_ENCOUNTER_CANDIDATES", "warning",
  );
});
test("eligible total weights are bounded independently of each valid individual weight", () => {
  has(
    run((p) => {
      p.placement.defaultPieceWeight = 2 ** 32;
    }),
    "TOTAL_WEIGHT_OVERFLOW",
  );
  const r = run((p) => {
    p.roomComposition.allowUnthemedRooms = false;
    p.placement.defaultPieceWeight = 0;
  });
  has(r, "ZERO_TOTAL_WEIGHT");
});
test("proven area impossibility fails while warnings alone return ready with no generated document", async () => {
  has(
    run((p) => {
      p.scale.maxTotalOccupiedRoomCells = 1;
    }),
    "ROOM_AREA_OVERFLOW",
  );
  const s = generationSnapshotFixture(),
    result = await buildGenerationContext(
      await createGenerationRecipe(s, "preflight"),
    );
  assert.equal(result.status, "ready");
  assert.ok(!("dungeon" in result));
  assert.ok(result.diagnostics.some((d) => d.state === "NOT_EVALUATED"));
});
