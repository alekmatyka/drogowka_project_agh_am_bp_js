import { describe, expect, it } from 'vitest';
import type { LightDirections, LightGroupDraft } from './trafficLights';
import {
  computeWebsterPlan,
  getDefaultPhases,
  getPhaseFlow,
  parseLightArrivals,
  planGroupPhases,
  planLightPhases,
  unrollPhases,
  type LightArrivals,
} from './webster';

const cross: LightDirections = {
  kind: 'multiple',
  directions: [
    { id: 1, position: [50.061, 19.92], incoming: true, outgoing: true },
    { id: 2, position: [50.06, 19.921], incoming: false, outgoing: true },
    { id: 3, position: [50.059, 19.92], incoming: true, outgoing: true },
    { id: 4, position: [50.06, 19.919], incoming: true, outgoing: false },
  ],
};

const pass: LightDirections = {
  kind: 'single',
  directions: [
    { id: 1, position: [50.058, 19.92], incoming: true, outgoing: true },
    { id: 2, position: [50.056, 19.92], incoming: true, outgoing: true },
  ],
};

const arrivals: LightArrivals = new Map([
  ['cross', new Map([[1, 700], [3, 350], [4, 350]])],
  ['pass', new Map([[1, 100], [2, 400]])],
]);

describe('parseLightArrivals', () => {
  it('returns an empty map for a backend without arrivals', () => {
    expect(parseLightArrivals('ok').size).toBe(0);
    expect(parseLightArrivals(null).size).toBe(0);
  });

  it('reads counts per direction', () => {
    const parsed = parseLightArrivals([{ id: 'node/1', arrivals: { 1: 12, 2: '5', 3: 'x' } }]);
    expect(parsed.get('node/1')).toEqual(new Map([[1, 12], [2, 5]]));
  });

  it('skips malformed rows', () => {
    const parsed = parseLightArrivals([null, 3, { id: 5, arrivals: {} }, { id: 'a' }, { id: 'b', arrivals: {} }]);
    expect([...parsed.keys()]).toEqual(['b']);
  });
});

describe('computeWebsterPlan', () => {
  it('splits green in proportion to load', () => {
    const plan = computeWebsterPlan([0.07, 0.035]);
    expect(plan.durations).toEqual([9, 7]);
    expect(plan.cycle).toBe(16);
    expect(plan.load).toBeCloseTo(0.3);
    expect(plan.saturated).toBe(false);
  });

  it('uses the maximum cycle when saturated', () => {
    const plan = computeWebsterPlan([0.35, 0]);
    expect(plan.saturated).toBe(true);
    expect(plan.durations).toEqual([118, 2]);
    expect(plan.cycle).toBe(120);
  });

  it('splits evenly without any demand', () => {
    const plan = computeWebsterPlan([0, 0]);
    expect(plan.load).toBe(0);
    expect(plan.durations).toEqual([5, 5]);
  });

  it('scales green above the minimum to fit the maximum cycle', () => {
    const plan = computeWebsterPlan([0.315, 0.0004]);
    expect(plan.durations[1]).toBe(7);
    expect(plan.durations[0]).toBeGreaterThan(100);
    expect(plan.cycle).toBeLessThanOrEqual(120);
  });

  it('gives every phase with demand at least the minimum green', () => {
    const plan = computeWebsterPlan([0.2, 0.001, 0.001]);
    expect(plan.durations[1]).toBeGreaterThanOrEqual(7);
    expect(plan.durations[2]).toBeGreaterThanOrEqual(7);
  });
});

describe('getDefaultPhases', () => {
  it('gives a single light green for all then red', () => {
    expect(getDefaultPhases(pass)).toEqual([{ pass: [1, 2], to: [] }, { pass: [], to: [] }]);
  });

  it('gives a multiple light one phase per incoming direction', () => {
    expect(getDefaultPhases(cross)).toEqual([{ pass: [1], to: [] }, { pass: [3], to: [] }, { pass: [4], to: [] }]);
  });
});

describe('getPhaseFlow', () => {
  it('is zero for a light without arrivals', () => {
    expect(getPhaseFlow('other', cross, { pass: [1], to: [] }, arrivals, 10000)).toBe(0);
  });

  it('takes the busiest green direction', () => {
    expect(getPhaseFlow('cross', cross, { pass: [1, 3], to: [] }, arrivals, 10000)).toBeCloseTo(0.07);
  });

  it('ignores directions that are not incoming', () => {
    expect(getPhaseFlow('cross', cross, { pass: [2], to: [] }, arrivals, 10000)).toBe(0);
  });

  it('counts every incoming direction of a single light with green', () => {
    expect(getPhaseFlow('pass', pass, { pass: [1], to: [] }, arrivals, 10000)).toBeCloseTo(0.04);
    expect(getPhaseFlow('pass', pass, { pass: [], to: [] }, arrivals, 10000)).toBe(0);
  });
});

describe('planLightPhases', () => {
  it('plans the given phases', () => {
    const phases = [
      { id: 'a', duration: '20', pass: [1, 3], to: [] },
      { id: 'b', duration: '20', pass: [4], to: [] },
    ];
    expect(planLightPhases('cross', cross, phases, arrivals, 10000).durations).toEqual([9, 7]);
  });

  it('plans the default phases of a light without phases', () => {
    expect(planLightPhases('cross', cross, [], arrivals, 10000).durations).toHaveLength(3);
  });
});

describe('planGroupPhases', () => {
  it('takes the busiest light of each group phase', () => {
    const group: LightGroupDraft = {
      id: 'g',
      lightIds: ['cross', 'pass'],
      phases: [
        { id: 'p1', duration: '20', lights: { cross: { pass: [1, 3], to: [] }, pass: { pass: [1], to: [] } } },
        { id: 'p2', duration: '20', lights: { cross: { pass: [4], to: [] } } },
      ],
    };
    const directions = new Map([['cross', cross], ['pass', pass]]);
    expect(planGroupPhases(group, directions, arrivals, 10000).durations).toEqual([9, 7]);
  });
});

describe('unrollPhases', () => {
  const phase = (id: string, duration: string) => ({ id, duration });

  it('repeats one window until the end', () => {
    const result = unrollPhases([{ start: 0, phases: [phase('a', '9'), phase('b', '9')] }], 100);
    expect(result).toHaveLength(10);
  });

  it('switches to the next window after the first full cycle past its start', () => {
    const result = unrollPhases([
      { start: 0, phases: [phase('a', '9')] },
      { start: 25, phases: [phase('b', '4')] },
    ], 40);
    expect(result.map(item => item.id)).toEqual(['a', 'a', 'a', 'b', 'b']);
  });

  it('skips a window with an empty cycle', () => {
    expect(unrollPhases([{ start: 0, phases: [] }], 100)).toEqual([]);
  });
});
