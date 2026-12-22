import type { Road } from '../types/simulation';
import { getDistance } from './geo';

export function snapToRoad(position: [number, number], roads: Road[]): [number, number] {
  let bestPosition = position;
  let bestDistance = Infinity;

  for (const road of roads) {
    for (const roadPoint of road.path) {
      const distance = getDistance(position, roadPoint);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestPosition = roadPoint;
      }
    }
  }

  return bestPosition;
}
