import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import type { Simulation } from '../types/simulation';
import { getCarPosition, getLightState } from '../utils/simulation';

interface Props {
  simulation: Simulation;
  currentTick: number;
  interactive?: boolean;
}

const LIGHT_COLOR: Record<string, string> = {
  red: '#ef4444',
  yellow: '#f59e0b',
  green: '#22c55e',
};

export default function MapView({ simulation, currentTick, interactive = true }: Props) {
  const { metadata, roads, intersections, trafficLights, cars } = simulation;

  return (
    <MapContainer
      center={metadata.mapCenter}
      zoom={metadata.mapZoom}
      style={{ height: '100%', width: '100%' }}
      zoomControl={interactive}
      dragging={interactive}
      scrollWheelZoom={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      attributionControl
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {roads.map(road => (
        <Polyline
          key={road.id}
          positions={road.path}
          pathOptions={{
            color: '#0891b2',
            weight: 5,
            opacity: 0.45,
            lineCap: 'round',
          }}
        />
      ))}

      {intersections.map(inter => (
        <CircleMarker
          key={inter.id}
          center={inter.position}
          radius={3}
          pathOptions={{
            color: '#0f172a',
            weight: 1,
            fillColor: '#0f172a',
            fillOpacity: 0.35,
          }}
        />
      ))}

      {trafficLights.map(light => {
        const state = getLightState(light, currentTick);
        return (
          <CircleMarker
            key={light.id}
            center={light.position}
            radius={6}
            pathOptions={{
              color: '#0f172a',
              weight: 2,
              fillColor: LIGHT_COLOR[state],
              fillOpacity: 1,
            }}
          >
            <Tooltip direction="top" offset={[0, -4]}>
              {light.axis} · {state}
            </Tooltip>
          </CircleMarker>
        );
      })}

      {cars.map(car => {
        const pos = getCarPosition(car, currentTick);
        if (!pos) return null;
        const color = car.color ?? '#3b82f6';
        return (
          <CircleMarker
            key={car.id}
            center={[pos.lat, pos.lng]}
            radius={8}
            pathOptions={{
              color: '#0f172a',
              weight: 2,
              fillColor: pos.stopped ? shade(color, -10) : color,
              fillOpacity: 1,
            }}
          >
            <Tooltip direction="top" offset={[0, -6]} permanent={false}>
              {car.label ?? car.id}
            </Tooltip>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}

function shade(hex: string, percent: number): string {
  const m = hex.replace('#', '');
  if (m.length !== 6) return hex;
  const num = parseInt(m, 16);
  let r = (num >> 16) + Math.round(2.55 * percent);
  let g = ((num >> 8) & 0xff) + Math.round(2.55 * percent);
  let b = (num & 0xff) + Math.round(2.55 * percent);
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}