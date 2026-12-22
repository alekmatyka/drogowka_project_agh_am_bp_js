import PhaseDirections from './PhaseDirections';
import { getLightLabel, MAX_LIGHT_CYCLE, type LightDirections, type LightPhaseDraft } from '../utils/trafficLights';

interface Props {
  lightId: string;
  light: LightDirections;
  phases: LightPhaseDraft[];
  onAddPhase: () => void;
  onRemovePhase: (phaseId: string) => void;
  onDurationChange: (phaseId: string, input: HTMLInputElement) => void;
  onDurationMaxChange: (phaseId: string, input: HTMLInputElement) => void;
  onToggleDirection: (phaseId: string, field: 'pass' | 'to', directionId: number) => void;
  notes: string[];
  onClose: () => void;
}

export default function LightPhasesCard({
  lightId,
  light,
  phases,
  onAddPhase,
  onRemovePhase,
  onDurationChange,
  onDurationMaxChange,
  onToggleDirection,
  notes,
  onClose,
}: Props) {
  const cycle = phases.reduce((sum, phase) => sum + (Number(phase.duration) || 0), 0);

  return (
    <div className="entry-node-card">
      <div className="entry-node-head">
        <div>
          <div className="entry-node-title">Światła {getLightLabel(lightId)}</div>
          <div className="entry-node-meta">
            {light.kind === 'multiple' ? 'na skrzyżowaniu' : 'na ulicy'}, cykl {cycle} / {MAX_LIGHT_CYCLE} s{notes.length > 0 ? `, ${notes[0]}` : ''}
          </div>
          {notes.slice(1).map(line => <div key={line} className="entry-node-meta">{line}</div>)}
        </div>
        <button type="button" className="small" onClick={onClose}>Zamknij</button>
      </div>

      {phases.length === 0 ? <div className="text-sm gray">Bez własnych faz światła mają domyślny cykl.</div> : null}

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
            <span className="text-sm gray">do</span>
            <input
              type="number"
              min="1"
              max={MAX_LIGHT_CYCLE}
              step="1"
              value={phase.durationMax ?? ''}
              onChange={e => onDurationMaxChange(phase.id, e.target)}
            />
            <span className="text-sm gray">s</span>
            <button type="button" className="small" onClick={() => onRemovePhase(phase.id)}>Usuń</button>
          </div>
          <PhaseDirections
            light={light}
            pass={phase.pass}
            to={phase.to}
            onToggle={(field, directionId) => onToggleDirection(phase.id, field, directionId)}
          />
        </div>
      ))}

      <button type="button" className="small" style={{ alignSelf: 'flex-start' }} onClick={onAddPhase}>Dodaj fazę</button>
    </div>
  );
}
