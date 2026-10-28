import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import LightGroupCard from '../components/LightGroupCard';
import MapContextMenu, { type MapContextMenuItem } from '../components/MapContextMenu';
import MapLayerToggles from '../components/MapLayerToggles';
import LightPhasesCard from '../components/LightPhasesCard';
import PanelHead from '../components/PanelHead';
import MapView, { type DirectionBadge, type MapContextMenuEvent, type PlacementPreview } from '../components/MapView';
import type { Road, RoadDirection, Simulation, TrafficLight } from '../types/simulation';
import { applyCustomNodes, createCustomNode, findNearestRoad, getCustomNodePoints, type CustomNode } from '../utils/customNodes';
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
import { buildMapPreview, type EntryNodeDraft, type MapPreview } from '../utils/mapPreview';
import { countOtherEvents, getClosableNodes, serializeRoadClosures } from '../utils/roadClosures';
import { snapToRoad } from '../utils/roadSnap';
import { formatCount } from '../utils/simulation';

const DEFAULT_ENTRY_PRIORITY = 10;
const DEFAULT_PHASE_DURATION = 30;
const SIMULATION_TICKS = 1000;
const SELECTED_LIGHT_COLOR = '#f59e0b';
const LAST_SETUP_MAP_STORAGE_KEY = 'drogowka:last-setup-map';
const NEXT_ROAD_DIRECTION: Record<RoadDirection, RoadDirection> = {
  twoway: 'forward',
  forward: 'backward',
  backward: 'twoway',
};

type MapMode = 'idle' | 'nodes' | 'roads' | 'placing' | 'moving' | 'directions' | 'lights' | 'grouping' | 'closures';

