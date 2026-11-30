import { compareIds, deepFreeze } from './canonical';
import type { GenerationInputSnapshot } from './snapshot';
import type { GenerationPreflight } from './preflight/types';
import { createPreflightReporter } from './preflight/diagnostics';
import { checkWeightReferences } from './preflight/selection';
import { buildRoomCandidates } from './preflight/rooms';
import { checkPreflightConstraints } from './preflight/constraints';
import { buildFactionCandidates, buildEncounterCandidates } from './preflight/population';
export type {
  Feasibility, GenerationDiagnostic, WeightedDefinition, GenerationPieceCandidate,
  GenerationRoomMaterials, GenerationRoomCandidate, GenerationCandidates, GenerationPreflight,
} from './preflight/types';

/** Necessary conditions only. The ordered phases deliberately contain no search. */
export function preflightGeneration(snapshot: GenerationInputSnapshot): GenerationPreflight {
  const reporter = createPreflightReporter();
  const { report, diagnostics } = reporter;
  checkWeightReferences(snapshot, report);
  const { rooms, effectiveRoomCount, requiredRoomCount, capacity } = buildRoomCandidates(snapshot, reporter);
  checkPreflightConstraints(snapshot, { rooms, effectiveRoomCount, requiredRoomCount, capacity }, reporter);
  const factions = buildFactionCandidates(snapshot, rooms, reporter);
  const encounters = buildEncounterCandidates(snapshot, reporter);
  report(
    "GENERATION_FEASIBILITY_NOT_EVALUATED",
    "隣接規則の同時成立、物理配置、間隔、接続口、通路長・合流、勢力領域、EncounterのRoom Theme・Role・支配状態・接続条件、配置後のEntity上限は後続の探索で評価します。",
    "info",
    "NOT_EVALUATED",
  );
  if (!diagnostics.some((d) => d.severity === "error"))
    report(
      "READY_FOR_SEARCH",
      "既知の事前条件を満たしています。ダンジョンの生成成功を保証するものではありません。",
      "info",
      "READY_FOR_SEARCH",
    );
  // Stable diagnostic and candidate order is part of this generator version.
  diagnostics.sort((a, b) =>
    compareIds(
      `${a.code}:${JSON.stringify(a.context ?? {})}:${a.message}`,
      `${b.code}:${JSON.stringify(b.context ?? {})}:${b.message}`,
    ),
  );
  return deepFreeze({ diagnostics, candidates: { rooms, factions, encounters }, effectiveRoomCount, requiredRoomCount });
}
