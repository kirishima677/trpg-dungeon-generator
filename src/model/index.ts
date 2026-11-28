export { DEFAULT_PIECES } from './pieceLibrary';
export { normalizeDungeonDocument } from './normalizeDungeon';
export type {
  Connector,
  ConnectorDirection,
  ConnectorKind,
  Connection,
  ConnectionType,
  ConnectorEndpoint,
  Piece,
  PieceShape,
  PlacedRoom,
  PlacedRoomInput,
  RoomInformation,
  Rotation,
  DungeonDocument,
  DungeonMeta,
  ExportEnvelope,
} from './types';
export type { EntityInstance, EntityVisibility, EntityEdits } from './entity';
export type { DungeonTheme, DungeonThemeDraft, DungeonThemeAssignment } from './dungeonTheme';
export type { RoomTheme, RoomThemeDraft, RoomThemeAssignment, RequiredContentEntry, RoomPieceConstraints } from './roomTheme';
export type { RoomThemeSelectionPolicy } from './themeSelection';
export type { RoomThemeEntityOrigin } from './entity';
export type { SelectionMode, TagSelectionCriteria, PieceSelectionPolicy, ContentKindSelection, ContentSelectionPolicy, SelectionResult, SelectionWarning } from './themeSelection';

export type { FactionDefinition, FactionDraft } from './faction';
export type { FactionInstance, FactionRelation, RoomFactionAssignment, FactionState, FactionEdits } from './factionState';
export type { FactionSelectionPolicy } from './themeSelection';

export type { EncounterSelectionPolicy, DungeonThemeSelectionPolicy } from './themeSelection';
export type { EncounterTemplate, EncounterTemplateDraft, EncounterApplicability, EncounterFactionRole, EncounterFactionRelationCondition, EncounterContentEntry } from './encounter/template';
export type { EncounterInstance, EncounterEdits } from './encounter/state';
export type { EncounterEntityOrigin, EntityOrigin } from './entity';
export {createDungeonDocument,createPlacedRoom,createConnection} from './dungeonFactory';
export {duplicateRoomDocument,deleteRoomDocument,deleteEncounterDocument} from './dungeonCommands';
export {validateDungeonDocument,assertDungeonDocument} from './dungeonValidation';
export type {DungeonValidationResult} from './dungeonValidation';
export type {Diagnostic} from './diagnostic';

export type {QuantitySpec} from './quantity';
