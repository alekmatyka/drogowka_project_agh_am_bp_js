import type {
  Car,
  CarSnapshot,
  Intersection,
  Road,
  RoadDirection,
  Simulation,
  TrafficLight,
  TrafficLightFrame,
  TrafficLightFrameLight,
} from '../types/simulation';
import { getRoadClosureTicks } from './roadClosures';

interface FrameCar {
  id: number | string;
  x: number;
  y: number;
  s: number;
  l?: number;
}

interface Frame {
  time: string;
  cars: FrameCar[];
}

interface FrameLight {
  x: number;
  y: number;
  green_x: number[];
  green_y: number[];
}

export interface FrameSimulation {
  simulationId: string;
  frames: Frame[];
  lights_frames?: Array<{
    time: string;
    lights: FrameLight[];
  }>;
  model?: unknown;
}

const DEFAULT_CENTER: [number, number] = [50.0647, 19.9238];
const ONEWAY_BY_DIRECTION: Record<RoadDirection, string> = {
  forward: 'yes',
  backward: '-1',
  twoway: 'no',
};

export const EMPTY_SIMULATION: Simulation = {
  metadata: {
    name: 'empty',
    tickDurationMs: 1000,
    totalTicks: 0,
    startTime: '00:00:00',
    mapCenter: DEFAULT_CENTER,
    mapZoom: 16,
    simSecondsPerTick: 1,
  },
  roads: [],
  intersections: [],
  trafficLights: [],
  cars: [],
};

export function isFrameSimulation(value: unknown): value is FrameSimulation {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return typeof obj.simulationId === 'string' && Array.isArray(obj.frames);
}

export function fromFrameSimulation(raw: FrameSimulation): Simulation {
  const model = parseFeatureCollectionModel(raw.model);
  const lightFrames = parseLightFrames(raw.lights_frames);
  const trafficLights = applyLightFramesToTrafficLights(model.trafficLights, lightFrames);
  const tickDurationMs = inferTickDurationMs(raw.frames);
  const startTime = formatStartTime(raw.frames[0]?.time);
  const cars = toCars(raw.frames);
  const totalTicks = Math.max(raw.frames.length - 1, 0);

  return {
    metadata: {
      name: raw.simulationId,
      tickDurationMs,
      totalTicks,
      startTime,
      mapCenter: inferMapCenter(raw.frames, model.roads, model.trafficLights),
      mapZoom: 16,
      simSecondsPerTick: tickDurationMs / 1000,
    },
    roads: model.roads,
    intersections: model.intersections,
    trafficLights,
    lightFrames,
    roadClosures: getRoadClosureTicks(asRecord(raw.model)?.events, model.roads),
    cars,
  };
}

function inferTickDurationMs(frames: Frame[]): number {
  if (frames.length < 2) return 1000;
  const t0 = Date.parse(frames[0].time);
  const t1 = Date.parse(frames[1].time);
  if (Number.isNaN(t0) || Number.isNaN(t1)) return 1000;
  const delta = t1 - t0;
  return delta > 0 ? delta : 1000;
}

