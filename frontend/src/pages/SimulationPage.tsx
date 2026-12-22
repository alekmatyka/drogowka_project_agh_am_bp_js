import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import MapLayerToggles from '../components/MapLayerToggles';
import MapView from '../components/MapView';
import PlaybackControls from '../components/PlaybackControls';
import { usePlayback } from '../hooks/usePlayback';
import type { Car, Simulation, TrafficLightStateSnapshot } from '../types/simulation';
import { EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import { getCarPosition, type InterpolatedPosition } from '../utils/simulation';
import PanelHead from '../components/PanelHead';
import { computeLightDirections, getLightLabel, type LightDirection } from '../utils/trafficLights';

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const initialSimulation = (location.state as { simulation?: Simulation })?.simulation ?? EMPTY_SIMULATION;

  const [simulation, setSimulation] = useState<Simulation>(initialSimulation);
  const [fileName, setFileName] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [selectedCarId, setSelectedCarId] = useState<string | null>(null);
  const [highlightedLightId, setHighlightedLightId] = useState<string | null>(null);
  const [trafficLightStates, setTrafficLightStates] = useState<TrafficLightStateSnapshot[]>([]);
  const { metadata, cars, roads, trafficLights, roadClosures = [] } = simulation;

  const playback = usePlayback({
    totalTicks: metadata.totalTicks,
    tickDurationMs: metadata.tickDurationMs,
  });

  const { isPlaying, play, pause, seek, currentTick } = playback;

  useEffect(() => {
    playback.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadata.totalTicks, metadata.tickDurationMs]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isInteractiveElement(event.target as HTMLElement | null)) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowLeft' ? -1 : 1);
        seek(Math.max(0, Math.min(metadata.totalTicks, currentTick + step)));
        return;
      }
      if (event.repeat || (event.key !== ' ' && event.key !== 'Spacebar')) return;
      event.preventDefault();
      if (isPlaying) {
        pause();
      } else {
        play();
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [currentTick, isPlaying, metadata.totalTicks, pause, play, seek]);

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

  const closedPaths = useMemo(
    () => roadClosures.filter(closure => closure.startTick <= playback.currentTick).map(closure => ({ id: closure.segmentId, path: closure.path })),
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
        <button className="ghost" onClick={() => { pause(); navigate('/setup'); }}>← Setup</button>
        <div className="brand">
          <h1>Drogówka</h1>
        </div>
        <div className="header-actions">
          <span className={`header-meta${loadError ? ' error' : ''}`}>
            {loadError || `Symulacja: ${fileName || (metadata.name === 'empty' ? 'brak' : 'wynik z serwera')}`}
          </span>
          <button type="button" title="Zapisany plik simulation-*.json" onClick={() => fileInputRef.current?.click()}>Wczytaj z pliku</button>
          <input ref={fileInputRef} type="file" accept="application/json" onChange={onFileChange} hidden />
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <div className="sidebar-body">
            <section className="panel">
              <PanelHead title="Ogólne" info="Średnia prędkość teraz liczy pojazdy widoczne na mapie, a ogólnie wszystkie pojazdy we wszystkich klatkach. Spacja uruchamia i zatrzymuje odtwarzanie, strzałki przesuwają o sekundę, a z Shift o 10 s." />
              <div className="row"><span>Aktywne pojazdy</span><span className="text-mono">{activeCount}</span></div>
              <div className="row"><span>Pojazdów łącznie</span><span className="text-mono">{cars.length}</span></div>
              <div className="row"><span>Średnia prędkość teraz</span><span className="text-mono">{formatSpeed(currentAverageSpeed)}</span></div>
              <div className="row"><span>Średnia prędkość ogólnie</span><span className="text-mono">{formatSpeed(runAverageSpeed)}</span></div>
              <div className="row"><span>Odcinków dróg</span><span className="text-mono">{roads.length}</span></div>
              <div className="row"><span>Świateł</span><span className="text-mono">{trafficLights.length}</span></div>
              {roadClosures.length > 0 ? (
                <div className="row"><span>Zamknięte odcinki</span><span className="text-mono">{closedPaths.length} / {roadClosures.length}</span></div>
              ) : null}
            </section>

            <section className="panel">
              <PanelHead title="Światła teraz" info="Numery to kierunki świateł z zielonym, tak jak w ustawieniach faz." />
              <div className="car-list" style={{ height: 'auto', maxHeight: 190 }}>
                {currentLightStates.size > 0 ? trafficLights.map(light => {
                  const state = currentLightStates.get(light.id);
                  if (!state) return null;
                  const greenIds = getGreenDirectionIds(state, lightDirections.get(light.id)?.directions ?? []);
                  return (
                    <div
                      key={light.id}
                      className={`row${highlightedLightId === light.id ? ' highlighted' : ''}`}
                      onMouseEnter={() => setHighlightedLightId(light.id)}
                      onMouseLeave={() => setHighlightedLightId(null)}
                    >
                      <span className="row-label text-mono" title={light.id}>{getLightLabel(light.id)}</span>
                      <span className="text-mono" style={{ flexShrink: 0, color: greenIds.length > 0 ? '#15803d' : 'var(--muted)' }}>
                        {greenIds.length > 0 ? `zielone: ${greenIds.join(', ')}` : 'czerwone'}
                      </span>
                    </div>
                  );
                }) : <div className="text-sm gray">Brak danych o stanach świateł.</div>}
              </div>
            </section>

            <section className="panel" style={{ flex: '1 0 240px', display: 'flex', flexDirection: 'column' }}>
              <PanelHead title="Pojazdy" meta={inactiveCount > 0 ? `poza mapą: ${inactiveCount}` : null} />
              <div className="car-list" style={{ flex: '1 1 0', height: 'auto' }}>
                {visibleCars.map(({ car, pos }) => (
                  <button
                    key={car.id}
                    id={`car-row-${car.id}`}
                    type="button"
                    className={`car-row ${selectedVisibleCarId === car.id ? 'selected' : ''}`}
                    onClick={() => selectCar(car.id, false)}
                  >
                    <span className="dot" style={{ background: car.color }} />
                    <div className="flex flex-col">
                      <span>{car.label ?? car.id}</span>
                      <span className="text-sm gray">
                        {pos.speed !== undefined ? `${Math.round(pos.speed * 3.6)} km/h` : 'brak danych prędkości'}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="panel">
              <PanelHead title="Legenda" />
              <div className="flex gap-s" style={{ alignItems: 'center', gap: 16 }}>
                <span className="flex gap-s" style={{ alignItems: 'center' }}><span className="legend-car" style={{ background: '#2563eb' }}></span>Pojazd</span>
                <span className="flex gap-s" style={{ alignItems: 'center' }}><span className="dot" style={{ background: '#3711d1', opacity: 0.5 }}></span>Droga</span>
                <span className="flex gap-s" style={{ alignItems: 'center' }}><span className="dot" style={{ background: '#22c55e' }}></span>Zielone światło</span>
              </div>
            </section>
          </div>
        </aside>

        <main className="main" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="map" style={{ flex: 1 }}>
            <MapLayerToggles
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              onToggleRoads={() => setShowRoads(value => !value)}
              onToggleTrafficLights={() => setShowTrafficLights(value => !value)}
            />
            <MapView
              simulation={simulation}
              currentTick={playback.currentTick}
              tickProgress={playback.tickProgress}
              showRoads={showRoads}
              showTrafficLights={showTrafficLights}
              selectedCarId={selectedVisibleCarId}
              onCarSelect={id => selectCar(id, true)}
              onMapClick={() => clearSelection()}
              closedPaths={closedPaths}
              lightStates={currentLightStates}
              highlightedId={highlightedLightId}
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