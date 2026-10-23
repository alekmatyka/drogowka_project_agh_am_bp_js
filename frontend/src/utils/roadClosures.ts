import type { Road, RoadClosure } from '../types/simulation';
import { toPositionKey } from './trafficLights';

const CLOSE_EVENT_TYPE = 'CLOSE';
const MIN_START_TIME = 1;

export function getClosableNodes(roads: Road[]): Map<string, [number, number][]> {
  const roadCountByKey = new Map<string, number>();
  for (const road of roads) {
    for (const key of new Set(road.path.map(toPositionKey))) {
      roadCountByKey.set(key, (roadCountByKey.get(key) ?? 0) + 1);
    }
  }

  const closable = new Map<string, [number, number][]>();
  for (const road of roads) {
    const seen = new Set<string>();
    closable.set(road.id, road.path.filter(point => {
      const key = toPositionKey(point);
      if (seen.has(key) || roadCountByKey.get(key) !== 1) return false;
      seen.add(key);
      return true;
    }));
  }
  return closable;
}

export function parseRoadClosures(raw: unknown, closableNodes: Map<string, [number, number][]>): Map<string, string> {
  const closures = new Map<string, string>();
  if (!Array.isArray(raw)) return closures;

  for (const event of raw) {
    const roadId = getClosedRoadId(event, closableNodes);
    if (!roadId) continue;
    const startTime = Number((event as Record<string, unknown>).start_time);
    closures.set(roadId, Number.isFinite(startTime) && startTime > MIN_START_TIME ? String(startTime) : '0');
  }
  return closures;
}

// frame i is recorded after tick i + 1
export function getRoadClosureTicks(raw: unknown, roads: Road[]): RoadClosure[] {
  return [...parseRoadClosures(raw, getClosableNodes(roads))].map(([roadId, time]) => ({
    roadId,
    startTick: Math.max(Number(time) - 1, 0),
  }));
}

export function serializeRoadClosures(
  raw: unknown,
  closures: Map<string, string>,
  roads: Road[],
): unknown[] {
  const closableNodes = getClosableNodes(roads);
  const roadsById = new Map(roads.map(road => [road.id, road] as const));
  const otherEvents = Array.isArray(raw) ? raw.filter(event => !getClosedRoadId(event, closableNodes)) : [];
  const closeEvents = [...closures].flatMap(([roadId, time]) => {
    const road = roadsById.get(roadId);
    if (!road || road.path.length === 0 || (closableNodes.get(roadId)?.length ?? 0) === 0) return [];
    return [{
      event_type: CLOSE_EVENT_TYPE,
      start_time: Math.max(MIN_START_TIME, Number(time) || 0),
      nodes: road.path.map(point => ({ type: 'Point', coordinates: [point[1], point[0]] })),
    }];
  });
  return [...otherEvents, ...closeEvents];
}

export function countOtherEvents(raw: unknown, closableNodes: Map<string, [number, number][]>): number {
  return Array.isArray(raw) ? raw.filter(event => !getClosedRoadId(event, closableNodes)).length : 0;
}

function getClosedRoadId(event: unknown, closableNodes: Map<string, [number, number][]>): string | null {
  if (!event || typeof event !== 'object') return null;
  const e = event as Record<string, unknown>;
  if (e.event_type !== CLOSE_EVENT_TYPE || !Array.isArray(e.nodes)) return null;

  const keys = new Set<string>();
  for (const node of e.nodes) {
    const coordinates = node && typeof node === 'object' ? (node as Record<string, unknown>).coordinates : null;
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
    keys.add(toPositionKey([Number(coordinates[1]), Number(coordinates[0])]));
  }
  if (keys.size === 0) return null;

  // Preserve exact matching for legacy events, then recognize events with the full road path.
  for (const [roadId, nodes] of closableNodes) {
    if (nodes.length === keys.size && nodes.every(point => keys.has(toPositionKey(point)))) return roadId;
  }
  for (const [roadId, nodes] of closableNodes) {
    if (nodes.length > 0 && nodes.every(point => keys.has(toPositionKey(point)))) return roadId;
  }
  return null;
}