function formatStartTime(isoTime: string | undefined): string {
  if (!isoTime) return '00:00:00';
  const d = new Date(isoTime);
  if (Number.isNaN(d.getTime())) return '00:00:00';
  const hh = d.getUTCHours().toString().padStart(2, '0');
  const mm = d.getUTCMinutes().toString().padStart(2, '0');
  const ss = d.getUTCSeconds().toString().padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function inferMapCenter(frames: Frame[], roads: Road[], trafficLights: TrafficLight[]): [number, number] {
  const firstWithCars = frames.find(frame => frame.cars.length > 0);
  if (!firstWithCars) {
    if (roads.length > 0 && roads[0].path.length > 0) {
      const points = roads[0].path;
      const sum = points.reduce(
        (acc, pt) => {
          acc.lat += pt[0];
          acc.lng += pt[1];
          return acc;
        },
        { lat: 0, lng: 0 },
      );
      return [sum.lat / points.length, sum.lng / points.length];
    }
    if (trafficLights.length > 0) return trafficLights[0].position;
    return DEFAULT_CENTER;
  }

  const sum = firstWithCars.cars.reduce(
    (acc, car) => {
      acc.lat += car.y;
      acc.lng += car.x;
      return acc;
    },
    { lat: 0, lng: 0 },
  );

  return [sum.lat / firstWithCars.cars.length, sum.lng / firstWithCars.cars.length];
}

export function parseFeatureCollectionModel(model: unknown): { roads: Road[]; intersections: Intersection[]; trafficLights: TrafficLight[] } {
  if (!model || typeof model !== 'object') return { roads: [], intersections: [], trafficLights: [] };
  const root = model as Record<string, unknown>;
  if (root.type !== 'FeatureCollection' || !Array.isArray(root.features)) {
    return { roads: [], intersections: [], trafficLights: [] };
  }

  const roads: Road[] = [];
  const intersections: Intersection[] = [];
  const trafficLights: TrafficLight[] = [];

  root.features.forEach((feature, index) => {
    if (!feature || typeof feature !== 'object') return;
    const f = feature as Record<string, unknown>;
    const geometry = f.geometry as Record<string, unknown> | undefined;
    const properties = asRecord(f.properties);
    if (!geometry || typeof geometry.type !== 'string') return;

    const highway = asString(properties?.highway);
    if (geometry.type === 'LineString') {
      if (!isDrivableHighway(highway)) return;
      const path = toLinePath(geometry.coordinates);
      if (path.length < 2) return;
      const id = getRoadId(properties, index);
      const name = asString(properties?.name) ?? id;
      roads.push({
        id,
        name,
        path,
        maxSpeed: parseSpeed(properties),
        highway,
        direction: parseDirection(properties),
        osmId: parseOsmId(id),
      });
      return;
    }

    if (geometry.type === 'Point' && highway === 'traffic_signals') {
      const position = toLatLng(geometry.coordinates);
      if (!position) return;
      const id = getId(properties, `light-${index}`);
      trafficLights.push({
        id,
        position,
        axis: 'NS',
        schedule: [],
        osmId: parseOsmId(id),
      });
    }
  });

  return { roads, intersections, trafficLights };
}

export function applyRoadDirections(
  model: Record<string, unknown>,
  directions: Map<string, RoadDirection>,
): Record<string, unknown> {
  if (directions.size === 0 || !Array.isArray(model.features)) return model;

  const features = model.features.map((feature, index) => {
    if (!feature || typeof feature !== 'object') return feature;
    const f = feature as Record<string, unknown>;
    const properties = asRecord(f.properties);
    const direction = directions.get(getRoadId(properties, index));
    if (!direction) return feature;
    return {
      ...f,
      properties: { ...properties, oneway: ONEWAY_BY_DIRECTION[direction] },
    };
  });

  return { ...model, features };
}

export function applyRoadPaths(model: Record<string, unknown>, roads: Road[]): Record<string, unknown> {
  if (roads.length === 0 || !Array.isArray(model.features)) return model;

  const pending = new Map(roads.map(road => [road.id, road]));
  const features = model.features.map((feature, index) => {
    if (!feature || typeof feature !== 'object') return feature;
    const f = feature as Record<string, unknown>;
    const road = pending.get(getRoadId(asRecord(f.properties), index));
    if (!road || asRecord(f.geometry)?.type !== 'LineString') return feature;
    pending.delete(road.id);
    return { ...f, geometry: { type: 'LineString', coordinates: road.path.map(point => [point[1], point[0]]) } };
  });

  for (const road of pending.values()) {
    features.push({
      type: 'Feature',
      properties: { '@id': road.id, highway: 'residential' },
      geometry: { type: 'LineString', coordinates: road.path.map(point => [point[1], point[0]]) },
    });
  }

  return { ...model, features };
}

export function applyTrafficLights(model: Record<string, unknown>, lights: TrafficLight[]): Record<string, unknown> {
  if (!Array.isArray(model.features)) return model;

  const lightIds = new Set(lights.map(light => light.id));
  const existingLightIds = new Set<string>();
  const features = model.features.filter((feature, index) => {
    if (!feature || typeof feature !== 'object') return true;
    const f = feature as Record<string, unknown>;
    const geometry = asRecord(f.geometry);
    const properties = asRecord(f.properties);
    if (geometry?.type !== 'Point' || asString(properties?.highway) !== 'traffic_signals') return true;

    const id = getId(properties, `light-${index}`);
    existingLightIds.add(id);
    return lightIds.has(id);
  });

  for (const light of lights) {
    if (existingLightIds.has(light.id)) continue;
    features.push({
      type: 'Feature',
      properties: { '@id': light.id, highway: 'traffic_signals' },
      geometry: { type: 'Point', coordinates: [light.position[1], light.position[0]] },
    });
  }

  return { ...model, features };
}

function parseLightFrames(rawFrames: FrameSimulation['lights_frames']): TrafficLightFrame[] {
  if (!Array.isArray(rawFrames)) return [];

  return rawFrames
    .map(frame => {
      if (!frame || typeof frame !== 'object') return null;
      const obj = frame as Record<string, unknown>;
      if (typeof obj.time !== 'string' || !Array.isArray(obj.lights)) return null;

      const lights = obj.lights
        .map(light => parseFrameLight(light))
        .filter((light): light is TrafficLightFrameLight => light !== null);

      return { time: obj.time, lights };
    })
    .filter((frame): frame is TrafficLightFrame => frame !== null);
}

function parseFrameLight(light: unknown): TrafficLightFrameLight | null {
  if (!light || typeof light !== 'object') return null;
  const obj = light as Record<string, unknown>;
  if (!Number.isFinite(Number(obj.x)) || !Number.isFinite(Number(obj.y))) return null;

  return {
    x: Number(obj.x),
    y: Number(obj.y),
    greenDirectionsX: toFiniteNumbers(obj.green_x),
    greenDirectionsY: toFiniteNumbers(obj.green_y),
  };
}

function applyLightFramesToTrafficLights(
  trafficLights: TrafficLight[],
  lightFrames: TrafficLightFrame[],
): TrafficLight[] {
  if (trafficLights.length === 0 || lightFrames.length === 0) return trafficLights;

  const frameLights = lightFrames[0]?.lights ?? [];
  const lightIndexByTrafficLight = matchTrafficLightsToFrameLights(trafficLights, frameLights);

  return trafficLights.map((light, index) => {
    const frameLightIndex = lightIndexByTrafficLight[index];
    if (frameLightIndex === undefined || frameLightIndex < 0) return light;

    const schedule: Array<[number, 'red' | 'green']> = [];
    let previousState: 'red' | 'green' | null = null;

    lightFrames.forEach((frame, tick) => {
      const snapshot = frame.lights[frameLightIndex];
      if (!snapshot) return;
      const currentState = snapshot.greenDirectionsX.length > 0 ? 'green' : 'red';
      if (currentState !== previousState) {
        schedule.push([tick, currentState]);
        previousState = currentState;
      }
    });

    return {
      ...light,
      schedule,
    };
  });
}

function matchTrafficLightsToFrameLights(
  trafficLights: TrafficLight[],
  frameLights: TrafficLightFrameLight[],
): number[] {
  const usedIndices = new Set<number>();

  return trafficLights.map(light => {
    let bestIndex = -1;
    let bestDistance = Infinity;

    frameLights.forEach((candidate, index) => {
      if (usedIndices.has(index)) return;
      const distance = squaredDistance(light.position[0], light.position[1], candidate.x, candidate.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });

    if (bestIndex >= 0) usedIndices.add(bestIndex);
    return bestIndex;
  });
}

function squaredDistance(latA: number, lngA: number, latB: number, lngB: number): number {
  const dLat = latA - latB;
  const dLng = lngA - lngB;
  return dLat * dLat + dLng * dLng;
}

function toFiniteNumbers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(item => Number(item))
    .filter(item => Number.isFinite(item));
}

function isDrivableHighway(highway: string | undefined): boolean {
  if (!highway) return false;
  const nonDrivable = new Set([
    'footway',
    'steps',
    'path',
    'cycleway',
    'pedestrian',
    // 'service',
    'bus_stop',
    'traffic_signals',
  ]);
  return !nonDrivable.has(highway);
}

function toLinePath(coords: unknown): Array<[number, number]> {
  if (!Array.isArray(coords)) return [];
  const path: Array<[number, number]> = [];
  for (const item of coords) {
    const latLng = toLatLng(item);
    if (latLng) path.push(latLng);
  }
  return path;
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

function getId(properties: Record<string, unknown> | null, fallback: string): string {
  const directId = properties?.id;
  const candidate = asString(properties?.['@id'])
    ?? (typeof directId === 'number' ? directId.toString() : asString(directId));
  return candidate ?? fallback;
}

function getRoadId(properties: Record<string, unknown> | null, index: number): string {
  return getId(properties, `road-${index}`);
}

function parseSpeed(properties: Record<string, unknown> | null): number | undefined {
  if (!properties) return undefined;
  const raw = properties.maxspeed;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseDirection(properties: Record<string, unknown> | null): RoadDirection {
  const raw = properties?.oneway;
  if (typeof raw !== 'string' || raw === 'no') return 'twoway';
  if (raw === 'yes') return 'forward';
  return 'backward';
}

function parseOsmId(id: string): number | undefined {
  const match = id.match(/(\d+)/g);
  if (!match || match.length === 0) return undefined;
  const parsed = Number(match[match.length - 1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function toCars(frames: Frame[]): Car[] {
  const byId = new Map<string, Car>();

  frames.forEach((frame, tick) => {
    frame.cars.forEach(car => {
      const id = String(car.id);
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          label: `Car ${id}`,
          color: colorFromId(id),
          length: car.l,
          positions: [],
        });
      }
      const snapshot: CarSnapshot = car.s !== undefined
        ? [tick, car.y, car.x, car.s]
        : [tick, car.y, car.x];
      byId.get(id)!.positions.push(snapshot);
    });
  });

  return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

function colorFromId(id: string): string {
  const palette = ['#2563eb', '#0891b2', '#7c3aed', '#ea580c', '#16a34a', '#dc2626'];
  const parsed = Number(id);
  if (!Number.isNaN(parsed)) return palette[Math.abs(parsed) % palette.length];

  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash << 5) - hash + id.charCodeAt(i);
  return palette[Math.abs(hash) % palette.length];
}
