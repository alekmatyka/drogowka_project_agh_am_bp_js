import type { Road, RoadClosure } from '../types/simulation';
import { getDistance } from './geo';
import { toPositionKey } from './trafficLights';

const CLOSE_EVENT_TYPE = 'CLOSE';
const MIN_START_TIME = 1;

export interface RoadSegment {
  id: string;
  path: [number, number][];
  nodes: [number, number][];
  roadIds: string[];
  length: number;
}

export function getRoadSegments(roads: Road[]): RoadSegment[] {
  const neighbors = new Map<string, Map<string, [number, number]>>();
  const edgeRoads = new Map<string, string>();
  const addNeighbor = (point: [number, number], neighbor: [number, number]) => {
    const key = toPositionKey(point);
    const current = neighbors.get(key) ?? new Map<string, [number, number]>();
    neighbors.set(key, current);
    current.set(toPositionKey(neighbor), neighbor);
  };

  for (const road of roads) {
    for (let index = 1; index < road.path.length; index += 1) {
      const from = road.path[index - 1];
      const to = road.path[index];
      if (toPositionKey(from) === toPositionKey(to)) continue;
      addNeighbor(from, to);
      addNeighbor(to, from);
      edgeRoads.set(getEdgeKey(from, to), road.id);
    }
  }

  const visited = new Set<string>();
  const extend = (path: [number, number][]) => {
    while (path.length < 2 || toPositionKey(path[path.length - 1]) !== toPositionKey(path[0])) {
      const last = path[path.length - 1];
      const around = neighbors.get(toPositionKey(last))!;
      if (around.size !== 2) return;
      const next = [...around.values()].find(point => toPositionKey(point) !== toPositionKey(path[path.length - 2]));
      if (!next || visited.has(getEdgeKey(last, next))) return;
      visited.add(getEdgeKey(last, next));
      path.push(next);
    }
  };

  const segments: RoadSegment[] = [];
  for (const road of roads) {
    for (let index = 1; index < road.path.length; index += 1) {
      const from = road.path[index - 1];
      const to = road.path[index];
      if (toPositionKey(from) === toPositionKey(to) || visited.has(getEdgeKey(from, to))) continue;
      visited.add(getEdgeKey(from, to));
      const forward: [number, number][] = [from, to];
      extend(forward);
      const backward: [number, number][] = [to, from];
      extend(backward);
      let path = [...backward.slice(2).reverse(), ...forward];
      if (toPositionKey(path[0]) > toPositionKey(path[path.length - 1])) path = path.reverse();

      const roadIds = new Set<string>();
      let length = 0;
      for (let step = 1; step < path.length; step += 1) {
        roadIds.add(edgeRoads.get(getEdgeKey(path[step - 1], path[step]))!);
        length += getDistance(path[step - 1], path[step]);
      }
      const nodes = path.filter((point, step) => (
        (step > 0 && step < path.length - 1) || neighbors.get(toPositionKey(point))!.size === 1
      ));
      segments.push({
        id: `${toPositionKey(path[0])}|${toPositionKey(path[path.length - 1])}`,
        path,
        nodes: nodes.length > 0 ? nodes : path,
        roadIds: [...roadIds],
        length,
      });
    }
  }

  const idCounts = new Map<string, number>();
  segments.forEach(segment => idCounts.set(segment.id, (idCounts.get(segment.id) ?? 0) + 1));
  return segments.map(segment => (
    (idCounts.get(segment.id) ?? 0) > 1 ? { ...segment, id: `${segment.id}|${toPositionKey(segment.path[1])}` } : segment
  ));
}

export function parseRoadClosures(raw: unknown, segments: RoadSegment[]): Map<string, string> {
  const closures = new Map<string, string>();
  if (!Array.isArray(raw)) return closures;

  for (const event of raw) {
    const closed = getClosedSegments(event, segments);
    if (!closed) continue;
    const startTime = Number((event as Record<string, unknown>).start_time);
    for (const segment of closed) {
      closures.set(segment.id, Number.isFinite(startTime) && startTime > MIN_START_TIME ? String(startTime) : '0');
    }
  }
  return closures;
}

// frame i is recorded after tick i + 1
export function getRoadClosureTicks(raw: unknown, roads: Road[]): RoadClosure[] {
  const segments = getRoadSegments(roads);
  const segmentsById = new Map(segments.map(segment => [segment.id, segment]));
  return [...parseRoadClosures(raw, segments)].map(([segmentId, time]) => ({
    segmentId,
    path: segmentsById.get(segmentId)!.path,
    startTick: Math.max(Number(time) - 1, 0),
  }));
}

export function serializeRoadClosures(raw: unknown, closures: Map<string, string>, segments: RoadSegment[]): unknown[] {
  const segmentsById = new Map(segments.map(segment => [segment.id, segment]));
  const otherEvents = Array.isArray(raw) ? raw.filter(event => !getClosedSegments(event, segments)) : [];
  const closeEvents = [...closures].flatMap(([segmentId, time]) => {
    const segment = segmentsById.get(segmentId);
    if (!segment) return [];
    return [{
      event_type: CLOSE_EVENT_TYPE,
      start_time: Math.max(MIN_START_TIME, Number(time) || 0),
      nodes: segment.nodes.map(point => ({ type: 'Point', coordinates: [point[1], point[0]] })),
    }];
  });
  return [...otherEvents, ...closeEvents];
}

export function countOtherEvents(raw: unknown, segments: RoadSegment[]): number {
  return Array.isArray(raw) ? raw.filter(event => !getClosedSegments(event, segments)).length : 0;
}

function getEdgeKey(a: [number, number], b: [number, number]): string {
  const keys = [toPositionKey(a), toPositionKey(b)].sort();
  return `${keys[0]}>${keys[1]}`;
}

function getClosedSegments(event: unknown, segments: RoadSegment[]): RoadSegment[] | null {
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

  const closed = segments.filter(segment => (
    segment.path.length > 2
      ? segment.path.slice(1, -1).some(point => keys.has(toPositionKey(point)))
      : segment.nodes.every(point => keys.has(toPositionKey(point)))
  ));
  const covered = new Set(closed.flatMap(segment => segment.path.map(toPositionKey)));
  return closed.length > 0 && [...keys].every(key => covered.has(key)) ? closed : null;
}
