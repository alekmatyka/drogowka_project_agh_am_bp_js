import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import PlaybackControls from '../components/PlaybackControls';
import { usePlayback } from '../hooks/usePlayback';
import type { Simulation } from '../types/simulation';
import { EMPTY_SIMULATION, fromFrameSimulation, isFrameSimulation } from '../utils/frameSimulation';
import { getCarPosition } from '../utils/simulation';

export default function SimulationPage() {
  const navigate = useNavigate();
  const [simulation, setSimulation] = useState<Simulation>(EMPTY_SIMULATION);
  const [fileName, setFileName] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');
  const { metadata, cars } = simulation;

  const playback = usePlayback({
    totalTicks: metadata.totalTicks,
    tickDurationMs: metadata.tickDurationMs,
  });

  useEffect(() => {
    playback.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadata.totalTicks, metadata.tickDurationMs]);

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

  const activeCount = activeCars.filter(c => c.pos !== null).length;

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
          </section>

          <section className="panel">
            <h2>Pojazdy</h2>
            {activeCars.map(({ car, pos }) => (
              <div key={car.id} className="grid grid-2col" style={{ alignItems: 'center', marginBottom: 6 }}>
                <span className="dot" style={{ background: car.color }} />
                <div className="flex flex-col gap-s">
                  <span style={{ fontSize: 12, fontWeight: 'bold' }}>{car.label ?? car.id}</span>
                  <span className="text-sm gray-light">{pos === null ? 'poza mapą' : pos.stopped ? 'stoi' : 'jedzie'}</span>
                </div>
              </div>
            ))}
          </section>

          <section className="panel border-dashed">
            <h2>Legenda</h2>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="dot" style={{ background: '#2563eb' }}></span>
              <span>Pojazd</span>
            </div>
          </section>
        </aside>

        <main className="main" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="map" style={{ flex: 1 }}>
            <MapView simulation={simulation} currentTick={playback.currentTick} tickProgress={playback.tickProgress} />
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
