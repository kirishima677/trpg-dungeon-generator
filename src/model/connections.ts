import type { Connection, ConnectorEndpoint, PlacedRoomInput as PlacedRoom } from './types';

/** Strict shape/size boundary; whether a saved route still fits an edited layout is evaluated by the router. */
export function normalizeFixedRoute(value:unknown): Connection['fixedRoute'] {
  if(value===undefined)return undefined;
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('確定経路の形式が不正です。');
  const r=value as Record<string,unknown>;
  if(r.version!=='1'||!['direct','cells'].includes(r.kind as string)||Object.keys(r).some(k=>!['version','kind',...(r.kind==='cells'?['cells']:[])].includes(k)))throw new Error('確定経路の版・種別が不正です。');
  if(r.kind==='direct')return {version:'1',kind:'direct'};
  if(!Array.isArray(r.cells)||!r.cells.length||r.cells.length>4096)throw new Error('確定経路は1〜4096セルです。');
  const seen=new Set<string>();
  const cells=r.cells.map((p:unknown)=>{
    if(!p||typeof p!=='object'||Array.isArray(p))throw new Error('経路セルが不正です。');
    const v=p as Record<string,unknown>;
    if(Object.keys(v).sort().join(',')!=='x,y'||!Number.isSafeInteger(v.x)||!Number.isSafeInteger(v.y)||Math.abs(v.x as number)>1000000||Math.abs(v.y as number)>1000000)throw new Error('経路セル座標が不正です。');
    const key=JSON.stringify([v.x,v.y]);if(seen.has(key))throw new Error('経路セルの重複です。');seen.add(key);
    return {x:v.x as number,y:v.y as number};
  });
  for(let i=1;i<cells.length;i++)if(Math.abs(cells[i].x-cells[i-1].x)+Math.abs(cells[i].y-cells[i-1].y)!==1)throw new Error('確定経路は連続した直交セルが必要です。');
  return {version:'1',kind:'cells',cells};
}

export function usesEndpoint(connection: Connection, endpoint: ConnectorEndpoint): boolean {
  return (connection.fromRoomId === endpoint.roomId && connection.fromConnectorId === endpoint.connectorId)
    || (connection.toRoomId === endpoint.roomId && connection.toConnectorId === endpoint.connectorId);
}

export function endpointExists(rooms: PlacedRoom[], endpoint: ConnectorEndpoint): boolean {
  return rooms.some(room => room.id === endpoint.roomId
    && room.piece.connectors.some(connector => connector.id === endpoint.connectorId));
}

/** One connection per endpoint. Manual connections need not face or touch. */
export function canConnect(
  rooms: PlacedRoom[],
  connections: Connection[],
  from: ConnectorEndpoint,
  to: ConnectorEndpoint,
): boolean {
  return from.roomId !== to.roomId
    && endpointExists(rooms, from) && endpointExists(rooms, to)
    && !connections.some(connection => usesEndpoint(connection, from) || usesEndpoint(connection, to));
}

export function isConnection(value: unknown): value is Connection {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return ['id', 'fromRoomId', 'fromConnectorId', 'toRoomId', 'toConnectorId']
    .every(key => typeof c[key] === 'string' && c[key] !== '')
    && ['corridor', 'door', 'stairs', 'secret'].includes(c.type as string);
}

/** Keep only valid logical data, never derived coordinates or SVG properties. */
export function normalizeConnections(rooms: PlacedRoom[], candidates: unknown[]): Connection[] {
  const result: Connection[] = [];
  for (const candidate of candidates) {
    if (!isConnection(candidate) || result.some(c => c.id === candidate.id)) continue;
    const { id, fromRoomId, fromConnectorId, toRoomId, toConnectorId, type } = candidate;
    if (!canConnect(rooms, result,
      { roomId: fromRoomId, connectorId: fromConnectorId },
      { roomId: toRoomId, connectorId: toConnectorId })) continue;
    const fixedRoute=normalizeFixedRoute(candidate.fixedRoute);
    result.push({ id, fromRoomId, fromConnectorId, toRoomId, toConnectorId, type, ...(fixedRoute?{fixedRoute}:{}) });
  }
  return result;
}
