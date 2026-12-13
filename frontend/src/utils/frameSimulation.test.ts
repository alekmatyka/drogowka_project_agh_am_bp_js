import { describe, expect, it } from 'vitest';
import type { Road, TrafficLight } from '../types/simulation';
import {
  applyRoadDirections,
  applyRoadPaths,
  applyTrafficLights,
  fromFrameSimulation,
  isFrameSimulation,
  parseFeatureCollectionModel,
  type FrameSimulation,
} from './frameSimulation';

const model = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { '@id': 'way/11', highway: 'primary', name: 'Pionowa', maxspeed: '40' }, geometry: { type: 'LineString', coordinates: [[19.92, 50.061], [19.92, 50.06], [19.92, 50.059]] } },
    { type: 'Feature', properties: { id: 12, highway: 'residential', oneway: 'yes', maxspeed: 30 }, geometry: { type: 'LineString', coordinates: [[19.919, 50.06], [19.92, 50.06]] } },
    { type: 'Feature', properties: { highway: 'service', oneway: '-1', maxspeed: 'none' }, geometry: { type: 'LineString', coordinates: [[19.92, 50.06], [19.921, 50.06]] } },
    { type: 'Feature', properties: { '@id': 'way/14', highway: 'footway' }, geometry: { type: 'LineString', coordinates: [[19.93, 50.07], [19.931, 50.07]] } },
    { type: 'Feature', properties: { '@id': 'way/15', highway: 'residential' }, geometry: { type: 'LineString', coordinates: [[19.93, 50.07]] } },
    { type: 'Feature', properties: { '@id': 'node/1', highway: 'traffic_signals' }, geometry: { type: 'Point', coordinates: [19.92, 50.06] } },
    { type: 'Feature', properties: { highway: 'traffic_signals' }, geometry: { type: 'Point', coordinates: [19.92, 50.059] } },
    { type: 'Feature', properties: { highway: 'bus_stop' }, geometry: { type: 'Point', coordinates: [19.92, 50.059] } },
    { type: 'Feature', properties: { highway: 'traffic_signals' }, geometry: { type: 'Point', coordinates: [] } },
    { type: 'Feature', properties: { highway: 'primary' } },
    null,
  ],
};

describe('isFrameSimulation', () => {
  it('needs a simulation id and frames', () => {
    expect(isFrameSimulation({ simulationId: 'a', frames: [] })).toBe(true);
    expect(isFrameSimulation({ simulationId: 1, frames: [] })).toBe(false);
    expect(isFrameSimulation({ simulationId: 'a' })).toBe(false);
    expect(isFrameSimulation(null)).toBe(false);
  });
});

describe('parseFeatureCollectionModel', () => {
  const parsed = parseFeatureCollectionModel(model);

  it('returns nothing for anything but a feature collection', () => {
    expect(parseFeatureCollectionModel(undefined)).toEqual({ roads: [], intersections: [], trafficLights: [] });
    expect(parseFeatureCollectionModel({ type: 'Feature' })).toEqual({ roads: [], intersections: [], trafficLights: [] });
  });

  it('reads drivable roads with at least two points', () => {
    expect(parsed.roads.map(road => road.id)).toEqual(['way/11', '12', 'road-2']);
  });

  it('reads road properties', () => {
    const [first, second, third] = parsed.roads;
    expect(first).toEqual({
      id: 'way/11',
      name: 'Pionowa',
      path: [[50.061, 19.92], [50.06, 19.92], [50.059, 19.92]],
      maxSpeed: 40,
      highway: 'primary',
      direction: 'twoway',
      osmId: 11,
    });
    expect(second).toMatchObject({ name: '12', maxSpeed: 30, direction: 'forward', osmId: 12 });
    expect(third).toMatchObject({ maxSpeed: undefined, direction: 'backward', osmId: 2 });
  });

  it('reads traffic lights with fallback ids', () => {
    expect(parsed.trafficLights.map(light => [light.id, light.position])).toEqual([
      ['node/1', [50.06, 19.92]],
      ['light-6', [50.059, 19.92]],
    ]);
  });
});

