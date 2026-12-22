import { describe, expect, it } from 'vitest';
import type { Road } from '../types/simulation';
import { toPositionKey } from './trafficLights';
import {
  countOtherEvents,
  getRoadClosureTicks,
  getRoadSegments,
  parseRoadClosures,
  serializeRoadClosures,
  type RoadSegment,
} from './roadClosures';

const center: [number, number] = [50.06, 19.92];
const north: [number, number] = [50.061, 19.92];
const northEnd: [number, number] = [50.062, 19.92];
const south: [number, number] = [50.059, 19.92];
const east: [number, number] = [50.06, 19.921];
const west: [number, number] = [50.06, 19.919];

const roads: Road[] = [
  { id: 'way/1', name: 'Pionowa', direction: 'twoway', path: [northEnd, north, center, south] },
  { id: 'way/2', name: 'Pozioma', direction: 'forward', path: [west, center, east] },
];

const segments = getRoadSegments(roads);

function segmentWith(point: [number, number]): RoadSegment {
  return segments.find(segment => segment.path.some(item => toPositionKey(item) === toPositionKey(point)) && segment.path.length > 2)
    ?? segments.find(segment => segment.path.some(item => toPositionKey(item) === toPositionKey(point)))!;
}

function toPoint(position: [number, number]) {
  return { type: 'Point', coordinates: [position[1], position[0]] };
}

describe('getRoadSegments', () => {
  it('cuts roads at junctions and dead ends', () => {
    expect(segments).toHaveLength(4);
    for (const segment of segments) {
      expect(segment.path.some(point => toPositionKey(point) === toPositionKey(center))).toBe(true);
    }
  });

  it('keeps inner vertices and dead ends as nodes', () => {
    const top = segmentWith(north);
    expect(top.path).toHaveLength(3);
    expect(top.path).toEqual([center, north, northEnd]);
    expect(top.nodes).toEqual([north, northEnd]);
    expect(top.roadIds).toEqual(['way/1']);
    expect(top.length).toBeCloseTo(222.64, 1);
  });

  it('names a segment by its ordered end keys', () => {
    const top = segmentWith(north);
    expect(top.id).toBe(`${toPositionKey(center)}|${toPositionKey(northEnd)}`);
  });

  it('joins a segment across features', () => {
    const joined = getRoadSegments([
      { id: 'a', name: 'A', direction: 'twoway', path: [northEnd, north] },
      { id: 'b', name: 'B', direction: 'twoway', path: [north, center] },
    ]);
    expect(joined).toHaveLength(1);
    expect(joined[0].roadIds.sort()).toEqual(['a', 'b']);
    expect(joined[0].nodes).toEqual([center, north, northEnd]);
  });

  it('sends both ends of a segment between two junctions', () => {
    const left: [number, number] = [50.06, 19.918];
    const right: [number, number] = [50.06, 19.922];
    const linked = getRoadSegments([
      { id: 'h', name: 'H', direction: 'twoway', path: [left, west, center, right] },
      { id: 'v1', name: 'V1', direction: 'twoway', path: [[50.061, 19.919], west] },
      { id: 'v2', name: 'V2', direction: 'twoway', path: [north, center] },
    ]);
    const between = linked.find(segment => segment.path.length === 2
      && segment.path.every(point => [west, center].some(item => toPositionKey(item) === toPositionKey(point))))!;
    expect(between.nodes).toEqual(between.path);
  });

  it('gives parallel segments with the same ends different ids', () => {
    const a: [number, number] = [50.06, 19.918];
    const b: [number, number] = [50.06, 19.922];
    const parallel = getRoadSegments([
      { id: 'top', name: 'T', direction: 'twoway', path: [a, [50.061, 19.92], b] },
      { id: 'bottom', name: 'B', direction: 'twoway', path: [a, [50.059, 19.92], b] },
      { id: 'stub-a', name: 'SA', direction: 'twoway', path: [[50.06, 19.917], a] },
      { id: 'stub-b', name: 'SB', direction: 'twoway', path: [b, [50.06, 19.923]] },
    ]);
    const ids = parallel.map(segment => segment.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter(id => id.split('|').length === 3)).toHaveLength(2);
  });

  it('closes a loop without a junction', () => {
    const loop = getRoadSegments([
      { id: 'loop', name: 'L', direction: 'twoway', path: [west, north, east, south, west] },
    ]);
    expect(loop).toHaveLength(1);
    expect(loop[0].path).toHaveLength(5);
  });

  it('skips repeated vertices', () => {
    const repeated = getRoadSegments([{ id: 'r', name: 'R', direction: 'twoway', path: [north, north, center] }]);
    expect(repeated).toHaveLength(1);
    expect(repeated[0].path).toHaveLength(2);
  });
});

