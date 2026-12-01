import type { DefinitionWeight } from '../profile';
import type { GenerationInputSnapshot } from '../snapshot';
import type { PreflightReporter } from './diagnostics';

export const weightFor = (
  id: string,
  overrides: readonly DefinitionWeight[],
  fallback: number,
) => overrides.find((w) => w.definitionId === id)?.weight ?? fallback;


export function checkWeightReferences(
  snapshot: GenerationInputSnapshot,
  report: PreflightReporter['report'],
): void {
  const s = snapshot.effectiveSettings;
  const unresolved = (
    values: readonly DefinitionWeight[],
    library: readonly { id: string }[],
    kind: string,
  ) => {
    for (const v of values)
      if (!library.some((d) => d.id === v.definitionId))
        report(
          `MISSING_${kind}`,
          `${kind}の重み参照「${v.definitionId}」が未解決です。`,
          "warning",
          "INVALID",
          { definitionId: v.definitionId },
        );
  };
  unresolved(s.placement.pieceWeights, snapshot.pieces, "PIECE");
  unresolved(s.factions.factionWeights, snapshot.factions, "FACTION");
  unresolved(s.encounters.encounterWeights, snapshot.encounters, "ENCOUNTER");
  unresolved(s.contents.contentWeights, snapshot.contents, "CONTENT");
}
