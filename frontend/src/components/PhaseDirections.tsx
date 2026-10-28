import type { LightDirections } from '../utils/trafficLights';

interface Props {
  light: LightDirections;
  pass: number[];
  to: number[];
  onToggle: (field: 'pass' | 'to', directionId: number) => void;
}

export default function PhaseDirections({ light, pass, to, onToggle }: Props) {
  const incoming = light.directions.filter(direction => direction.incoming);
  const outgoing = light.directions.filter(direction => direction.outgoing);
  const allExits = !to.some(id => outgoing.some(direction => direction.id === id));

  return (
    <>
      {([['pass', 'wjazd', incoming, pass], ['to', 'wyjazd', outgoing, to]] as const).map(([field, label, directions, selected]) => (
        <div
          key={field}
          className="flex gap-s"
          style={{ alignItems: 'center', marginTop: 6 }}
          title={field === 'to' && allExits ? 'Bez zaznaczenia wszystkie wyjazdy' : undefined}
        >
          <span className="text-sm gray" style={{ width: 50 }}>{label}</span>
          <div className="dir-set">
            {directions.map(direction => (
              <button
                key={direction.id}
                type="button"
                className={`small${selected.includes(direction.id) ? ' active' : field === 'to' && allExits ? ' implied' : ''}`}
                onClick={() => onToggle(field, direction.id)}
              >
                {direction.id}
              </button>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
