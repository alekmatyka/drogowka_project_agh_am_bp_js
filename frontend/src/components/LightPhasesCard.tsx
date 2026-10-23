import { MAX_LIGHT_CYCLE, type LightDirections, type LightPhaseDraft } from '../utils/trafficLights';

interface Props {
  lightId: string;
  light: LightDirections;
  phases: LightPhaseDraft[];
  onAddPhase: () => void;
  onRemovePhase: (phaseId: string) => void;
  onDurationChange: (phaseId: string, input: HTMLInputElement) => void;
  onToggleDirection: (phaseId: string, field: 'pass' | 'to', directionId: number) => void;
  onClose: () => void;
}

export default function LightPhasesCard({
  lightId,
  light,
  phases,
  onAddPhase,
  onRemovePhase,
  onDurationChange,
  onToggleDirection,
  onClose,
}: Props) {
  const cycle = phases.reduce((sum, phase) => sum + (Number(phase.duration) || 0), 0);
  const incoming = light.directions.filter(direction => direction.incoming);
  const outgoing = light.directions.filter(direction => direction.outgoing);

  return (
    <div className="entry-node-card">
      <div className="entry-node-head">
        <div>
          <div className="entry-node-title">Światła {lightId}</div>
          <div className="entry-node-meta">
            {light.kind === 'multiple' ? 'na skrzyżowaniu' : 'na ulicy'}, cykl {cycle} / {MAX_LIGHT_CYCLE} s
          </div>
        </div>
        <button type="button" className="small" onClick={onClose}>Zamknij</button>
      </div>

      {phases.length === 0 ? <div className="text-sm gray-light">Bez własnych faz światła mają domyślny cykl.</div> : null}

      {phases.map((phase, index) => (
        <div key={phase.id}>
          <div className="inline-row">
            <div className="inline-row-title">
              <div className="entry-node-title">Faza {index + 1}</div>
            </div>
            <input
              type="number"
              min="1"
              max={MAX_LIGHT_CYCLE}
              step="1"
              value={phase.duration}
              onChange={e => onDurationChange(phase.id, e.target)}
            />
            <span className="text-sm gray">s</span>
            <button type="button" className="small" onClick={() => onRemovePhase(phase.id)}>Usuń</button>
          </div>
          {([['pass', 'wjazd', incoming], ['to', 'wyjazd', outgoing]] as const).map(([field, label, directions]) => (
            <div key={field} className="flex gap-s" style={{ alignItems: 'center', marginTop: 6 }}>
              <span className="text-sm gray" style={{ width: 50 }}>{label}</span>
              {directions.map(direction => (
                <button
                  key={direction.id}
                  type="button"
                  className={`small${phase[field].includes(direction.id) ? ' active' : ''}`}
                  onClick={() => onToggleDirection(phase.id, field, direction.id)}
                >
                  {direction.id}
                </button>
              ))}
              {field === 'to' && !phase.to.some(id => outgoing.some(direction => direction.id === id)) ? (
                <span className="text-sm gray-light">wszystkie</span>
              ) : null}
            </div>
          ))}
        </div>
      ))}

      <button type="button" className="small" style={{ alignSelf: 'flex-start' }} onClick={onAddPhase}>Dodaj fazę</button>
    </div>
  );
}
