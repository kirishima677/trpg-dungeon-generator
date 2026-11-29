import type {
  PlannedConnector,
  PlannedPieceCandidate,
} from "../composition/types";
import type { GeneratedConnectionType, GraphTick } from "./types";
/** Feasibility only. Matching identities stay local; Placement chooses actual ports. */
export function canAssignConnectors(
  requirements: readonly GeneratedConnectionType[],
  connectors: readonly Pick<PlannedConnector, "id" | "connectionTypes">[],
  tick: GraphTick = () => {},
): boolean {
  return canMatchDistinctRequirements(
    requirements,
    connectors,
    (requirement, connector) => connector.connectionTypes.includes(requirement),
    tick,
  );
}
/** Shared augmenting-path engine; Placement restricts each edge's port domain. */
export function canMatchDistinctRequirements<L, R extends { id: string }>(
  requirements: readonly L[],
  connectors: readonly R[],
  accepts: (requirement: L, connector: R) => boolean,
  tick: GraphTick = () => {},
): boolean {
  if (
    requirements.length > connectors.length ||
    connectors.length > 1024 ||
    requirements.length > 199
  )
    return false;
  const ids = new Set<string>();
  for (const c of connectors) {
    tick();
    if (ids.has(c.id)) return false;
    ids.add(c.id);
  }
  const owner = Array(connectors.length).fill(-1) as number[];
  const augment = (left: number, seen: Set<number>): boolean => {
    tick();
    for (let right = 0; right < connectors.length; right++) {
      tick();
      if (seen.has(right) || !accepts(requirements[left], connectors[right]))
        continue;
      seen.add(right);
      if (owner[right] === -1 || augment(owner[right], seen)) {
        owner[right] = left;
        return true;
      }
    }
    return false;
  };
  for (let i = 0; i < requirements.length; i++)
    if (!augment(i, new Set())) return false;
  return true;
}
export function filterMatchingPieces(
  pieces: readonly PlannedPieceCandidate[],
  requirements: readonly GeneratedConnectionType[],
  tick: GraphTick = () => {},
  onEvaluation: () => void = () => {},
): PlannedPieceCandidate[] {
  const result: PlannedPieceCandidate[] = [];
  for (const p of pieces) {
    tick();
    const variants = p.variants.filter((v) => {
      tick();
      onEvaluation();
      return (
        v.connectorCapacity >= requirements.length &&
        canAssignConnectors(requirements, v.connectors, tick)
      );
    });
    if (variants.length) result.push({ ...p, variants });
  }
  return result;
}
