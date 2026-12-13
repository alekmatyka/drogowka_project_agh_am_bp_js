import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import LightGroupCard from '../components/LightGroupCard';
import MapContextMenu, { type MapContextMenuItem } from '../components/MapContextMenu';
import MapLayerToggles from '../components/MapLayerToggles';
import LightPhasesCard from '../components/LightPhasesCard';
import PanelHead from '../components/PanelHead';
import MapView, { type DirectionBadge, type HitLine, type MapContextMenuEvent, type PlacementPreview } from '../components/MapView';
import type { Road, RoadDirection, Simulation, TrafficLight } from '../types/simulation';
import {
  applyCustomNodes,
  createCustomNode,
  findNearestRoad,
  getRoadPoint,
  insertNodes,
  VERTEX_SNAP_METERS,
  type CustomNode,
  type CustomRoad,
  type RoadPoint,
} from '../utils/customNodes';
import { getDistance } from '../utils/geo';
import { applyRoadDirections, applyRoadPaths, applyTrafficLights, EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import {
  computeLightDirections,
  getGroupLightPhases,
  getLightLabel,
  getPhaseDirections,
  MAX_LIGHT_CYCLE,
  serializeTrafficLightOptions,
  toPositionKey,
  type LightGroupDraft,
  type LightGroupPhaseDraft,
  type LightPhaseDraft,
} from '../utils/trafficLights';
import { buildMapPreview, getRoadEndEntryNodes, type EntryNodeDraft, type MapPreview } from '../utils/mapPreview';
import { countOtherEvents, getRoadSegments, serializeRoadClosures, type RoadSegment } from '../utils/roadClosures';
import { snapToRoad } from '../utils/roadSnap';
import { formatCount } from '../utils/simulation';
import {
  getDefaultPhases,
  parseLightArrivals,
  planGroupPhases,
  planLightPhases,
  unrollPhases,
  type ArrivalWindow,
  type LightArrivals,
  type WebsterPlan,
} from '../utils/webster';

const DEFAULT_ENTRY_PRIORITY = 10;
const DEFAULT_PHASE_DURATION = 30;
const SIMULATION_TICKS = 1000;
const ROUTE_SAMPLE_TICKS = 5000;
const MAX_SAMPLE_SIZE = 200;
const SELECTED_LIGHT_COLOR = '#f59e0b';
const LAST_SETUP_MAP_STORAGE_KEY = 'drogowka:last-setup-map';
const NEXT_ROAD_DIRECTION: Record<RoadDirection, RoadDirection> = {
  twoway: 'forward',
  forward: 'backward',
  backward: 'twoway',
};

type MapMode = 'idle' | 'nodes' | 'roads' | 'joining' | 'placing' | 'moving' | 'directions' | 'lights' | 'grouping' | 'closures';

interface SetupDraft {
  entryNodes: EntryNodeDraft[];
  customNodes: CustomNode[];
  customRoads: CustomRoad[];
  roadDirections: [string, RoadDirection][];
  trafficLights: TrafficLight[];
  lightPhases: [string, LightPhaseDraft[]][];
  lightGroups: LightGroupDraft[];
  roadClosures: [string, string][];
  initialVehicles: string;
  spawnInterval: string;
  globalOptimization?: boolean;
  sampleSize?: string;
  sampleTicks?: string;
  arrivalWindows?: { key: string; windows: { start: number; at: number; arrivals: [string, [number, number][]][] }[] };
}

interface PointMove {
  from: [number, number];
  to: [number, number];
  roadId?: string;
}

interface StoredSetupMap {
  fileName: string;
  raw: string;
  draft?: SetupDraft;
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEntryNode(position: [number, number]): EntryNodeDraft {
  return {
    id: createId('entry'),
    position,
    sourcePriority: String(DEFAULT_ENTRY_PRIORITY),
    destinationPriority: String(DEFAULT_ENTRY_PRIORITY),
  };
}

function createTrafficLight(position: [number, number]): TrafficLight {
  return {
    id: createId('custom-light'),
    position,
    schedule: [],
  };
}

function createPhase(): LightPhaseDraft {
  return {
    id: createId('phase'),
    duration: String(DEFAULT_PHASE_DURATION),
    pass: [],
    to: [],
  };
}

function createGroup(): LightGroupDraft {
  return {
    id: createId('group'),
    lightIds: [],
    phases: [],
  };
}

function createGroupPhase(): LightGroupPhaseDraft {
  return {
    id: createId('group-phase'),
    duration: String(DEFAULT_PHASE_DURATION),
    lights: {},
  };
}

function withoutKeys<T>(map: Map<string, T>, keys: Set<string>): Map<string, T> {
  return new Map([...map].filter(([key]) => !keys.has(key)));
}

function movePoints(points: [number, number][], move: PointMove): [number, number][] {
  const key = toPositionKey(move.from);
  return points.map(point => (toPositionKey(point) === key ? move.to : point));
}

function moveItems<T extends { position: [number, number] }>(items: T[], move: PointMove | null): T[] {
  if (!move) return items;
  const key = toPositionKey(move.from);
  return items.map(item => (toPositionKey(item.position) === key ? { ...item, position: move.to } : item));
}

function toggleId(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter(current => current !== id) : [...ids, id];
}

// Text like '1.' reads as '' with badInput set, and '' is the only state React will not write back over it.
function resolveNumericString(input: HTMLInputElement, oldValue: string): string {
  const value = input.value;
  if (value === '') return input.validity.badInput ? '' : '0';
  if (oldValue === '0') {
    if (value.startsWith('0') && value.length > 1 && !value.startsWith('0.')) {
      return value.substring(1);
    } else if (value.endsWith('0') && value.length === 2) {
      return value.substring(0, 1);
    }
  }
  return value;
}

function resolveRangeEnd(input: HTMLInputElement, oldValue = ''): string {
  const value = resolveNumericString(input, oldValue);
  return value === '0' ? '' : value;
}

function readStoredSetupMap(): StoredSetupMap | null {
  try {
    const storedValue = sessionStorage.getItem(LAST_SETUP_MAP_STORAGE_KEY);
    if (!storedValue) return null;

    const parsed = JSON.parse(storedValue) as Partial<StoredSetupMap>;
    if (typeof parsed.fileName !== 'string' || typeof parsed.raw !== 'string') return null;

    return {
      fileName: parsed.fileName,
      raw: parsed.raw,
      draft: parsed.draft,
    };
  } catch {
    return null;
  }
}

function serializeEntryNodes(entryNodes: EntryNodeDraft[]) {
  return entryNodes.map(entryNode => ({
    geometry: {
      type: 'Point',
      coordinates: [entryNode.position[1], entryNode.position[0]],
    },
    source_priority: Number(entryNode.sourcePriority) || 0,
    destination_priority: Number(entryNode.destinationPriority) || 0,
  }));
}

function formatWebsterPlan(plan: WebsterPlan): string {
  return `Y ${plan.load.toFixed(2)}${plan.saturated ? ' (przeciążone)' : ''}, Webster ${plan.cycle} s`;
}

function isWholeNumberInRange(value: string, min: number, max: number): boolean {
  const parsed = Number(value);
  return value !== '' && Number.isInteger(parsed) && parsed >= min && parsed <= max;
}

export default function SetupPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  const [mapPreview, setMapPreview] = useState<MapPreview | null>(null);
  const [mapFile, setMapFile] = useState<File | null>(null);
  const [mapSource, setMapSource] = useState<Record<string, unknown> | null>(null);
  const [entryNodes, setEntryNodes] = useState<EntryNodeDraft[]>([]);
  const [customNodes, setCustomNodes] = useState<CustomNode[]>([]);
  const [customRoads, setCustomRoads] = useState<CustomRoad[]>([]);
  const [roadDirections, setRoadDirections] = useState<Map<string, RoadDirection>>(new Map());
  const [trafficLights, setTrafficLights] = useState<TrafficLight[]>([]);
  const [lightPhases, setLightPhases] = useState<Map<string, LightPhaseDraft[]>>(new Map());
  const [selectedLightId, setSelectedLightId] = useState<string | null>(null);
  const [lightGroups, setLightGroups] = useState<LightGroupDraft[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [roadClosures, setRoadClosures] = useState<Map<string, string>>(new Map());
  const [arrivalWindows, setArrivalWindows] = useState<{ key: string; windows: ArrivalWindow[] } | null>(null);
  const [mapMode, setMapMode] = useState<MapMode>('idle');
  const [joinStart, setJoinStart] = useState<RoadPoint | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [draggedPoint, setDraggedPoint] = useState<PointMove | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    point: [number, number];
    size: [number, number];
    title: string;
    items: MapContextMenuItem[];
    targetId: string | null;
    segmentPath?: [number, number][];
  } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const [initialVehicles, setInitialVehicles] = useState('10');
  const [spawnInterval, setSpawnInterval] = useState('3.0');
  const [globalOptimization, setGlobalOptimization] = useState(false);
  const [sampleSize, setSampleSize] = useState('100');
  const [sampleTicks, setSampleTicks] = useState('300');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [isMapLoading, setIsMapLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [error, setError] = useState('');
  const [runError, setRunError] = useState('');

  const baseRoads = useMemo(
    () => applyCustomNodes(mapPreview?.simulation.roads ?? [], customRoads, customNodes),
    [customNodes, customRoads, mapPreview],
  );

  const freeRoadEnds = useMemo(() => {
    const roadCounts = new Map<string, number>();
    for (const road of baseRoads) {
      for (const key of new Set(road.path.map(toPositionKey))) roadCounts.set(key, (roadCounts.get(key) ?? 0) + 1);
    }
    const nodeKeys = new Set(customNodes.map(node => toPositionKey(node.point)));
    return customRoads.flatMap(road => [road.path[0], road.path[road.path.length - 1]]
      .filter(point => roadCounts.get(toPositionKey(point)) === 1 && !nodeKeys.has(toPositionKey(point)))
      .slice(-1)
      .map(position => ({ id: road.id, position })));
  }, [baseRoads, customNodes, customRoads]);

  const simulation = useMemo<Simulation>(() => ({
    ...(mapPreview?.simulation ?? EMPTY_SIMULATION),
    roads: roadDirections.size === 0 ? baseRoads : baseRoads.map(road => {
      const direction = roadDirections.get(road.id);
      return direction ? { ...road, direction } : road;
    }),
    trafficLights,
  }), [baseRoads, mapPreview, roadDirections, trafficLights]);

  const mapSimulation = useMemo<Simulation>(() => {
    if (!draggedPoint) return simulation;
    return {
      ...simulation,
      roads: simulation.roads.map(road => (road.custom ? { ...road, path: movePoints(road.path, draggedPoint) } : road)),
      trafficLights: moveItems(simulation.trafficLights, draggedPoint),
    };
  }, [draggedPoint, simulation]);
  const mapEntryNodes = useMemo(() => moveItems(entryNodes, draggedPoint), [draggedPoint, entryNodes]);
  const mapCustomNodes = useMemo(
    () => moveItems([...customNodes.map(node => ({ id: node.id, position: node.point })), ...freeRoadEnds], draggedPoint),
    [customNodes, draggedPoint, freeRoadEnds],
  );

  const lightDirections = useMemo(
    () => computeLightDirections(simulation.roads, simulation.trafficLights),
    [simulation.roads, simulation.trafficLights],
  );

  const selectedLight = selectedLightId ? lightDirections.get(selectedLightId) : undefined;

  const currentLightGroups = useMemo(
    () => lightGroups.map(group => ({ ...group, lightIds: group.lightIds.filter(id => lightDirections.has(id)) })),
    [lightDirections, lightGroups],
  );
  const selectedGroupIndex = currentLightGroups.findIndex(group => group.id === selectedGroupId);
  const selectedGroup = selectedGroupIndex >= 0 ? currentLightGroups[selectedGroupIndex] : undefined;

  const highlightedLightIds = useMemo(
    () => new Set(selectedGroup ? selectedGroup.lightIds : selectedLightId ? [selectedLightId] : []),
    [selectedGroup, selectedLightId],
  );

  const trafficLightColors = useMemo(
    () => new Map([...highlightedLightIds].map(id => [id, SELECTED_LIGHT_COLOR])),
    [highlightedLightIds],
  );

  const directionBadges = useMemo<DirectionBadge[]>(() => (
    simulation.trafficLights
      .filter(light => mapMode === 'lights' || highlightedLightIds.has(light.id))
      .flatMap(light => (lightDirections.get(light.id)?.directions ?? []).map(direction => ({
        id: `${light.id}|${direction.id}`,
        lightPosition: light.position,
        position: direction.position,
        label: String(direction.id),
      })))
  ), [highlightedLightIds, lightDirections, mapMode, simulation.trafficLights]);

  const roadsById = useMemo(() => new Map(simulation.roads.map(road => [road.id, road])), [simulation.roads]);
  const roadSegments = useMemo(() => getRoadSegments(baseRoads), [baseRoads]);
  const segmentsById = useMemo(() => new Map(roadSegments.map(segment => [segment.id, segment])), [roadSegments]);
  const currentRoadClosures = useMemo(
    () => new Map([...roadClosures].filter(([segmentId]) => segmentsById.has(segmentId))),
    [roadClosures, segmentsById],
  );
  const closedPaths = useMemo(() => [...currentRoadClosures.keys()].map(segmentId => segmentsById.get(segmentId)!), [currentRoadClosures, segmentsById]);
  const otherEventCount = useMemo(() => countOtherEvents(mapSource?.events, roadSegments), [mapSource, roadSegments]);

  const lightChanges = useMemo(() => {
    const originalIds = new Set(mapPreview?.simulation.trafficLights.map(light => light.id) ?? []);
    const currentIds = new Set(trafficLights.map(light => light.id));
    return {
      added: trafficLights.filter(light => !originalIds.has(light.id)).length,
      removed: [...originalIds].filter(id => !currentIds.has(id)).length,
    };
  }, [mapPreview, trafficLights]);

  const arrivalsKey = JSON.stringify([spawnInterval, [...currentRoadClosures].sort()]);
  const windowStarts = useMemo(() => {
    const starts = [...new Set([...currentRoadClosures.values()].map(time => Math.max(1, Number(time) || 0)))].sort((a, b) => a - b);
    return (starts[0] === 1 ? starts : [0, ...starts]).map((at, index) => ({ start: index === 0 ? 0 : at, at }));
  }, [currentRoadClosures]);
  const activeWindows = useMemo(
    () => (arrivalWindows?.key === arrivalsKey ? arrivalWindows.windows : []),
    [arrivalWindows, arrivalsKey],
  );

  const getWebsterPlans = useCallback((arrivals: LightArrivals) => {
    const plans = new Map<string, WebsterPlan>();
    const groupedIds = new Set(currentLightGroups.flatMap(group => group.lightIds));
    for (const light of trafficLights) {
      const directions = lightDirections.get(light.id);
      if (groupedIds.has(light.id) || !directions || !arrivals.has(light.id)) continue;
      plans.set(light.id, planLightPhases(light.id, directions, lightPhases.get(light.id) ?? [], arrivals, ROUTE_SAMPLE_TICKS));
    }
    for (const group of currentLightGroups) {
      if (group.phases.length === 0 || !group.lightIds.some(id => arrivals.has(id))) continue;
      plans.set(group.id, planGroupPhases(group, lightDirections, arrivals, ROUTE_SAMPLE_TICKS));
    }
    return plans;
  }, [currentLightGroups, lightDirections, lightPhases, trafficLights]);

  const websterPlans = useMemo(() => activeWindows.map(window => getWebsterPlans(window.arrivals)), [activeWindows, getWebsterPlans]);

  const getWebsterNotes = (id: string) => websterPlans.flatMap((plans, index) => {
    const plan = plans.get(id);
    if (!plan) return [];
    return [index === 0 ? formatWebsterPlan(plan) : `od ${activeWindows[index].start} s: ${plan.durations.join(' / ')} s, Y ${plan.load.toFixed(2)}`];
  });

  const ownPhaseCount = trafficLights.filter(light => (lightPhases.get(light.id)?.length ?? 0) > 0).length;

  const loadMapFromText = useCallback((rawText: string, fileName: string) => {
    const raw = JSON.parse(rawText) as unknown;
    const preview = buildMapPreview(raw, fileName);
    if (!preview) {
      throw new Error('Plik nie ma oczekiwanego formatu GeoJSON FeatureCollection.');
    }

    setMapFile(new File([rawText], fileName, { type: 'application/json' }));
    setMapPreview(preview);
    setMapSource(raw as Record<string, unknown>);
    setEntryNodes(preview.entryNodes.map(node => ({
      ...node,
      position: snapToRoad(node.position, preview.simulation.roads),
    })));
    setTrafficLights(preview.simulation.trafficLights);
    setLightPhases(preview.lightPhases);
    setLightGroups(preview.lightGroups);
    setRoadClosures(preview.roadClosures);
  }, []);

  useEffect(() => {
    const storedMap = readStoredSetupMap();
    if (!storedMap) return;

    const restoreHandle = window.setTimeout(() => {
      try {
        loadMapFromText(storedMap.raw, storedMap.fileName);
        const { draft } = storedMap;
        if (!draft) return;
        setEntryNodes(draft.entryNodes);
        setCustomNodes(draft.customNodes);
        setCustomRoads(draft.customRoads);
        setRoadDirections(new Map(draft.roadDirections));
        setTrafficLights(draft.trafficLights);
        setLightPhases(new Map(draft.lightPhases));
        setLightGroups(draft.lightGroups);
        setRoadClosures(new Map(draft.roadClosures));
        if (draft.arrivalWindows) {
          setArrivalWindows({
            key: draft.arrivalWindows.key,
            windows: draft.arrivalWindows.windows.map(window => ({
              ...window,
              arrivals: new Map(window.arrivals.map(([id, counts]) => [id, new Map(counts)])),
            })),
          });
        }
        setInitialVehicles(draft.initialVehicles);
        setSpawnInterval(draft.spawnInterval);
        setGlobalOptimization(draft.globalOptimization ?? false);
        setSampleSize(draft.sampleSize ?? '100');
        setSampleTicks(draft.sampleTicks ?? '300');
      } catch {
        sessionStorage.removeItem(LAST_SETUP_MAP_STORAGE_KEY);
      }
    }, 0);

    return () => window.clearTimeout(restoreHandle);
  }, [loadMapFromText]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || contextMenu) return;
      if (mapMode !== 'idle') {
        setMapMode('idle');
      } else {
        setSelectedLightId(null);
        setSelectedGroupId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu, mapMode]);

  const hoverProps = (id: string) => ({
    onMouseEnter: () => setHighlightedId(id),
    onMouseLeave: () => setHighlightedId(null),
  });

  const handleMapFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setMapFile(file);
    setMapPreview(null);
    setMapSource(null);
    setEntryNodes([]);
    setCustomNodes([]);
    setCustomRoads([]);
    setRoadDirections(new Map());
    setTrafficLights([]);
    setLightPhases(new Map());
    setSelectedLightId(null);
    setLightGroups([]);
    setSelectedGroupId(null);
    setRoadClosures(new Map());
    setArrivalWindows(null);
    setMapMode('idle');
    setError('');
    setRunError('');

    if (!file) return;

    setIsMapLoading(true);

    try {
      const rawText = await file.text();
      loadMapFromText(rawText, file.name);
      sessionStorage.setItem(LAST_SETUP_MAP_STORAGE_KEY, JSON.stringify({ fileName: file.name, raw: rawText }));
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError('Nie udało się odczytać pliku JSON.');
      } else {
        setError(err instanceof Error ? err.message : 'Nie udało się wczytać mapy.');
      }
    } finally {
      setIsMapLoading(false);
    }
  };

  const updateEntryNode = (id: string, updater: (current: EntryNodeDraft) => EntryNodeDraft) => {
    setEntryNodes(current => current.map(entryNode => (entryNode.id === id ? updater(entryNode) : entryNode)));
  };

  const addRoadEndEntryNodes = () => {
    const taken = new Set(entryNodes.map(entryNode => toPositionKey(entryNode.position)));
    const added = getRoadEndEntryNodes(simulation.roads)
      .filter(end => !taken.has(toPositionKey(end.position)))
      .map(end => ({
        ...createEntryNode(end.position),
        sourcePriority: String(end.source),
        destinationPriority: String(end.destination),
      }));
    setEntryNodes(current => [...current, ...added]);
  };

  const removeEntryNode = (id: string) => {
    setEntryNodes(current => current.filter(entryNode => entryNode.id !== id));
  };

  const cycleRoadDirection = (roadId: string) => {
    const originalRoad = baseRoads.find(road => road.id === roadId);
    if (!originalRoad) return;

    setRoadDirections(current => {
      const next = new Map(current);
      const direction = NEXT_ROAD_DIRECTION[current.get(roadId) ?? originalRoad.direction];
      if (direction === originalRoad.direction) {
        next.delete(roadId);
      } else {
        next.set(roadId, direction);
      }
      return next;
    });
  };

  const addCustomItems = (nodes: CustomNode[], roads: CustomRoad[]) => {
    setCustomNodes(current => [...current, ...nodes]);
    setCustomRoads(current => [...insertNodes(current, nodes), ...roads]);
  };

  const addCustomNode = (position: [number, number]) => {
    const node = createCustomNode(createId('custom-node'), position, simulation.roads);
    if (node) addCustomItems([node], []);
  };

  const addCustomRoad = (start: RoadPoint, end: [number, number], endRoadPoint: RoadPoint | null) => {
    if (getDistance(start.point, end) < VERTEX_SNAP_METERS) return false;
    const freeEndKeys = new Set(freeRoadEnds.map(roadEnd => toPositionKey(roadEnd.position)));
    const newNodes = [start, endRoadPoint]
      .filter((roadPoint): roadPoint is RoadPoint => !!roadPoint && (!roadPoint.isVertex || freeEndKeys.has(toPositionKey(roadPoint.point))))
      .map(roadPoint => ({ id: createId('custom-node'), roadId: roadPoint.roadId, point: roadPoint.point }));
    addCustomItems(newNodes, [{ id: createId('custom-road'), path: [start.point, end] }]);
    return true;
  };

  const addDeadEndRoad = (position: [number, number]) => {
    const start = getRoadPoint(position, simulation.roads);
    if (start && start.distance >= VERTEX_SNAP_METERS) addCustomRoad(start, position, null);
  };

  const joinRoads = (position: [number, number]) => {
    const roadPoint = getRoadPoint(position, simulation.roads);
    if (!roadPoint) return;
    if (!joinStart) {
      setJoinStart(roadPoint);
    } else if (addCustomRoad(joinStart, roadPoint.point, roadPoint)) {
      setJoinStart(null);
    }
  };

  const startJoining = (start: RoadPoint | null) => {
    setJoinStart(start);
    setMapMode('joining');
  };

  const getPointMove = (id: string, position: [number, number]): PointMove | null => {
    const node = customNodes.find(current => current.id === id);
    const from = node?.point ?? freeRoadEnds.find(roadEnd => roadEnd.id === id)?.position;
    if (!from) return null;
    if (!node || customRoads.some(road => road.id === node.roadId)) return { from, to: position };
    const others = customNodes.filter(current => current.id !== id);
    const moved = createCustomNode(id, position, applyCustomNodes(mapPreview?.simulation.roads ?? [], [], others));
    return moved ? { from, to: moved.point, roadId: moved.roadId } : null;
  };

  const dragCustomPoint = (id: string, position: [number, number]) => {
    const move = getPointMove(id, position);
    if (move) setDraggedPoint(move);
    return (move ?? draggedPoint)?.to;
  };

  const moveCustomPoint = (id: string, position: [number, number]) => {
    setDraggedPoint(null);
    const move = getPointMove(id, position);
    if (!move) return;
    setCustomNodes(current => current.map(node => (node.id === id ? { ...node, roadId: move.roadId ?? node.roadId, point: move.to } : node)));
    setCustomRoads(current => current.map(road => ({ ...road, path: movePoints(road.path, move) })));
    setEntryNodes(current => moveItems(current, move));
    setTrafficLights(current => moveItems(current, move));
  };

  const removeCustomItems = (ids: string[]) => {
    const removedIds = new Set(ids);
    for (let size = -1; size !== removedIds.size;) {
      size = removedIds.size;
      const removedPoints = new Set(customNodes.filter(node => removedIds.has(node.id)).map(node => toPositionKey(node.point)));
      for (const node of customNodes) {
        if (removedIds.has(node.roadId)) removedIds.add(node.id);
      }
      for (const road of customRoads) {
        if ([road.path[0], road.path[road.path.length - 1]].some(point => removedPoints.has(toPositionKey(point)))) removedIds.add(road.id);
      }
    }
    const remainingNodes = customNodes.filter(node => !removedIds.has(node.id));
    const removedNodeKeys = new Set(customNodes.filter(node => removedIds.has(node.id)).map(node => toPositionKey(node.point)));
    const remainingRoads = customRoads
      .filter(road => !removedIds.has(road.id))
      .map(road => ({ ...road, path: road.path.filter(point => !removedNodeKeys.has(toPositionKey(point))) }));
    const vertexKeys = new Set(applyCustomNodes(mapPreview?.simulation.roads ?? [], remainingRoads, remainingNodes).flatMap(road => road.path.map(toPositionKey)));
    const removedKeys = new Set([
      ...customNodes.filter(node => removedIds.has(node.id)).map(node => node.point),
      ...customRoads.filter(road => removedIds.has(road.id)).flatMap(road => road.path),
    ].map(toPositionKey).filter(key => !vertexKeys.has(key)));
    const isKept = (position: [number, number]) => !removedKeys.has(toPositionKey(position));

    setCustomNodes(remainingNodes);
    setCustomRoads(remainingRoads);
    setEntryNodes(current => current.filter(entryNode => isKept(entryNode.position)));
    setTrafficLights(current => current.filter(light => isKept(light.position)));
    setRoadDirections(current => withoutKeys(current, removedIds));
  };

  const addTrafficLight = (position: [number, number]) => {
    if (simulation.roads.length === 0) return;
    const snapped = snapToRoad(position, simulation.roads);
    const key = toPositionKey(snapped);
    if (trafficLights.some(light => toPositionKey(light.position) === key)) return;
    setTrafficLights(current => [...current, createTrafficLight(snapped)]);
  };

  const removeTrafficLight = (id: string) => {
    setTrafficLights(current => current.filter(light => light.id !== id));
  };

  const updateLightPhases = (lightId: string, updater: (current: LightPhaseDraft[]) => LightPhaseDraft[]) => {
    setLightPhases(current => new Map(current).set(lightId, updater(current.get(lightId) ?? [])));
  };

  const updateLightPhase = (lightId: string, phaseId: string, updater: (current: LightPhaseDraft) => LightPhaseDraft) => {
    updateLightPhases(lightId, current => current.map(phase => (phase.id === phaseId ? updater(phase) : phase)));
  };

  const selectLight = (lightId: string) => {
    const group = currentLightGroups.find(current => current.lightIds.includes(lightId));
    setSelectedLightId(group ? null : lightId);
    setSelectedGroupId(group ? group.id : null);
  };

  const selectGroup = (groupId: string | null) => {
    setSelectedGroupId(groupId);
    setSelectedLightId(null);
    if (!groupId) setMapMode(current => (current === 'grouping' ? 'idle' : current));
  };

  const addGroup = () => {
    const group = createGroup();
    setLightGroups(current => [...current, group]);
    selectGroup(group.id);
    setMapMode('grouping');
  };

  const removeGroup = (groupId: string) => {
    setLightGroups(current => current.filter(group => group.id !== groupId));
    if (groupId === selectedGroupId) selectGroup(null);
  };

  const updateGroup = (groupId: string, updater: (current: LightGroupDraft) => LightGroupDraft) => {
    setLightGroups(current => current.map(group => (group.id === groupId ? updater(group) : group)));
  };

  const updateGroupPhase = (groupId: string, phaseId: string, updater: (current: LightGroupPhaseDraft) => LightGroupPhaseDraft) => {
    updateGroup(groupId, group => ({ ...group, phases: group.phases.map(phase => (phase.id === phaseId ? updater(phase) : phase)) }));
  };

  const removeGroupLight = (groupId: string, lightId: string) => {
    updateGroup(groupId, group => ({ ...group, lightIds: group.lightIds.filter(id => id !== lightId) }));
  };

  const toggleGroupLight = (lightId: string) => {
    if (!selectedGroup) return;
    if (selectedGroup.lightIds.includes(lightId)) {
      removeGroupLight(selectedGroup.id, lightId);
      return;
    }
    setLightGroups(current => current.map(group => ({
      ...group,
      lightIds: group.id === selectedGroup.id ? [...group.lightIds, lightId] : group.lightIds.filter(id => id !== lightId),
    })));
    setLightPhases(current => {
      const next = new Map(current);
      next.delete(lightId);
      return next;
    });
  };

  const applyWebster = (plans: Map<string, WebsterPlan>) => {
    setLightPhases(current => {
      const next = new Map(current);
      for (const light of trafficLights) {
        const plan = plans.get(light.id);
        const directions = lightDirections.get(light.id);
        if (!plan || !directions) continue;
        const phases = current.get(light.id) ?? [];
        const moves = phases.length > 0 ? phases : getDefaultPhases(directions).map(move => ({ ...createPhase(), ...move }));
        next.set(light.id, moves.map((phase, index) => ({ ...phase, duration: String(plan.durations[index]), durationMax: '' })));
      }
      return next;
    });
    setLightGroups(current => current.map(group => {
      const plan = plans.get(group.id);
      if (!plan) return group;
      return { ...group, phases: group.phases.map((phase, index) => ({ ...phase, duration: String(plan.durations[index]), durationMax: '' })) };
    }));
  };

  const toggleRoadClosure = (segmentId: string) => {
    setRoadClosures(current => {
      const next = new Map(current);
      if (next.has(segmentId)) {
        next.delete(segmentId);
      } else {
        next.set(segmentId, '0');
      }
      return next;
    });
  };

  const getRoadName = (roadId: string) => {
    const name = roadsById.get(roadId)?.name;
    return name && name !== roadId ? name : 'Ulica bez nazwy';
  };

  const getSegmentName = (segment: RoadSegment) => [...new Set(segment.roadIds.map(getRoadName))].join(', ');

  const segmentHitLines: HitLine[] = mapMode !== 'closures' ? [] : roadSegments.map(segment => {
    const time = currentRoadClosures.get(segment.id);
    return {
      id: segment.id,
      path: segment.path,
      label: `${getSegmentName(segment)}, ${Math.round(segment.length)} m: ${time !== undefined ? `zamknięty od ${time || 0} s` : 'otwarty'}`,
    };
  });

  const isPlacing = mapMode === 'nodes' || mapMode === 'roads' || mapMode === 'joining' || mapMode === 'placing' || mapMode === 'lights';

  const openContextMenu = ({ position, point, metersPerPixel }: MapContextMenuEvent) => {
    if (isPlacing) {
      setMapMode('idle');
      return;
    }
    const isNear = (target: [number, number], pixels: number) => getDistance(position, target) <= pixels * metersPerPixel;
    const light = trafficLights.find(current => isNear(current.position, 12));
    const entryIndex = entryNodes.findIndex(current => isNear(current.position, 10));
    const customIndex = entryIndex >= 0 ? -1 : customNodes.findIndex(node => isNear(node.point, 10));
    const roadEnd = entryIndex >= 0 ? undefined : freeRoadEnds.find(end => isNear(end.position, 10));
    const nearest = findNearestRoad(position, simulation.roads);
    const road = nearest && nearest.distance <= 10 * metersPerPixel ? roadsById.get(nearest.roadId) : undefined;
    const items: MapContextMenuItem[] = [];
    let title = 'Mapa';
    let targetId: string | null = null;
    let segmentPath: [number, number][] | undefined;

    if (light) {
      const group = currentLightGroups.find(current => current.lightIds.includes(light.id));
      title = `Światła ${getLightLabel(light.id)}`;
      targetId = light.id;
      items.push({ label: group ? 'Pokaż grupę' : 'Ustaw fazy', onSelect: () => { setMapMode('idle'); selectLight(light.id); } });
      if (selectedGroup) {
        const inGroup = selectedGroup.lightIds.includes(light.id);
        items.push({ label: `${inGroup ? 'Usuń z grupy' : 'Dodaj do grupy'} ${selectedGroupIndex + 1}`, onSelect: () => toggleGroupLight(light.id) });
      }
      items.push({ label: 'Usuń światła', onSelect: () => removeTrafficLight(light.id) });
    } else if (customIndex >= 0) {
      const node = customNodes[customIndex];
      title = `Własny węzeł ${customIndex + 1}`;
      targetId = node.id;
      items.push({ label: 'Ustaw jako węzeł wjazdu', onSelect: () => setEntryNodes(current => [...current, createEntryNode(node.point)]) });
      items.push({ label: 'Dodaj tu światła', onSelect: () => addTrafficLight(node.point) });
      items.push({ label: 'Połącz stąd z inną ulicą', onSelect: () => startJoining({ roadId: node.roadId, point: node.point, distance: 0, isVertex: true }) });
      items.push({ label: 'Usuń węzeł', onSelect: () => removeCustomItems([node.id]) });
    } else if (roadEnd) {
      title = `${getRoadName(roadEnd.id)}, koniec`;
      targetId = roadEnd.id;
      items.push({ label: 'Ustaw jako węzeł wjazdu', onSelect: () => setEntryNodes(current => [...current, createEntryNode(roadEnd.position)]) });
      items.push({ label: 'Dodaj tu światła', onSelect: () => addTrafficLight(roadEnd.position) });
      items.push({ label: 'Połącz stąd z inną ulicą', onSelect: () => startJoining({ roadId: roadEnd.id, point: roadEnd.position, distance: 0, isVertex: true }) });
      items.push({ label: 'Usuń ulicę', onSelect: () => removeCustomItems([roadEnd.id]) });
    } else if (entryIndex >= 0) {
      title = `Węzeł wjazdu ${entryIndex + 1}`;
      targetId = entryNodes[entryIndex].id;
      items.push({ label: 'Usuń węzeł wjazdu', onSelect: () => removeEntryNode(entryNodes[entryIndex].id) });
      const nodeBelow = customNodes.find(node => toPositionKey(node.point) === toPositionKey(entryNodes[entryIndex].position));
      if (nodeBelow) items.push({ label: 'Usuń własny węzeł', onSelect: () => removeCustomItems([nodeBelow.id]) });
    } else if (road && nearest) {
      title = getRoadName(road.id);
      targetId = road.id;
      const segment = findNearestRoad(position, roadSegments);
      segmentPath = segment ? segmentsById.get(segment.roadId)?.path : undefined;
      if (segment) {
        items.push({ label: currentRoadClosures.has(segment.roadId) ? 'Otwórz odcinek' : 'Zamknij odcinek', onSelect: () => toggleRoadClosure(segment.roadId) });
      }
      items.push({ label: 'Zmień kierunek', onSelect: () => cycleRoadDirection(road.id) });
      items.push({ label: 'Dodaj tu światła', onSelect: () => addTrafficLight(position) });
      items.push({ label: 'Dodaj tu węzeł wjazdu', onSelect: () => setEntryNodes(current => [...current, createEntryNode(snapToRoad(position, simulation.roads))]) });
      items.push({ label: 'Dodaj tu własny węzeł', onSelect: () => addCustomNode(nearest.point) });
      items.push({ label: 'Połącz stąd z inną ulicą', onSelect: () => startJoining(getRoadPoint(position, simulation.roads)) });
      if (road.custom) items.push({ label: 'Usuń ulicę', onSelect: () => removeCustomItems([road.id]) });
    } else {
      items.push({ label: 'Dodaj tu fragment ulicy', onSelect: () => addDeadEndRoad(position) });
    }

    const map = mapRef.current;
    setContextMenu({ point, size: [map?.clientWidth ?? 0, map?.clientHeight ?? 0], title, items, targetId, segmentPath });
  };

  const getPlacementPreview = (position: [number, number]): PlacementPreview | null => {
    if (mapMode === 'placing' || mapMode === 'lights') {
      return { kind: mapMode === 'placing' ? 'entry' : 'light', point: snapToRoad(position, simulation.roads) };
    }
    if (mapMode === 'joining') {
      const end = getRoadPoint(position, simulation.roads);
      return end ? { kind: 'node', point: end.point, from: joinStart?.point } : null;
    }
    const roadPoint = getRoadPoint(position, simulation.roads);
    if (!roadPoint) return null;
    if (mapMode === 'roads') {
      return roadPoint.distance >= VERTEX_SNAP_METERS ? { kind: 'node', point: position, from: roadPoint.point } : { kind: 'node', point: roadPoint.point, existing: true };
    }
    return { kind: 'node', point: roadPoint.point, existing: roadPoint.isVertex };
  };

  const getSetupError = (): string | null => {
    for (const [index, group] of currentLightGroups.entries()) {
      if (group.lightIds.length > 0 && group.phases.length === 0) return `Grupa ${index + 1} nie ma żadnej fazy.`;
    }

    for (const light of trafficLights) {
      const group = currentLightGroups.find(current => current.lightIds.includes(light.id));
      const phases = group ? getGroupLightPhases(group, light.id) : lightPhases.get(light.id) ?? [];
      if (phases.length === 0) continue;

      if (phases.some(phase => !isWholeNumberInRange(phase.duration, 1, MAX_LIGHT_CYCLE))) {
        return `Czas fazy świateł ${getLightLabel(light.id)} musi być liczbą całkowitą od 1 do ${MAX_LIGHT_CYCLE} s.`;
      }
      if (phases.some(phase => phase.durationMax && !isWholeNumberInRange(phase.durationMax, Number(phase.duration), MAX_LIGHT_CYCLE))) {
        return `Koniec przedziału fazy świateł ${getLightLabel(light.id)} musi być liczbą całkowitą od czasu fazy do ${MAX_LIGHT_CYCLE} s.`;
      }
      const cycle = phases.reduce((sum, phase) => sum + Number(phase.duration), 0);
      if (cycle > MAX_LIGHT_CYCLE) return `Cykl świateł ${getLightLabel(light.id)} trwa ${cycle} s, a może najwyżej ${MAX_LIGHT_CYCLE} s.`;

      const { directions } = lightDirections.get(light.id)!;
      const greenPhases = phases.map(phase => getPhaseDirections(phase, directions));
      for (const from of directions.filter(direction => direction.incoming)) {
        const exitIds = greenPhases
          .filter(phase => phase.pass.includes(from.id))
          .flatMap(phase => (phase.to.length > 0 ? phase.to : directions.map(direction => direction.id)));
        if (exitIds.length === 0) return `Wjazd ${from.id} do świateł ${getLightLabel(light.id)} nie ma zielonego w żadnej fazie.`;
        const blocked = directions.find(exit => exit.outgoing && exit.id !== from.id && !exitIds.includes(exit.id));
        if (blocked) return `Z wjazdu ${from.id} świateł ${getLightLabel(light.id)} żadna faza nie puszcza na wyjazd ${blocked.id}, więc auta tam staną.`;
      }
    }

    const hasBadClosure = [...currentRoadClosures.values()].some(time => !isWholeNumberInRange(time, 0, SIMULATION_TICKS - 1));
    if (hasBadClosure) return `Czas zamknięcia odcinka musi być liczbą całkowitą od 0 do ${SIMULATION_TICKS - 1} s.`;

    if (globalOptimization) {
      if (!isWholeNumberInRange(sampleSize, 1, MAX_SAMPLE_SIZE)) return `Liczba wariantów musi być liczbą całkowitą od 1 do ${MAX_SAMPLE_SIZE}.`;
      if (!isWholeNumberInRange(sampleTicks, 10, SIMULATION_TICKS)) return `Czas wariantu musi być liczbą całkowitą od 10 do ${SIMULATION_TICKS} s.`;
    }

    return null;
  };

  const scheduledPhases = <T extends { duration: string }>(id: string, phases: T[]): T[] => {
    if (websterPlans.length < 2 || phases.length === 0) return phases;
    return unrollPhases(activeWindows.map((window, index) => {
      const plan = websterPlans[index].get(id);
      return {
        start: window.start,
        phases: index === 0 || !plan ? phases : phases.map((phase, phaseIndex) => ({ ...phase, duration: String(plan.durations[phaseIndex]), durationMax: '' })),
      };
    }), SIMULATION_TICKS);
  };

  const uploadSetup = async (source: Record<string, unknown>, fileName: string, originalRoads: Set<Road>): Promise<string> => {
    const editedRoads = baseRoads.filter(road => !originalRoads.has(road));
    const editedMap: Record<string, unknown> = {
      ...applyTrafficLights(applyRoadDirections(applyRoadPaths(source, editedRoads), roadDirections), trafficLights),
      entry_nodes: serializeEntryNodes(entryNodes),
      traffic_lights: serializeTrafficLightOptions(
        trafficLights,
        lightDirections,
        new Map([...lightPhases].map(([id, phases]) => [id, scheduledPhases(id, phases)])),
        currentLightGroups.map(group => ({ ...group, phases: scheduledPhases(group.id, group.phases) })),
      ),
    };
    const events = serializeRoadClosures(source.events, currentRoadClosures, roadSegments);
    if (events.length > 0 || 'events' in source) editedMap.events = events;
    const formData = new FormData();
    formData.append('jsonFile', new File([JSON.stringify(editedMap, null, 2)], fileName, { type: 'application/json' }));

    const uploadRes = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
    if (!uploadRes.ok) throw new Error('Błąd wgrywania pliku mapy.');

    const uuid = await uploadRes.text();
    return uuid.startsWith('"') && uuid.endsWith('"') ? uuid.slice(1, -1) : uuid;
  };

  const pickLightTimes = async () => {
    if (!mapFile || !mapPreview || !mapSource) return;
    const setupError = getSetupError();
    if (setupError) {
      setRunError(setupError);
      return;
    }

    setIsPlanning(true);
    setRunError('');

    try {
      const uuid = await uploadSetup(mapSource, mapFile.name, new Set(mapPreview.simulation.roads));
      const windows: ArrivalWindow[] = [];
      for (const window of windowStarts) {
        const params = new URLSearchParams({ uuid, spawnRate: spawnInterval, at: String(window.at), ticks: String(ROUTE_SAMPLE_TICKS) });
        const routesRes = await fetch(`/api/routes?${params.toString()}`, { method: 'POST' });
        if (!routesRes.ok) throw new Error('Błąd losowania tras na serwerze.');
        windows.push({ ...window, arrivals: parseLightArrivals(await routesRes.json()) });
      }
      setArrivalWindows({ key: arrivalsKey, windows });
      applyWebster(getWebsterPlans(windows[0].arrivals));
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Wystąpił nieznany błąd.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleRun = async () => {
    if (!mapFile || !mapPreview || !mapSource) {
      setRunError('Wczytaj poprawną mapę GeoJSON, aby uruchomić symulację.');
      return;
    }

    const setupError = getSetupError();
    if (setupError) {
      setRunError(setupError);
      return;
    }

    setIsGenerating(true);
    setRunError('');

    try {
      const uuid = await uploadSetup(mapSource, mapFile.name, new Set(mapPreview.simulation.roads));

      const runParams = new URLSearchParams({
        uuid,
        spawnRate: spawnInterval,
        maxVehicles: initialVehicles,
        globalOpt: String(globalOptimization),
        sampleSize,
        relativeStopTime: String(Number(sampleTicks) / SIMULATION_TICKS),
      });

      const runRes = await fetch(`/api/run?${runParams.toString()}`, {
        method: 'POST',
      });

      if (!runRes.ok) throw new Error('Błąd uruchamiania symulacji na serwerze.');

      const downloadRes = await fetch(`/api/download?uuid=${uuid}`);
      if (!downloadRes.ok) throw new Error('Błąd pobierania wyniku symulacji.');

      const simulationJson = await downloadRes.json();
      if (!isFrameSimulation(simulationJson)) {
        throw new Error('Serwer zwrócił niepoprawny format symulacji.');
      }

      const draft: SetupDraft = {
        entryNodes,
        customNodes,
        customRoads,
        roadDirections: [...roadDirections],
        trafficLights,
        lightPhases: [...lightPhases],
        lightGroups,
        roadClosures: [...roadClosures],
        initialVehicles,
        spawnInterval,
        globalOptimization,
        sampleSize,
        sampleTicks,
        arrivalWindows: arrivalWindows ? {
          key: arrivalWindows.key,
          windows: arrivalWindows.windows.map(window => ({
            ...window,
            arrivals: [...window.arrivals].map(([id, counts]) => [id, [...counts]]),
          })),
        } : undefined,
      };
      sessionStorage.setItem(LAST_SETUP_MAP_STORAGE_KEY, JSON.stringify({ fileName: mapFile.name, raw: JSON.stringify(mapSource), draft }));

      const generatedSimulation = fromFrameSimulation(simulationJson);
      navigate('/simulation', { state: { simulation: generatedSimulation } });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Wystąpił nieznany błąd.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <h1>Drogówka</h1>
        </div>
        <div className="header-actions">
          <span className={`header-meta${error ? ' error' : ''}`}>
            {error || `Mapa: ${isMapLoading ? 'wczytywanie...' : mapFile?.name ?? 'brak'}`}
          </span>
          <button type="button" onClick={() => fileInputRef.current?.click()}>Wczytaj mapę</button>
          <input ref={fileInputRef} type="file" accept=".geojson,application/json" onChange={handleMapFileChange} hidden />
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-body">
            {mapPreview ? (
              <>
                <section className="panel">
                  <PanelHead
                    title="Własne węzły"
                    meta={customNodes.length > 0 ? customNodes.length : null}
                    info={'Nowe punkty na drogach, na których można potem postawić światła, węzły wjazdu albo zamknięcie. W trybie dodawania kliknięcie dodaje punkt na najbliższej drodze. Pomarańczowa kropka pod kursorem znaczy, że w tym miejscu drogi już jest węzeł i nic nie trzeba dodawać.\nWęzeł na ulicy z pliku przesuwa się wzdłuż ulic z pliku, a węzeł na nowej ulicy dowolnie, razem z ulicami, które w nim się kończą. Prawy przycisk na węźle go usuwa. Usunięcie węzła usuwa też nowe ulice, które w nim się kończą.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'nodes' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'nodes' ? 'idle' : 'nodes')}
                    >
                      Dodaj na mapie
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCustomItems(customNodes.map(node => node.id))}
                      disabled={customNodes.length === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {customNodes.map((node, index) => (
                    <div key={node.id} className={`inline-row${highlightedId === node.id ? ' highlighted' : ''}`} {...hoverProps(node.id)}>
                      <div className="inline-row-title">
                        <div className="entry-node-title">Węzeł {index + 1}</div>
                        <div className="entry-node-meta">na: {getRoadName(node.roadId)}</div>
                      </div>
                      <button type="button" className="small" onClick={() => removeCustomItems([node.id])}>Usuń</button>
                    </div>
                  ))}
                </section>

                <section className="panel">
                  <PanelHead
                    title="Węzły wjazdu"
                    meta={entryNodes.length > 0 ? entryNodes.length : null}
                    info={'Węzły, w których pojawiają się i kończą trasę pojazdy. Priorytet źródła i celu to wagi, z jakimi pojazdy z węzła wyjeżdżają i do niego jadą.\nNowe i przesuwane węzły są dociągane do najbliższego punktu drogi. Silnik dodaje też własne węzły z priorytetem 1 na ślepych końcach ulic.\nNa końcach dodaje węzeł na każdym ślepym końcu ulicy, z priorytetem według klasy drogi: główna 40, zbiorcza 30, lokalna 15, osiedlowa 3, strefa zamieszkania 1 (dojazdowe pomija). Na krawędzi mapy to wjazdy ruchu z zewnątrz, więc główne drogi dostają go najwięcej. Koniec ulicy jednokierunkowej jest tylko źródłem albo tylko celem.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'placing' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'placing' ? 'idle' : 'placing')}
                    >
                      Dodaj
                    </button>
                    <button
                      type="button"
                      className={mapMode === 'moving' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'moving' ? 'idle' : 'moving')}
                      disabled={entryNodes.length === 0}
                    >
                      Przesuwaj
                    </button>
                    <button type="button" onClick={addRoadEndEntryNodes}>
                      Na końcach
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryNodes([])}
                      disabled={entryNodes.length === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {entryNodes.map((entryNode, index) => (
                    <div key={entryNode.id} className={`inline-row${highlightedId === entryNode.id ? ' highlighted' : ''}`} {...hoverProps(entryNode.id)}>
                      <div className="inline-row-title">
                        <div className="entry-node-title">Węzeł {index + 1}</div>
                      </div>
                      <span className="text-sm gray">źródło</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={entryNode.sourcePriority}
                        onChange={e => updateEntryNode(entryNode.id, current => ({
                          ...current,
                          sourcePriority: resolveNumericString(e.target, current.sourcePriority),
                        }))}
                      />
                      <span className="text-sm gray">cel</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={entryNode.destinationPriority}
                        onChange={e => updateEntryNode(entryNode.id, current => ({
                          ...current,
                          destinationPriority: resolveNumericString(e.target, current.destinationPriority),
                        }))}
                      />
                      <button type="button" className="small" onClick={() => removeEntryNode(entryNode.id)}>Usuń</button>
                    </div>
                  ))}
                </section>

                <section className="panel">
                  <PanelHead
                    title="Nowe ulice"
                    meta={customRoads.length > 0 ? customRoads.length : null}
                    info={'Nowe dwukierunkowe ulice, na mapie w innym kolorze niż ulice z pliku. Tam, gdzie nowa ulica dochodzi do innej bez węzła, powstaje własny węzeł.\nFragment: kliknięcie stawia koniec ulicy w tym miejscu i prowadzi do niego ulicę od najbliższej istniejącej. Ślepy koniec silnik traktuje jak węzeł wjazdu i można go przeciągać.\nŁącząca: pierwsze kliknięcie wybiera punkt na jednej ulicy, drugie na innej.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'roads' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'roads' ? 'idle' : 'roads')}
                    >
                      Fragment
                    </button>
                    <button
                      type="button"
                      className={mapMode === 'joining' ? 'active' : ''}
                      onClick={() => (mapMode === 'joining' ? setMapMode('idle') : startJoining(null))}
                    >
                      Łącząca
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCustomItems(customRoads.map(road => road.id))}
                      disabled={customRoads.length === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {customRoads.map((road, index) => {
                    const ends = [road.path[0], road.path[road.path.length - 1]].map(point => baseRoads.find(other => other.id !== road.id && other.path.some(current => toPositionKey(current) === toPositionKey(point))));
                    return (
                      <div key={road.id} className={`inline-row${highlightedId === road.id ? ' highlighted' : ''}`} {...hoverProps(road.id)}>
                        <div className="inline-row-title">
                          <div className="entry-node-title">Nowa ulica {index + 1}</div>
                          <div className="entry-node-meta">{ends.map(end => (end ? getRoadName(end.id) : 'ślepy koniec')).join(' - ')}</div>
                        </div>
                        <button type="button" className="small" onClick={() => removeCustomItems([road.id])}>Usuń</button>
                      </div>
                    );
                  })}
                </section>

                <section className="panel">
                  <PanelHead
                    title="Kierunki ulic"
                    meta={roadDirections.size > 0 ? `zmienione: ${roadDirections.size}` : null}
                    info="Kliknij ulicę, aby zmienić jej kierunek: dwukierunkowa, jednokierunkowa, jednokierunkowa w drugą stronę. Strzałki na mapie pokazują kierunek jazdy."
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'directions' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'directions' ? 'idle' : 'directions')}
                      disabled={simulation.roads.length === 0}
                    >
                      Edytuj na mapie
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoadDirections(new Map())}
                      disabled={roadDirections.size === 0}
                    >
                      Cofnij zmiany
                    </button>
                  </div>
                </section>

                <section className="panel">
                  <PanelHead
                    title="Zamknięcia ulic"
                    meta={[currentRoadClosures.size > 0 ? currentRoadClosures.size : '', otherEventCount > 0 ? `inne zdarzenia: ${otherEventCount}` : ''].filter(Boolean).join(', ')}
                    info="W trybie edycji kliknij odcinek ulicy między skrzyżowaniami, aby go zamknąć albo otworzyć. Czas to sekunda zamknięcia, 0 to od początku symulacji."
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'closures' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'closures' ? 'idle' : 'closures')}
                      disabled={simulation.roads.length === 0}
                    >
                      Edytuj na mapie
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoadClosures(new Map())}
                      disabled={currentRoadClosures.size === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {[...currentRoadClosures].map(([segmentId, time]) => (
                    <div key={segmentId} className={`inline-row${highlightedId === segmentId ? ' highlighted' : ''}`} {...hoverProps(segmentId)}>
                      <div className="inline-row-title">
                        <div className="entry-node-title">{getSegmentName(segmentsById.get(segmentId)!)}</div>
                        <div className="entry-node-meta">{Math.round(segmentsById.get(segmentId)!.length)} m</div>
                      </div>
                      <span className="text-sm gray">od</span>
                      <input
                        type="number"
                        min="0"
                        max={SIMULATION_TICKS - 1}
                        step="1"
                        value={time}
                        onChange={e => {
                          const input = e.target;
                          setRoadClosures(current => new Map(current).set(segmentId, resolveNumericString(input, current.get(segmentId) ?? '0')));
                        }}
                      />
                      <span className="text-sm gray">s</span>
                      <button type="button" className="small" onClick={() => toggleRoadClosure(segmentId)}>Usuń</button>
                    </div>
                  ))}
                </section>

                <section className="panel">
                  <PanelHead
                    title="Światła"
                    meta={[
                      trafficLights.length,
                      lightChanges.added > 0 ? `dodane: ${lightChanges.added}` : '',
                      lightChanges.removed > 0 ? `usunięte: ${lightChanges.removed}` : '',
                      ownPhaseCount > 0 ? `z fazami: ${ownPhaseCount}` : '',
                    ].filter(Boolean).join(', ')}
                    info={'W trybie edycji kliknij mapę, aby dodać światła na najbliższej drodze, albo kliknij światła, aby je usunąć. Numery przy światłach to ich kierunki.\nPoza edycją kliknij światła, aby ustawić ich fazy: wjazd to kierunki z zielonym, wyjazd to kierunki, w które można wtedy jechać (bez zaznaczenia wszystkie). Światła bez faz mają domyślny cykl. Drugie pole czasu fazy to opcjonalny koniec przedziału do zbadania (np. od 20 do 30 s), wysyłany jako duration_range; symulacja na razie używa początku przedziału.\nDobierz czasy losuje trasy pojazdów bez uruchamiania symulacji i liczy z ich natężeń długości faz wzorem Webstera (Y to suma obciążeń faz). Przy zamknięciach ulic natężenia i czasy liczone są osobno przed i po każdym zamknięciu, a symulacja przełącza na nie fazy po skończonym cyklu.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'lights' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'lights' ? 'idle' : 'lights')}
                      disabled={simulation.roads.length === 0}
                    >
                      Edytuj na mapie
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrafficLights(mapPreview.simulation.trafficLights)}
                      disabled={lightChanges.added === 0 && lightChanges.removed === 0}
                    >
                      Cofnij zmiany
                    </button>
                    <button type="button" onClick={pickLightTimes} disabled={trafficLights.length === 0 || isPlanning || isGenerating}>
                      {isPlanning ? 'Liczenie...' : 'Dobierz czasy'}
                    </button>
                  </div>
                  {activeWindows.length === 0 ? null : (
                    <div className="text-sm gray" style={{ marginTop: 8 }}>
                      Natężenia z wylosowanych tras: {formatCount(activeWindows[0].arrivals.size, 'światło', 'światła', 'świateł')}
                      {activeWindows.length > 1 ? `, osobno od ${activeWindows.slice(1).map(window => window.start).join(', ')} s` : ''}.
                    </div>
                  )}
                  {selectedLight && selectedLightId ? (
                    <div style={{ marginTop: 10 }}>
                      <LightPhasesCard
                        lightId={selectedLightId}
                        light={selectedLight}
                        notes={getWebsterNotes(selectedLightId)}
                        phases={lightPhases.get(selectedLightId) ?? []}
                        onAddPhase={() => updateLightPhases(selectedLightId, current => [...current, createPhase()])}
                        onRemovePhase={phaseId => updateLightPhases(selectedLightId, current => current.filter(phase => phase.id !== phaseId))}
                        onDurationChange={(phaseId, input) => updateLightPhase(selectedLightId, phaseId, current => ({
                          ...current,
                          duration: resolveNumericString(input, current.duration),
                        }))}
                        onDurationMaxChange={(phaseId, input) => updateLightPhase(selectedLightId, phaseId, current => ({
                          ...current,
                          durationMax: resolveRangeEnd(input, current.durationMax),
                        }))}
                        onToggleDirection={(phaseId, field, directionId) => updateLightPhase(selectedLightId, phaseId, current => ({
                          ...current,
                          [field]: toggleId(current[field], directionId),
                        }))}
                        onClose={() => setSelectedLightId(null)}
                      />
                    </div>
                  ) : null}
                </section>

                <section className="panel">
                  <PanelHead
                    title="Grupy świateł"
                    meta={lightGroups.length > 0 ? lightGroups.length : null}
                    info="Światła w grupie zmieniają fazy razem, a każda faza grupy trwa tyle samo na wszystkich jej światłach. Gdy wybór świateł jest włączony, kliknij światła na mapie, aby dodać je do grupy albo z niej usunąć. Dodane światła tracą własne fazy."
                  />
                  <div className="btn-group">
                    <button type="button" onClick={addGroup} disabled={trafficLights.length === 0}>Dodaj grupę</button>
                  </div>
                  {currentLightGroups.map((group, index) => (group.id === selectedGroupId ? (
                    <div key={group.id} style={{ marginTop: 10 }}>
                      <LightGroupCard
                        title={`Grupa ${index + 1}`}
                        group={group}
                        notes={getWebsterNotes(group.id)}
                        lightDirections={lightDirections}
                        isPicking={mapMode === 'grouping'}
                        highlightedId={highlightedId}
                        onHighlight={setHighlightedId}
                        onTogglePicking={() => setMapMode(current => (current === 'grouping' ? 'idle' : 'grouping'))}
                        onRemove={() => removeGroup(group.id)}
                        onAddPhase={() => updateGroup(group.id, current => ({ ...current, phases: [...current.phases, createGroupPhase()] }))}
                        onRemovePhase={phaseId => updateGroup(group.id, current => ({ ...current, phases: current.phases.filter(phase => phase.id !== phaseId) }))}
                        onDurationChange={(phaseId, input) => updateGroupPhase(group.id, phaseId, current => ({
                          ...current,
                          duration: resolveNumericString(input, current.duration),
                        }))}
                        onDurationMaxChange={(phaseId, input) => updateGroupPhase(group.id, phaseId, current => ({
                          ...current,
                          durationMax: resolveRangeEnd(input, current.durationMax),
                        }))}
                        onToggleDirection={(phaseId, lightId, field, directionId) => updateGroupPhase(group.id, phaseId, current => {
                          const move = current.lights[lightId] ?? { pass: [], to: [] };
                          return { ...current, lights: { ...current.lights, [lightId]: { ...move, [field]: toggleId(move[field], directionId) } } };
                        })}
                        onClose={() => selectGroup(null)}
                      />
                    </div>
                  ) : (
                    <div key={group.id} className="inline-row">
                      <div className="inline-row-title">
                        <div className="entry-node-title">Grupa {index + 1}</div>
                        <div className="entry-node-meta">
                          {formatCount(group.lightIds.length, 'światło', 'światła', 'świateł')}, {formatCount(group.phases.length, 'faza', 'fazy', 'faz')}
                        </div>
                      </div>
                      <button type="button" className="small" onClick={() => selectGroup(group.id)}>Edytuj</button>
                      <button type="button" className="small" onClick={() => removeGroup(group.id)}>Usuń</button>
                    </div>
                  )))}
                </section>
              </>
            ) : (
              <div className="gray" style={{ margin: 'auto' }}>Wczytaj mapę, aby rozpocząć</div>
            )}
          </div>

          {mapPreview ? (
            <div className="sidebar-footer">
              <div className="field-grid">
                <div className="field">
                  <label>Pojazdy na starcie</label>
                  <input type="number" min="0" value={initialVehicles} onChange={e => setInitialVehicles(resolveNumericString(e.target, initialVehicles))} />
                </div>
                <div className="field">
                  <label>Nowy pojazd co (s)</label>
                  <input type="number" min="0.1" step="0.1" value={spawnInterval} onChange={e => setSpawnInterval(resolveNumericString(e.target, spawnInterval))} />
                </div>
              </div>
              <label className="check" title="Serwer sprawdza losowe warianty czasów faz i uruchamia najlepszy">
                <input type="checkbox" checked={globalOptimization} onChange={e => setGlobalOptimization(e.target.checked)} />
                Optymalizacja globalna
              </label>
              {globalOptimization ? (
                <div className="field-grid">
                  <div className="field">
                    <label>Liczba wariantów</label>
                    <input type="number" min="1" max={MAX_SAMPLE_SIZE} value={sampleSize} onChange={e => setSampleSize(resolveNumericString(e.target, sampleSize))} />
                  </div>
                  <div className="field">
                    <label>Czas wariantu (s)</label>
                    <input type="number" min="10" max={SIMULATION_TICKS} value={sampleTicks} onChange={e => setSampleTicks(resolveNumericString(e.target, sampleTicks))} />
                  </div>
                </div>
              ) : null}
              <button
                type="button"
                className="btn-full primary"
                onClick={handleRun}
                disabled={isGenerating || isMapLoading}
              >
                {isGenerating ? 'Uruchamianie...' : 'Uruchom symulację'}
              </button>
              {runError ? <div className="text-sm" style={{ color: 'var(--red)', marginTop: 8 }}>{runError}</div> : null}
            </div>
          ) : null}
        </aside>

        <main className="main">
          <div className="map" ref={mapRef}>
            {mapPreview ? (
              <MapLayerToggles
                showRoads={showRoads}
                showTrafficLights={showTrafficLights}
                onToggleRoads={() => setShowRoads(value => !value)}
                onToggleTrafficLights={() => setShowTrafficLights(value => !value)}
              />
            ) : null}
            {contextMenu ? <MapContextMenu point={contextMenu.point} size={contextMenu.size} title={contextMenu.title} items={contextMenu.items} onClose={closeContextMenu} /> : null}
            <MapView
              key={mapPreview?.simulation.metadata.name ?? 'empty-map'}
              simulation={mapSimulation}
              currentTick={0}
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              entryNodes={mapEntryNodes}
              entryNodeDragEnabled={mapMode === 'moving'}
              customNodes={mapCustomNodes}
              highlightedId={contextMenu?.targetId ?? highlightedId}
              highlightedPath={contextMenu?.segmentPath}
              onEntryNodeHover={setHighlightedId}
              onMapClick={position => {
                if (mapMode === 'nodes') {
                  addCustomNode(position);
                  return;
                }
                if (mapMode === 'roads') {
                  addDeadEndRoad(position);
                  return;
                }
                if (mapMode === 'joining') {
                  joinRoads(position);
                  return;
                }
                if (mapMode === 'lights') {
                  addTrafficLight(position);
                  return;
                }
                if (mapMode !== 'placing') return;
                setEntryNodes(current => [...current, createEntryNode(snapToRoad(position, simulation.roads))]);
                setMapMode('idle');
              }}
              onRoadClick={mapMode === 'directions' ? cycleRoadDirection : mapMode === 'closures' ? toggleRoadClosure : undefined}
              hitLines={mapMode === 'closures' ? segmentHitLines : undefined}
              closedPaths={closedPaths}
              trafficLightColors={trafficLightColors}
              onTrafficLightClick={mapMode === 'lights'
                ? removeTrafficLight
                : mapMode === 'grouping' ? toggleGroupLight : mapMode === 'idle' ? selectLight : undefined}
              directionBadges={directionBadges}
              onContextMenu={mapPreview ? openContextMenu : undefined}
              getPlacementPreview={isPlacing ? getPlacementPreview : undefined}
              showRoadVertices={isPlacing}
              onCustomNodeMove={moveCustomPoint}
              onCustomNodeDrag={dragCustomPoint}
              onEntryNodeMove={(id, position) => {
                setEntryNodes(current => current.map(entryNode => (
                  entryNode.id === id
                    ? { ...entryNode, position: snapToRoad(position, simulation.roads) }
                    : entryNode
                )));
              }}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
