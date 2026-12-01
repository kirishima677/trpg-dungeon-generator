import type { DungeonDocument } from '../model/types';
import type { DungeonDocumentInput } from '../model/normalizeDungeon';
import { assertDungeonDocument } from '../model/dungeonValidation';
import { SCHEMA_VERSION } from '../model/dungeonSchema';

/** Pure save adapter. The caller supplies the current row inside its CAS transaction. */
export function normalizeMainEditorSnapshot(dungeon: DungeonDocumentInput, existing: DungeonDocument | undefined): DungeonDocument {
      // Older partial editor saves did not carry entities. Preserve the stored array and validate room references.
      const theme = Object.hasOwn(dungeon, 'theme') || dungeon.version === SCHEMA_VERSION ? dungeon.theme : existing?.theme;
      const rooms = dungeon.version === SCHEMA_VERSION ? dungeon.rooms : dungeon.rooms.map(room => Object.hasOwn(room, 'roomTheme') ? room : {
        ...room, roomTheme: existing?.rooms.find(r => r.id === room.id)?.roomTheme,
      });
      const legacy=dungeon.version!==SCHEMA_VERSION;
      const previousEntities=new Map(existing?.entities.map(e=>[e.id,e]));
      const entities=(dungeon.entities??existing?.entities??[]).map(e=>{
        const previous=previousEntities.get(e.id);
        const entity=legacy&&!Object.hasOwn(e,'factionId')&&previous?.factionId?{...e,factionId:previous.factionId}:e;
        return legacy&&!Object.hasOwn(e,'origin')&&previous?.origin?.type==='encounter'?{...entity,origin:previous.origin}:entity;
      });
      return assertDungeonDocument({ ...dungeon, rooms, entities, theme,encounters:dungeon.encounters===undefined&&legacy?existing?.encounters.filter(e=>rooms.some(r=>r.id===e.roomId)):dungeon.encounters,
        factions:dungeon.factions===undefined&&legacy?existing?.factions:dungeon.factions,factionRelations:dungeon.factionRelations===undefined&&legacy?existing?.factionRelations:dungeon.factionRelations,
        roomFactionAssignments:dungeon.roomFactionAssignments===undefined&&legacy?existing?.roomFactionAssignments.filter(a=>rooms.some(r=>r.id===a.roomId)):dungeon.roomFactionAssignments });
}
