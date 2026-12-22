interface Props {
  showRoads: boolean;
  showTrafficLights: boolean;
  onToggleRoads: () => void;
  onToggleTrafficLights: () => void;
}

export default function MapLayerToggles({ showRoads, showTrafficLights, onToggleRoads, onToggleTrafficLights }: Props) {
  return (
    <div className="map-overlay btn-group">
      <button type="button" className={`small${showRoads ? ' active' : ''}`} title="Pokaż drogi na mapie" onClick={onToggleRoads}>Drogi</button>
      <button type="button" className={`small${showTrafficLights ? ' active' : ''}`} title="Pokaż światła na mapie" onClick={onToggleTrafficLights}>Światła</button>
    </div>
  );
}
