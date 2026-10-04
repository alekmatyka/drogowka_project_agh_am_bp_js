import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import type { RoadDirection, Simulation } from '../types/simulation';
import { applyRoadDirections, EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import { buildMapPreview, type EntryNodeDraft, type MapPreview } from '../utils/mapPreview';
import { snapToRoad } from '../utils/roadSnap';

const DEFAULT_ENTRY_PRIORITY = 10;
const LAST_SETUP_MAP_STORAGE_KEY = 'drogowka:last-setup-map';
const NEXT_ROAD_DIRECTION: Record<RoadDirection, RoadDirection> = {
  twoway: 'forward',
  forward: 'backward',
  backward: 'twoway',
};

type MapMode = 'idle' | 'placing' | 'moving' | 'directions';

interface StoredSetupMap {
  fileName: string;
  raw: string;
}

function createEntryNode(position: [number, number]): EntryNodeDraft {
  return {
    id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    position,
    sourcePriority: String(DEFAULT_ENTRY_PRIORITY),
    destinationPriority: String(DEFAULT_ENTRY_PRIORITY),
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

export default function SetupPage() {
  const navigate = useNavigate();

  const [mapPreview, setMapPreview] = useState<MapPreview | null>(null);
  const [mapFile, setMapFile] = useState<File | null>(null);
  const [mapSource, setMapSource] = useState<Record<string, unknown> | null>(null);
  const [entryNodes, setEntryNodes] = useState<EntryNodeDraft[]>([]);
  const [roadDirections, setRoadDirections] = useState<Map<string, RoadDirection>>(new Map());
  const [mapMode, setMapMode] = useState<MapMode>('idle');
  const [initialVehicles, setInitialVehicles] = useState('10');
  const [spawnInterval, setSpawnInterval] = useState('3.0');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [isMapLoading, setIsMapLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');

  const simulation = useMemo<Simulation>(() => {
    const preview = mapPreview?.simulation ?? EMPTY_SIMULATION;
    if (roadDirections.size === 0) return preview;
    return {
      ...preview,
      roads: preview.roads.map(road => {
        const direction = roadDirections.get(road.id);
        return direction ? { ...road, direction } : road;
      }),
    };
  }, [mapPreview, roadDirections]);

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
    return `${entryNodes.length} węzłów wjazdu`;
  }, [entryNodes.length]);

  const handleMapFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    setMapFile(file);
    setMapPreview(null);
    setMapSource(null);
    setEntryNodes([]);
    setRoadDirections(new Map());
    setMapMode('idle');
    setError('');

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

  const handleRun = async () => {
    if (!mapFile || !mapPreview || !mapSource) {
      setError('Wczytaj poprawną mapę GeoJSON, aby uruchomić symulację.');
      return;
    }

    setIsGenerating(true);
    setError('');

    try {
      const formData = new FormData();
      const editedMap = {
        ...applyRoadDirections(mapSource, roadDirections),
        entry_nodes: serializeEntryNodes(entryNodes),
      };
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
      setError(err instanceof Error ? err.message : 'Wystąpił nieznany błąd.');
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
                if (mapMode !== 'placing') return;
                setEntryNodes(current => [...current, createEntryNode(snapToRoad(position, simulation.roads))]);
                setMapMode('idle');
              }}
              onRoadClick={mapMode === 'directions' ? cycleRoadDirection : undefined}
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
