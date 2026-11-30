import type { Connection, PlacedRoom } from '../../../model/types';
import { connectionGeometry } from '../connectionGeometry';
import type { ConnectionGeometry } from '../connectionGeometry';
import { createOccupancyGrid } from './occupancyGrid';
import type { OccupancyGrid } from './occupancyGrid';
import { obstacleAvoidingRouter } from './obstacleAvoidingRouter';
import type { ConnectionRoute, RoutingResult } from './types';
import { connectorOutsideCell } from '../connectionGeometry';
import { generateCorridorCells } from '../corridor/corridorGeometry';
import { isDirectConnection, simplifyRoutePoints } from './routeUtils';

/** A saved route is authoritative while its endpoints and room occupancy still fit. Never invokes A*. */
export function resolveFixedConnectionRoute(connection: Connection, rooms: PlacedRoom[], grid: OccupancyGrid): RoutingResult | undefined {
  const saved=connection.fixedRoute, geometry=connectionGeometry(connection,rooms);
  if(!saved||!geometry)return undefined;
  if(saved.kind==='direct')return isDirectConnection(geometry)?{status:'success',route:{points:[{...geometry.from.position}]},method:'direct'}:undefined;
  const start=connectorOutsideCell(geometry.from),end=connectorOutsideCell(geometry.to),cells=saved.cells;
  if(!cells.length||cells[0].x!==start.x||cells[0].y!==start.y||cells.at(-1)!.x!==end.x||cells.at(-1)!.y!==end.y)return undefined;
  const route={points:simplifyRoutePoints([geometry.from.position,...cells.map(c=>({x:c.x+.5,y:c.y+.5})),geometry.to.position])};
  return generateCorridorCells(route,geometry,grid).status==='success'?{status:'success',route,method:'a-star'}:undefined;
}

export type { ConnectionRoute, RoutePoint, RoutingResult } from './types';

export type ConnectionRouter = (geometry: ConnectionGeometry) => ConnectionRoute;

/** Geometry -> routing boundary. A future router can use the same renderer. */
export function routeConnection(
  connection: Connection,
  rooms: PlacedRoom[],
  router?: ConnectionRouter,
): ConnectionRoute | null {
  if (!router) {
    const result = resolveConnectionRoute(connection, rooms);
    return result.status === 'success' ? result.route : null;
  }
  const geometry = connectionGeometry(connection, rooms);
  return geometry ? router(geometry) : null;
}

export function resolveConnectionRoute(
  connection: Connection, rooms: PlacedRoom[], grid: OccupancyGrid = createOccupancyGrid(rooms),
): RoutingResult {
  const geometry = connectionGeometry(connection, rooms);
  return resolveFixedConnectionRoute(connection,rooms,grid) ?? (geometry ? obstacleAvoidingRouter(geometry, grid) : { status: 'invalid', route: null });
}

/** One shared occupancy grid per room layout, not one per connection. */
export function routeConnections(
  connections: Connection[], rooms: PlacedRoom[], grid: OccupancyGrid = createOccupancyGrid(rooms),
): Map<string, RoutingResult> {
  return new Map(connections.map(connection => [connection.id, resolveConnectionRoute(connection, rooms, grid)]));
}
