import { describe, expect, it } from 'vitest';
import type { Road, TrafficLight } from '../types/simulation';
import {
  computeLightDirections,
  getGroupLightPhases,
  getLightLabel,
  getPhaseDirections,
  parseLightOptions,
  serializeTrafficLightOptions,
  toPositionKey,
  type LightGroupDraft,
  type LightPhaseDraft,
} from './trafficLights';

const center: [number, number] = [50.06, 19.92];
const north: [number, number] = [50.061, 19.92];
const south: [number, number] = [50.059, 19.92];
const east: [number, number] = [50.06, 19.921];
const west: [number, number] = [50.06, 19.919];
const southEnd: [number, number] = [50.058, 19.92];

const roads: Road[] = [
  { id: 'way/1', name: 'Pionowa', direction: 'twoway', path: [north, center, south] },
  { id: 'way/2', name: 'Pozioma', direction: 'forward', path: [west, center, east] },
  { id: 'way/3', name: 'Dolna', direction: 'twoway', path: [south, southEnd] },
];

const lights: TrafficLight[] = [
  { id: 'node/1', position: center, schedule: [] },
  { id: 'node/2', position: southEnd, schedule: [] },
];

const directions = computeLightDirections(roads, lights);

function toPoint(position: [number, number]) {
  return { type: 'Point', coordinates: [position[1], position[0]] };
}

describe('getLightLabel', () => {
  it('drops the node prefix', () => {
    expect(getLightLabel('node/123')).toBe('123');
  });

  it('shortens custom light ids', () => {
    expect(getLightLabel('custom-light-1700000000000-abc123')).toBe('nowe abc123');
  });

  it('keeps other ids', () => {
    expect(getLightLabel('light-3')).toBe('light-3');
  });
});

describe('toPositionKey', () => {
  it('joins latitude and longitude', () => {
    expect(toPositionKey([50.06, 19.92])).toBe('50.06,19.92');
  });
});

describe('computeLightDirections', () => {
  it('numbers neighbours clockwise from north', () => {
    expect(directions.get('node/1')!.directions.map(direction => direction.position)).toEqual([north, east, south, west]);
    expect(directions.get('node/1')!.directions.map(direction => direction.id)).toEqual([1, 2, 3, 4]);
  });

  it('marks directions by road direction', () => {
    const [n, e, , w] = directions.get('node/1')!.directions;
    expect(n).toMatchObject({ incoming: true, outgoing: true });
    expect(e).toMatchObject({ incoming: false, outgoing: true });
    expect(w).toMatchObject({ incoming: true, outgoing: false });
  });

  it('reverses a backward road', () => {
    const backward = roads.map(road => (road.id === 'way/2' ? { ...road, direction: 'backward' as const } : road));
    const [, e, , w] = computeLightDirections(backward, lights).get('node/1')!.directions;
    expect(e).toMatchObject({ incoming: true, outgoing: false });
    expect(w).toMatchObject({ incoming: false, outgoing: true });
  });

  it('makes a light with at most two neighbours single', () => {
    expect(directions.get('node/1')!.kind).toBe('multiple');
    expect(directions.get('node/2')!.kind).toBe('single');
    expect(directions.get('node/2')!.directions).toHaveLength(1);
  });

  it('merges a neighbour shared by two roads', () => {
    const split: Road[] = [
      { id: 'a', name: 'A', direction: 'forward', path: [north, center] },
      { id: 'b', name: 'B', direction: 'forward', path: [center, north] },
    ];
    const [only] = computeLightDirections(split, [lights[0]]).get('node/1')!.directions;
    expect(only).toMatchObject({ incoming: true, outgoing: true });
  });

  it('gives a light off the roads no directions', () => {
    const result = computeLightDirections(roads, [{ id: 'x', position: [51, 20], schedule: [] }]);
    expect(result.get('x')).toEqual({ kind: 'single', directions: [] });
  });
});

