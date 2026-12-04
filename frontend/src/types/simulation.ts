export type LightState = 'red' | 'yellow' | 'green';

export type RoadDirection = 'forward' | 'backward' | 'twoway';

export type LightAxis = 'NS' | 'EW';

export interface Road {
  id: string;
  name: string;
  path: [number, number][];
  maxSpeed?: number;
  highway?: string;
  direction: RoadDirection;
  osmId?: number;
  custom?: boolean;
}

export interface Intersection {
  id: string;
  position: [number, number];
  name?: string;
}

export interface TrafficLight {
  id: string;
  roadId?: string;
  intersectionId?: string;
  position: [number, number];
  axis?: LightAxis;
  schedule: [number, LightState][];
  osmId?: number;
}

export interface TrafficLightStateSnapshot {
  simulationId: string;
  time: string;
  x: number;
  y: number;
  greenDirectionX: number[];
  greenDirectionY: number[];
}

export interface TrafficLightFrameLight {
  x: number;
  y: number;
  greenDirectionsX: number[];
  greenDirectionsY: number[];
}

export interface TrafficLightFrame {
  time: string;
  lights: TrafficLightFrameLight[];
}

export type CarSnapshot =
  | [tick: number, lat: number, lng: number]
  | [tick: number, lat: number, lng: number, speed: number];

export interface Car {
  id: string;
  label?: string;
  color?: string;
  length?: number;
  positions: CarSnapshot[];
}

export interface SimulationMetadata {
  name: string;
  tickDurationMs: number;
  totalTicks: number;
  startTime: string;
  mapCenter: [number, number];
  mapZoom: number;
  simSecondsPerTick?: number;
}

export interface RoadClosure {
  segmentId: string;
  path: [number, number][];
  startTick: number;
}

export interface Simulation {
  metadata: SimulationMetadata;
  roads: Road[];
  intersections: Intersection[];
  trafficLights: TrafficLight[];
  lightFrames?: TrafficLightFrame[];
  roadClosures?: RoadClosure[];
  cars: Car[];
}