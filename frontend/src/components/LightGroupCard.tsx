import PhaseDirections from './PhaseDirections';
import { MAX_LIGHT_CYCLE, type LightDirections, type LightGroupDraft } from '../utils/trafficLights';
import { formatCount } from '../utils/simulation';

interface Props {
  title: string;
  group: LightGroupDraft;
  lightDirections: Map<string, LightDirections>;
  isPicking: boolean;
  onTogglePicking: () => void;
  onRemoveLight: (lightId: string) => void;
  onAddPhase: () => void;
  onRemovePhase: (phaseId: string) => void;
  onDurationChange: (phaseId: string, input: HTMLInputElement) => void;
  onToggleDirection: (phaseId: string, lightId: string, field: 'pass' | 'to', directionId: number) => void;
  onClose: () => void;
}

export default function LightGroupCard({
  title,
  group,
  lightDirections,
  isPicking,
  onTogglePicking,
  onRemoveLight,
  onAddPhase,
  onRemovePhase,
  onDurationChange,
  onToggleDirection,
  onClose,
}: Props) {
  const cycle = group.phases.reduce((sum, phase) => sum + (Number(phase.duration) || 0), 0);

  return (
    <div className="entry-node-card">
      <div className="entry-node-head">
        <div>
          <div className="entry-node-title">{title}</div>
          <div className="entry-node-meta">
            {formatCount(group.lightIds.length, 'światło', 'światła', 'świateł')}, cykl {cycle} / {MAX_LIGHT_CYCLE} s
          </div>
        </div>
        <div className="flex gap-s">
          <button type="button" className={`small${isPicking ? ' active' : ''}`} onClick={onTogglePicking}>Wybierz na mapie</button>
          <button type="button" className="small" onClick={onClose}>Zamknij</button>
        </div>
      </div>

      {group.lightIds.length === 0 ? <div className="text-sm gray-light">Brak świateł w grupie.</div> : null}
      {group.lightIds.map(lightId => (
        <div key={lightId} className="inline-row">
          <div className="inline-row-title">
            <div className="entry-node-meta text-mono">{lightId}</div>
          </div>
          <button type="button" className="small" onClick={() => onRemoveLight(lightId)}>Usuń</button>
        </div>
      ))}

      {group.phases.map((phase, index) => (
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
          {group.lightIds.map(lightId => (
            <div key={lightId} style={{ marginTop: 8 }}>
              <div className="entry-node-meta text-mono">{lightId}</div>
              <PhaseDirections
                light={lightDirections.get(lightId)!}
                pass={phase.lights[lightId]?.pass ?? []}
                to={phase.lights[lightId]?.to ?? []}
                onToggle={(field, directionId) => onToggleDirection(phase.id, lightId, field, directionId)}
              />
            </div>
          ))}
        </div>
      ))}

      <button type="button" className="small" style={{ alignSelf: 'flex-start' }} onClick={onAddPhase}>Dodaj fazę</button>
    </div>
  );
}
