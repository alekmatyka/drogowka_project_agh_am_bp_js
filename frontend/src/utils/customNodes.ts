import type { Road } from '../types/simulation';
import { getDistance, toMetricVector } from './geo';

export interface CustomNode {
  id: string;
  roadId: string;
  roadPoint: [number, number];
  endPoint?: [number, number];
}

interface RoadProjection {
  roadId: string;
  segmentIndex: number;
  point: [number, number];
  distance: number;
}

const ROAD_NODE_MAX_DISTANCE_METERS = 12;
const VERTEX_SNAP_METERS = 2;

export function findNearestRoad(position: [number, number], roads: Road[]): RoadProjection | null {
  let nearest: RoadProjection | null = null;
  for (const road of roads) {
    const projection = projectOnPath(position, road.path);
    if (projection && (!nearest || projection.distance < nearest.distance)) nearest = { ...projection, roadId: road.id };
  }
  return nearest;
}

export function createCustomNode(id: string, position: [number, number], roads: Road[]): CustomNode | null {
  const nearest = findNearestRoad(position, roads);
  if (!nearest) return null;

  const path = roads.find(road => road.id === nearest.roadId)!.path;
  const vertex = [path[nearest.segmentIndex], path[nearest.segmentIndex + 1]]
    .find(point => getDistance(point, nearest.point) < VERTEX_SNAP_METERS);

  if (nearest.distance <= ROAD_NODE_MAX_DISTANCE_METERS) {
    return vertex ? null : { id, roadId: nearest.roadId, roadPoint: nearest.point };
  }
  return { id, roadId: nearest.roadId, roadPoint: vertex ?? nearest.point, endPoint: position };
}

export function applyCustomNodes(roads: Road[], nodes: CustomNode[]): Road[] {
  let result = roads;
  for (const node of nodes) {
    result = result.map(road => (road.id === node.roadId ? { ...road, path: insertPoint(road.path, node.roadPoint) } : road));
    if (node.endPoint) {
      result = [...result, { id: node.id, name: node.id, path: [node.roadPoint, node.endPoint], direction: 'twoway' }];
    }
  }
  return result;
}

export function getCustomNodePoints(node: CustomNode): [number, number][] {
  return node.endPoint ? [node.roadPoint, node.endPoint] : [node.roadPoint];
}

function insertPoint(path: [number, number][], point: [number, number]): [number, number][] {
  if (path.some(current => current[0] === point[0] && current[1] === point[1])) return path;
  const projection = projectOnPath(point, path);
  if (!projection) return path;
  return [...path.slice(0, projection.segmentIndex + 1), point, ...path.slice(projection.segmentIndex + 1)];
}

function projectOnPath(position: [number, number], path: [number, number][]): Omit<RoadProjection, 'roadId'> | null {
  let best: Omit<RoadProjection, 'roadId'> | null = null;
  for (let index = 0; index < path.length - 1; index++) {
    const start = path[index];
    const end = path[index + 1];
    const segment = toMetricVector(start, end);
    const target = toMetricVector(start, position);
    const lengthSquared = segment.x ** 2 + segment.y ** 2;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (target.x * segment.x + target.y * segment.y) / lengthSquared));
    const point: [number, number] = [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t];
    const distance = getDistance(position, point);
    if (!best || distance < best.distance) best = { segmentIndex: index, point, distance };
  }
  return best;
}
