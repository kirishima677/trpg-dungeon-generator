import type { Diagnostic } from '../../diagnostic';
import type { ContentDefinition, ContentKind } from '../../content';
import type { Piece, Rotation } from '../../types';
import type { RoomTheme } from '../../roomTheme';
import type { FactionDefinition } from '../../faction';
import type { EncounterTemplate } from '../../encounter/template';
import type { resolveRoomTheme } from '../../roomThemeResolver';
import type { resolveFaction } from '../../factionResolver';
import type { resolveEncounter } from '../../encounter/resolver';
import type { IntegerRange } from '../profile';

export type Feasibility =
  | "INVALID"
  | "PROVEN_IMPOSSIBLE"
  | "READY_FOR_SEARCH"
  | "NOT_EVALUATED";
export interface GenerationDiagnostic extends Omit<Diagnostic, "context"> {
  stage: "input-preparation" | "preflight" | "room-composition" | "dungeon-graph" | "room-placement" | "corridor-generation" | "faction-generation" | "encounter-entity-generation" | "scenario-generation" | "integrated-generation";
  state: Feasibility;
  context?: Record<string, string | number>;
}
export interface WeightedDefinition<T> {
  definition: T;
  weight: number;
}
export interface GenerationPieceCandidate extends WeightedDefinition<Piece> {
  rotations: Rotation[];
}
export interface GenerationRoomMaterials {
  pieces: GenerationPieceCandidate[];
  contents: Record<ContentKind, WeightedDefinition<ContentDefinition>[]>;
  requiredContents: ReturnType<typeof resolveRoomTheme>["requiredContents"];
}
export type GenerationRoomCandidate = GenerationRoomMaterials & {
  minCount: number;
  maxCount: number;
  weight: number;
} & ({ kind: "themed"; theme: RoomTheme } | { kind: "unthemed" });
export interface GenerationCandidates {
  rooms: GenerationRoomCandidate[];
  factions: (WeightedDefinition<FactionDefinition> & {
    resolution: ReturnType<typeof resolveFaction>;
  })[];
  encounters: (WeightedDefinition<EncounterTemplate> & {
    staticResolution: ReturnType<typeof resolveEncounter>;
  })[];
}
export interface GenerationPreflight {
  diagnostics: GenerationDiagnostic[];
  candidates: GenerationCandidates;
  effectiveRoomCount: IntegerRange;
  requiredRoomCount: number;
}
