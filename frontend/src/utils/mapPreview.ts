import { EMPTY_SIMULATION, parseFeatureCollectionModel } from './frameSimulation';
import { computeLightDirections, parseLightOptions, toPositionKey, type LightGroupDraft, type LightPhaseDraft } from './trafficLights';
import { getRoadSegments, parseRoadClosures } from './roadClosures';
import type { Road, Simulation, TrafficLight } from '../types/simulation';

export interface EntryNodeDraft {
  id: string;
  position: [number, number];
  sourcePriority: string;
  destinationPriority: string;
}

export interface MapPreview {
  simulation: Simulation;
  entryNodes: EntryNodeDraft[];
  lightPhases: Map<string, LightPhaseDraft[]>;
  lightGroups: LightGroupDraft[];
  roadClosures: Map<string, string>;
}

const DEFAULT_MAP_ZOOM = 16;
const ROAD_END_WEIGHTS: Record<string, number> = {
  motorway: 50,
  trunk: 50,
  primary: 40,
  secondary: 30,
  tertiary: 15,
  unclassified: 5,
  residential: 3,
  living_street: 1,
};

export function getRoadEndEntryNodes(roads: Road[]): { position: [number, number]; source: number; destination: number }[] {
  const ends = new Map<string, { position: [number, number]; neighbors: Set<string>; weight: number; incoming: boolean; outgoing: boolean }>();
  const visit = (point: [number, number], neighbor: [number, number] | undefined, road: Road, forward: boolean) => {
    if (!neighbor) return;
    const key = toPositionKey(point);
    const end = ends.get(key) ?? { position: point, neighbors: new Set<string>(), weight: 0, incoming: false, outgoing: false };
    ends.set(key, end);
    end.neighbors.add(toPositionKey(neighbor));
    end.weight = Math.max(end.weight, ROAD_END_WEIGHTS[(road.highway ?? '').replace('_link', '')] ?? 0);
    end.outgoing ||= road.direction === 'twoway' || (road.direction === 'forward') === forward;
    end.incoming ||= road.direction === 'twoway' || (road.direction === 'forward') !== forward;
  };
  for (const road of roads) {
    road.path.forEach((point, index) => {
      visit(point, road.path[index + 1], road, true);
      visit(point, road.path[index - 1], road, false);
    });
  }
  return [...ends.values()]
    .filter(end => end.neighbors.size === 1 && end.weight > 0)
    .map(end => ({ position: end.position, source: end.outgoing ? end.weight : 0, destination: end.incoming ? end.weight : 0 }));
}

export function buildMapPreview(raw: unknown, name: string): MapPreview | null {
  if (!raw || typeof raw !== 'object') return null;

  const root = raw as Record<string, unknown>;
  if (root.type !== 'FeatureCollection' || !Array.isArray(root.features)) return null;

  const model = parseFeatureCollectionModel(raw);
  const entryNodes = parseEntryNodes(root.entry_nodes);
  const lightDirections = computeLightDirections(model.roads, model.trafficLights);
  const lightOptions = parseLightOptions(root.traffic_lights, lightDirections);

  return {
    simulation: {
      metadata: {
        name,
        tickDurationMs: 1000,
        totalTicks: 0,
        startTime: '00:00:00',
        mapCenter: inferMapCenter(model.roads, model.trafficLights, entryNodes),
        mapZoom: DEFAULT_MAP_ZOOM,
        simSecondsPerTick: 1,
      },
      roads: model.roads,
      intersections: model.intersections,
      trafficLights: model.trafficLights,
      cars: [],
    },
    entryNodes,
    lightPhases: lightOptions.phases,
    lightGroups: lightOptions.groups,
    roadClosures: parseRoadClosures(root.events, getRoadSegments(model.roads)),
  };
}

function parseEntryNodes(raw: unknown): EntryNodeDraft[] {
  if (!Array.isArray(raw)) return [];

  return raw
    .map((entryNode, index) => {
      if (!entryNode || typeof entryNode !== 'object') return null;
      const node = entryNode as Record<string, unknown>;
      const geometry = node.geometry as Record<string, unknown> | undefined;
      const position = toLatLng(geometry?.coordinates);
      if (!position) return null;

      return {
        id: `entry-node-${index}`,
        position,
        sourcePriority: String(toNumber(node.source_priority, 10)),
        destinationPriority: String(toNumber(node.destination_priority, 10)),
      };
    })
    .filter((entryNode): entryNode is EntryNodeDraft => entryNode !== null);
}

function toLatLng(coord: unknown): [number, number] | null {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const lng = Number(coord[0]);
  const lat = Number(coord[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

function toNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function inferMapCenter(roads: Simulation['roads'], trafficLights: TrafficLight[], entryNodes: EntryNodeDraft[]): [number, number] {
  const firstRoad = roads.find(road => road.path.length > 0);
  if (firstRoad) {
    const sum = firstRoad.path.reduce(
      (acc, point) => {
        acc.lat += point[0];
        acc.lng += point[1];
        return acc;
      },
      { lat: 0, lng: 0 },
    );

    return [sum.lat / firstRoad.path.length, sum.lng / firstRoad.path.length];
  }

  if (trafficLights.length > 0) return trafficLights[0].position;

  if (entryNodes.length > 0) {
    const sum = entryNodes.reduce(
      (acc, node) => {
        acc.lat += node.position[0];
        acc.lng += node.position[1];
        return acc;
      },
      { lat: 0, lng: 0 },
    );

    return [sum.lat / entryNodes.length, sum.lng / entryNodes.length];
  }

  return EMPTY_SIMULATION.metadata.mapCenter;
}