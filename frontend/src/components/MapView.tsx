import { Fragment, useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import type { Road, Simulation, TrafficLight } from '../types/simulation';
import { getCarPosition, getLightState } from '../utils/simulation';

interface Props {
  simulation: Simulation;
  currentTick: number;
  tickProgress?: number;
  interactive?: boolean;
  showRoads?: boolean;
  showTrafficLights?: boolean;
  selectedCarId?: string | null;
  onCarSelect?: (id: string) => void;
  onMapClick?: () => void;
}

const LIGHT_COLOR: Record<string, string> = {
  red: '#ef4444',
  yellow: '#f59e0b',
  green: '#22c55e',
};

const MAX_ZOOM = 22;
// Połowa długości czarnej przerywanej kreski wokół światła (~15 m przy 50°N)
const LIGHT_INDICATOR_HALF_LENGTH = 0.00015;
// Rozmiar samochodu na mapie (około 17x8 m przy 50°N)
const CAR_SIZE_LAT = 0.00001324;
const CAR_SIZE_LNG = 0.00000993;

function getLightIndicator(
  light: TrafficLight,
  roads: Road[],
): [[number, number], [number, number]] | null {
  const road = roads.find(r => r.id === light.roadId);
  if (!road || road.path.length < 2) return null;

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

function getCarRectangle(lat: number, lng: number, heading: number): Array<[number, number]> {
  const angleRad = ((0 - heading) * Math.PI) / 180;
  const cosH = Math.cos(angleRad);
  const sinH = Math.sin(angleRad);

  // kompensacja zniekształcenia długości geograficznej (cos(lat))
  const latScale = 1;
  const lngScale = Math.cos((lat * Math.PI) / 180);

  const corners = [
    [-CAR_SIZE_LAT / 2, -CAR_SIZE_LNG / 2],
    [CAR_SIZE_LAT / 2, -CAR_SIZE_LNG / 2],
    [CAR_SIZE_LAT / 2, CAR_SIZE_LNG / 2],
    [-CAR_SIZE_LAT / 2, CAR_SIZE_LNG / 2],
  ];

  return corners.map(([dLat, dLng]) => {
    // przejście do „lokalnego układu metrycznego”
    const x = dLng * lngScale;
    const y = dLat * latScale;

    // rotacja
    const rx = x * cosH - y * sinH;
    const ry = x * sinH + y * cosH;

    // powrót do lat/lng
    return [
      lat + ry / latScale,
      lng + rx / lngScale,
    ];
  });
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

function MapClickHandler({ onMapClick }: { onMapClick?: () => void }) {
  useMapEvents({
    click: () => onMapClick?.(),
  });
  return null;
}

function SelectionFollower({
  position,
  minZoom,
}: {
  position: [number, number] | null;
  minZoom: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!position) return;
    const distance = map.distance(map.getCenter(), position);
    const nextZoom = Math.min(MAX_ZOOM, Math.max(map.getZoom(), minZoom));
    if (distance < 2 && map.getZoom() === nextZoom) return;
    map.setView(position, nextZoom, { animate: true, duration: 0.25 });
  }, [map, position, minZoom]);

  return null;
}

export default function MapView({
  simulation,
  currentTick,
  tickProgress = 0,
  interactive = true,
  showRoads = true,
  showTrafficLights = true,
  selectedCarId = null,
  onCarSelect,
  onMapClick,
}: Props) {
  const { metadata, cars, roads, trafficLights } = simulation;
  const [, setZoom] = useState(metadata.mapZoom);

  const selectedPosition = useMemo(() => {
    if (!selectedCarId) return null;
    const target = cars.find(car => car.id === selectedCarId);
    if (!target) return null;
    const pos = getCarPosition(target, currentTick, tickProgress);
    if (!pos) return null;
    return [pos.lat, pos.lng] as [number, number];
  }, [cars, currentTick, selectedCarId, tickProgress]);

  const lightIndicators = useMemo(() => {
    const byId = new Map<string, [[number, number], [number, number]] | null>();
    trafficLights.forEach(light => {
      byId.set(light.id, light.roadId ? getLightIndicator(light, roads) : null);
    });
    return byId;
  }, [roads, trafficLights]);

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
      <MapClickHandler onMapClick={onMapClick} />
      <SelectionFollower position={selectedPosition} minZoom={metadata.mapZoom + 1} />

      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {showRoads ? roads.map(road => (
        <Polyline
          key={road.id}
          positions={road.path}
          pathOptions={{ color: '#0f172a', weight: 3, opacity: 0.35 }}
        />
      )) : null}

      {showTrafficLights ? trafficLights.map(light => {
        const state = light.schedule.length > 0 ? getLightState(light, currentTick) : 'yellow';
        const indicator = lightIndicators.get(light.id) ?? null;
        return (
          <Fragment key={light.id}>
            {indicator ? (
              <Polyline
                positions={indicator}
                pathOptions={{ color: '#111827', weight: 2, opacity: 0.6, dashArray: '2 6' }}
              />
            ) : null}
            <CircleMarker
              center={light.position}
              radius={4}
              pathOptions={{
                color: '#111827',
                weight: 1,
                fillColor: LIGHT_COLOR[state] ?? '#f59e0b',
                fillOpacity: 1,
              }}
            >
              <Tooltip direction="top" offset={[0, -6]} permanent={false}>
                {light.id}
              </Tooltip>
            </CircleMarker>
          </Fragment>
        );
      }) : null}

      {cars.map(car => {
        const pos = getCarPosition(car, currentTick, tickProgress);
        if (!pos) return null;
        const color = car.color ?? '#3b82f6';
        const fillColor = pos.stopped ? shade(color, -10) : color;
        const corners = getCarRectangle(pos.lat, pos.lng, pos.heading);
        const isSelected = selectedCarId === car.id;
        return (
          <Polygon
            key={car.id}
            positions={corners}
            pathOptions={{
              color: isSelected ? '#f59e0b' : '#0f172a',
              weight: isSelected ? 3 : 2,
              fillColor,
              fillOpacity: 1,
              bubblingMouseEvents: false,
            }}
            eventHandlers={{
              click: event => {
                onCarSelect?.(car.id);
                event.originalEvent?.stopPropagation?.();
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -6]} permanent={false}>
              {car.label ?? car.id}
            </Tooltip>
          </Polygon>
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