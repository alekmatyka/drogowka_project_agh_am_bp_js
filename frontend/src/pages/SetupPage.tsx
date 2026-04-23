import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MapView from '../components/MapView';
import mockSimulation from '../data/mockSimulation.json';
import type { Simulation } from '../types/simulation';

const simulation = mockSimulation as Simulation;

type LightPhase = { color: 'green' | 'red'; seconds: string };

export default function SetupPage() {
  const navigate = useNavigate();

  const [streetSpeed, setStreetSpeed] = useState('50');
  const [direction, setDirection] = useState<'twoway' | 'oneway'>('twoway');
  const [phases, setPhases] = useState<LightPhase[]>([
    { color: 'green', seconds: '50' },
    { color: 'red', seconds: '30' },
    { color: 'green', seconds: '20' },
    { color: 'red', seconds: '45' },
  ]);
  const [maxVehicles, setMaxVehicles] = useState('700');
  const [simHour, setSimHour] = useState('17:45');
  const [spawnRate, setSpawnRate] = useState('50');

  const addPhase = () => {
    const next: LightPhase = {
      color: phases[phases.length - 1]?.color === 'green' ? 'red' : 'green',
      seconds: '30',
    };
    setPhases([...phases, next]);
  };

  const updatePhase = (i: number, seconds: string) => {
    setPhases(phases.map((p, idx) => (idx === i ? { ...p, seconds } : p)));
  };

  const removePhase = (i: number) => {
    setPhases(phases.filter((_, idx) => idx !== i));
  };

  return (
    <div className="page">
      <header className="header">
        <div className="brand">
          <h1>Drogówka</h1>
        </div>
        <div style={{ flex: 1 }} />
        <button className="ghost" onClick={() => navigate('/simulation')}>Podgląd →</button>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <section className="panel">
            <h2>Ulica</h2>
            <div className="field">
              <label>Prędkość (km/h)</label>
              <input type="number" value={streetSpeed} onChange={e => setStreetSpeed(e.target.value)} />
            </div>
            <div className="field">
              <label>Kierunek</label>
              <div className="btn-group">
                <button className={direction === 'twoway' ? 'active' : ''} onClick={() => setDirection('twoway')}>Dwukierunkowa</button>
                <button className={direction === 'oneway' ? 'active' : ''} onClick={() => setDirection('oneway')}>Jednokierunkowa</button>
              </div>
            </div>
          </section>

          <section className="panel">
            <h2>Fazy świateł</h2>
            <div className="grid grid-3col text-sm" style={{ marginBottom: 6 }}>
              <span>Faza</span>
              <span>Czas (s)</span>
            </div>
            {phases.map((phase, i) => (
              <div key={i} className="grid grid-3col" style={{ alignItems: 'center', marginBottom: 6 }}>
                <div className="flex gap-s">
                  <span className={`dot ${phase.color === 'green' ? 'col-green' : 'col-red'}`} />
                  <span style={{ fontSize: 12 }}>{phase.color === 'green' ? 'Zielony' : 'Czerwony'}</span>
                </div>
                <input type="number" value={phase.seconds} onChange={e => updatePhase(i, e.target.value)} style={{ padding: '4px' }} />
                <button className="small" onClick={() => removePhase(i)}>✕</button>
              </div>
            ))}
            <button className="dashed" onClick={addPhase}>+ Dodaj</button>
          </section>

          <button className="btn-full primary" onClick={() => navigate('/simulation')}>Uruchom →</button>
        </aside>

        <main className="main" style={{ flexDirection: 'row' }}>
          <div className="map">
            <MapView simulation={simulation} currentTick={0} />
          </div>

          <aside className="aside">
            <h2 style={{ fontSize: 12, marginBottom: 10 }}>Opcje</h2>
            <div className="field">
              <label>Max pojazdy</label>
              <input type="number" value={maxVehicles} onChange={e => setMaxVehicles(e.target.value)} />
            </div>
            <div className="field">
              <label>Godzina</label>
              <input type="time" value={simHour} onChange={e => setSimHour(e.target.value)} />
            </div>
            <div className="field">
              <label>Spawn</label>
              <input type="number" value={spawnRate} onChange={e => setSpawnRate(e.target.value)} />
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}
