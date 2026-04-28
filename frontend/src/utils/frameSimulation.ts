import type { Car, CarSnapshot, Simulation } from '../types/simulation';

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
      mapCenter: inferMapCenter(raw.frames),
      mapZoom: 16,
      simSecondsPerTick: tickDurationMs / 1000,
    },
    roads: [],
    intersections: [],
    trafficLights: [],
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

function inferMapCenter(frames: Frame[]): [number, number] {
  const firstWithCars = frames.find(frame => frame.cars.length > 0);
  if (!firstWithCars) return DEFAULT_CENTER;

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
