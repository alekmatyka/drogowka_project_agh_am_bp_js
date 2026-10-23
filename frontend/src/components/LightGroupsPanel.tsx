import type { LightGroupDraft } from '../utils/lightGroups';
import { formatCount } from '../utils/simulation';

export interface EditedPhase {
  groupId: string;
  phaseId: string;
}

interface Props {
  groups: LightGroupDraft[];
  editedPhase: EditedPhase | null;
  edited: boolean;
  disabled: boolean;
  onAddGroup: () => void;
  onRemoveGroup: (groupId: string) => void;
  onAddPhase: (groupId: string) => void;
  onRemovePhase: (groupId: string, phaseId: string) => void;
  onPhaseDurationChange: (groupId: string, phaseId: string, input: HTMLInputElement) => void;
  onEditPhase: (groupId: string, phaseId: string) => void;
  onReset: () => void;
}

export default function LightGroupsPanel({
  groups,
  editedPhase,
  edited,
  disabled,
  onAddGroup,
  onRemoveGroup,
  onAddPhase,
  onRemovePhase,
  onPhaseDurationChange,
  onEditPhase,
  onReset,
}: Props) {
  return (
    <section className="panel">
      <h2>Grupy świateł</h2>
      <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
        {groups.length > 0 ? `${formatCount(groups.length, 'grupa', 'grupy', 'grup')}${edited ? ', zmienione' : ''}` : 'Brak grup świateł.'}
      </div>
      <div className="btn-group" style={{ marginBottom: 10 }}>
        <button type="button" onClick={onAddGroup} disabled={disabled}>Dodaj grupę</button>
        <button type="button" onClick={onReset} disabled={!edited}>Cofnij zmiany</button>
      </div>
      {editedPhase ? (
        <div className="text-sm gray-light" style={{ marginBottom: 10 }}>
          Kliknij numer kierunku, aby dać mu zielone w tej fazie. Kliknij światła, aby dodać je do grupy albo usunąć. Szare są w innej grupie.
        </div>
      ) : null}
      <div className="entry-node-list">
        {groups.map((group, groupIndex) => {
          const cycle = group.phases.reduce((sum, phase) => sum + (Number(phase.duration) || 0), 0);
          return (
            <div key={group.id} className="entry-node-card">
              <div className="entry-node-head">
                <div>
                  <div className="entry-node-title">Grupa {groupIndex + 1}</div>
                  <div className="entry-node-meta">{formatCount(group.lightIds.length, 'światło', 'światła', 'świateł')}, cykl {cycle} s</div>
                </div>
                <div className="flex gap-s">
                  <button type="button" className="small" onClick={() => onAddPhase(group.id)}>Dodaj fazę</button>
                  <button type="button" className="small" onClick={() => onRemoveGroup(group.id)}>Usuń</button>
                </div>
              </div>

              {group.phases.map((phase, phaseIndex) => {
                const isEdited = editedPhase?.groupId === group.id && editedPhase.phaseId === phase.id;
                return (
                  <div key={phase.id} className="inline-row">
                    <div className="inline-row-title">
                      <div className="entry-node-title">Faza {phaseIndex + 1}</div>
                      <div className="entry-node-meta">zielone: {phase.approachIds.length}</div>
                    </div>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={phase.duration}
                      onChange={e => onPhaseDurationChange(group.id, phase.id, e.target)}
                    />
                    <span className="text-sm gray">s</span>
                    <button
                      type="button"
                      className={`small${isEdited ? ' active' : ''}`}
                      onClick={() => onEditPhase(group.id, phase.id)}
                    >
                      Edytuj
                    </button>
                    <button type="button" className="small" onClick={() => onRemovePhase(group.id, phase.id)}>Usuń</button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
