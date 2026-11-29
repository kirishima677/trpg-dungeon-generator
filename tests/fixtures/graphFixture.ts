import { compositionFixture, compositionPiece } from "./compositionFixture";
import { settingsOf } from "../../src/model/generation/profile";

export function bottleneckGraphFixture() {
  const input = compositionFixture(),
    p = input.profileSnapshot;
  p.scale.roomCount = { min: 5, max: 5 };
  p.topology.additionalConnectionCount = { min: 0, max: 0 };
  p.limits.maxGraphAttempts = 2;
  p.roomComposition.defaultRoomThemeWeight = 0;
  p.roomComposition.roomThemeRules = ["a", "b", "c"].map((id) => ({
    id,
    roomThemeId: id,
    minCount: id === "c" ? 1 : 2,
    maxCount: id === "c" ? 1 : 2,
    weight: 0,
  }));
  p.roomComposition.adjacencyRules = [
    {
      id: "ab",
      sourceRoomThemeId: "a",
      targetRoomThemeId: "b",
      relation: "forbidden",
    },
  ];
  input.pieces = [
    compositionPiece("one", 1, 1, 1),
    compositionPiece("two", 1, 1, 2),
  ];
  for (const theme of input.roomThemes)
    theme.pieceSelection = {
      mode: "explicit",
      includePieceIds: [theme.id === "c" ? "one" : "two"],
      excludePieceIds: [],
      tags: { allOf: [], anyOf: [], noneOf: [] },
    };
  input.effectiveSettings = settingsOf(p);
  return input;
}
