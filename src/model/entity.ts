import { v4 as uuid } from 'uuid';
import { normalizeContent, CONTENT_KINDS } from './content';
import type { ContentDefinition } from './content';

export type EntityVisibility = 'gm-only' | 'public';
export interface RoomThemeEntityOrigin { type: 'room-theme-required'; sourceRoomThemeId: string; requiredEntryId: string }
export interface EncounterEntityOrigin {type:'encounter';encounterInstanceId:string;entryId:string}
export interface OptionalGeneratedEntityOrigin {type:'optional-generated';generationRuleKey:ContentDefinition['kind'];slotIndex:number}
export type EntityOrigin=RoomThemeEntityOrigin|EncounterEntityOrigin|OptionalGeneratedEntityOrigin;
export interface EntityInstance {
  id: string; roomId: string; sourceContentId: string; contentSnapshot: ContentDefinition;
  quantity: number; customName: string; publicDescription: string; gmNotes: string; visibility: EntityVisibility;
  origin?: EntityOrigin; factionId?:string;
}
export type EntityEdits = Pick<EntityInstance, 'quantity' | 'customName' | 'publicDescription' | 'gmNotes' | 'visibility'>;
export const ENTITY_LIMITS = { perRoom: 50, total: 500, quantity: 1_000_000, name: 200, markdown: 20_000,
  snapshotBytes: 256 * 1024, totalBytes: 8 * 1024 * 1024, dungeonJsonBytes: 20 * 1024 * 1024 } as const;
function string(value: unknown, field: string, max: number, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new Error(`${field}は${max}文字以内の${required ? '空ではない' : ''}文字列で指定してください。`);
  return value;
}
function snapshot(value: unknown): ContentDefinition {
  const content = normalizeContent(value);
  if (new TextEncoder().encode(JSON.stringify(content)).length > ENTITY_LIMITS.snapshotBytes) throw new Error('Content Snapshotは256 KiBまでです。');
  return content;
}
/** Pure snapshot validation shared by generation; allocates no Entity ID. */
export { snapshot as normalizeEntityContentSnapshot };
export function normalizeEntityEdits(value: unknown): EntityEdits {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Entityの編集内容が不正です。');
  const raw = value as Record<string, unknown>;
  if (!Number.isSafeInteger(raw.quantity) || (raw.quantity as number) < 1 || (raw.quantity as number) > ENTITY_LIMITS.quantity) throw new Error(`数量は1〜${ENTITY_LIMITS.quantity}の整数で指定してください。`);
  if (raw.visibility !== 'gm-only' && raw.visibility !== 'public') throw new Error('Entityの公開範囲が不正です。');
  return { quantity: raw.quantity as number,
    customName: string(raw.customName, '個別名称', ENTITY_LIMITS.name), publicDescription: string(raw.publicDescription, '配置の公開説明', ENTITY_LIMITS.markdown),
    gmNotes: string(raw.gmNotes, '配置のGM専用情報', ENTITY_LIMITS.markdown), visibility: raw.visibility };
}
export function normalizeEntity(value: unknown, roomIds: ReadonlySet<string>): EntityInstance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Entityの形式が不正です。');
  const raw = value as Record<string, unknown>;
  const id = string(raw.id, 'Entity ID', 128, true), roomId = string(raw.roomId, '所属部屋ID', 128, true);
  if (!roomIds.has(roomId)) throw new Error('Entityの所属部屋が見つかりません。');
  const sourceContentId = string(raw.sourceContentId, '元のContent ID', 128, true);
  const contentSnapshot = snapshot(raw.contentSnapshot);
  if (contentSnapshot.id !== sourceContentId) throw new Error('元のContent IDとスナップショットが一致しません。');
  let origin: EntityOrigin | undefined;
  if (raw.origin !== undefined) {
    if (!raw.origin || typeof raw.origin !== 'object' || Array.isArray(raw.origin)) throw new Error('Entityの由来情報が不正です。');
    const o = raw.origin as Record<string, unknown>;
    if (o.type !== 'room-theme-required'&&o.type!=='encounter'&&o.type!=='optional-generated') throw new Error('Entityの由来種別が不正です。');
    if(o.type==='optional-generated') {
      if(!CONTENT_KINDS.includes(o.generationRuleKey as ContentDefinition['kind'])||!Number.isSafeInteger(o.slotIndex)||(o.slotIndex as number)<0||o.generationRuleKey!==contentSnapshot.kind)throw new Error('任意生成の由来が不正です。');
      origin={type:o.type,generationRuleKey:o.generationRuleKey as ContentDefinition['kind'],slotIndex:o.slotIndex as number};
    } else origin = o.type==='encounter'?{type:o.type,encounterInstanceId:string(o.encounterInstanceId,'Encounter Instance ID',128,true),entryId:string(o.entryId,'Encounter Entry ID',128,true)}:{ type: o.type, sourceRoomThemeId: string(o.sourceRoomThemeId, '由来Theme ID', 128, true), requiredEntryId: string(o.requiredEntryId, '必須構成項目ID', 128, true) };
  }
  const factionId=raw.factionId===undefined?undefined:string(raw.factionId,'所属勢力ID',128,true);
  if(factionId&&!['monster','npc'].includes(contentSnapshot.kind))throw new Error('勢力への所属はMonsterまたはNPCのみです。');
  return { id, roomId, sourceContentId, contentSnapshot, ...(factionId?{factionId}:{}), ...normalizeEntityEdits(raw), ...(origin ? { origin } : {}) };
}
export function checkEntityLimits(entities: readonly EntityInstance[]) {
  if (entities.length > ENTITY_LIMITS.total) throw new Error(`Entityはダンジョン全体で${ENTITY_LIMITS.total}件までです。`);
  const counts = new Map<string, number>(), ids = new Set<string>();
  for (const entity of entities) {
    if (ids.has(entity.id)) throw new Error('Entity IDが重複しています。');
    ids.add(entity.id);
    const count = (counts.get(entity.roomId) ?? 0) + 1; counts.set(entity.roomId, count);
    if (count > ENTITY_LIMITS.perRoom) throw new Error(`Entityは1部屋に${ENTITY_LIMITS.perRoom}件までです。`);
  }
  if (new TextEncoder().encode(JSON.stringify(entities)).length > ENTITY_LIMITS.totalBytes) throw new Error('Entity一覧は合計8 MiBまでです。');
}
/** Missing arrays are the compatibility path for pre-Entity documents, never for malformed arrays. */
export function normalizeEntities(values: unknown, rooms: readonly { id: string }[]): EntityInstance[] {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.length > ENTITY_LIMITS.total) throw new Error(`Entity一覧は${ENTITY_LIMITS.total}件までの配列で指定してください。`);
  const ids = new Set<string>(), roomIds = new Set(rooms.map(r => r.id));
  const entities = values.map(value => {
    const entity = normalizeEntity(value, roomIds);
    if (ids.has(entity.id)) throw new Error('Entity IDが重複しています。');
    ids.add(entity.id); return entity;
  });
  checkEntityLimits(entities); return entities;
}
export function createEntityInstance(roomId: string, content: ContentDefinition, rooms: readonly { id: string }[], quantity = 1, id = uuid()): EntityInstance {
  return normalizeEntity({ id, roomId, sourceContentId: content.id, contentSnapshot: content,
    quantity, customName: '', publicDescription: '', gmNotes: '', visibility: 'gm-only' }, new Set(rooms.map(r => r.id)));
}
export const entityDisplayName = (entity: EntityInstance) => entity.customName.trim() || entity.contentSnapshot.name;

