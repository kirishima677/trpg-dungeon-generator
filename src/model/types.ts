import type {EncounterInstance} from './encounter/state';
import type { FactionState } from './factionState';
import type { EntityInstance } from './entity';
import type { DungeonThemeAssignment } from './dungeonTheme';
import type { RoomThemeAssignment } from './roomTheme';
// ─── Direction & Connector ───────────────────────────────────────────────────

export type ConnectorDirection = 'north' | 'south' | 'east' | 'west';
export type ConnectorKind = 'open' | 'door' | 'secret' | 'locked';

/**
 * A connection point on a piece.
 * `position` is relative to the piece's local grid origin (top-left = 0,0).
 */
export interface Connector {
  id: string;
  direction: ConnectorDirection;
  /** Width of the opening in grid cells */
  width: number;
  kind: ConnectorKind;
  /** Position in piece-local grid coordinates */
  position: { x: number; y: number };
}

// ─── Piece (template / library entry) ────────────────────────────────────────

export type PieceShape = 'rectangle' | 'l-shape' | 'corridor' | 'custom';

/**
 * A reusable piece template stored in the piece library.
 * `cells` lists every grid cell the piece occupies (piece-local coords).
 */
export interface Piece {
  id: string;
  name: string;
  shape: PieceShape;
  /** All grid cells occupied by this piece (piece-local coords) */
  cells: { x: number; y: number }[];
  connectors: Connector[];
  tags?: string[];
}

// ─── PlacedRoom (instance on the canvas) ────────────────────────────────────

export type Rotation = 0 | 90 | 180 | 270;

/** Scenario data belongs to one placed room, never to its Piece template. */
export interface RoomInformation {
  number: string;
  name: string;
  description: string;
  gmNotes: string;
  tags: string[];
}

/**
 * A piece placed on the dungeon canvas.
 */
export interface PlacedRoom {
  id: string;
  /** Reference to the Piece template id */
  pieceId: string;
  /** Snapshot of the piece at placement time */
  piece: Piece;
  /** Canvas position in grid coordinates (top-left cell of the bounding box) */
  position: { x: number; y: number };
  rotation: Rotation;
  information: RoomInformation;
  roomTheme?: RoomThemeAssignment;
}

/** Compatibility boundary for old documents and newly placed pieces. */
export type PlacedRoomInput = Omit<PlacedRoom, 'information'> & { information?: RoomInformation };

// Logical references only; display coordinates are derived from the rooms.
export type ConnectionType = 'corridor' | 'door' | 'stairs' | 'secret';

export interface ConnectorEndpoint {
  roomId: string;
  connectorId: string;
}

export interface Connection {
  id: string;
  fromRoomId: string;
  fromConnectorId: string;
  toRoomId: string;
  toConnectorId: string;
  type: ConnectionType;
  /** Versioned generated geometry. Invalidated by geometry edits; legacy links remain dynamically routed. */
  fixedRoute?: { version: '1'; kind: 'direct' } | { version: '1'; kind: 'cells'; cells: {x:number;y:number}[] };
}

// ─── DungeonDocument ─────────────────────────────────────────────────────────

export interface DungeonMeta {
  gridSize: number; // pixels per grid cell
  background?: string;
}

export interface DungeonDocument extends FactionState {
  id: string;
  name: string;
  /** Semantic version string, e.g. "1.0.0" */
  version: string;
  rooms: PlacedRoom[];
  connections: Connection[];
  entities: EntityInstance[];
  encounters:EncounterInstance[];
  theme?: DungeonThemeAssignment;
  markdown: string;
  meta: DungeonMeta;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

// ─── Export / Import envelope ─────────────────────────────────────────────────

export interface ExportEnvelope {
  /** Format identifier so importers can detect the file type */
  formatId: 'trpg-dungeon-generator';
  /** Schema version for forward-compat handling */
  schemaVersion: string;
  exportedAt: string;
  dungeon: DungeonDocument;
}
