import type { Road, TrafficLight } from '../types/simulation';
import { toMetricVector } from './geo';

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
  durationMax?: string;
  pass: number[];
  to: number[];
}

export interface LightGroupPhaseDraft {
  id: string;
  duration: string;
  durationMax?: string;
  lights: Record<string, { pass: number[]; to: number[] }>;
}

export interface LightGroupDraft {
  id: string;
  lightIds: string[];
  phases: LightGroupPhaseDraft[];
}

export const MAX_LIGHT_CYCLE = 120;
const DEFAULT_PHASE_DURATION = 30;

export function getLightLabel(id: string): string {
  if (id.startsWith('node/')) return id.slice('node/'.length);
  if (id.startsWith('custom-light-')) return `nowe ${id.slice(-6)}`;
  return id;
}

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

export function getPhaseDirections(phase: { pass: number[]; to: number[] }, directions: LightDirection[]): { pass: number[]; to: number[] } {
  return {
    pass: phase.pass.filter(id => directions.some(direction => direction.id === id && direction.incoming)),
    to: phase.to.filter(id => directions.some(direction => direction.id === id && direction.outgoing)),
  };
}

export function getGroupLightPhases(group: LightGroupDraft, lightId: string): LightPhaseDraft[] {
  return group.phases.map(phase => ({
    id: phase.id,
    duration: phase.duration,
    durationMax: phase.durationMax,
    pass: phase.lights[lightId]?.pass ?? [],
    to: phase.lights[lightId]?.to ?? [],
  }));
}

export function parseLightOptions(
  raw: unknown,
  directionsByLight: Map<string, LightDirections>,
): { phases: Map<string, LightPhaseDraft[]>; groups: LightGroupDraft[] } {
  const phases = new Map<string, LightPhaseDraft[]>();
  const groups: LightGroupDraft[] = [];
  if (!Array.isArray(raw)) return { phases, groups };

  const ownIdsByLight = new Map<string, Map<number, number>>();
  for (const rawOption of raw) {
    const option = asRecord(rawOption);
    const lightId = asString(option?.['@id']);
    const light = lightId ? directionsByLight.get(lightId) : undefined;
    if (!option || !lightId || !light || !Array.isArray(option.directions)) continue;

    const idsByKey = new Map(light.directions.map(direction => [toPositionKey(direction.position), direction.id]));
    const ownIds = new Map<number, number>();
    for (const rawDirection of option.directions) {
      const direction = asRecord(rawDirection);
      const position = toLatLng(asRecord(direction?.geometry)?.coordinates);
      const id = position ? idsByKey.get(toPositionKey(position)) : undefined;
      if (id !== undefined) ownIds.set(Number(direction?.dirId), id);
    }
    ownIdsByLight.set(lightId, ownIds);
    if (!Array.isArray(option.phases)) continue;

    phases.set(lightId, option.phases.map((rawPhase, index) => {
      const phase = asRecord(rawPhase);
      return {
        id: `phase-${lightId}-${index}`,
        duration: readDuration(phase?.duration),
        durationMax: readDurationMax(phase?.duration_range),
        ...readMove(phase, ownIds, light),
      };
    }));
  }

  for (const rawOption of raw) {
    const option = asRecord(rawOption);
    if (option?.type !== 'group' || !Array.isArray(option.nodes) || !Array.isArray(option.phases)) continue;

    const lightIds = option.nodes
      .map(node => asString(asRecord(node)?.id))
      .filter((id): id is string => id !== undefined && directionsByLight.has(id) && !phases.has(id));
    if (lightIds.length === 0) continue;

    const groupId = `group-${groups.length}`;
    groups.push({
      id: groupId,
      lightIds,
      phases: option.phases.map((rawPhase, index) => {
        const phase = asRecord(rawPhase);
        const nodes = Array.isArray(phase?.nodes) ? phase.nodes.map(asRecord) : [];
        return {
          id: `${groupId}-phase-${index}`,
          duration: readDuration(phase?.duration),
          durationMax: readDurationMax(phase?.duration_range),
          lights: Object.fromEntries(lightIds.map(lightId => {
            const light = directionsByLight.get(lightId)!;
            const node = nodes.find(node => (node?.['@id'] ?? node?.id) === lightId);
            if (!node) return [lightId, { pass: [], to: [] }];
            // stary format grup: wymienione światło ma zielone
            if (!Array.isArray(node.phases)) return [lightId, { pass: getIncomingIds(light), to: [] }];
            return [lightId, readMove(asRecord(node.phases[0]), ownIdsByLight.get(lightId) ?? new Map(), light)];
          })),
        };
      }),
    });
  }

  return { phases, groups };
}

export function serializeTrafficLightOptions(
  lights: TrafficLight[],
  directionsByLight: Map<string, LightDirections>,
  phasesByLight: Map<string, LightPhaseDraft[]>,
  groups: LightGroupDraft[],
): unknown[] {
  const lightOptions = lights.map(light => {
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
        phases: phases.map(phase => ({ ...serializeDuration(phase), ...serializeMove(phase, directions) })),
      } : {}),
    };
  });

  const groupOptions = groups
    .filter(group => group.lightIds.length > 0 && group.phases.length > 0)
    .map(group => ({
      type: 'group',
      directions: [],
      nodes: group.lightIds.map(id => ({ id, type: directionsByLight.get(id)!.kind })),
      phases: group.phases.map(phase => ({
        ...serializeDuration(phase),
        nodes: group.lightIds.map(id => ({
          '@id': id,
          phases: [serializeMove(phase.lights[id] ?? { pass: [], to: [] }, directionsByLight.get(id)!.directions)],
        })),
      })),
    }));

  return [...lightOptions, ...groupOptions];
}

function serializeDuration(phase: { duration: string; durationMax?: string }) {
  const duration = Number(phase.duration);
  return phase.durationMax ? { duration, duration_range: [duration, Number(phase.durationMax)] } : { duration };
}

function serializeMove(move: { pass: number[]; to: number[] }, directions: LightDirection[]) {
  const { pass, to } = getPhaseDirections(move, directions);
  return { pass, to: to.length > 0 ? to : [0] };
}

function readMove(phase: Record<string, unknown> | null, ownIds: Map<number, number>, light: LightDirections) {
  return {
    pass: readDirectionIds(phase?.pass, ownIds, getIncomingIds(light)),
    to: readDirectionIds(phase?.to, ownIds, []),
  };
}

function readDuration(raw: unknown): string {
  return String(Number(raw) || DEFAULT_PHASE_DURATION);
}

function readDurationMax(raw: unknown): string {
  return Array.isArray(raw) && Number(raw[1]) > 0 ? String(Number(raw[1])) : '';
}

function getIncomingIds(light: LightDirections): number[] {
  return light.directions.filter(direction => direction.incoming).map(direction => direction.id);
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
  const { x, y } = toMetricVector(origin, target);
  const bearing = Math.atan2(x, y);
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
