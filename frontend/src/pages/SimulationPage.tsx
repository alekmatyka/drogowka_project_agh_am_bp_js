import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import PlaybackControls from '../components/PlaybackControls';
import { usePlayback } from '../hooks/usePlayback';
import mockSimulation from '../data/mockSimulation.json';
import type { Simulation } from '../types/simulation';
import { getCarPosition, getLightState } from '../utils/simulation';

const simulation = mockSimulation as Simulation;

export default function SimulationPage() {
  const navigate = useNavigate();
  const { metadata, cars, trafficLights } = simulation;

  const playback = usePlayback({
    totalTicks: metadata.totalTicks,
    tickDurationMs: metadata.tickDurationMs,
  });

  const activeCars = useMemo(
    () => cars.map(car => ({ car, pos: getCarPosition(car, playback.currentTick) })),
    [cars, playback.currentTick],
  );

  const activeCount = activeCars.filter(c => c.pos !== null).length;

  const lightSummary = useMemo(() => {
    const summary = { red: 0, yellow: 0, green: 0 };
    for (const light of trafficLights) {
      const s = getLightState(light, playback.currentTick);
      summary[s]++;
    }
    return summary;
  }, [trafficLights, playback.currentTick]);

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
            <h2>Ogólne</h2>
            <div className="row"><span>Aktywne pojazdy</span><span className="text-mono">{activeCount}</span></div>
            <div className="row"><span>Pojazdów łącznie</span><span className="text-mono">{cars.length}</span></div>
            <div className="row"><span>Świateł</span><span className="text-mono">{trafficLights.length}</span></div>
          </section>

          <section className="panel">
            <h2>Światła</h2>
            <div className="flex flex-col gap-s">
              <div className="chip"><span className="dot col-green"></span><strong>{lightSummary.green}</strong> zielone</div>
              <div className="chip"><span className="dot col-yellow"></span><strong>{lightSummary.yellow}</strong> żółte</div>
              <div className="chip"><span className="dot col-red"></span><strong>{lightSummary.red}</strong> czerwone</div>
            </div>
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
              <span className="dot" style={{ background: '#0891b2', opacity: 0.5, width: 20, height: 4, borderRadius: 999 }}></span>
              <span>Ulica</span>
            </div>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="dot col-green"></span>
              <span>Sygnalizacja</span>
            </div>
            <div className="row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <span className="dot" style={{ background: '#2563eb' }}></span>
              <span>Pojazd</span>
            </div>
          </section>
        </aside>

        <main className="main" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="map" style={{ flex: 1 }}>
            <MapView simulation={simulation} currentTick={playback.currentTick} />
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