describe('applyRoadDirections', () => {
  it('returns the same model without edits', () => {
    expect(applyRoadDirections(model, new Map())).toBe(model);
  });

  it('writes oneway strings to the edited features', () => {
    const result = applyRoadDirections(model, new Map([['way/11', 'forward'], ['12', 'twoway'], ['road-2', 'backward']]));
    const properties = (result.features as { properties: Record<string, unknown> }[]).slice(0, 4).map(feature => feature.properties);
    expect(properties.map(item => item.oneway)).toEqual(['yes', 'no', '-1', undefined]);
    expect(properties[0].name).toBe('Pionowa');
  });
});

describe('applyRoadPaths', () => {
  it('returns the same model without roads', () => {
    expect(applyRoadPaths(model, [])).toBe(model);
  });

  it('rewrites changed paths and appends new roads', () => {
    const roads: Road[] = [
      { id: 'way/11', name: 'Pionowa', direction: 'twoway', path: [[50.061, 19.92], [50.0605, 19.92], [50.06, 19.92]] },
      { id: 'new-1', name: 'Nowa ulica 1', direction: 'twoway', path: [[50.06, 19.92], [50.062, 19.922]] },
    ];
    const features = applyRoadPaths(model, roads).features as Record<string, unknown>[];
    expect(features).toHaveLength(model.features.length + 1);
    expect(features[0].geometry).toEqual({ type: 'LineString', coordinates: [[19.92, 50.061], [19.92, 50.0605], [19.92, 50.06]] });
    expect(features[1]).toBe(model.features[1]);
    expect(features[features.length - 1]).toEqual({
      type: 'Feature',
      properties: { '@id': 'new-1', highway: 'residential' },
      geometry: { type: 'LineString', coordinates: [[19.92, 50.06], [19.922, 50.062]] },
    });
  });
});

describe('applyTrafficLights', () => {
  it('drops removed lights and appends new ones', () => {
    const lights: TrafficLight[] = [
      { id: 'node/1', position: [50.06, 19.92], schedule: [] },
      { id: 'custom-light-1', position: [50.061, 19.92], schedule: [] },
    ];
    const features = applyTrafficLights(model, lights).features as Record<string, unknown>[];
    const lightFeatures = features.filter(feature => (feature?.properties as Record<string, unknown> | undefined)?.highway === 'traffic_signals');
    expect(lightFeatures.map(feature => (feature.properties as Record<string, unknown>)['@id'])).toEqual(['node/1', 'custom-light-1']);
    expect(lightFeatures[1].geometry).toEqual({ type: 'Point', coordinates: [19.92, 50.061] });
    expect(features).toContain(null);
  });

  it('keeps a model without features', () => {
    const empty = { type: 'FeatureCollection' };
    expect(applyTrafficLights(empty, [])).toBe(empty);
  });
});

