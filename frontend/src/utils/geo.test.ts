import { describe, expect, it } from 'vitest';
import { getDirection, getDistance, getMetersPerPixel, offsetPoint, toMetricVector } from './geo';

const origin: [number, number] = [50.06, 19.92];

describe('toMetricVector', () => {
  it('measures latitude difference in metres to the north', () => {
    const vector = toMetricVector(origin, [50.061, 19.92]);
    expect(vector.x).toBeCloseTo(0);
    expect(vector.y).toBeCloseTo(111.32);
  });

  it('shrinks longitude metres with latitude', () => {
    const atEquator = toMetricVector([0, 0], [0, 0.001]);
    const inKrakow = toMetricVector(origin, [50.06, 19.921]);
    expect(atEquator.x).toBeCloseTo(111.32);
    expect(inKrakow.x).toBeCloseTo(111.32 * Math.cos((50.06 * Math.PI) / 180));
    expect(inKrakow.y).toBe(0);
  });
});

describe('getDistance', () => {
  it('is zero for the same point', () => {
    expect(getDistance(origin, origin)).toBe(0);
  });

  it('is nearly symmetric over short distances', () => {
    const point: [number, number] = [50.0612, 19.9213];
    expect(getDistance(origin, point)).toBeCloseTo(getDistance(point, origin), 1);
  });
});

describe('getDirection', () => {
  it('returns null for the same point', () => {
    expect(getDirection(origin, origin)).toBeNull();
  });

  it('returns unit vectors', () => {
    expect(getDirection(origin, [50.07, 19.92])).toEqual({ x: 0, y: 1 });
    const east = getDirection(origin, [50.06, 19.93])!;
    expect(east.x).toBeCloseTo(1);
    expect(east.y).toBeCloseTo(0);
    const diagonal = getDirection(origin, [50.0612, 19.9213])!;
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1);
  });
});

describe('offsetPoint', () => {
  it('moves forward along the direction', () => {
    const point = offsetPoint(origin, { x: 0, y: 1 }, 10, 0);
    expect(getDistance(origin, point)).toBeCloseTo(10);
    expect(point[0]).toBeGreaterThan(origin[0]);
    expect(point[1]).toBe(origin[1]);
  });

  it('moves left of the direction', () => {
    const point = offsetPoint(origin, { x: 0, y: 1 }, 0, 5);
    expect(getDistance(origin, point)).toBeCloseTo(5);
    expect(point[1]).toBeLessThan(origin[1]);
  });

  it('is the inverse of toMetricVector', () => {
    const direction = getDirection(origin, [50.0612, 19.9213])!;
    const point = offsetPoint(origin, direction, 30, 0);
    const back = toMetricVector(origin, point);
    expect(back.x).toBeCloseTo(direction.x * 30);
    expect(back.y).toBeCloseTo(direction.y * 30);
  });
});

describe('getMetersPerPixel', () => {
  it('matches the web mercator scale at the equator', () => {
    expect(getMetersPerPixel(0, 0)).toBeCloseTo(156543.75);
  });

  it('halves with every zoom level', () => {
    expect(getMetersPerPixel(50, 16)).toBeCloseTo(getMetersPerPixel(50, 15) / 2);
  });
});
