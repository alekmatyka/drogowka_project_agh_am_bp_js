import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import LightGroupsPanel, { type EditedPhase } from '../components/LightGroupsPanel';
import MapView, { type ApproachBadge } from '../components/MapView';
import type { Road, RoadDirection, Simulation, TrafficLight } from '../types/simulation';
import { applyRoadDirections, applyTrafficLights, EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import {
  computeLightApproaches,
  parseLightGroups,
  serializeTrafficLightOptions,
  toPositionKey,
  type LightGroupDraft,
  type LightPhaseDraft,
} from '../utils/lightGroups';
import { buildMapPreview, type EntryNodeDraft, type MapPreview } from '../utils/mapPreview';
import { countOtherEvents, getClosableNodes, serializeRoadClosures } from '../utils/roadClosures';
import { snapToRoad } from '../utils/roadSnap';
import { formatCount } from '../utils/simulation';

const DEFAULT_ENTRY_PRIORITY = 10;
const DEFAULT_PHASE_DURATION = 30;
const SIMULATION_TICKS = 1000;
const GREEN_LIGHT_COLOR = '#16a34a';
const RED_LIGHT_COLOR = '#dc2626';
const OTHER_GROUP_LIGHT_COLOR = '#9ca3af';
const LAST_SETUP_MAP_STORAGE_KEY = 'drogowka:last-setup-map';
const NEXT_ROAD_DIRECTION: Record<RoadDirection, RoadDirection> = {
  twoway: 'forward',
  forward: 'backward',
  backward: 'twoway',
};

type MapMode = 'idle' | 'placing' | 'moving' | 'directions' | 'lights' | 'phase' | 'closures';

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
    approachIds: [],
  };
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
  const [roadDirections, setRoadDirections] = useState<Map<string, RoadDirection>>(new Map());
  const [trafficLights, setTrafficLights] = useState<TrafficLight[]>([]);
  const [lightGroups, setLightGroups] = useState<LightGroupDraft[]>([]);
  const [lightGroupsEdited, setLightGroupsEdited] = useState(false);
  const [roadClosures, setRoadClosures] = useState<Map<string, string>>(new Map());
  const [mapMode, setMapMode] = useState<MapMode>('idle');
  const [editedPhase, setEditedPhase] = useState<EditedPhase | null>(null);
  const [initialVehicles, setInitialVehicles] = useState('10');
  const [spawnInterval, setSpawnInterval] = useState('3.0');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [isMapLoading, setIsMapLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [runError, setRunError] = useState('');

  const simulation = useMemo<Simulation>(() => {
    const preview = mapPreview?.simulation ?? EMPTY_SIMULATION;
    return {
      ...preview,
      roads: roadDirections.size === 0 ? preview.roads : preview.roads.map(road => {
        const direction = roadDirections.get(road.id);
        return direction ? { ...road, direction } : road;
      }),
      trafficLights,
    };
  }, [mapPreview, roadDirections, trafficLights]);

  const lightApproaches = useMemo(
    () => computeLightApproaches(simulation.roads, simulation.trafficLights),
    [simulation.roads, simulation.trafficLights],
  );

  const approachLightIds = useMemo(() => {
    const byApproachId = new Map<string, string>();
    lightApproaches.forEach(({ approaches }, lightId) => {
      approaches.forEach(approach => byApproachId.set(approach.id, lightId));
    });
    return byApproachId;
  }, [lightApproaches]);

  const effectiveLightGroups = useMemo(() => lightGroups.map(group => {
    const lightIds = group.lightIds.filter(id => lightApproaches.has(id));
    return {
      ...group,
      lightIds,
      phases: group.phases.map(phase => ({
        ...phase,
        approachIds: phase.approachIds.filter(id => {
          const lightId = approachLightIds.get(id);
          return lightId !== undefined && lightIds.includes(lightId);
        }),
      })),
    };
  }), [approachLightIds, lightApproaches, lightGroups]);

  const groupIdByLightId = useMemo(() => {
    const byLightId = new Map<string, string>();
    effectiveLightGroups.forEach(group => group.lightIds.forEach(lightId => byLightId.set(lightId, group.id)));
    return byLightId;
  }, [effectiveLightGroups]);

  const activeEditedPhase = mapMode === 'phase' ? editedPhase : null;
  const editedGroup = effectiveLightGroups.find(group => group.id === activeEditedPhase?.groupId) ?? null;
  const editedPhaseDraft = editedGroup?.phases.find(phase => phase.id === activeEditedPhase?.phaseId) ?? null;

  const trafficLightColors = useMemo(() => {
    const colors = new Map<string, string>();
    if (!editedGroup || !editedPhaseDraft) return colors;

    simulation.trafficLights.forEach(light => {
      const groupId = groupIdByLightId.get(light.id);
      if (groupId === undefined) return;
      if (groupId !== editedGroup.id) {
        colors.set(light.id, OTHER_GROUP_LIGHT_COLOR);
        return;
      }
      const hasGreen = editedPhaseDraft.approachIds.some(id => approachLightIds.get(id) === light.id);
      colors.set(light.id, hasGreen ? GREEN_LIGHT_COLOR : RED_LIGHT_COLOR);
    });
    return colors;
  }, [approachLightIds, editedGroup, editedPhaseDraft, groupIdByLightId, simulation.trafficLights]);

  const approachBadges = useMemo<ApproachBadge[]>(() => {
    if (mapMode !== 'lights' && !editedPhaseDraft) return [];

    return simulation.trafficLights.flatMap(light => {
      const groupId = groupIdByLightId.get(light.id);
      if (editedGroup && groupId !== undefined && groupId !== editedGroup.id) return [];
      return (lightApproaches.get(light.id)?.approaches ?? []).map(approach => ({
        id: approach.id,
        lightPosition: light.position,
        from: approach.from,
        label: String(approach.number),
        active: editedPhaseDraft?.approachIds.includes(approach.id) ?? false,
      }));
    });
  }, [editedGroup, editedPhaseDraft, groupIdByLightId, lightApproaches, mapMode, simulation.trafficLights]);

  const roadsById = useMemo(() => new Map(simulation.roads.map(road => [road.id, road])), [simulation.roads]);
  const closedRoadIds = useMemo(() => new Set(roadClosures.keys()), [roadClosures]);
  const closableNodes = useMemo(() => getClosableNodes(mapPreview?.simulation.roads ?? []), [mapPreview]);
  const otherEventCount = useMemo(() => countOtherEvents(mapSource?.events, closableNodes), [closableNodes, mapSource]);

  const lightChanges = useMemo(() => {
    const originalIds = new Set(mapPreview?.simulation.trafficLights.map(light => light.id) ?? []);
    const currentIds = new Set(trafficLights.map(light => light.id));
    return {
      added: trafficLights.filter(light => !originalIds.has(light.id)).length,
      removed: [...originalIds].filter(id => !currentIds.has(id)).length,
    };
  }, [mapPreview, trafficLights]);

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
    setLightGroups(preview.lightGroups);
    setLightGroupsEdited(false);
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
    setRoadDirections(new Map());
    setTrafficLights([]);
    setLightGroups([]);
    setLightGroupsEdited(false);
    setRoadClosures(new Map());
    setMapMode('idle');
    setEditedPhase(null);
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
    const originalRoad = mapPreview?.simulation.roads.find(road => road.id === roadId);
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

  const addTrafficLight = (position: [number, number]) => {
    if (simulation.roads.length === 0) return;
    const snapped = snapToRoad(position, simulation.roads);
    const key = toPositionKey(snapped);
    if (trafficLights.some(light => toPositionKey(light.position) === key)) return;
    setTrafficLights(current => [...current, createTrafficLight(snapped)]);
  };

  const removeTrafficLight = (id: string) => {
    setTrafficLights(current => current.filter(light => light.id !== id));
    if (groupIdByLightId.has(id)) setLightGroupsEdited(true);
  };

  const editLightGroups = (updater: (current: LightGroupDraft[]) => LightGroupDraft[]) => {
    setLightGroups(updater);
    setLightGroupsEdited(true);
  };

  const startEditingPhase = (groupId: string, phaseId: string) => {
    setEditedPhase({ groupId, phaseId });
    setMapMode('phase');
  };

  const toggleEditedPhase = (groupId: string, phaseId: string) => {
    if (activeEditedPhase?.groupId === groupId && activeEditedPhase.phaseId === phaseId) {
      setMapMode('idle');
      return;
    }
    startEditingPhase(groupId, phaseId);
  };

  const addLightGroup = () => {
    const phase = createPhase();
    const group: LightGroupDraft = { id: createId('group'), lightIds: [], phases: [phase] };
    editLightGroups(current => [...current, group]);
    startEditingPhase(group.id, phase.id);
  };

  const removeLightGroup = (groupId: string) => {
    editLightGroups(current => current.filter(group => group.id !== groupId));
    if (activeEditedPhase?.groupId === groupId) setMapMode('idle');
  };

  const addLightPhase = (groupId: string) => {
    const phase = createPhase();
    editLightGroups(current => current.map(group => (
      group.id === groupId ? { ...group, phases: [...group.phases, phase] } : group
    )));
    startEditingPhase(groupId, phase.id);
  };

  const removeLightPhase = (groupId: string, phaseId: string) => {
    editLightGroups(current => current.map(group => (
      group.id === groupId ? { ...group, phases: group.phases.filter(phase => phase.id !== phaseId) } : group
    )));
    if (activeEditedPhase?.phaseId === phaseId) setMapMode('idle');
  };

  const updateLightPhase = (groupId: string, phaseId: string, updater: (current: LightPhaseDraft) => LightPhaseDraft) => {
    editLightGroups(current => current.map(group => (
      group.id === groupId
        ? { ...group, phases: group.phases.map(phase => (phase.id === phaseId ? updater(phase) : phase)) }
        : group
    )));
  };

  const toggleApproach = (approachId: string) => {
    const lightId = approachLightIds.get(approachId);
    if (!editedGroup || !editedPhaseDraft || !lightId) return;
    const groupId = groupIdByLightId.get(lightId);
    if (groupId !== undefined && groupId !== editedGroup.id) return;

    editLightGroups(current => current.map(group => {
      if (group.id !== editedGroup.id) return group;
      return {
        ...group,
        lightIds: group.lightIds.includes(lightId) ? group.lightIds : [...group.lightIds, lightId],
        phases: group.phases.map(phase => {
          if (phase.id !== editedPhaseDraft.id) return phase;
          const approachIds = phase.approachIds.includes(approachId)
            ? phase.approachIds.filter(id => id !== approachId)
            : [...phase.approachIds, approachId];
          return { ...phase, approachIds };
        }),
      };
    }));
  };

  const toggleGroupLight = (lightId: string) => {
    if (!editedGroup) return;
    const groupId = groupIdByLightId.get(lightId);
    if (groupId !== undefined && groupId !== editedGroup.id) return;

    editLightGroups(current => current.map(group => {
      if (group.id !== editedGroup.id) return group;
      if (groupId === undefined) return { ...group, lightIds: [...group.lightIds, lightId] };
      return {
        ...group,
        lightIds: group.lightIds.filter(id => id !== lightId),
        phases: group.phases.map(phase => ({
          ...phase,
          approachIds: phase.approachIds.filter(id => approachLightIds.get(id) !== lightId),
        })),
      };
    }));
  };

  const resetLightGroups = () => {
    setLightGroups(parseLightGroups(mapSource?.traffic_lights, lightApproaches));
    setLightGroupsEdited(false);
    if (mapMode === 'phase') setMapMode('idle');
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

  const getRoadClosureName = (roadId: string) => {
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
    const lightWithoutApproaches = simulation.trafficLights.find(light => {
      const approaches = lightApproaches.get(light.id);
      return approaches?.kind === 'multiple' && approaches.approaches.length === 0;
    });
    if (lightWithoutApproaches) {
      return `Do świateł ${lightWithoutApproaches.id} nie prowadzi żadna ulica. Zmień kierunki ulic albo usuń te światła.`;
    }

    if (lightGroupsEdited) {
      const groupIndex = effectiveLightGroups.findIndex(group => group.lightIds.length > 0 && group.phases.length === 0);
      if (groupIndex >= 0) return `Grupa świateł ${groupIndex + 1} nie ma żadnej fazy.`;

      const oddGroupIndex = effectiveLightGroups.findIndex(group => (
        group.phases.length % 2 === 1 && group.lightIds.some(lightId => lightApproaches.get(lightId)?.kind === 'single')
      ));
      if (oddGroupIndex >= 0) return `Grupa świateł ${oddGroupIndex + 1} musi mieć parzystą liczbę faz.`;

      for (const [index, group] of effectiveLightGroups.entries()) {
        const lightWithoutGreen = group.lightIds.find(lightId => (
          (lightApproaches.get(lightId)?.approaches.length ?? 0) > 0
          && !group.phases.some(phase => phase.approachIds.some(id => approachLightIds.get(id) === lightId))
        ));
        if (lightWithoutGreen) return `Światła ${lightWithoutGreen} w grupie ${index + 1} nie mają zielonego w żadnej fazie.`;
      }

      const hasBadDuration = effectiveLightGroups.some(group => (
        group.lightIds.length > 0 && group.phases.some(phase => !isWholeNumberInRange(phase.duration, 1, SIMULATION_TICKS))
      ));
      if (hasBadDuration) return `Czas trwania fazy musi być liczbą całkowitą od 1 do ${SIMULATION_TICKS} s.`;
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
      const editedMap: Record<string, unknown> = {
        ...applyTrafficLights(applyRoadDirections(mapSource, roadDirections), trafficLights),
        entry_nodes: serializeEntryNodes(entryNodes),
      };
      if (lightGroupsEdited) {
        editedMap.traffic_lights = serializeTrafficLightOptions(mapSource.traffic_lights, effectiveLightGroups, lightApproaches);
      }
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
                {mapMode === 'lights' ? <div className="text-sm gray-light" style={{ marginTop: 10 }}>Kliknij na mapę, aby dodać światła na najbliższej drodze, albo kliknij światła, aby je usunąć. Numery to kierunki wjazdu do świateł.</div> : null}
              </section>

              <LightGroupsPanel
                groups={effectiveLightGroups}
                editedPhase={activeEditedPhase}
                edited={lightGroupsEdited}
                disabled={trafficLights.length === 0}
                onAddGroup={addLightGroup}
                onRemoveGroup={removeLightGroup}
                onAddPhase={addLightPhase}
                onRemovePhase={removeLightPhase}
                onPhaseDurationChange={(groupId, phaseId, input) => updateLightPhase(groupId, phaseId, current => ({
                  ...current,
                  duration: resolveNumericString(input, current.duration),
                }))}
                onEditPhase={toggleEditedPhase}
                onReset={resetLightGroups}
              />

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
                      <div className="entry-node-title">{getRoadClosureName(roadId)}</div>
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
              onMapClick={position => {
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
              onTrafficLightClick={mapMode === 'lights' ? removeTrafficLight : editedPhaseDraft ? toggleGroupLight : undefined}
              approachBadges={approachBadges}
              onApproachClick={editedPhaseDraft ? toggleApproach : undefined}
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