describe('fromFrameSimulation', () => {
  const raw: FrameSimulation = {
    simulationId: 'sim-1',
    model: {
      ...model,
      events: [{ event_type: 'CLOSE', start_time: 5, nodes: [{ type: 'Point', coordinates: [19.92, 50.061] }] }],
    },
    frames: [
      { time: '2026-12-13T08:00:00Z', cars: [] },
      { time: '2026-12-13T08:00:01Z', cars: [{ id: 2, x: 19.92, y: 50.061, s: 10, l: 10 }, { id: 1, x: 19.919, y: 50.06, s: 0 }] },
      { time: '2026-12-13T08:00:02Z', cars: [{ id: 2, x: 19.92, y: 50.0605, s: 12, l: 10 }] },
    ],
    lights_frames: [
      { time: 't0', lights: [{ x: 50.0591, y: 19.92, green_x: [], green_y: [] }, { x: 50.06, y: 19.92, green_x: [19.92], green_y: [50.061] }] },
      { time: 't1', lights: [{ x: 50.0591, y: 19.92, green_x: [], green_y: [] }, { x: 50.06, y: 19.92, green_x: [19.92], green_y: [50.061] }] },
      { time: 't2', lights: [{ x: 50.0591, y: 19.92, green_x: [19.92], green_y: [50.058] }, { x: 50.06, y: 19.92, green_x: [], green_y: [] }] },
    ],
  };
  const simulation = fromFrameSimulation(raw);

  it('reads metadata from the frames', () => {
    expect(simulation.metadata).toMatchObject({
      name: 'sim-1',
      tickDurationMs: 1000,
      totalTicks: 2,
      startTime: '08:00:00',
      simSecondsPerTick: 1,
    });
  });

  it('centres the map on the first cars', () => {
    expect(simulation.metadata.mapCenter[0]).toBeCloseTo(50.0605);
    expect(simulation.metadata.mapCenter[1]).toBeCloseTo(19.9195);
  });

  it('groups frames into cars sorted by id', () => {
    expect(simulation.cars.map(car => car.id)).toEqual(['1', '2']);
    expect(simulation.cars[1]).toMatchObject({
      label: 'Car 2',
      length: 10,
      positions: [[1, 50.061, 19.92, 10], [2, 50.0605, 19.92, 12]],
    });
    expect(simulation.cars[0].length).toBeUndefined();
    expect(simulation.cars[0].color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('reads the echoed model', () => {
    expect(simulation.roads).toHaveLength(3);
    expect(simulation.trafficLights.map(light => light.id)).toEqual(['node/1', 'light-6']);
  });

  it('builds light schedules from the nearest light rows', () => {
    expect(simulation.trafficLights[0].schedule).toEqual([[0, 'green'], [2, 'red']]);
    expect(simulation.trafficLights[1].schedule).toEqual([[0, 'red'], [2, 'green']]);
    expect(simulation.lightFrames).toHaveLength(3);
  });

  it('reads closures from the echoed events', () => {
    expect(simulation.roadClosures).toHaveLength(1);
    expect(simulation.roadClosures![0].startTick).toBe(4);
  });

  it('falls back to defaults for odd frames', () => {
    const odd = fromFrameSimulation({
      simulationId: 'x',
      frames: [{ time: 'not a date', cars: [] }, { time: 'also not', cars: [] }],
      lights_frames: [null, { time: 't', lights: [null, { x: 'a', y: 1 }] }, { time: 5 }] as unknown as FrameSimulation['lights_frames'],
    });
    expect(odd.metadata.tickDurationMs).toBe(1000);
    expect(odd.metadata.startTime).toBe('00:00:00');
    expect(odd.metadata.mapCenter).toEqual([50.0647, 19.9238]);
    expect(odd.lightFrames).toEqual([{ time: 't', lights: [] }]);
    expect(odd.cars).toEqual([]);
  });

  it('handles an empty run', () => {
    const empty = fromFrameSimulation({ simulationId: 'x', frames: [] });
    expect(empty.metadata.totalTicks).toBe(0);
    expect(empty.metadata.startTime).toBe('00:00:00');
    expect(empty.lightFrames).toEqual([]);
  });

  it('centres on roads or lights when there are no cars', () => {
    const roadsOnly = fromFrameSimulation({ simulationId: 'x', frames: [{ time: '', cars: [] }], model });
    expect(roadsOnly.metadata.mapCenter[0]).toBeCloseTo(50.06);
    const lightsOnly = fromFrameSimulation({
      simulationId: 'x',
      frames: [],
      model: { type: 'FeatureCollection', features: [model.features[5]] },
    });
    expect(lightsOnly.metadata.mapCenter).toEqual([50.06, 19.92]);
  });

  it('colours cars with text ids', () => {
    const named = fromFrameSimulation({ simulationId: 'x', frames: [{ time: '', cars: [{ id: 'abc', x: 20, y: 50, s: 0 }] }] });
    expect(named.cars[0].color).toMatch(/^#[0-9a-f]{6}$/);
  });
});
