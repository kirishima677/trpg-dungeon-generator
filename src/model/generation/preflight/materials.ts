import { CONTENT_KINDS } from '../../content';
import type { RoomTheme } from '../../roomTheme';
import { resolveRoomTheme } from '../../roomThemeResolver';
import { pieceBounds } from '../../../utils/geometry';
import type { GenerationInputSnapshot } from '../snapshot';
import type { GenerationRoomMaterials } from './types';
import type { PreflightReporter } from './diagnostics';
import { weightFor } from './selection';

export function resolveRoomMaterials(snapshot: GenerationInputSnapshot, reporter: PreflightReporter, room?: RoomTheme): GenerationRoomMaterials {
  const s = snapshot.effectiveSettings, theme = snapshot.dungeonThemeSnapshot;
  const { report, totalWeight } = reporter;

    const result = resolveRoomTheme({
      dungeonTheme: theme,
      roomTheme: room,
      pieces: snapshot.pieces,
      contents: snapshot.contents,
    });
    const pieces = result.pieceCandidates
      .map((v) => ({
        definition: v.piece,
        weight: weightFor(
          v.piece.id,
          s.placement.pieceWeights,
          s.placement.defaultPieceWeight,
        ),
        rotations: v.rotations.filter(
          (r) =>
            s.placement.allowedRotations.includes(r) &&
            pieceBounds(v.piece, r).w <= s.scale.maxMapWidthCells &&
            pieceBounds(v.piece, r).h <= s.scale.maxMapHeightCells,
        ),
      }))
      .filter((v) => v.rotations.length && v.weight > 0);
    totalWeight(pieces, room?.name ?? "未設定部屋のPiece");
    // The finite domain is exhaustive at compile time; evaluation still follows CONTENT_KINDS.
    const contents: GenerationRoomMaterials['contents'] = {
      monster: [], treasure: [], trap: [], object: [], npc: [], event: [],
    };
    for (const kind of CONTENT_KINDS) {
        const values = result.contentCandidates[kind].map((definition) => ({
          definition,
          weight: weightFor(
            definition.id,
            s.contents.contentWeights,
            s.contents.optionalContentsByKind[kind].defaultWeight,
          ),
        }));
        if (
          s.contents.generateOptionalContents &&
          s.contents.optionalContentsByKind[kind].enabled &&
          s.contents.optionalContentsByKind[kind].chancePerRoom > 0
        ) {
          const total = totalWeight(
            values,
            `${room?.name ?? "未設定部屋"}の${kind}`,
          );
          if (!total)
            report(
              values.length ? "ZERO_TOTAL_WEIGHT" : "EMPTY_OPTIONAL_CONTENT",
              `${room?.name ?? "未設定部屋"}: ${kind}の任意配置候補がありません。`,
            );
        }
      contents[kind] = values.filter(v => v.weight > 0);
    }
    // Required contents ignore optional generation weights and its enable flag.
    for (const w of result.warnings)
      if (w.scope !== "required")
        report(
          `MATERIAL_${w.code}`,
          `${room?.name ?? "未設定部屋"}: ${w.message}`,
          "warning",
          "INVALID",
          w.id ? { definitionId: w.id } : undefined,
        );
    return { pieces, contents, requiredContents: result.requiredContents };
}
