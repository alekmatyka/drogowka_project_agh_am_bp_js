import { describe, expect, it } from 'vitest';
import type { Road } from '../types/simulation';
import { snapToRoad } from './roadSnap';

const roads: Road[] = [
  { id: 'a', name: 'A', direction: 'twoway', path: [[50, 20], [50.001, 20]] },
  { id: 'b', name: 'B', direction: 'twoway', path: [[50.002, 20], [50.002, 20.002]] },
];

describe('snapToRoad', () => {
  it('returns the nearest road vertex', () => {
    expect(snapToRoad([50.0011, 20.0001], roads)).toEqual([50.001, 20]);
    expect(snapToRoad([50.0021, 20.0019], roads)).toEqual([50.002, 20.002]);
  });

  it('returns the same vertex object', () => {
    expect(snapToRoad([50, 20], roads)).toBe(roads[0].path[0]);
  });

  it('keeps the position when there are no roads', () => {
    const position: [number, number] = [50, 20];
    expect(snapToRoad(position, [])).toBe(position);
  });
});