describe('getPhaseDirections', () => {
  it('keeps only incoming passes and outgoing exits', () => {
    const phase = getPhaseDirections({ pass: [1, 2, 4, 9], to: [1, 2, 4] }, directions.get('node/1')!.directions);
    expect(phase).toEqual({ pass: [1, 4], to: [1, 2] });
  });
});

describe('getGroupLightPhases', () => {
  it('reads one light out of the group phases', () => {
    const group: LightGroupDraft = {
      id: 'g',
      lightIds: ['node/1', 'node/2'],
      phases: [
        { id: 'p1', duration: '20', durationMax: '30', lights: { 'node/1': { pass: [1], to: [2] } } },
        { id: 'p2', duration: '10', lights: {} },
      ],
    };
    expect(getGroupLightPhases(group, 'node/1')).toEqual([
      { id: 'p1', duration: '20', durationMax: '30', pass: [1], to: [2] },
      { id: 'p2', duration: '10', durationMax: undefined, pass: [], to: [] },
    ]);
  });
});

describe('serializeTrafficLightOptions', () => {
  const phases = new Map<string, LightPhaseDraft[]>([
    ['node/1', [
      { id: 'a', duration: '20', durationMax: '40', pass: [1, 3], to: [] },
      { id: 'b', duration: '15', pass: [4, 2], to: [1, 3, 4] },
    ]],
  ]);

  it('writes every light with its numbered directions', () => {
    const [first, second] = serializeTrafficLightOptions(lights, directions, new Map(), []) as Record<string, unknown>[];
    expect(first).toEqual({
      '@id': 'node/1',
      type: 'multiple',
      directions: [
        { dirId: 1, geometry: toPoint(north) },
        { dirId: 2, geometry: toPoint(east) },
        { dirId: 3, geometry: toPoint(south) },
        { dirId: 4, geometry: toPoint(west) },
      ],
    });
    expect(second).toMatchObject({ '@id': 'node/2', type: 'single' });
    expect(second).not.toHaveProperty('phases');
  });

  it('writes phases with all exits as zero and valid directions only', () => {
    const [first] = serializeTrafficLightOptions(lights, directions, phases, []) as Record<string, unknown>[];
    expect(first.phases).toEqual([
      { duration: 20, duration_range: [20, 40], pass: [1, 3], to: [0] },
      { duration: 15, pass: [4], to: [1, 3] },
    ]);
  });

  it('writes groups after the lights and lists every light in every phase', () => {
    const group: LightGroupDraft = {
      id: 'g',
      lightIds: ['node/1', 'node/2'],
      phases: [{ id: 'p1', duration: '25', lights: { 'node/1': { pass: [1], to: [] } } }],
    };
    const empty: LightGroupDraft = { id: 'e', lightIds: ['node/1'], phases: [] };
    const options = serializeTrafficLightOptions(lights, directions, new Map(), [group, empty]);
    expect(options).toHaveLength(3);
    expect(options[2]).toEqual({
      type: 'group',
      directions: [],
      nodes: [{ id: 'node/1', type: 'multiple' }, { id: 'node/2', type: 'single' }],
      phases: [{
        duration: 25,
        nodes: [
          { '@id': 'node/1', phases: [{ pass: [1], to: [0] }] },
          { '@id': 'node/2', phases: [{ pass: [], to: [0] }] },
        ],
      }],
    });
  });
});

