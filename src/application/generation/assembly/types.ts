import type { DungeonDocument } from "../../../model/types";
import type { GenerationDiagnostic } from "../../../model/generation/preflight";
import type { GenerationWorkBudget } from "../../../model/generation/workBudget";
import type { GenerationProgressEvent } from "../../../model/generation/integrated";
export type GeneratedIdKind =
  | "document"
  | "room"
  | "connection"
  | "faction"
  | "relation"
  | "encounter"
  | "entity";
export type GenerationIdFactory = (
  kind: GeneratedIdKind,
  key: string,
) => string;
export interface GeneratedIdMapping {
  document: string;
  rooms: Record<string, string>;
  connections: Record<string, string>;
  factions: Record<string, string>;
  relations: Record<string, string>;
  encounters: Record<string, string>;
  entities: Record<string, string>;
}
export interface GeneratedScenarioDocuments {
  gmMarkdown: string;
  playerMarkdown: string;
}
export interface DocumentAssemblyOptions {
  documentName: string;
  idFactory?: GenerationIdFactory;
  clock?: () => string;
  budget?: GenerationWorkBudget;
  signal?: Pick<AbortSignal, "aborted">;
  onProgress?: (event: Readonly<GenerationProgressEvent>) => void;
}
export type DocumentAssemblyResult =
  | {
      status: "success";
      document: DungeonDocument;
      idMapping: GeneratedIdMapping;
      scenarioDocuments: GeneratedScenarioDocuments;
      workUnits: number;
      phaseWork: { assembly: number; validation: number };
    }
  | {
      status:
        | "invalid-plan"
        | "assembly-failed"
        | "budget-exceeded"
        | "cancelled";
      diagnostics: GenerationDiagnostic[];
      workUnits: number;
      phaseWork: { assembly: number; validation: number };
      failedStage?: "document-assembly" | "document-validation";
    };
