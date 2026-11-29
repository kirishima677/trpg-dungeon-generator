import type {
  PlannedConnectionCandidates,
  ReferenceConnectorAssignment,
} from "./types";
import { compareIds } from "../canonical";
import type { PlacementRun } from "./runtime";
/** Global pair constraints need a CSP, beyond independent room matchings. */
export function findConnectorAssignment(
  connections: readonly PlannedConnectionCandidates[],
  run: Pick<PlacementRun, "tick" | "backtrack" | "metrics">,
): ReferenceConnectorAssignment[] | undefined {
  const assigned = new Map<number, ReferenceConnectorAssignment>(),
    used = new Set<string>();
  const port = (room: string, id: string) => JSON.stringify([room, id]);
  const available = (i: number) =>
    connections[i].candidates.filter((pair) => {
      run.tick();
      return (
        !used.has(port(connections[i].sourceRoomKey, pair.sourceConnectorId)) &&
        !used.has(port(connections[i].targetRoomKey, pair.targetConnectorId))
      );
    });
  type Frame = {
    index: number;
    pairs: PlannedConnectionCandidates["candidates"];
    cursor: number;
    chosen?: PlannedConnectionCandidates["candidates"][number];
  };
  const frames: Frame[] = [];
  let descend = true;
  while (true) {
    run.tick();
    if (descend) {
      run.metrics.connectorAssignmentSearchNodes++;
      if (assigned.size === connections.length)
        return [...assigned.values()].sort((a, b) =>
          compareIds(a.edgeKey, b.edgeKey),
        );
      let best: Frame | undefined;
      for (let i = 0; i < connections.length; i++) {
        run.tick();
        if (assigned.has(i)) continue;
        const pairs = available(i);
        if (
          !best ||
          pairs.length < best.pairs.length ||
          (pairs.length === best.pairs.length &&
            compareIds(
              connections[i].edgeKey,
              connections[best.index].edgeKey,
            ) < 0)
        )
          best = { index: i, pairs, cursor: 0 };
      }
      frames.push(best!);
      descend = false;
    }
    const frame = frames.at(-1);
    if (!frame) return undefined;
    const edge = connections[frame.index];
    if (frame.chosen) {
      used.delete(port(edge.sourceRoomKey, frame.chosen.sourceConnectorId));
      used.delete(port(edge.targetRoomKey, frame.chosen.targetConnectorId));
      assigned.delete(frame.index);
      frame.chosen = undefined;
      run.backtrack();
    }
    if (frame.cursor === frame.pairs.length) {
      frames.pop();
      continue;
    }
    run.tick();
    const pair = frame.pairs[frame.cursor++];
    frame.chosen = pair;
    used.add(port(edge.sourceRoomKey, pair.sourceConnectorId));
    used.add(port(edge.targetRoomKey, pair.targetConnectorId));
    assigned.set(frame.index, {
      edgeKey: edge.edgeKey,
      sourceConnectorId: pair.sourceConnectorId,
      targetConnectorId: pair.targetConnectorId,
    });
    descend = true;
  }
}
export function isReferenceAssignmentValid(
  connections: readonly PlannedConnectionCandidates[],
  assignment: readonly ReferenceConnectorAssignment[],
  tick: (units?: number) => void = () => {},
) {
  if (!Array.isArray(assignment) || assignment.length !== connections.length)
    return false;
  const edges = new Map(connections.map((e) => [e.edgeKey, e])),
    seen = new Set<string>(),
    ports = new Set<string>();
  for (const a of assignment) {
    tick();
    const e = edges.get(a.edgeKey);
    if (
      !e ||
      seen.has(a.edgeKey) ||
      !e.candidates.some((p) => {
        tick();
        return (
          p.sourceConnectorId === a.sourceConnectorId &&
          p.targetConnectorId === a.targetConnectorId
        );
      })
    )
      return false;
    seen.add(a.edgeKey);
    for (const [room, id] of [
      [e.sourceRoomKey, a.sourceConnectorId],
      [e.targetRoomKey, a.targetConnectorId],
    ]) {
      const key = JSON.stringify([room, id]);
      if (ports.has(key)) return false;
      ports.add(key);
    }
  }
  return true;
}
