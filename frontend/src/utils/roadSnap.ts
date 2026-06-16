import type { Road } from '../types/simulation';

const METERS_PER_DEGREE_LAT = 111320;

export function snapToRoad(position: [number, number], roads: Road[]): [number, number] {
  let bestPosition = position;
  let bestDistance = Infinity;

  for (const road of roads) {
    for (const roadPoint of road.path) {
      const candidate = projectToPoint(position, roadPoint);
      if (candidate.distance < bestDistance) {
        bestDistance = candidate.distance;
        bestPosition = candidate.position;
      }
    }
  }

  return bestPosition;
}

function projectToPoint(
  point: [number, number],
  roadPoint: [number, number],
): { position: [number, number]; distance: number } {
  const referenceLat = (point[0] + roadPoint[0]) / 2;
  const metersPerDegreeLng = METERS_PER_DEGREE_LAT * Math.cos((referenceLat * Math.PI) / 180);

  const projectedPoint = toMeters(point, metersPerDegreeLng);
  const projectedRoadPoint = toMeters(roadPoint, metersPerDegreeLng);

  return {
    position: roadPoint,
    distance: squaredDistance(projectedPoint, projectedRoadPoint),
  };
}

function toMeters(point: [number, number], metersPerDegreeLng: number) {
  return {
    x: point[1] * metersPerDegreeLng,
    y: point[0] * METERS_PER_DEGREE_LAT,
  };
}

function squaredDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const deltaX = a.x - b.x;
  const deltaY = a.y - b.y;
  return deltaX * deltaX + deltaY * deltaY;
}