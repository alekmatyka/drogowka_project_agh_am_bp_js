import { describe, expect, it } from 'vitest';
import type { Car, TrafficLight } from '../types/simulation';
import { formatCount, formatSimClock, getCarPosition, getLightState } from './simulation';

function car(positions: Car['positions']): Car {
  return { id: '1', positions };
}

describe('getCarPosition', () => {
  it('returns null for a car without positions', () => {
    expect(getCarPosition(car([]), 0)).toBeNull();
  });

  it('returns null outside the first and last tick', () => {
    const moving = car([[2, 50, 20, 10], [3, 50.001, 20, 10]]);
    expect(getCarPosition(moving, 1)).toBeNull();
    expect(getCarPosition(moving, 4)).toBeNull();
  });

  it('interpolates linearly at high speed', () => {
    const fast = car([[0, 50, 20, 30], [1, 50.001, 20, 30]]);
    const position = getCarPosition(fast, 0, 0.5)!;
    expect(position.lat).toBeCloseTo(50.0005, 7);
    expect(position.lng).toBe(20);
    expect(position.stopped).toBe(false);
    expect(position.speed).toBe(30);
  });

  it('eases out when the car is slow', () => {
    const slow = car([[0, 50, 20, 0], [1, 50.001, 20, 0]]);
    const position = getCarPosition(slow, 0, 0.5)!;
    expect(position.lat).toBeCloseTo(50 + 0.001 * 0.875, 7);
  });

  it('treats missing speed as zero', () => {
    const position = getCarPosition(car([[0, 50, 20], [1, 50.001, 20]]), 0, 0)!;
    expect(position.speed).toBe(0);
    expect(position.lat).toBe(50);
  });

  it('marks a car that does not move as stopped', () => {
    const position = getCarPosition(car([[0, 50, 20, 0], [1, 50, 20, 0]]), 0, 0.5)!;
    expect(position.stopped).toBe(true);
    expect(position.lat).toBe(50);
  });

  it('starts from the later snapshot of a repeated tick', () => {
    const position = getCarPosition(car([[0, 50, 20, 5], [0, 50.001, 20, 5], [1, 50.002, 20, 5]]), 0)!;
    expect(position.lat).toBe(50.001);
    expect(position.stopped).toBe(false);
  });

  it('returns the last position on the last tick', () => {
    const position = getCarPosition(car([[0, 50, 20, 10], [1, 50.001, 20, 4]]), 1)!;
    expect(position.lat).toBe(50.001);
    expect(position.stopped).toBe(true);
    expect(position.speed).toBe(4);
    expect(position.direction.y).toBeCloseTo(1);
  });

  it('returns zero speed on the last tick without speed', () => {
    expect(getCarPosition(car([[0, 50, 20], [1, 50.001, 20]]), 1)!.speed).toBe(0);
  });

  it('points the car along its movement', () => {
    const east = getCarPosition(car([[0, 50, 20, 10], [1, 50, 20.001, 10]]), 0)!;
    expect(east.direction.x).toBeCloseTo(1);
    expect(east.direction.y).toBeCloseTo(0);
  });

  it('takes the heading from at least a metre of movement', () => {
    const creeping = car([[0, 50, 20, 5], [1, 50.0001, 20, 1], [2, 50.0001, 20.000001, 1]]);
    const position = getCarPosition(creeping, 1)!;
    expect(position.direction.y).toBeGreaterThan(0.99);
  });

  it('uses short movement when there is nothing longer', () => {
    const creeping = car([[0, 50, 20, 1], [1, 50, 20.000001, 1]]);
    expect(getCarPosition(creeping, 0)!.direction.x).toBeCloseTo(1);
  });

  it('points north when the car never moves', () => {
    const standing = car([[0, 50, 20, 0], [1, 50, 20, 0]]);
    expect(getCarPosition(standing, 0)!.direction).toEqual({ x: 0, y: 1 });
  });
});

describe('getLightState', () => {
  const light = (schedule: TrafficLight['schedule']): TrafficLight => ({ id: 'l', position: [50, 20], schedule });

  it('is red without a schedule', () => {
    expect(getLightState(light([]), 10)).toBe('red');
  });

  it('follows the latest state that started', () => {
    const scheduled = light([[0, 'red'], [5, 'green'], [10, 'red']]);
    expect(getLightState(scheduled, 2)).toBe('red');
    expect(getLightState(scheduled, 5)).toBe('green');
    expect(getLightState(scheduled, 9)).toBe('green');
    expect(getLightState(scheduled, 12)).toBe('red');
  });

  it('uses the first state before the schedule starts', () => {
    expect(getLightState(light([[3, 'green']]), 0)).toBe('green');
  });
});

describe('formatSimClock', () => {
  it('adds elapsed ticks to the start time', () => {
    expect(formatSimClock('08:00:00', 90, 1)).toBe('08:01:30');
  });

  it('wraps past midnight', () => {
    expect(formatSimClock('23:59:30', 60, 1)).toBe('00:00:30');
  });

  it('scales by seconds per tick and drops fractions', () => {
    expect(formatSimClock('00:00:00', 5, 0.5)).toBe('00:00:02');
  });

  it('accepts a start time without seconds', () => {
    expect(formatSimClock('12:30', 0, 1)).toBe('12:30:00');
  });
});

describe('formatCount', () => {
  it('uses the Polish plural forms', () => {
    expect(formatCount(1, 'auto', 'auta', 'aut')).toBe('1 auto');
    expect(formatCount(0, 'auto', 'auta', 'aut')).toBe('0 aut');
    expect(formatCount(2, 'auto', 'auta', 'aut')).toBe('2 auta');
    expect(formatCount(4, 'auto', 'auta', 'aut')).toBe('4 auta');
    expect(formatCount(5, 'auto', 'auta', 'aut')).toBe('5 aut');
    expect(formatCount(12, 'auto', 'auta', 'aut')).toBe('12 aut');
    expect(formatCount(22, 'auto', 'auta', 'aut')).toBe('22 auta');
    expect(formatCount(111, 'auto', 'auta', 'aut')).toBe('111 aut');
    expect(formatCount(114, 'auto', 'auta', 'aut')).toBe('114 aut');
  });
});
