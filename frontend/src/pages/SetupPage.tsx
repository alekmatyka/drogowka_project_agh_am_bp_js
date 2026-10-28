import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import LightGroupCard from '../components/LightGroupCard';
import LightPhasesCard from '../components/LightPhasesCard';
import MapView, { type DirectionBadge } from '../components/MapView';
import type { Road, RoadDirection, Simulation, TrafficLight } from '../types/simulation';
import { applyCustomNodes, createCustomNode, getCustomNodePoints, type CustomNode } from '../utils/customNodes';
import { applyRoadDirections, applyRoadPaths, applyTrafficLights, EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import {
  computeLightDirections,
  getGroupLightPhases,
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

type MapMode = 'idle' | 'nodes' | 'placing' | 'moving' | 'directions' | 'lights' | 'grouping' | 'closures';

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

function formatCoordinate(value: number): string {
  return value.toFixed(6);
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

  const entryNodeSummary = useMemo(() => {
    if (entryNodes.length === 0) return 'Brak specjalnych węzłów w pliku.';
    return formatCount(entryNodes.length, 'węzeł wjazdu', 'węzły wjazdu', 'węzłów wjazdu');
  }, [entryNodes.length]);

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

  const addCustomNode = (position: [number, number]) => {
    const node = createCustomNode(createId('custom-node'), position, simulation.roads);
    if (node) setCustomNodes(current => [...current, node]);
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

  const getSetupError = (): string | null => {
    for (const [index, group] of currentLightGroups.entries()) {
      if (group.lightIds.length > 0 && group.phases.length === 0) return `Grupa ${index + 1} nie ma żadnej fazy.`;
    }

    for (const light of trafficLights) {
      const group = currentLightGroups.find(current => current.lightIds.includes(light.id));
      const phases = group ? getGroupLightPhases(group, light.id) : lightPhases.get(light.id) ?? [];
      if (phases.length === 0) continue;

      if (phases.some(phase => !isWholeNumberInRange(phase.duration, 1, MAX_LIGHT_CYCLE))) {
        return `Czas fazy świateł ${light.id} musi być liczbą całkowitą od 1 do ${MAX_LIGHT_CYCLE} s.`;
      }
      const cycle = phases.reduce((sum, phase) => sum + Number(phase.duration), 0);
      if (cycle > MAX_LIGHT_CYCLE) return `Cykl świateł ${light.id} trwa ${cycle} s, a może najwyżej ${MAX_LIGHT_CYCLE} s.`;

      const { directions } = lightDirections.get(light.id)!;
      const greenPhases = phases.map(phase => getPhaseDirections(phase, directions));
      for (const from of directions.filter(direction => direction.incoming)) {
        const exitIds = greenPhases
          .filter(phase => phase.pass.includes(from.id))
          .flatMap(phase => (phase.to.length > 0 ? phase.to : directions.map(direction => direction.id)));
        if (exitIds.length === 0) return `Wjazd ${from.id} do świateł ${light.id} nie ma zielonego w żadnej fazie.`;
        const blocked = directions.find(exit => exit.outgoing && exit.id !== from.id && !exitIds.includes(exit.id));
        if (blocked) return `Z wjazdu ${from.id} świateł ${light.id} żadna faza nie puszcza na wyjazd ${blocked.id}, więc auta tam staną.`;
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
      </header>

      <div className="layout">
        <aside className="sidebar">
          <section className="panel">
            <h2>Mapa</h2>
            <div className="field">
              <label>Plik GeoJSON</label>
              <input type="file" accept=".geojson,application/json" onChange={handleMapFileChange} />
            </div>
            {mapFile ? (
              <div className="row">
                <span>Plik</span>
                <span>{mapFile.name}</span>
              </div>
            ) : null}
            {isMapLoading ? <div className="text-sm gray-light">Wczytywanie mapy...</div> : null}
            {error ? <div className="text-sm" style={{ color: '#b91c1c' }}>{error}</div> : null}
          </section>

          {mapPreview ? (
            <>
              <section className="panel">
                <h2>Warstwy</h2>
                <div className="btn-group">
                  <button
                    type="button"
                    className={showRoads ? 'active' : ''}
                    onClick={() => setShowRoads(value => !value)}
                  >
                    Drogi
                  </button>
                  <button
                    type="button"
                    className={showTrafficLights ? 'active' : ''}
                    onClick={() => setShowTrafficLights(value => !value)}
                  >
                    Światła
                  </button>
                </div>
              </section>

              <section className="panel">
                <h2>Własne węzły</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {customNodes.length > 0 ? formatCount(customNodes.length, 'własny węzeł', 'własne węzły', 'własnych węzłów') : 'Brak własnych węzłów'}
                </div>
                <div className="btn-group" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className={mapMode === 'nodes' ? 'active' : ''}
                    onClick={() => setMapMode(current => current === 'nodes' ? 'idle' : 'nodes')}
                    disabled={simulation.roads.length === 0}
                  >
                    Dodaj na mapie
                  </button>
                  <button
                    type="button"
                    onClick={() => removeCustomNodes(customNodes.map(node => node.id))}
                    disabled={customNodes.length === 0}
                  >
                    Wyczyść
                  </button>
                </div>
                {mapMode === 'nodes' ? <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Kliknij ulicę, aby dodać na niej węzeł, albo miejsce obok ulic, aby dodać węzeł z nową drogą do najbliższej ulicy.</div> : null}
                {customNodes.map((node, index) => (
                  <div key={node.id} className="inline-row">
                    <div className="inline-row-title">
                      <div className="entry-node-title">Węzeł {index + 1}</div>
                      <div className="entry-node-meta">{node.endPoint ? 'nowa droga od' : 'na'}: {getRoadName(node.roadId)}</div>
                    </div>
                    <button type="button" className="small" onClick={() => removeCustomNodes([node.id])}>Usuń</button>
                  </div>
                ))}
              </section>

              <section className="panel">
                <h2>Kierunki ulic</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {roadDirections.size > 0 ? `Zmienione ulice: ${roadDirections.size}` : 'Kierunki jak w pliku mapy.'}
                </div>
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
                {mapMode === 'directions' ? <div className="text-sm gray-light" style={{ marginTop: 10 }}>Kliknij ulicę, aby zmienić jej kierunek: dwukierunkowa, jednokierunkowa, jednokierunkowa w drugą stronę. Strzałki pokazują kierunek jazdy.</div> : null}
              </section>

              <section className="panel">
                <h2>Węzły wjazdu</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {entryNodeSummary}
                </div>
                <div className="btn-group" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className={mapMode === 'placing' ? 'active' : ''}
                    onClick={() => setMapMode(current => current === 'placing' ? 'idle' : 'placing')}
                    disabled={!mapPreview}
                  >
                    Dodaj na mapie
                  </button>
                  <button
                    type="button"
                    className={mapMode === 'moving' ? 'active' : ''}
                    onClick={() => setMapMode(current => current === 'moving' ? 'idle' : 'moving')}
                    disabled={entryNodes.length === 0}
                  >
                    Przesuwaj na mapie
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryNodes([])}
                    disabled={entryNodes.length === 0}
                  >
                    Wyczyść
                  </button>
                </div>
                {mapMode === 'placing' ? <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Kliknij na mapę, aby dodać nowy węzeł wjazdu. Punkt zostanie dociągnięty do najbliższej drogi.</div> : null}
                {mapMode === 'moving' ? <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Przeciągaj węzły po mapie. Po puszczeniu marker zostanie dociągnięty do najbliższej drogi.</div> : null}
                <div className="entry-node-list">
                  {entryNodes.length > 0 ? entryNodes.map((entryNode, index) => (
                    <div key={entryNode.id} className="entry-node-card">
                      <div className="entry-node-head">
                        <div>
                          <div className="entry-node-title">Węzeł {index + 1}</div>
                          <div className="entry-node-meta text-mono">
                            {formatCoordinate(entryNode.position[0])}, {formatCoordinate(entryNode.position[1])}
                          </div>
                        </div>
                        <button type="button" className="small" onClick={() => removeEntryNode(entryNode.id)}>Usuń</button>
                      </div>

                      <div className="entry-node-grid">
                        <div className="field">
                          <label>Priorytet źródła</label>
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
                        </div>
                        <div className="field">
                          <label>Priorytet celu</label>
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
                        </div>
                      </div>
                    </div>
                  )) : <div className="text-sm gray-light">Brak węzłów do edycji.</div>}
                </div>
              </section>

              <section className="panel">
                <h2>Światła</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {trafficLights.length > 0 ? formatCount(trafficLights.length, 'światło', 'światła', 'świateł') : 'Brak świateł'}
                  {lightChanges.added > 0 ? `, dodane: ${lightChanges.added}` : ''}
                  {lightChanges.removed > 0 ? `, usunięte: ${lightChanges.removed}` : ''}
                  {ownPhaseCount > 0 ? `, z własnymi fazami: ${ownPhaseCount}` : ''}
                </div>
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
                {mapMode === 'lights' ? <div className="text-sm gray-light" style={{ marginTop: 10 }}>Kliknij na mapę, aby dodać światła na najbliższej drodze, albo kliknij światła, aby je usunąć. Numery to kierunki świateł.</div> : null}
                {mapMode === 'idle' && !selectedLight && !selectedGroup && trafficLights.length > 0 ? <div className="text-sm gray-light" style={{ marginTop: 10 }}>Kliknij światła na mapie, aby ustawić ich fazy.</div> : null}
                {selectedLight && selectedLightId ? (
                  <div style={{ marginTop: 10 }}>
                    <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Wjazd to kierunki z zielonym w fazie, wyjazd to kierunki, w które mogą jechać (bez zaznaczenia wszystkie).</div>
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
                <h2>Grupy świateł</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {lightGroups.length > 0 ? formatCount(lightGroups.length, 'grupa', 'grupy', 'grup') : 'Brak grup'}
                </div>
                <div className="btn-group" style={{ marginBottom: 10 }}>
                  <button type="button" onClick={addGroup} disabled={trafficLights.length === 0}>Dodaj grupę</button>
                </div>
                {currentLightGroups.map((group, index) => (
                  <div key={group.id} className="inline-row">
                    <div className="inline-row-title">
                      <div className="entry-node-title">Grupa {index + 1}</div>
                      <div className="entry-node-meta">
                        {formatCount(group.lightIds.length, 'światło', 'światła', 'świateł')}, {formatCount(group.phases.length, 'faza', 'fazy', 'faz')}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`small${group.id === selectedGroupId ? ' active' : ''}`}
                      onClick={() => selectGroup(group.id)}
                    >
                      Edytuj
                    </button>
                    <button type="button" className="small" onClick={() => removeGroup(group.id)}>Usuń</button>
                  </div>
                ))}
                {mapMode === 'grouping' ? <div className="text-sm gray-light" style={{ marginTop: 10 }}>Kliknij światła na mapie, aby dodać je do grupy albo z niej usunąć. Dodane światła tracą własne fazy.</div> : null}
                {selectedGroup ? (
                  <div style={{ marginTop: 10 }}>
                    <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Każda faza grupy trwa tyle samo na wszystkich jej światłach.</div>
                    <LightGroupCard
                      title={`Grupa ${selectedGroupIndex + 1}`}
                      group={selectedGroup}
                      lightDirections={lightDirections}
                      isPicking={mapMode === 'grouping'}
                      onTogglePicking={() => setMapMode(current => (current === 'grouping' ? 'idle' : 'grouping'))}
                      onRemoveLight={lightId => removeGroupLight(selectedGroup.id, lightId)}
                      onAddPhase={() => updateGroup(selectedGroup.id, group => ({ ...group, phases: [...group.phases, createGroupPhase()] }))}
                      onRemovePhase={phaseId => updateGroup(selectedGroup.id, group => ({ ...group, phases: group.phases.filter(phase => phase.id !== phaseId) }))}
                      onDurationChange={(phaseId, input) => updateGroupPhase(selectedGroup.id, phaseId, current => ({
                        ...current,
                        duration: resolveNumericString(input, current.duration),
                      }))}
                      onToggleDirection={(phaseId, lightId, field, directionId) => updateGroupPhase(selectedGroup.id, phaseId, current => {
                        const move = current.lights[lightId] ?? { pass: [], to: [] };
                        return { ...current, lights: { ...current.lights, [lightId]: { ...move, [field]: toggleId(move[field], directionId) } } };
                      })}
                      onClose={() => selectGroup(null)}
                    />
                  </div>
                ) : null}
              </section>

              <section className="panel">
                <h2>Zamknięcia ulic</h2>
                <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
                  {roadClosures.size > 0 ? formatCount(roadClosures.size, 'zamknięta ulica', 'zamknięte ulice', 'zamkniętych ulic') : 'Brak zamkniętych ulic'}
                  {otherEventCount > 0 ? `, inne zdarzenia z pliku: ${otherEventCount}` : ''}
                </div>
                <div className="btn-group" style={{ marginBottom: 10 }}>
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
                {mapMode === 'closures' ? <div className="text-sm gray-light" style={{ marginBottom: 10 }}>Kliknij ulicę, aby ją zamknąć albo otworzyć. Czas to sekunda zamknięcia, 0 to od początku symulacji.</div> : null}
                {[...roadClosures].map(([roadId, time]) => (
                  <div key={roadId} className="inline-row">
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

              <section className="panel">
                <h2>Uruchomienie</h2>
                <div className="field">
                  <label>Liczba pojazdów na starcie</label>
                  <input type="number" min="0" value={initialVehicles} onChange={e => setInitialVehicles(resolveNumericString(e.target, initialVehicles))} />
                </div>
                <div className="field">
                  <label>Co ile sekund pojawia się nowy pojazd?</label>
                  <input type="number" min="0.1" step="0.1" value={spawnInterval} onChange={e => setSpawnInterval(resolveNumericString(e.target, spawnInterval))} />
                </div>
                <button
                  type="button"
                  className="btn-full primary"
                  onClick={handleRun}
                  disabled={isGenerating || isMapLoading}
                >
                  {isGenerating ? 'Uruchamianie...' : 'Uruchom symulację'}
                </button>
                {runError ? <div className="text-sm" style={{ color: '#b91c1c', marginTop: 10 }}>{runError}</div> : null}
              </section>
            </>
          ) : null}
        </aside>

        <main className="main">
          <div className="map">
            <MapView
              key={mapPreview?.simulation.metadata.name ?? 'empty-map'}
              simulation={simulation}
              currentTick={0}
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              entryNodes={entryNodes}
              entryNodeDragEnabled={mapMode === 'moving'}
              customNodes={customNodes.map(node => node.endPoint ?? node.roadPoint)}
              onMapClick={position => {
                if (mapMode === 'nodes') {
                  addCustomNode(position);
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
