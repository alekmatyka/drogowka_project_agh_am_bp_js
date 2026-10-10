import type { Road, TrafficLight } from '../types/simulation';

export type LightKind = 'single' | 'multiple';

export interface LightApproach {
  id: string;
  lightId: string;
  number: number;
  from: [number, number];
}

export interface LightApproaches {
  kind: LightKind;
  approaches: LightApproach[];
}

export interface LightPhaseDraft {
  id: string;
  duration: string;
  approachIds: string[];
}

export interface LightGroupDraft {
  id: string;
  lightIds: string[];
  phases: LightPhaseDraft[];
}

const METERS_PER_DEGREE_LAT = 111320;
const DEFAULT_PHASE_DURATION = 30;

export function toPositionKey(position: [number, number]): string {
  return `${position[0]},${position[1]}`;
}

export function computeLightApproaches(roads: Road[], lights: TrafficLight[]): Map<string, LightApproaches> {
  const lightKeys = new Set(lights.map(light => toPositionKey(light.position)));
  const neighborsByKey = new Map<string, Set<string>>();
  const ingoingByKey = new Map<string, Map<string, [number, number]>>();

  for (const road of roads) {
    road.path.forEach((point, index) => {
      const key = toPositionKey(point);
      if (!lightKeys.has(key)) return;

      const neighbors = neighborsByKey.get(key) ?? new Set<string>();
      const ingoing = ingoingByKey.get(key) ?? new Map<string, [number, number]>();
      neighborsByKey.set(key, neighbors);
      ingoingByKey.set(key, ingoing);

      const previous = road.path[index - 1];
      if (previous && toPositionKey(previous) !== key) {
        neighbors.add(toPositionKey(previous));
        if (road.direction !== 'backward') ingoing.set(toPositionKey(previous), previous);
      }

      const next = road.path[index + 1];
      if (next && toPositionKey(next) !== key) {
        neighbors.add(toPositionKey(next));
        if (road.direction !== 'forward') ingoing.set(toPositionKey(next), next);
      }
    });
  }

  const result = new Map<string, LightApproaches>();
  for (const light of lights) {
    const key = toPositionKey(light.position);
    const neighborCount = neighborsByKey.get(key)?.size ?? 0;
    const sources = [...(ingoingByKey.get(key)?.values() ?? [])]
      .map(from => ({ from, bearing: getBearing(light.position, from) }))
      .sort((a, b) => a.bearing - b.bearing);

    result.set(light.id, {
      kind: neighborCount <= 2 ? 'single' : 'multiple',
      approaches: sources.map(({ from }, index) => ({
        id: getApproachId(light.id, from),
        lightId: light.id,
        number: index + 1,
        from,
      })),
    });
  }

  return result;
}

export function parseLightGroups(raw: unknown, approachesByLight: Map<string, LightApproaches>): LightGroupDraft[] {
  if (!Array.isArray(raw)) return [];

  const groupedLightIds = new Set<string>();
  const groups: LightGroupDraft[] = [];

  raw.forEach((option, groupIndex) => {
    const group = asRecord(option);
    if (!group || group.type !== 'group' || !Array.isArray(group.nodes)) return;

    const lightIds: string[] = [];
    for (const node of group.nodes) {
      const id = asString(asRecord(node)?.id);
      if (!id || !approachesByLight.has(id) || groupedLightIds.has(id)) continue;
      groupedLightIds.add(id);
      lightIds.push(id);
    }
    if (lightIds.length === 0) return;

    const rawPhases = Array.isArray(group.phases) ? group.phases : [];
    const phases = rawPhases.map((rawPhase, phaseIndex) => {
      const phase = asRecord(rawPhase);
      const duration = Number(phase?.duration);
      const phaseNodes = Array.isArray(phase?.nodes) ? phase.nodes : [];
      const approachIds = phaseNodes.flatMap(rawNode => {
        const node = asRecord(rawNode);
        const lightId = asString(node?.id);
        if (!node || !lightId || !lightIds.includes(lightId)) return [];
        return parsePhaseApproachIds(node, lightId, approachesByLight.get(lightId)!);
      });

      return {
        id: `phase-${groupIndex}-${phaseIndex}`,
        duration: String(Number.isFinite(duration) ? duration : DEFAULT_PHASE_DURATION),
        approachIds: [...new Set(approachIds)],
      };
    });

    groups.push({ id: `group-${groupIndex}`, lightIds, phases });
  });

  return groups;
}

export function serializeTrafficLightOptions(
  raw: unknown,
  groups: LightGroupDraft[],
  approachesByLight: Map<string, LightApproaches>,
): unknown[] {
  const options = Array.isArray(raw) ? raw.filter(option => asRecord(option)?.type !== 'group') : [];

  for (const group of groups) {
    if (group.lightIds.length === 0 || group.phases.length === 0) continue;

    options.push({
      type: 'group',
      nodes: group.lightIds.map(id => ({ id, type: approachesByLight.get(id)?.kind ?? 'single' })),
      phases: group.phases.map(phase => ({
        duration: Number(phase.duration) || 0,
        nodes: group.lightIds.flatMap(id => {
          const light = approachesByLight.get(id);
          if (!light) return [];
          const from = light.approaches
            .filter(approach => phase.approachIds.includes(approach.id))
            .map(approach => [approach.from[1], approach.from[0]]);
          if (from.length === 0) return [];
          return light.kind === 'multiple' ? [{ id, phase: 0, from }] : [{ id, from }];
        }),
      })),
    });
  }

  return options;
}

function parsePhaseApproachIds(node: Record<string, unknown>, lightId: string, light: LightApproaches): string[] {
  if (Array.isArray(node.from)) {
    const existingIds = new Set(light.approaches.map(approach => approach.id));
    return node.from
      .map(coordinate => toLatLng(coordinate))
      .filter((position): position is [number, number] => position !== null)
      .map(position => getApproachId(lightId, position))
      .filter(id => existingIds.has(id));
  }

  if (light.kind === 'multiple' && !(Number(node.phase) > 0)) return [];
  return light.approaches.map(approach => approach.id);
}

function getApproachId(lightId: string, from: [number, number]): string {
  return `${lightId}|${toPositionKey(from)}`;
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
