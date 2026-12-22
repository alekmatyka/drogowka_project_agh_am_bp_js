import { describe, expect, it } from 'vitest';
import type { Road } from '../types/simulation';
import { EMPTY_SIMULATION } from './frameSimulation';
import { buildMapPreview, getRoadEndEntryNodes } from './mapPreview';

function road(id: string, highway: string, path: [number, number][], direction: Road['direction'] = 'twoway'): Road {
  return { id, name: id, highway, direction, path };
}

describe('getRoadEndEntryNodes', () => {
  it('weights the dead ends of a two-way road by its class', () => {
    const ends = getRoadEndEntryNodes([road('a', 'primary', [[50, 20], [50.001, 20]])]);
    expect(ends).toEqual([
      { position: [50, 20], source: 40, destination: 40 },
      { position: [50.001, 20], source: 40, destination: 40 },
    ]);
  });

  it('gives a one-way road a source at its start and a destination at its end', () => {
    const forward = getRoadEndEntryNodes([road('a', 'secondary', [[50, 20], [50.001, 20]], 'forward')]);
    expect(forward).toEqual([
      { position: [50, 20], source: 30, destination: 0 },
      { position: [50.001, 20], source: 0, destination: 30 },
    ]);
    const backward = getRoadEndEntryNodes([road('a', 'secondary', [[50, 20], [50.001, 20]], 'backward')]);
    expect(backward[0]).toEqual({ position: [50, 20], source: 0, destination: 30 });
  });

  it('counts link roads as their base class', () => {
    const [end] = getRoadEndEntryNodes([road('a', 'motorway_link', [[50, 20], [50.001, 20]])]);
    expect(end.source).toBe(50);
  });

  it('skips service roads and roads without a class', () => {
    expect(getRoadEndEntryNodes([road('a', 'service', [[50, 20], [50.001, 20]])])).toEqual([]);
    expect(getRoadEndEntryNodes([{ id: 'b', name: 'b', direction: 'twoway', path: [[50, 20], [50.001, 20]] }])).toEqual([]);
  });

  it('skips vertices with more than one neighbour', () => {
    const ends = getRoadEndEntryNodes([
      road('a', 'residential', [[50, 20], [50.001, 20], [50.002, 20]]),
      road('b', 'tertiary', [[50.001, 20], [50.001, 20.001]]),
    ]);
    expect(ends.map(end => end.position)).toEqual([[50, 20], [50.002, 20], [50.001, 20.001]]);
    expect(ends[2].source).toBe(15);
  });

  it('takes the highest weight where roads meet at an end', () => {
    const ends = getRoadEndEntryNodes([
      road('a', 'living_street', [[50, 20], [50.001, 20]]),
      road('b', 'trunk', [[50.001, 20], [50, 20]]),
    ]);
    expect(ends.every(end => end.source === 50)).toBe(true);
  });
});

describe('buildMapPreview', () => {
  const geojson = {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { '@id': 'way/1', highway: 'primary' }, geometry: { type: 'LineString', coordinates: [[19.92, 50.061], [19.92, 50.06], [19.92, 50.059]] } },
      { type: 'Feature', properties: { '@id': 'way/2', highway: 'residential' }, geometry: { type: 'LineString', coordinates: [[19.919, 50.06], [19.92, 50.06], [19.921, 50.06]] } },
      { type: 'Feature', properties: { '@id': 'node/1', highway: 'traffic_signals' }, geometry: { type: 'Point', coordinates: [19.92, 50.06] } },
    ],
    entry_nodes: [
      { geometry: { type: 'Point', coordinates: [19.92, 50.061] }, source_priority: 5, destination_priority: 'x' },
      { geometry: { type: 'Point', coordinates: ['a', 'b'] } },
      null,
    ],
    traffic_lights: [
      { '@id': 'node/1', type: 'multiple', directions: [{ dirId: 1, geometry: { type: 'Point', coordinates: [19.92, 50.061] } }], phases: [{ duration: 20, pass: [1] }] },
    ],
    events: [
      { event_type: 'CLOSE', start_time: 12, nodes: [{ type: 'Point', coordinates: [19.92, 50.061] }] },
    ],
  };

  it('rejects anything but a feature collection', () => {
    expect(buildMapPreview(null, 'x')).toBeNull();
    expect(buildMapPreview('x', 'x')).toBeNull();
    expect(buildMapPreview({ type: 'Feature' }, 'x')).toBeNull();
    expect(buildMapPreview({ type: 'FeatureCollection' }, 'x')).toBeNull();
  });

  it('reads roads and lights into the preview simulation', () => {
    const preview = buildMapPreview(geojson, 'mapa.geojson')!;
    expect(preview.simulation.metadata.name).toBe('mapa.geojson');
    expect(preview.simulation.roads.map(item => item.id)).toEqual(['way/1', 'way/2']);
    expect(preview.simulation.trafficLights.map(item => item.id)).toEqual(['node/1']);
    expect(preview.simulation.cars).toEqual([]);
  });

  it('centres the map on the first road', () => {
    const preview = buildMapPreview(geojson, 'm')!;
    expect(preview.simulation.metadata.mapCenter[0]).toBeCloseTo(50.06);
    expect(preview.simulation.metadata.mapCenter[1]).toBeCloseTo(19.92);
  });

  it('reads entry nodes with priority fallbacks', () => {
    const preview = buildMapPreview(geojson, 'm')!;
    expect(preview.entryNodes).toEqual([
      { id: 'entry-node-0', position: [50.061, 19.92], sourcePriority: '5', destinationPriority: '10' },
    ]);
  });

  it('reads light phases and closures', () => {
    const preview = buildMapPreview(geojson, 'm')!;
    expect(preview.lightPhases.get('node/1')).toHaveLength(1);
    expect(preview.lightGroups).toEqual([]);
    expect([...preview.roadClosures.values()]).toEqual(['12']);
  });

  it('centres on a light or entry nodes without roads', () => {
    const lightOnly = buildMapPreview({ type: 'FeatureCollection', features: [geojson.features[2]] }, 'm')!;
    expect(lightOnly.simulation.metadata.mapCenter).toEqual([50.06, 19.92]);

    const entriesOnly = buildMapPreview({
      type: 'FeatureCollection',
      features: [],
      entry_nodes: [
        { geometry: { coordinates: [20, 50] } },
        { geometry: { coordinates: [20.002, 50.002] } },
      ],
    }, 'm')!;
    expect(entriesOnly.simulation.metadata.mapCenter[0]).toBeCloseTo(50.001);
    expect(entriesOnly.simulation.metadata.mapCenter[1]).toBeCloseTo(20.001);

    const empty = buildMapPreview({ type: 'FeatureCollection', features: [] }, 'm')!;
    expect(empty.simulation.metadata.mapCenter).toEqual(EMPTY_SIMULATION.metadata.mapCenter);
  });
});