describe('parseLightOptions', () => {
  it('returns nothing for a missing option list', () => {
    const parsed = parseLightOptions(undefined, directions);
    expect(parsed.phases.size).toBe(0);
    expect(parsed.groups).toEqual([]);
  });

  it('reads back serialized phases, all exits as none picked', () => {
    const phases = new Map<string, LightPhaseDraft[]>([
      ['node/1', [
        { id: 'a', duration: '20', durationMax: '40', pass: [1, 3], to: [2] },
        { id: 'b', duration: '15', pass: [4], to: [] },
      ]],
    ]);
    const raw = serializeTrafficLightOptions(lights, directions, phases, []);
    const parsed = parseLightOptions(raw, directions);
    expect(parsed.phases.get('node/1')).toEqual([
      { id: 'phase-node/1-0', duration: '20', durationMax: '40', pass: [1, 3], to: [2] },
      { id: 'phase-node/1-1', duration: '15', durationMax: '', pass: [4], to: [] },
    ]);
    expect(parsed.phases.has('node/2')).toBe(false);
  });

  it('matches file direction numbers by position', () => {
    const raw = [{
      '@id': 'node/1',
      type: 'multiple',
      directions: [
        { dirId: 7, geometry: toPoint(west) },
        { dirId: 8, geometry: toPoint(north) },
        { dirId: 9, geometry: toPoint([51, 20]) },
        { dirId: 10 },
      ],
      phases: [{ duration: 'x', pass: [7, 9], to: [8, 8] }],
    }];
    expect(parseLightOptions(raw, directions).phases.get('node/1')).toEqual([
      { id: 'phase-node/1-0', duration: '30', durationMax: '', pass: [4], to: [1] },
    ]);
  });

  it('skips options of unknown lights and without directions', () => {
    const raw = [
      { '@id': 'node/9', directions: [], phases: [{ duration: 5, pass: [0] }] },
      { '@id': 'node/1', phases: [{ duration: 5, pass: [0] }] },
      null,
    ];
    expect(parseLightOptions(raw, directions).phases.size).toBe(0);
  });

  it('reads back serialized groups', () => {
    const group: LightGroupDraft = {
      id: 'g',
      lightIds: ['node/1', 'node/2'],
      phases: [
        { id: 'p1', duration: '25', durationMax: '35', lights: { 'node/1': { pass: [1, 3], to: [2] }, 'node/2': { pass: [1], to: [] } } },
        { id: 'p2', duration: '10', lights: { 'node/1': { pass: [4], to: [] } } },
      ],
    };
    const raw = serializeTrafficLightOptions(lights, directions, new Map(), [group]);
    const [parsed] = parseLightOptions(raw, directions).groups;
    expect(parsed.lightIds).toEqual(['node/1', 'node/2']);
    expect(parsed.phases).toEqual([
      {
        id: 'group-0-phase-0',
        duration: '25',
        durationMax: '35',
        lights: { 'node/1': { pass: [1, 3], to: [2] }, 'node/2': { pass: [1], to: [] } },
      },
      {
        id: 'group-0-phase-1',
        duration: '10',
        durationMax: '',
        lights: { 'node/1': { pass: [4], to: [] }, 'node/2': { pass: [], to: [] } },
      },
    ]);
  });

  it('reads the old group format as green for every listed light', () => {
    const raw = [
      { '@id': 'node/1', type: 'multiple', directions: [] },
      {
        type: 'group',
        nodes: [{ id: 'node/1', type: 'multiple' }, { id: 'node/9', type: 'single' }],
        phases: [{ duration: 30, nodes: [{ id: 'node/1', phase: 1 }] }, { duration: 20, nodes: [] }],
      },
    ];
    const [group] = parseLightOptions(raw, directions).groups;
    expect(group.lightIds).toEqual(['node/1']);
    expect(group.phases.map(phase => phase.lights['node/1'])).toEqual([
      { pass: [1, 3, 4], to: [] },
      { pass: [], to: [] },
    ]);
  });

  it('does not put a light with its own phases into a group', () => {
    const raw = [
      { '@id': 'node/1', type: 'multiple', directions: [], phases: [{ duration: 10, pass: [0] }] },
      { type: 'group', nodes: [{ id: 'node/1', type: 'multiple' }], phases: [{ duration: 30, nodes: [] }] },
      { type: 'group', nodes: [{ id: 'node/2', type: 'single' }] },
    ];
    const parsed = parseLightOptions(raw, directions);
    expect(parsed.phases.get('node/1')![0].pass).toEqual([1, 3, 4]);
    expect(parsed.groups).toEqual([]);
  });
});
