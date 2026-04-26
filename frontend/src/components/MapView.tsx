import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMapEvents } from 'react-leaflet';
import type { Road, Simulation, TrafficLight } from '../types/simulation';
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

const MAX_ZOOM = 18;
// Połowa długości czarnej przerywanej kreski wokół światła (~15 m przy 50°N)
const LIGHT_INDICATOR_HALF_LENGTH = 0.00015;

function getLightIndicator(
  light: TrafficLight,
  roads: Road[],
): [[number, number], [number, number]] | null {
  const road = roads.find(r => r.id === light.roadId);
  if (!road || road.path.length < 2) return null;

  // Segment drogi najbliższy pozycji światła
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < road.path.length - 1; i++) {
    const a = road.path[i];
    const b = road.path[i + 1];
    const mLat = (a[0] + b[0]) / 2;
    const mLng = (a[1] + b[1]) / 2;
    const d = (mLat - light.position[0]) ** 2 + (mLng - light.position[1]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  const a = road.path[bestIdx];
  const b = road.path[bestIdx + 1];
  const dLat = b[0] - a[0];
  const dLng = b[1] - a[1];
  const mag = Math.sqrt(dLat * dLat + dLng * dLng);
  if (mag === 0) return null;
  const uLat = dLat / mag;
  const uLng = dLng / mag;

  const [lat, lng] = light.position;
  const h = LIGHT_INDICATOR_HALF_LENGTH;
  return [
    [lat - uLat * h, lng - uLng * h],
    [lat + uLat * h, lng + uLng * h],
  ];
}

function ZoomWatcher({ onZoom }: { onZoom: (z: number) => void }) {
  const map = useMapEvents({
    zoomend: () => onZoom(map.getZoom()),
  });
  useEffect(() => {
    onZoom(map.getZoom());
  }, [map, onZoom]);
  return null;
}

export default function MapView({ simulation, currentTick, interactive = true }: Props) {
  const { metadata, roads, intersections, trafficLights, cars } = simulation;
  const [zoom, setZoom] = useState(metadata.mapZoom);
  const showIndicators = zoom >= MAX_ZOOM;

  return (
    <MapContainer
      center={metadata.mapCenter}
      zoom={metadata.mapZoom}
      minZoom={12}
      maxZoom={MAX_ZOOM}
      style={{ height: '100%', width: '100%' }}
      zoomControl={interactive}
      dragging={interactive}
      scrollWheelZoom={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      attributionControl
    >
      <ZoomWatcher onZoom={setZoom} />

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

      {/* Czarne przerywane kreski — tylko na maksymalnym zoomie */}
      {showIndicators &&
        trafficLights.map(light => {
          const indicator = getLightIndicator(light, roads);
          if (!indicator) return null;
          return (
            <Polyline
              key={`${light.id}-indicator`}
              positions={indicator}
              pathOptions={{
                color: '#000',
                weight: 2,
                opacity: 0.9,
                dashArray: '4 4',
                lineCap: 'butt',
              }}
            />
          );
        })}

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