interface StoredSetupMap {
  fileName: string;
  raw: string;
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

function readStoredSetupMap(): StoredSetupMap | null {
  try {
    const storedValue = sessionStorage.getItem(LAST_SETUP_MAP_STORAGE_KEY);
    if (!storedValue) return null;

    const parsed = JSON.parse(storedValue) as Partial<StoredSetupMap>;
    if (typeof parsed.fileName !== 'string' || typeof parsed.raw !== 'string') return null;

    return {
      fileName: parsed.fileName,
      raw: parsed.raw,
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
  const [roadDirections, setRoadDirections] = useState<Map<string, RoadDirection>>(new Map());
  const [trafficLights, setTrafficLights] = useState<TrafficLight[]>([]);
  const [lightPhases, setLightPhases] = useState<Map<string, LightPhaseDraft[]>>(new Map());
  const [selectedLightId, setSelectedLightId] = useState<string | null>(null);
  const [lightGroups, setLightGroups] = useState<LightGroupDraft[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [roadClosures, setRoadClosures] = useState<Map<string, string>>(new Map());
  const [mapMode, setMapMode] = useState<MapMode>('idle');
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ point: [number, number]; size: [number, number]; title: string; items: MapContextMenuItem[]; targetId: string | null } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const [initialVehicles, setInitialVehicles] = useState('10');
  const [spawnInterval, setSpawnInterval] = useState('3.0');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [isMapLoading, setIsMapLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [runError, setRunError] = useState('');

  const baseRoads = useMemo(
    () => applyCustomNodes(mapPreview?.simulation.roads ?? [], customNodes),
    [customNodes, mapPreview],
  );

  const simulation = useMemo<Simulation>(() => ({
    ...(mapPreview?.simulation ?? EMPTY_SIMULATION),
    roads: roadDirections.size === 0 ? baseRoads : baseRoads.map(road => {
      const direction = roadDirections.get(road.id);
      return direction ? { ...road, direction } : road;
    }),
    trafficLights,
  }), [baseRoads, mapPreview, roadDirections, trafficLights]);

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
  const closedRoadIds = useMemo(() => new Set(roadClosures.keys()), [roadClosures]);
  const closableNodes = useMemo(() => getClosableNodes(baseRoads), [baseRoads]);
  const otherEventCount = useMemo(() => countOtherEvents(mapSource?.events, closableNodes), [closableNodes, mapSource]);

  const lightChanges = useMemo(() => {
    const originalIds = new Set(mapPreview?.simulation.trafficLights.map(light => light.id) ?? []);
    const currentIds = new Set(trafficLights.map(light => light.id));
    return {
      added: trafficLights.filter(light => !originalIds.has(light.id)).length,
      removed: [...originalIds].filter(id => !currentIds.has(id)).length,
    };
  }, [mapPreview, trafficLights]);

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
    sessionStorage.setItem(LAST_SETUP_MAP_STORAGE_KEY, JSON.stringify({
      fileName,
      raw: rawText,
    }));
  }, []);

  useEffect(() => {
    const storedMap = readStoredSetupMap();
    if (!storedMap) return;

    const restoreHandle = window.setTimeout(() => {
      try {
        loadMapFromText(storedMap.raw, storedMap.fileName);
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
    setRoadDirections(new Map());
    setTrafficLights([]);
    setLightPhases(new Map());
    setSelectedLightId(null);
    setLightGroups([]);
    setSelectedGroupId(null);
    setRoadClosures(new Map());
    setMapMode('idle');
    setError('');
    setRunError('');

    if (!file) return;

    setIsMapLoading(true);

    try {
      loadMapFromText(await file.text(), file.name);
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

  const addCustomNode = (position: [number, number], withRoad: boolean) => {
    const node = createCustomNode(createId('custom-node'), position, simulation.roads, withRoad);
    if (node) setCustomNodes(current => [...current, node]);
  };

  const moveCustomNode = (nodeId: string, position: [number, number]) => {
    const node = customNodes.find(current => current.id === nodeId);
    if (!node) return;
    const others = customNodes.filter(current => current.id !== nodeId);
    const moved = node.endPoint
      ? { ...node, endPoint: position }
      : createCustomNode(node.id, position, applyCustomNodes(mapPreview?.simulation.roads ?? [], others), false);
    if (!moved) return;

    const movedPoints = new Map([[toPositionKey(node.endPoint ?? node.roadPoint), moved.endPoint ?? moved.roadPoint]]);
    let nextNodes = node.endPoint ? customNodes.map(current => (current.id === nodeId ? moved : current)) : [...others, moved];
    if (node.endPoint) {
      const start = node.roadPoint;
      const length = getDistance(start, node.endPoint);
      nextNodes = nextNodes.map(current => {
        if (current.roadId !== nodeId) return current;
        const t = getDistance(start, current.roadPoint) / length;
        const roadPoint: [number, number] = [start[0] + (position[0] - start[0]) * t, start[1] + (position[1] - start[1]) * t];
        movedPoints.set(toPositionKey(current.roadPoint), roadPoint);
        return { ...current, roadPoint };
      });
    }
    const follow = <T extends { position: [number, number] }>(item: T): T => {
      const next = movedPoints.get(toPositionKey(item.position));
      return next ? { ...item, position: next } : item;
    };
    setCustomNodes(nextNodes);
    setEntryNodes(current => current.map(follow));
    setTrafficLights(current => current.map(follow));
  };

  const removeCustomNodes = (nodeIds: string[]) => {
    const removedIds = new Set(nodeIds);
    for (const node of customNodes) {
      if (removedIds.has(node.roadId)) removedIds.add(node.id);
    }
    const remaining = customNodes.filter(node => !removedIds.has(node.id));
    const vertexKeys = new Set(applyCustomNodes(mapPreview?.simulation.roads ?? [], remaining).flatMap(road => road.path.map(toPositionKey)));
    const removedKeys = new Set(customNodes
      .filter(node => removedIds.has(node.id))
      .flatMap(getCustomNodePoints)
      .map(toPositionKey)
      .filter(key => !vertexKeys.has(key)));
    const isKept = (position: [number, number]) => !removedKeys.has(toPositionKey(position));

    setCustomNodes(remaining);
    setEntryNodes(current => current.filter(entryNode => isKept(entryNode.position)));
    setTrafficLights(current => current.filter(light => isKept(light.position)));
    setRoadDirections(current => withoutKeys(current, removedIds));
    setRoadClosures(current => withoutKeys(current, removedIds));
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

  const toggleRoadClosure = (roadId: string) => {
    if (!roadClosures.has(roadId) && (closableNodes.get(roadId)?.length ?? 0) === 0) return;
    setRoadClosures(current => {
      const next = new Map(current);
      if (next.has(roadId)) {
        next.delete(roadId);
      } else {
        next.set(roadId, '0');
      }
      return next;
    });
  };

  const getRoadName = (roadId: string) => {
    const name = roadsById.get(roadId)?.name;
    return name && name !== roadId ? name : 'Ulica bez nazwy';
  };

  const getRoadClosureLabel = (road: Road) => {
    const time = roadClosures.get(road.id);
    if (time !== undefined) return `${road.name}: zamknięta od ${time || 0} s`;
    if ((closableNodes.get(road.id)?.length ?? 0) === 0) return `${road.name}: same skrzyżowania, nie da się zamknąć`;
    return `${road.name}: otwarta`;
  };

  const isPlacing = mapMode === 'nodes' || mapMode === 'roads' || mapMode === 'placing' || mapMode === 'lights';

  const openContextMenu = ({ position, point, metersPerPixel }: MapContextMenuEvent) => {
    if (isPlacing) {
      setMapMode('idle');
      return;
    }
    const isNear = (target: [number, number], pixels: number) => getDistance(position, target) <= pixels * metersPerPixel;
    const light = trafficLights.find(current => isNear(current.position, 12));
    const entryIndex = entryNodes.findIndex(current => isNear(current.position, 10));
    const customIndex = entryIndex >= 0 ? -1 : customNodes.findIndex(node => isNear(node.endPoint ?? node.roadPoint, 10));
    const nearest = findNearestRoad(position, simulation.roads);
    const road = nearest && nearest.distance <= 10 * metersPerPixel ? roadsById.get(nearest.roadId) : undefined;
    const items: MapContextMenuItem[] = [];
    let title = 'Mapa';
    let targetId: string | null = null;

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
      const point = node.endPoint ?? node.roadPoint;
      targetId = node.id;
      items.push({ label: 'Ustaw jako węzeł wjazdu', onSelect: () => setEntryNodes(current => [...current, createEntryNode(point)]) });
      items.push({ label: 'Dodaj tu światła', onSelect: () => addTrafficLight(point) });
      items.push({ label: node.endPoint ? 'Usuń węzeł z drogą' : 'Usuń węzeł', onSelect: () => removeCustomNodes([node.id]) });
    } else if (entryIndex >= 0) {
      title = `Węzeł wjazdu ${entryIndex + 1}`;
      targetId = entryNodes[entryIndex].id;
      items.push({ label: 'Usuń węzeł wjazdu', onSelect: () => removeEntryNode(entryNodes[entryIndex].id) });
      const nodeBelow = customNodes.find(node => toPositionKey(node.endPoint ?? node.roadPoint) === toPositionKey(entryNodes[entryIndex].position));
      if (nodeBelow) items.push({ label: nodeBelow.endPoint ? 'Usuń własny węzeł z drogą' : 'Usuń własny węzeł', onSelect: () => removeCustomNodes([nodeBelow.id]) });
    } else if (road && nearest) {
      title = getRoadName(road.id);
      targetId = road.id;
      if (roadClosures.has(road.id) || (closableNodes.get(road.id)?.length ?? 0) > 0) {
        items.push({ label: roadClosures.has(road.id) ? 'Otwórz ulicę' : 'Zamknij ulicę', onSelect: () => toggleRoadClosure(road.id) });
      }
      items.push({ label: 'Zmień kierunek', onSelect: () => cycleRoadDirection(road.id) });
      items.push({ label: 'Dodaj tu światła', onSelect: () => addTrafficLight(position) });
      items.push({ label: 'Dodaj tu węzeł wjazdu', onSelect: () => setEntryNodes(current => [...current, createEntryNode(snapToRoad(position, simulation.roads))]) });
      items.push({ label: 'Dodaj tu własny węzeł', onSelect: () => addCustomNode(nearest.point, false) });
    } else {
      items.push({ label: 'Dodaj węzeł z nową drogą', onSelect: () => addCustomNode(position, true) });
    }

    const map = mapRef.current;
    setContextMenu({ point, size: [map?.clientWidth ?? 0, map?.clientHeight ?? 0], title, items, targetId });
  };

  const getPlacementPreview = (position: [number, number]): PlacementPreview | null => {
    if (mapMode === 'placing' || mapMode === 'lights') {
      return { kind: mapMode === 'placing' ? 'entry' : 'light', point: snapToRoad(position, simulation.roads) };
    }
    const node = createCustomNode('preview', position, simulation.roads, mapMode === 'roads');
    if (node) return { kind: 'node', point: node.endPoint ?? node.roadPoint, from: node.endPoint ? node.roadPoint : undefined };
    const nearest = findNearestRoad(position, simulation.roads);
    return nearest ? { kind: 'node', point: snapToRoad(nearest.point, simulation.roads), existing: true } : null;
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

    const hasBadClosure = [...roadClosures.values()].some(time => !isWholeNumberInRange(time, 0, SIMULATION_TICKS - 1));
    if (hasBadClosure) return `Czas zamknięcia ulicy musi być liczbą całkowitą od 0 do ${SIMULATION_TICKS - 1} s.`;

    return null;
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
      const formData = new FormData();
      const originalRoads = new Set(mapPreview.simulation.roads);
      const editedRoads = baseRoads.filter(road => !originalRoads.has(road));
      const editedMap: Record<string, unknown> = {
        ...applyTrafficLights(applyRoadDirections(applyRoadPaths(mapSource, editedRoads), roadDirections), trafficLights),
        entry_nodes: serializeEntryNodes(entryNodes),
        traffic_lights: serializeTrafficLightOptions(trafficLights, lightDirections, lightPhases, currentLightGroups),
      };
      const events = serializeRoadClosures(mapSource.events, roadClosures, simulation.roads);
      if (events.length > 0 || 'events' in mapSource) editedMap.events = events;
      const editedJson = JSON.stringify(editedMap, null, 2);
      const editedFile = new File([editedJson], mapFile.name, { type: 'application/json' });
      formData.append('jsonFile', editedFile);

      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (!uploadRes.ok) throw new Error('Błąd wgrywania pliku mapy.');

      let uuid = await uploadRes.text();
      if (uuid.startsWith('"') && uuid.endsWith('"')) {
        uuid = uuid.slice(1, -1);
      }

      const runParams = new URLSearchParams({
        uuid,
        spawnRate: spawnInterval,
        maxVehicles: initialVehicles,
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

      sessionStorage.setItem(LAST_SETUP_MAP_STORAGE_KEY, JSON.stringify({
        fileName: mapFile.name,
        raw: editedJson,
      }));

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
                    info={'Nowe punkty w siatce dróg, na których można potem postawić światła, węzły wjazdu albo zamknięcie.\nNa drodze: kliknięcie dodaje punkt na najbliższej ulicy. Pomarańczowa kropka pod kursorem znaczy, że w tym miejscu drogi już jest węzeł i nic nie trzeba dodawać.\nZ nową drogą: kliknięcie stawia punkt w tym miejscu i prowadzi do niego nową dwukierunkową drogę od najbliższej ulicy. Jej ślepy koniec silnik traktuje jak węzeł wjazdu.\nWęzły można przeciągać, a prawy przycisk na węźle go usuwa.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'nodes' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'nodes' ? 'idle' : 'nodes')}
                    >
                      Na drodze
                    </button>
                    <button
                      type="button"
                      className={mapMode === 'roads' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'roads' ? 'idle' : 'roads')}
                    >
                      Z nową drogą
                    </button>
                    <button
                      type="button"
                      onClick={() => removeCustomNodes(customNodes.map(node => node.id))}
                      disabled={customNodes.length === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {customNodes.map((node, index) => (
                    <div key={node.id} className={`inline-row${highlightedId === node.id ? ' highlighted' : ''}`} {...hoverProps(node.id)}>
                      <div className="inline-row-title">
                        <div className="entry-node-title">Węzeł {index + 1}</div>
                        <div className="entry-node-meta">{node.endPoint ? 'nowa droga od' : 'na'}: {getRoadName(node.roadId)}</div>
                      </div>
                      <button type="button" className="small" onClick={() => removeCustomNodes([node.id])}>Usuń</button>
                    </div>
                  ))}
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
                    title="Węzły wjazdu"
                    meta={entryNodes.length > 0 ? entryNodes.length : null}
                    info={'Węzły, w których pojawiają się i kończą trasę pojazdy. Priorytet źródła i celu to wagi, z jakimi pojazdy z węzła wyjeżdżają i do niego jadą.\nNowe i przesuwane węzły są dociągane do najbliższego punktu drogi. Silnik dodaje też własne węzły na ślepych końcach ulic.'}
                  />
                  <div className="btn-group">
                    <button
                      type="button"
                      className={mapMode === 'placing' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'placing' ? 'idle' : 'placing')}
                    >
                      Dodaj na mapie
                    </button>
                    <button
                      type="button"
                      className={mapMode === 'moving' ? 'active' : ''}
                      onClick={() => setMapMode(current => current === 'moving' ? 'idle' : 'moving')}
                      disabled={entryNodes.length === 0}
                    >
                      Przesuwaj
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
                    title="Światła"
                    meta={[
                      trafficLights.length,
                      lightChanges.added > 0 ? `dodane: ${lightChanges.added}` : '',
                      lightChanges.removed > 0 ? `usunięte: ${lightChanges.removed}` : '',
                      ownPhaseCount > 0 ? `z fazami: ${ownPhaseCount}` : '',
                    ].filter(Boolean).join(', ')}
                    info={'W trybie edycji kliknij mapę, aby dodać światła na najbliższej drodze, albo kliknij światła, aby je usunąć. Numery przy światłach to ich kierunki.\nPoza edycją kliknij światła, aby ustawić ich fazy: wjazd to kierunki z zielonym, wyjazd to kierunki, w które można wtedy jechać (bez zaznaczenia wszystkie). Światła bez faz mają domyślny cykl.'}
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
                  </div>
                  {selectedLight && selectedLightId ? (
                    <div style={{ marginTop: 10 }}>
                      <LightPhasesCard
                        lightId={selectedLightId}
                        light={selectedLight}
                        phases={lightPhases.get(selectedLightId) ?? []}
                        onAddPhase={() => updateLightPhases(selectedLightId, current => [...current, createPhase()])}
                        onRemovePhase={phaseId => updateLightPhases(selectedLightId, current => current.filter(phase => phase.id !== phaseId))}
                        onDurationChange={(phaseId, input) => updateLightPhase(selectedLightId, phaseId, current => ({
                          ...current,
                          duration: resolveNumericString(input, current.duration),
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

                <section className="panel">
                  <PanelHead
                    title="Zamknięcia ulic"
                    meta={[roadClosures.size > 0 ? roadClosures.size : '', otherEventCount > 0 ? `inne zdarzenia: ${otherEventCount}` : ''].filter(Boolean).join(', ')}
                    info="W trybie edycji kliknij ulicę, aby ją zamknąć albo otworzyć. Czas to sekunda zamknięcia, 0 to od początku symulacji."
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
                      disabled={roadClosures.size === 0}
                    >
                      Wyczyść
                    </button>
                  </div>
                  {[...roadClosures].map(([roadId, time]) => (
                    <div key={roadId} className={`inline-row${highlightedId === roadId ? ' highlighted' : ''}`} {...hoverProps(roadId)}>
                      <div className="inline-row-title">
                        <div className="entry-node-title">{getRoadName(roadId)}</div>
                        <div className="entry-node-meta text-mono">{roadId}</div>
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
                          setRoadClosures(current => new Map(current).set(roadId, resolveNumericString(input, current.get(roadId) ?? '0')));
                        }}
                      />
                      <span className="text-sm gray">s</span>
                      <button type="button" className="small" onClick={() => toggleRoadClosure(roadId)}>Usuń</button>
                    </div>
                  ))}
                </section>
              </>
            ) : (
              <section className="panel">
                <PanelHead title="Mapa" />
                <div className="text-sm gray">Wczytaj plik GeoJSON z mapą przyciskiem na górze, aby ustawić symulację.</div>
              </section>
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
              simulation={simulation}
              currentTick={0}
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              entryNodes={entryNodes}
              entryNodeDragEnabled={mapMode === 'moving'}
              customNodes={customNodes.map(node => ({ id: node.id, position: node.endPoint ?? node.roadPoint }))}
              highlightedId={contextMenu?.targetId ?? highlightedId}
              onEntryNodeHover={setHighlightedId}
              onMapClick={position => {
                if (mapMode === 'nodes' || mapMode === 'roads') {
                  addCustomNode(position, mapMode === 'roads');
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
              roadLabel={mapMode === 'closures' ? getRoadClosureLabel : undefined}
              closedRoadIds={closedRoadIds}
              trafficLightColors={trafficLightColors}
              onTrafficLightClick={mapMode === 'lights'
                ? removeTrafficLight
                : mapMode === 'grouping' ? toggleGroupLight : mapMode === 'idle' ? selectLight : undefined}
              directionBadges={directionBadges}
              onContextMenu={mapPreview ? openContextMenu : undefined}
              getPlacementPreview={isPlacing ? getPlacementPreview : undefined}
              showRoadVertices={isPlacing}
              onCustomNodeMove={moveCustomNode}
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
