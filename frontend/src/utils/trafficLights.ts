import type { Road, TrafficLight } from '../types/simulation';

export type LightKind = 'single' | 'multiple';

export interface LightDirection {
  id: number;
  position: [number, number];
  incoming: boolean;
  outgoing: boolean;
}

export interface LightDirections {
  kind: LightKind;
  directions: LightDirection[];
}

export interface LightPhaseDraft {
  id: string;
  duration: string;
  pass: number[];
  to: number[];
}

export const MAX_LIGHT_CYCLE = 120;
const METERS_PER_DEGREE_LAT = 111320;
const DEFAULT_PHASE_DURATION = 30;

export function toPositionKey(position: [number, number]): string {
  return `${position[0]},${position[1]}`;
}

export function computeLightDirections(roads: Road[], lights: TrafficLight[]): Map<string, LightDirections> {
  const lightKeys = new Set(lights.map(light => toPositionKey(light.position)));
  const neighborsByKey = new Map<string, Map<string, LightDirection>>();

  for (const road of roads) {
    road.path.forEach((point, index) => {
      const key = toPositionKey(point);
      if (!lightKeys.has(key)) return;

      const neighbors = neighborsByKey.get(key) ?? new Map<string, LightDirection>();
      neighborsByKey.set(key, neighbors);
      addNeighbor(neighbors, key, road.path[index - 1], road.direction !== 'backward', road.direction !== 'forward');
      addNeighbor(neighbors, key, road.path[index + 1], road.direction !== 'forward', road.direction !== 'backward');
    });
  }

  const result = new Map<string, LightDirections>();
  for (const light of lights) {
    const directions = [...(neighborsByKey.get(toPositionKey(light.position))?.values() ?? [])]
      .sort((a, b) => getBearing(light.position, a.position) - getBearing(light.position, b.position))
      .map((direction, index) => ({ ...direction, id: index + 1 }));

    result.set(light.id, {
      kind: directions.length <= 2 ? 'single' : 'multiple',
      directions,
    });
  }

  return result;
}

export function getPhaseDirections(phase: LightPhaseDraft, directions: LightDirection[]): { pass: number[]; to: number[] } {
  return {
    pass: phase.pass.filter(id => directions.some(direction => direction.id === id && direction.incoming)),
    to: phase.to.filter(id => directions.some(direction => direction.id === id && direction.outgoing)),
  };
}

export function parseLightPhases(raw: unknown, directionsByLight: Map<string, LightDirections>): Map<string, LightPhaseDraft[]> {
  const result = new Map<string, LightPhaseDraft[]>();
  if (!Array.isArray(raw)) return result;

  for (const rawOption of raw) {
    const option = asRecord(rawOption);
    const lightId = asString(option?.['@id']);
    const light = lightId ? directionsByLight.get(lightId) : undefined;
    if (!option || !lightId || !light || !Array.isArray(option.directions) || !Array.isArray(option.phases)) continue;

    const idsByKey = new Map(light.directions.map(direction => [toPositionKey(direction.position), direction.id]));
    const ownIds = new Map<number, number>();
    for (const rawDirection of option.directions) {
      const direction = asRecord(rawDirection);
      const position = toLatLng(asRecord(direction?.geometry)?.coordinates);
      const id = position ? idsByKey.get(toPositionKey(position)) : undefined;
      if (id !== undefined) ownIds.set(Number(direction?.dirId), id);
    }

    const incomingIds = light.directions.filter(direction => direction.incoming).map(direction => direction.id);
    result.set(lightId, option.phases.map((rawPhase, index) => {
      const phase = asRecord(rawPhase);
      return {
        id: `phase-${lightId}-${index}`,
        duration: String(Number(phase?.duration) || DEFAULT_PHASE_DURATION),
        pass: readDirectionIds(phase?.pass, ownIds, incomingIds),
        to: readDirectionIds(phase?.to, ownIds, []),
      };
    }));
  }

  return result;
}

export function serializeTrafficLightOptions(
  lights: TrafficLight[],
  directionsByLight: Map<string, LightDirections>,
  phasesByLight: Map<string, LightPhaseDraft[]>,
): unknown[] {
  return lights.map(light => {
    const { kind, directions } = directionsByLight.get(light.id)!;
    const phases = phasesByLight.get(light.id) ?? [];
    return {
      '@id': light.id,
      type: kind,
      directions: directions.map(direction => ({
        dirId: direction.id,
        geometry: { type: 'Point', coordinates: [direction.position[1], direction.position[0]] },
      })),
      ...(phases.length > 0 ? {
        phases: phases.map(phase => {
          const { pass, to } = getPhaseDirections(phase, directions);
          return { duration: Number(phase.duration), pass, to: to.length > 0 ? to : [0] };
        }),
      } : {}),
    };
  });
}

function addNeighbor(
  neighbors: Map<string, LightDirection>,
  lightKey: string,
  point: [number, number] | undefined,
  incoming: boolean,
  outgoing: boolean,
) {
  if (!point || toPositionKey(point) === lightKey) return;
  const key = toPositionKey(point);
  const current = neighbors.get(key);
  neighbors.set(key, {
    id: 0,
    position: point,
    incoming: incoming || (current?.incoming ?? false),
    outgoing: outgoing || (current?.outgoing ?? false),
  });
}

function readDirectionIds(raw: unknown, ownIds: Map<number, number>, all: number[]): number[] {
  if (!Array.isArray(raw)) return [];
  if (raw.some(id => Number(id) === 0)) return all;
  const ids = raw.map(id => ownIds.get(Number(id))).filter((id): id is number => id !== undefined);
  return [...new Set(ids)];
}

function getBearing(origin: [number, number], target: [number, number]): number {
  const metersPerDegreeLng = METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180);
  const east = (target[1] - origin[1]) * metersPerDegreeLng;
  const north = (target[0] - origin[0]) * METERS_PER_DEGREE_LAT;
  const bearing = Math.atan2(east, north);
  return bearing < 0 ? bearing + 2 * Math.PI : bearing;
}

function toLatLng(coord: unknown): [number, number] | null {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lng = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
