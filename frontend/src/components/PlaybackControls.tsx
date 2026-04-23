import type { CSSProperties } from 'react';
import type { PlaybackApi } from '../hooks/usePlayback';
import { formatSimClock } from '../utils/simulation';

interface Props extends PlaybackApi {
  totalTicks: number;
  tickDurationMs: number;
  startTime: string;
  simSecondsPerTick: number;
}

const SPEED_OPTIONS = [0.5, 1, 2, 4];

export default function PlaybackControls({
  currentTick,
  isPlaying,
  speed,
  play,
  pause,
  reset,
  seek,
  setSpeed,
  totalTicks,
  startTime,
  simSecondsPerTick,
}: Props) {
  const clock = formatSimClock(startTime, currentTick, simSecondsPerTick);
  const progressPct = (currentTick / totalTicks) * 100;

  return (
    <div className="panel flex gap-l p-m" style={{ gap: 12, padding: 10, borderRadius: '3px', borderTop: '1px solid #ddd', alignItems: 'center' }}>
      <div className="flex flex-col gap-s" style={{ minWidth: 120, flexShrink: 0 }}>
        <span className="text-sm gray-light">Zegar</span>
        <span style={{ fontSize: 20, fontWeight: 'bold' }}>{clock}</span>
      </div>

      <div className="flex gap-s" style={{ width: 220, flexShrink: 0 }}>
        <button className="icon" onClick={reset} style={{ whiteSpace: 'nowrap', flex: 1, textAlign: 'center' }}>POCZĄTEK</button>
        {isPlaying ? (
          <button className="icon primary" onClick={pause} style={{ whiteSpace: 'nowrap', flex: 1, textAlign: 'center' }}>STOP</button>
        ) : (
          <button className="icon primary" onClick={play} style={{ whiteSpace: 'nowrap', flex: 1, textAlign: 'center' }}>START</button>
        )}
      </div>

      <div className="flex flex-col gap-s" style={{ flex: 1 }}>
        <input
          type="range"
          min={0}
          max={totalTicks}
          step={0.1}
          value={currentTick}
          onChange={e => seek(Number(e.target.value))}
          className="slider"
          style={{ '--progress': `${progressPct}%` } as CSSProperties}
        />
        <div className="flex" style={{ justifyContent: 'space-between', fontSize: 10, color: '#999' }}>
          <span>tick {currentTick.toFixed(1)} / {totalTicks}</span>
          <span>{progressPct.toFixed(0)}%</span>
        </div>
      </div>

      <div className="flex flex-col gap-s" style={{ alignItems: 'flex-end', minWidth: 100, flexShrink: 0 }}>
        <span className="text-sm gray-light">Prędkość</span>
        <div className="btn-group">
          {SPEED_OPTIONS.map(s => (
            <button
              key={s}
              className={speed === s ? 'active' : ''}
              style={{ padding: '4px 8px', fontSize: 11, whiteSpace: 'nowrap' }}
              onClick={() => setSpeed(s)}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}