describe('serializeRoadClosures', () => {
  it('writes one close event per segment with its nodes', () => {
    const top = segmentWith(north);
    const events = serializeRoadClosures(undefined, new Map([[top.id, '15']]), segments);
    expect(events).toEqual([{ event_type: 'CLOSE', start_time: 15, nodes: [toPoint(north), toPoint(northEnd)] }]);
  });

  it('never writes a start time below one', () => {
    const top = segmentWith(north);
    const [event] = serializeRoadClosures(undefined, new Map([[top.id, '0']]), segments) as { start_time: number }[];
    expect(event.start_time).toBe(1);
  });

  it('keeps other events and drops unknown segments', () => {
    const other = { event_type: 'OPEN', start_time: 5 };
    const events = serializeRoadClosures([other], new Map([['missing', '5']]), segments);
    expect(events).toEqual([other]);
  });

  it('replaces close events it recognizes', () => {
    const top = segmentWith(north);
    const old = { event_type: 'CLOSE', start_time: 3, nodes: [toPoint(north)] };
    const events = serializeRoadClosures([old], new Map([[top.id, '20']]), segments) as { start_time: number }[];
    expect(events).toHaveLength(1);
    expect(events[0].start_time).toBe(20);
  });
});

describe('parseRoadClosures', () => {
  it('reads back serialized closures', () => {
    const closures = new Map([[segmentWith(north).id, '15'], [segmentWith(west).id, '40']]);
    const events = serializeRoadClosures(undefined, closures, segments);
    expect(parseRoadClosures(events, segments)).toEqual(closures);
  });

  it('reads start time one as zero', () => {
    const closures = new Map([[segmentWith(north).id, '0']]);
    const events = serializeRoadClosures(undefined, closures, segments);
    expect(parseRoadClosures(events, segments)).toEqual(closures);
  });

  it('reads a whole road event as every segment it covers', () => {
    const events = [{ event_type: 'CLOSE', start_time: 10, nodes: [northEnd, north, center, south].map(toPoint) }];
    const closed = parseRoadClosures(events, segments);
    expect([...closed.keys()].sort()).toEqual([segmentWith(north).id, segmentWith(south).id].sort());
  });

  it('ignores events it cannot match', () => {
    const events = [
      { event_type: 'CLOSE', start_time: 10, nodes: [toPoint([51, 20])] },
      { event_type: 'CLOSE', start_time: 10, nodes: [] },
      { event_type: 'CLOSE', start_time: 10, nodes: [{ coordinates: [1] }] },
      { event_type: 'OPEN', nodes: [toPoint(north)] },
      null,
    ];
    expect(parseRoadClosures(events, segments).size).toBe(0);
    expect(parseRoadClosures('none', segments).size).toBe(0);
  });
});

describe('countOtherEvents', () => {
  it('counts events that are not recognized closures', () => {
    const events = [
      ...serializeRoadClosures(undefined, new Map([[segmentWith(north).id, '15']]), segments),
      { event_type: 'OPEN' },
      { event_type: 'CLOSE', nodes: [toPoint([51, 20])] },
    ];
    expect(countOtherEvents(events, segments)).toBe(2);
    expect(countOtherEvents(undefined, segments)).toBe(0);
  });
});

describe('getRoadClosureTicks', () => {
  it('shows a closure from the frame before its start time', () => {
    const top = segmentWith(north);
    const events = serializeRoadClosures(undefined, new Map([[top.id, '15'], [segmentWith(west).id, '0']]), segments);
    const ticks = getRoadClosureTicks(events, roads);
    expect(ticks).toContainEqual({ segmentId: top.id, path: top.path, startTick: 14 });
    expect(ticks.find(item => item.segmentId === segmentWith(west).id)!.startTick).toBe(0);
  });
});
