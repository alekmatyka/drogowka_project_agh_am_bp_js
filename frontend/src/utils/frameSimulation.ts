import type { Car, CarSnapshot, Intersection, Road, RoadDirection, Simulation, TrafficLight } from '../types/simulation';

interface FrameCar {
  id: number | string;
  x: number;
  y: number;
  s?: number;
}

interface Frame {
  time: string;
  cars: FrameCar[];
}

export interface FrameSimulation {
  simulationId: string;
  frames: Frame[];
  model?: unknown;
}

const DEFAULT_CENTER: [number, number] = [50.0647, 19.9238];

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
  const model = parseModel(raw.model);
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
    trafficLights: model.trafficLights,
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

function parseModel(model: unknown): { roads: Road[]; intersections: Intersection[]; trafficLights: TrafficLight[] } {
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
      const id = getId(properties, `road-${index}`);
      const name = asString(properties?.name) ?? id;
      roads.push({
        id,
        name,
        path,
        maxSpeed: parseSpeed(properties),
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

function isDrivableHighway(highway: string | undefined): boolean {
  if (!highway) return false;
  const nonDrivable = new Set([
    'footway',
    'steps',
    'path',
    'cycleway',
    'pedestrian',
    'service',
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

function parseDirection(properties: Record<string, unknown> | null): RoadDirection | undefined {
  if (!properties) return undefined;
  const raw = properties.oneway;
  if (typeof raw === 'string') {
    if (raw === 'yes' || raw === '1' || raw === 'true') return 'oneway';
    if (raw === 'no' || raw === '0' || raw === 'false') return 'twoway';
  }
  if (typeof raw === 'boolean') return raw ? 'oneway' : 'twoway';
  if (typeof raw === 'number') return raw === 1 ? 'oneway' : 'twoway';
  return undefined;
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
