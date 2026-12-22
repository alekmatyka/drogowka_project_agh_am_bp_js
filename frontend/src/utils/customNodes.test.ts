import { describe, expect, it } from 'vitest';
import type { Road } from '../types/simulation';
import { getDistance } from './geo';
import {
  applyCustomNodes,
  createCustomNode,
  findNearestRoad,
  getRoadPoint,
  insertNodes,
  type CustomNode,
  type CustomRoad,
} from './customNodes';

const roads: Road[] = [
  { id: 'a', name: 'A', direction: 'twoway', path: [[50, 20], [50.001, 20], [50.002, 20]] },
  { id: 'b', name: 'B', direction: 'forward', path: [[50, 20.002], [50.002, 20.002]] },
];

describe('findNearestRoad', () => {
  it('returns null without roads', () => {
    expect(findNearestRoad([50, 20], [])).toBeNull();
  });

  it('projects onto the nearest segment', () => {
    const nearest = findNearestRoad([50.0015, 20.0003], roads)!;
    expect(nearest.roadId).toBe('a');
    expect(nearest.segmentIndex).toBe(1);
    expect(nearest.point[0]).toBeCloseTo(50.0015);
    expect(nearest.point[1]).toBe(20);
    expect(nearest.distance).toBeCloseTo(getDistance([50.0015, 20.0003], [50.0015, 20]));
  });

  it('clamps the projection to the segment ends', () => {
    const nearest = findNearestRoad([49.999, 20], roads)!;
    expect(nearest.point).toEqual([50, 20]);
  });

  it('handles a segment of zero length', () => {
    const nearest = findNearestRoad([50, 20.001], [{ id: 'p', path: [[50, 20], [50, 20]] }])!;
    expect(nearest.point).toEqual([50, 20]);
  });
});

describe('getRoadPoint', () => {
  it('returns null without roads', () => {
    expect(getRoadPoint([50, 20], [])).toBeNull();
  });

  it('snaps to a vertex within two metres', () => {
    const point = getRoadPoint([50.00101, 20.00001], roads)!;
    expect(point.isVertex).toBe(true);
    expect(point.point).toEqual([50.001, 20]);
  });

  it('returns a point on the segment otherwise', () => {
    const point = getRoadPoint([50.0005, 20.0001], roads)!;
    expect(point.isVertex).toBe(false);
    expect(point.roadId).toBe('a');
    expect(point.point[0]).toBeCloseTo(50.0005);
  });
});

describe('createCustomNode', () => {
  it('creates a node on the road between vertices', () => {
    const node = createCustomNode('n1', [50.0005, 20.0001], roads)!;
    expect(node.id).toBe('n1');
    expect(node.roadId).toBe('a');
    expect(node.point[1]).toBe(20);
  });

  it('creates nothing on an existing vertex', () => {
    expect(createCustomNode('n1', [50.001, 20], roads)).toBeNull();
  });

  it('creates nothing without roads', () => {
    expect(createCustomNode('n1', [50.001, 20], [])).toBeNull();
  });
});

describe('applyCustomNodes', () => {
  const customRoads: CustomRoad[] = [
    { id: 'new-1', path: [[50.002, 20], [50.002, 20.002]] },
    { id: 'new-2', path: [[50, 20], [50, 20.002]] },
  ];

  it('appends new roads as two-way residential streets', () => {
    const result = applyCustomNodes(roads, customRoads, []);
    expect(result).toHaveLength(4);
    expect(result[2]).toEqual({
      id: 'new-1',
      name: 'Nowa ulica 1',
      path: customRoads[0].path,
      highway: 'residential',
      direction: 'twoway',
      custom: true,
    });
    expect(result[3].name).toBe('Nowa ulica 2');
  });

  it('inserts nodes into their road in order', () => {
    const nodes: CustomNode[] = [
      { id: 'n1', roadId: 'a', point: [50.0015, 20] },
      { id: 'n2', roadId: 'a', point: [50.0005, 20] },
      { id: 'n3', roadId: 'new-1', point: [50.002, 20.001] },
    ];
    const result = applyCustomNodes(roads, customRoads, nodes);
    expect(result[0].path).toEqual([[50, 20], [50.0005, 20], [50.001, 20], [50.0015, 20], [50.002, 20]]);
    expect(result[1].path).toBe(roads[1].path);
    expect(result[2].path).toEqual([[50.002, 20], [50.002, 20.001], [50.002, 20.002]]);
  });

  it('does not insert a point that is already a vertex', () => {
    const result = applyCustomNodes(roads, [], [{ id: 'n1', roadId: 'a', point: [50.001, 20] }]);
    expect(result[0].path).toHaveLength(3);
  });

  it('does not insert into a road without segments', () => {
    const single: Road[] = [{ id: 's', name: 'S', direction: 'twoway', path: [[50, 20]] }];
    const result = applyCustomNodes(single, [], [{ id: 'n1', roadId: 's', point: [50.001, 20] }]);
    expect(result[0].path).toEqual([[50, 20]]);
  });
});

describe('insertNodes', () => {
  it('writes nodes into new roads only', () => {
    const customRoads: CustomRoad[] = [{ id: 'new-1', path: [[50, 20], [50, 20.002]] }];
    const result = insertNodes(customRoads, [
      { id: 'n1', roadId: 'new-1', point: [50, 20.001] },
      { id: 'n2', roadId: 'a', point: [50.0005, 20] },
    ]);
    expect(result).toEqual([{ id: 'new-1', path: [[50, 20], [50, 20.001], [50, 20.002]] }]);
  });
});
