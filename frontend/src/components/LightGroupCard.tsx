import PhaseDirections from './PhaseDirections';
import { getLightLabel, MAX_LIGHT_CYCLE, type LightDirections, type LightGroupDraft } from '../utils/trafficLights';
import { formatCount } from '../utils/simulation';

interface Props {
  title: string;
  group: LightGroupDraft;
  lightDirections: Map<string, LightDirections>;
  isPicking: boolean;
  highlightedId: string | null;
  onHighlight: (lightId: string | null) => void;
  onTogglePicking: () => void;
  onRemove: () => void;
  onAddPhase: () => void;
  onRemovePhase: (phaseId: string) => void;
  onDurationChange: (phaseId: string, input: HTMLInputElement) => void;
  onDurationMaxChange: (phaseId: string, input: HTMLInputElement) => void;
  onToggleDirection: (phaseId: string, lightId: string, field: 'pass' | 'to', directionId: number) => void;
  notes: string[];
  onClose: () => void;
}

export default function LightGroupCard({
  title,
  group,
  lightDirections,
  isPicking,
  highlightedId,
  onHighlight,
  onTogglePicking,
  onRemove,
  onAddPhase,
  onRemovePhase,
  onDurationChange,
  onDurationMaxChange,
  onToggleDirection,
  notes,
  onClose,
}: Props) {
  const cycle = group.phases.reduce((sum, phase) => sum + (Number(phase.duration) || 0), 0);
  const hoverProps = (lightId: string) => ({
    onMouseEnter: () => onHighlight(lightId),
    onMouseLeave: () => onHighlight(null),
  });

  return (
    <div className="entry-node-card">
      <div className="entry-node-head">
        <div>
          <div className="entry-node-title">{title}</div>
          <div className="entry-node-meta">
            {formatCount(group.lightIds.length, 'światło', 'światła', 'świateł')}, cykl {cycle} / {MAX_LIGHT_CYCLE} s{notes.length > 0 ? `, ${notes[0]}` : ''}
          </div>
          {notes.slice(1).map(line => <div key={line} className="entry-node-meta">{line}</div>)}
        </div>
        <button type="button" className="small" onClick={onClose}>Zamknij</button>
      </div>

      <div className="flex gap-s">
        <button type="button" className={`small${isPicking ? ' active' : ''}`} onClick={onTogglePicking}>Wybierz światła</button>
        <button type="button" className="small" onClick={onAddPhase}>Dodaj fazę</button>
        <button type="button" className="small" style={{ marginLeft: 'auto' }} onClick={onRemove}>Usuń grupę</button>
      </div>

      {group.lightIds.length === 0 ? <div className="text-sm gray">Kliknij światła na mapie, aby dodać je do grupy.</div> : (
        <div className="chip-list">
          {group.lightIds.map(lightId => (
            <span key={lightId} className={`chip text-mono${highlightedId === lightId ? ' highlighted' : ''}`} {...hoverProps(lightId)}>
              {getLightLabel(lightId)}
            </span>
          ))}
        </div>
      )}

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
          {group.lightIds.map(lightId => (
            <div key={lightId} style={{ marginTop: 8 }} {...hoverProps(lightId)}>
              <span className={`entry-node-meta text-mono row-label${highlightedId === lightId ? ' highlighted' : ''}`}>{getLightLabel(lightId)}</span>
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

    </div>
  );
}
