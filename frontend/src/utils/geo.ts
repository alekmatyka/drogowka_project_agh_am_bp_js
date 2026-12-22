export interface Vector {
  x: number;
  y: number;
}

const METERS_PER_DEGREE_LAT = 111320;

export function toMetricVector(origin: [number, number], point: [number, number]): Vector {
  return {
    x: (point[1] - origin[1]) * getMetersPerDegreeLng(origin[0]),
    y: (point[0] - origin[0]) * METERS_PER_DEGREE_LAT,
  };
}

export function getDistance(a: [number, number], b: [number, number]): number {
  const vector = toMetricVector(a, b);
  return Math.hypot(vector.x, vector.y);
}

export function getDirection(origin: [number, number], target: [number, number]): Vector | null {
  const vector = toMetricVector(origin, target);
  const length = Math.hypot(vector.x, vector.y);
  return length === 0 ? null : { x: vector.x / length, y: vector.y / length };
}

export function offsetPoint(origin: [number, number], direction: Vector, forward: number, left: number): [number, number] {
  const x = direction.x * forward - direction.y * left;
  const y = direction.y * forward + direction.x * left;
  return [origin[0] + y / METERS_PER_DEGREE_LAT, origin[1] + x / getMetersPerDegreeLng(origin[0])];
}

export function getMetersPerPixel(lat: number, zoom: number): number {
  return (360 * getMetersPerDegreeLng(lat)) / (256 * 2 ** zoom);
}

function getMetersPerDegreeLng(lat: number): number {
  return METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180);
}
