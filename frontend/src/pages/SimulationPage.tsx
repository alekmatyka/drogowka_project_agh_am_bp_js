import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import PlaybackControls from '../components/PlaybackControls';
import { usePlayback } from '../hooks/usePlayback';
import type { Car, Simulation, TrafficLightStateSnapshot } from '../types/simulation';
import { EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import { getCarPosition, type InterpolatedPosition } from '../utils/simulation';
import { computeLightDirections, type LightDirection } from '../utils/trafficLights';

type VisibleCar = { car: Car; pos: InterpolatedPosition };

function getAverage(values: number[]): number | null {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function formatSpeed(speed: number | null): string {
  return speed === null ? '-' : `${Math.round(speed * 3.6)} km/h`;
}

const INTERACTIVE_ROLES = new Set(['button', 'textbox', 'slider', 'combobox', 'listbox', 'option']);

const isInteractiveElement = (el: HTMLElement | null) => {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  const role = el.getAttribute('role');
  return role ? INTERACTIVE_ROLES.has(role) : false;
};

function isTrafficLightStateSnapshot(value: unknown): value is TrafficLightStateSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as TrafficLightStateSnapshot;
  return typeof candidate.simulationId === 'string'
    && typeof candidate.time === 'string'
    && typeof candidate.x === 'number'
    && typeof candidate.y === 'number'
    && Array.isArray(candidate.greenDirectionX)
    && Array.isArray(candidate.greenDirectionY);
}

function getGreenDirectionIds(state: TrafficLightStateSnapshot, directions: LightDirection[]): number[] {
  if (directions.length === 0) return [];
  return state.greenDirectionX.map((lng, index) => {
    const lat = state.greenDirectionY[index];
    const distance = (direction: LightDirection) => (direction.position[0] - lat) ** 2 + (direction.position[1] - lng) ** 2;
    return directions.reduce((best, direction) => (distance(direction) < distance(best) ? direction : best)).id;
  }).sort((a, b) => a - b);
}

export default function SimulationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const initialSimulation = (location.state as { simulation?: Simulation })?.simulation ?? EMPTY_SIMULATION;

  const [simulation, setSimulation] = useState<Simulation>(initialSimulation);
  const [fileName, setFileName] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [selectedCarId, setSelectedCarId] = useState<string | null>(null);
  const [trafficLightStates, setTrafficLightStates] = useState<TrafficLightStateSnapshot[]>([]);
  const { metadata, cars, roads, trafficLights, roadClosures = [] } = simulation;

  const playback = usePlayback({
    totalTicks: metadata.totalTicks,
    tickDurationMs: metadata.tickDurationMs,
  });

  const { isPlaying, play, pause } = playback;

  useEffect(() => {
    playback.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadata.totalTicks, metadata.tickDurationMs]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== ' ' && event.key !== 'Spacebar') return;
      if (isInteractiveElement(event.target as HTMLElement | null)) return;
      event.preventDefault();
      if (isPlaying) {
        pause();
      } else {
        play();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [isPlaying, pause, play]);

  useEffect(() => {
    let cancelled = false;

    const loadTrafficLightStates = async () => {
      if (simulation.metadata.name === 'empty') {
        setTrafficLightStates([]);
        return;
      }

      try {
        const response = await fetch(`/api/light-states?uuid=${encodeURIComponent(simulation.metadata.name)}`);
        if (!response.ok) {
          if (!cancelled) setTrafficLightStates([]);
          return;
        }

        const raw = await response.json() as unknown;
        if (!Array.isArray(raw)) {
          if (!cancelled) setTrafficLightStates([]);
          return;
        }

        const parsed = raw.filter(isTrafficLightStateSnapshot);
        if (!cancelled) setTrafficLightStates(parsed);
      } catch {
        if (!cancelled) setTrafficLightStates([]);
      }
    };

    void loadTrafficLightStates();

    return () => {
      cancelled = true;
    };
  }, [simulation.metadata.name]);

  const onFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const raw = JSON.parse(await file.text()) as unknown;
      if (!isFrameSimulation(raw)) {
        setLoadError('Niepoprawny format pliku symulacji.');
        return;
      }

      setSimulation(fromFrameSimulation(raw));
      setFileName(file.name);
      setTrafficLightStates([]);
      setLoadError('');
    } catch {
      setLoadError('Nie udało się odczytać pliku JSON.');
    }
  };

  const activeCars = useMemo(
    () => cars.map(car => ({ car, pos: getCarPosition(car, playback.currentTick, playback.tickProgress) })),
    [cars, playback.currentTick, playback.tickProgress],
  );

  const visibleCars = useMemo(
    () => activeCars.filter((item): item is VisibleCar => item.pos !== null),
    [activeCars],
  );

  const activeCount = visibleCars.length;
  const currentAverageSpeed = getAverage(visibleCars.flatMap(({ pos }) => (pos.speed !== undefined ? [pos.speed] : [])));
  const runAverageSpeed = useMemo(
    () => getAverage(cars.flatMap(car => car.positions.flatMap(snapshot => (snapshot[3] !== undefined ? [snapshot[3]] : [])))),
    [cars],
  );
  const inactiveCount = activeCars.length - activeCount;
  const selectedVisibleCarId = selectedCarId && visibleCars.some(({ car }) => car.id === selectedCarId)
    ? selectedCarId
    : null;

  const lightDirections = useMemo(() => computeLightDirections(roads, trafficLights), [roads, trafficLights]);

  const currentLightStates = useMemo(() => {
    const byId = new Map<string, TrafficLightStateSnapshot>();
    const statesPerTick = trafficLights.length;
    const startIndex = playback.currentTick * statesPerTick;
    const remaining = trafficLightStates.slice(startIndex, startIndex + statesPerTick);

    trafficLights.forEach(light => {
      let bestIndex = -1;
      let bestDistance = Infinity;
      remaining.forEach((state, index) => {
        const distance = (state.x - light.position[1]) ** 2 + (state.y - light.position[0]) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
      if (bestIndex >= 0) byId.set(light.id, remaining.splice(bestIndex, 1)[0]);
    });

    return byId;
  }, [playback.currentTick, trafficLightStates, trafficLights]);

  const closedRoadIds = useMemo(
    () => new Set(roadClosures.filter(closure => closure.startTick <= playback.currentTick).map(closure => closure.roadId)),
    [playback.currentTick, roadClosures],
  );

  const scrollToCar = useCallback((id: string) => {
    const el = document.getElementById(`car-row-${id}`);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const selectCar = useCallback((id: string, shouldScroll: boolean) => {
    setSelectedCarId(id);
    if (shouldScroll) requestAnimationFrame(() => scrollToCar(id));
  }, [scrollToCar]);

  const clearSelection = useCallback(() => setSelectedCarId(null), []);

  return (
    <div className="page">
      <header className="header">
        <button className="ghost" onClick={() => navigate('/setup')}>← Setup</button>
        <div className="brand">
          <h1>Drogówka</h1>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <section className="panel">
            <h2>Plik symulacji</h2>
            <div className="field">
              <label>Wybierz simulation-*.json</label>
              <input type="file" accept="application/json" onChange={onFileChange} />
            </div>
            <div className="text-sm gray-light">{fileName || 'Brak wczytanego pliku'}</div>
            {loadError ? <div className="text-sm" style={{ color: '#b91c1c' }}>{loadError}</div> : null}
          </section>

          <section className="panel">
            <h2>Ogólne</h2>
            <div className="row"><span>Aktywne pojazdy</span><span className="text-mono">{activeCount}</span></div>
            <div className="row"><span>Pojazdów łącznie</span><span className="text-mono">{cars.length}</span></div>
            <div className="row"><span>Średnia prędkość teraz</span><span className="text-mono">{formatSpeed(currentAverageSpeed)}</span></div>
            <div className="row"><span>Średnia prędkość w symulacji</span><span className="text-mono">{formatSpeed(runAverageSpeed)}</span></div>
            <div className="row"><span>Odcinków dróg</span><span className="text-mono">{roads.length}</span></div>
            <div className="row"><span>Świateł</span><span className="text-mono">{trafficLights.length}</span></div>
            {roadClosures.length > 0 ? (
              <div className="row"><span>Zamknięte ulice</span><span className="text-mono">{closedRoadIds.size} / {roadClosures.length}</span></div>
            ) : null}
          </section>

          <section className="panel">
            <h2>Mapa</h2>
            <div className="btn-group">
              <button className={showRoads ? 'active' : ''} onClick={() => setShowRoads(s => !s)}>Drogi</button>
              <button className={showTrafficLights ? 'active' : ''} onClick={() => setShowTrafficLights(s => !s)}>Światła</button>
            </div>
          </section>

          <section className="panel">
            <h2>Światła teraz</h2>
            <div className="car-list" style={{ height: 190 }}>
              {currentLightStates.size > 0 ? trafficLights.map(light => {
                const state = currentLightStates.get(light.id);
                if (!state) return null;
                const greenIds = getGreenDirectionIds(state, lightDirections.get(light.id)?.directions ?? []);
                const stateLabel = greenIds.length > 0 ? `zielone kierunki: ${greenIds.join(', ')}` : 'brak zielonych kierunków';
                return (
                  <div key={light.id} className="row" style={{ borderBottom: '1px dashed var(--border)' }}>
                    <span>{light.id}</span>
                    <span className="text-mono">{stateLabel}</span>
                  </div>
                );
              }) : <div className="text-sm gray-light">Brak danych o aktualnych stanach świateł.</div>}
            </div>
          </section>

          <section className="panel">
            <h2>Pojazdy</h2>
            <div className="car-list">
              {visibleCars.map(({ car, pos }) => (
                <button
                  key={car.id}
                  id={`car-row-${car.id}`}
                  type="button"
                  className={`car-row ${selectedVisibleCarId === car.id ? 'selected' : ''}`}
                  onClick={() => selectCar(car.id, false)}
                >
                  <span className="dot" style={{ background: car.color }} />
                  <div className="flex flex-col gap-s">
                    <span style={{ fontSize: 12, fontWeight: 'bold' }}>{car.label ?? car.id}</span>
                    <span className="text-sm gray-light">
                      {pos.speed !== undefined ? `${Math.round(pos.speed * 3.6)} km/h` : 'brak danych prędkości'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
            {inactiveCount > 0 ? (
              <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                <span>Poza mapą</span>
                <span className="text-mono">{inactiveCount}</span>
              </div>
            ) : null}
          </section>

          <section className="panel border-dashed">
            <h2>Legenda</h2>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="legend-car" style={{ background: '#2563eb' }}></span>
              <span>Pojazd</span>
            </div>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="dot" style={{ background: '#111827' }}></span>
              <span>Droga</span>
            </div>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="dot" style={{ background: '#22c55e' }}></span>
              <span>Zielone światło</span>
            </div>
          </section>
        </aside>

        <main className="main" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="map" style={{ flex: 1 }}>
            <MapView
              simulation={simulation}
              currentTick={playback.currentTick}
              tickProgress={playback.tickProgress}
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              selectedCarId={selectedVisibleCarId}
              onCarSelect={id => selectCar(id, true)}
              onMapClick={() => clearSelection()}
              closedRoadIds={closedRoadIds}
              lightStates={currentLightStates}
            />
          </div>
          <PlaybackControls
            {...playback}
            totalTicks={metadata.totalTicks}
            tickDurationMs={metadata.tickDurationMs}
            startTime={metadata.startTime}
            simSecondsPerTick={metadata.simSecondsPerTick ?? 1}
          />
        </main>
      </div>
    </div>
  );
}