export type EntityCommand =
  | { type: 'add'; roomId: string; content: ContentDefinition; quantity: number }
  | { type: 'edit'; id: string; edits: EntityEdits; factionId?:string|null }
  | { type: 'duplicate'; id: string }
  | { type: 'move'; id: string; roomId: string }
  | { type: 'delete'; id: string }
  | { type: 'refresh'; id: string; content: ContentDefinition };

/** Copy only the changed snapshot. Physical room/connection references stay outside this operation. */
export function applyEntityCommand(entities: readonly EntityInstance[], rooms: readonly { id: string }[], command: EntityCommand): EntityInstance[] | null {
  let result: EntityInstance[];
  if (command.type === 'add') result = [...entities, createEntityInstance(command.roomId, command.content, rooms, command.quantity)];
  else {
    const entity = entities.find(e => e.id === command.id);
    if (!entity) throw new Error('Entityが見つかりません。');
    if (command.type === 'delete') result = entities.filter(e => e.id !== entity.id);
    else if (command.type === 'duplicate') {
      const { origin: _origin, ...base } = entity;
      result = [...entities, normalizeEntity({ ...base, id: uuid() }, new Set(rooms.map(r => r.id)))];
    }
    else {
      if (command.type === 'refresh' && (command.content.id !== entity.sourceContentId || command.content.kind !== entity.contentSnapshot.kind)) throw new Error('元のIDまたは種別が異なります。Entityを再登録してください。');
      if (command.type === 'move' && !rooms.some(r => r.id === command.roomId)) throw new Error('Entityの所属部屋が見つかりません。');
      if (command.type === 'move' && command.roomId === entity.roomId) return null;
      const { origin: _origin, ...moved } = entity;
      const next = { ...(command.type === 'move' ? moved : entity), ...(command.type === 'edit' ? normalizeEntityEdits(command.edits)
        : command.type === 'move' ? { roomId: string(command.roomId, '所属部屋ID', 128, true) } : { contentSnapshot: snapshot(command.content) }) };
      if(command.type==='edit'&&command.factionId!==undefined) {
        if(command.factionId===null)delete next.factionId;else next.factionId=command.factionId;
      }
      const validated=normalizeEntity(next,new Set(rooms.map(r=>r.id)));
      if (JSON.stringify(validated) === JSON.stringify(entity)) return null;
      result = entities.map(e => e.id === entity.id ? {...validated,contentSnapshot:next.contentSnapshot} : e);
    }
  }
  checkEntityLimits(result); return result;
}

/** Only explicitly public placement descriptions may reach Player projection; never fall back to source metadata. */
export function explicitPublicDescription(value:Pick<EntityEdits,'visibility'|'publicDescription'>):string|undefined {
  return value.visibility==='public'&&value.publicDescription.trim()?value.publicDescription:undefined;
}
