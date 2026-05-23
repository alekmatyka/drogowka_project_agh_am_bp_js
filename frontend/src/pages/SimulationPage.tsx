import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import PlaybackControls from '../components/PlaybackControls';
import { usePlayback } from '../hooks/usePlayback';
import type { Car, Simulation } from '../types/simulation';
import { EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import { getCarPosition, type InterpolatedPosition } from '../utils/simulation';

type VisibleCar = { car: Car; pos: InterpolatedPosition };

const INTERACTIVE_ROLES = new Set(['button', 'textbox', 'slider', 'combobox', 'listbox', 'option']);

const isInteractiveElement = (el: HTMLElement | null) => {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return true;
  const role = el.getAttribute('role');
  return role ? INTERACTIVE_ROLES.has(role) : false;
};

export default function SimulationPage() {
  const navigate = useNavigate();
  const [simulation, setSimulation] = useState<Simulation>(EMPTY_SIMULATION);
  const [fileName, setFileName] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const [showRoads, setShowRoads] = useState(true);
  const [showTrafficLights, setShowTrafficLights] = useState(true);
  const [selectedCarId, setSelectedCarId] = useState<string | null>(null);
  const { metadata, cars, roads, trafficLights } = simulation;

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
  const inactiveCount = activeCars.length - activeCount;
  const selectedVisibleCarId = selectedCarId && visibleCars.some(({ car }) => car.id === selectedCarId)
    ? selectedCarId
    : null;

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
            <div className="row"><span>Dróg</span><span className="text-mono">{roads.length}</span></div>
            <div className="row"><span>Świateł</span><span className="text-mono">{trafficLights.length}</span></div>
          </section>

          <section className="panel">
            <h2>Mapa</h2>
            <div className="btn-group">
              <button className={showRoads ? 'active' : ''} onClick={() => setShowRoads(s => !s)}>Drogi</button>
              <button className={showTrafficLights ? 'active' : ''} onClick={() => setShowTrafficLights(s => !s)}>Światła</button>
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
                    <span className="text-sm gray-light">{pos.stopped ? 'stoi' : 'jedzie'}</span>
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
              <span className="dot" style={{ background: '#f59e0b' }}></span>
              <span>Światło</span>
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
              onMapClick={clearSelection}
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
