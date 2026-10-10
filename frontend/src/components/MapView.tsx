import { Fragment, useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { divIcon, type DivIcon, type Marker as LeafletMarker } from 'leaflet';
import type { Road, RoadDirection, Simulation, TrafficLightStateSnapshot } from '../types/simulation';
import type { EntryNodeDraft } from '../utils/mapPreview';
import { getCarPosition } from '../utils/simulation';
import { snapToRoad } from '../utils/roadSnap';

interface Props {
  simulation: Simulation;
  currentTick: number;
  tickProgress?: number;
  interactive?: boolean;
  showRoads?: boolean;
  showTrafficLights?: boolean;
  entryNodes?: EntryNodeDraft[];
  entryNodeDragEnabled?: boolean;
  selectedCarId?: string | null;
  onCarSelect?: (id: string) => void;
  onMapClick?: (position: [number, number]) => void;
  onEntryNodeMove?: (id: string, position: [number, number]) => void;
  onRoadClick?: (id: string) => void;
  roadLabel?: (road: Road) => string;
  closedRoadIds?: Set<string>;
  trafficLightColors?: Map<string, string>;
  onTrafficLightClick?: (id: string) => void;
  approachBadges?: ApproachBadge[];
  onApproachClick?: (id: string) => void;
  trafficLightStates?: TrafficLightStateSnapshot[];
}

export interface ApproachBadge {
  id: string;
  lightPosition: [number, number];
  from: [number, number];
  label: string;
  active: boolean;
}

const MAX_ZOOM = 22;
const MAX_TILE_ZOOM = 19;
const METERS_PER_DEGREE_LAT = 111320;
const CAR_SIZE_LAT = 0.00001324;
const CAR_SIZE_LNG = 0.00000993;
const LIGHT_CONE_LENGTH_METERS = 24;
const LIGHT_CONE_WIDTH_METERS = 16;
const LIGHT_CENTER_COLOR = '#3b82f6';
const LIGHT_CONE_LAYERS = [
  { lengthScale: 1, widthScale: 1, opacity: 0.12 },
  { lengthScale: 0.82, widthScale: 0.78, opacity: 0.18 },
  { lengthScale: 0.64, widthScale: 0.58, opacity: 0.28 },
  { lengthScale: 0.46, widthScale: 0.38, opacity: 0.4 },
] as const;
const TRAFFIC_LIGHT_PANE = 'traffic-light-pane';
const ROAD_PANE = 'road-pane';
const ROAD_COLOR = '#3711d1';
const ROAD_PATH_OPTIONS = { color: ROAD_COLOR, weight: 3, opacity: 0.35 };
const ROAD_ARROW_PATH_OPTIONS = { color: ROAD_COLOR, weight: 0, opacity: 0, fillColor: ROAD_COLOR, fillOpacity: 0.75 };
const ROAD_HIT_PATH_OPTIONS = { color: '#f59e0b', weight: 14, opacity: 0, bubblingMouseEvents: false };
const ROAD_HIT_HOVER_PATH_OPTIONS = { ...ROAD_HIT_PATH_OPTIONS, opacity: 0.45 };
const CLOSED_ROAD_PATH_OPTIONS = { color: '#dc2626', weight: 5, opacity: 0.85, dashArray: '8 6' };
const APPROACH_OFFSET_PX = 30;
const APPROACH_ACTIVE_COLOR = '#16a34a';
const APPROACH_INACTIVE_COLOR = '#6b7280';
const ARROW_MIN_ZOOM = 15;
const ARROW_LENGTH_PX = 11;
const ARROW_WIDTH_PX = 9;
const ARROW_SPACING_PX = 90;
const ARROW_MIN_SPACING_METERS = 25;
const ROAD_DIRECTION_LABELS: Record<RoadDirection, string> = {
  twoway: 'dwukierunkowa',
  forward: 'jednokierunkowa',
  backward: 'jednokierunkowa (odwrócona)',
};
const ENTRY_NODE_ICON = divIcon({
  className: 'entry-node-icon',
  html: '<span class="entry-node-icon__dot"></span>',
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

const approachIcons = new Map<string, DivIcon>();

function getApproachIcon(label: string, active: boolean, interactive: boolean): DivIcon {
  const key = `${label}-${active}-${interactive}`;
  let icon = approachIcons.get(key);
  if (!icon) {
    const modifiers = `${active ? ' approach-icon--active' : ''}${interactive ? ' approach-icon--interactive' : ''}`;
    icon = divIcon({
      className: `approach-icon${modifiers}`,
      html: `<span>${label}</span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    approachIcons.set(key, icon);
  }
  return icon;
}

function getApproachBadgePosition(badge: ApproachBadge, zoom: number): [number, number] | null {
  const vector = toMetricVector(badge.lightPosition, badge.from);
  const length = Math.hypot(vector.x, vector.y);
  if (length === 0) return null;

  const metersPerPixel = (360 * METERS_PER_DEGREE_LAT * Math.cos((badge.lightPosition[0] * Math.PI) / 180)) / (256 * 2 ** zoom);
  const offset = APPROACH_OFFSET_PX * metersPerPixel;
  return fromMetricVector(badge.lightPosition, { x: (vector.x / length) * offset, y: (vector.y / length) * offset });
}

type LightConeLayer = {
  points: Array<[number, number]>;
  opacity: number;
};

function getTrafficLightCones(
  lightPosition: [number, number],
  state: TrafficLightStateSnapshot | null,
): LightConeLayer[] {
  const greenPoints = getGreenDirectionPoints(state);
  if (greenPoints.length === 0) return [];

  return greenPoints.flatMap(point => createConeLayers(lightPosition, point));
}

function getGreenDirectionPoints(state: TrafficLightStateSnapshot | null): Array<[number, number]> {
  if (!state) return [];

  const count = Math.min(state.greenDirectionX.length, state.greenDirectionY.length);
  const greenPoints: Array<[number, number]> = [];
  for (let index = 0; index < count; index++) {
    greenPoints.push([state.greenDirectionY[index], state.greenDirectionX[index]]);
  }
  return greenPoints;
}

function createConeLayers(
  origin: [number, number],
  target: [number, number],
): LightConeLayer[] {
  const vector = toMetricVector(origin, target);
  const distance = Math.sqrt(vector.x * vector.x + vector.y * vector.y);
  if (distance === 0) return [];

  const directionX = vector.x / distance;
  const directionY = vector.y / distance;
  const perpendicularX = -directionY;
  const perpendicularY = directionX;

  return LIGHT_CONE_LAYERS.map(layer => {
    const length = LIGHT_CONE_LENGTH_METERS * layer.lengthScale;
    const halfWidth = (LIGHT_CONE_WIDTH_METERS * layer.widthScale) / 2;
    const tipX = directionX * length;
    const tipY = directionY * length;

    const left: [number, number] = [
      origin[0] + (tipY + perpendicularY * halfWidth) / METERS_PER_DEGREE_LAT,
      origin[1] + (tipX + perpendicularX * halfWidth) / Math.max(1, METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180)),
    ];
    const right: [number, number] = [
      origin[0] + (tipY - perpendicularY * halfWidth) / METERS_PER_DEGREE_LAT,
      origin[1] + (tipX - perpendicularX * halfWidth) / Math.max(1, METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180)),
    ];

    return {
      points: [origin, left, right],
      opacity: layer.opacity,
    };
  });
}

function toMetricVector(origin: [number, number], point: [number, number]): { x: number; y: number } {
  const latScale = METERS_PER_DEGREE_LAT;
  const lngScale = Math.max(1, METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180));
  return {
    x: (point[1] - origin[1]) * lngScale,
    y: (point[0] - origin[0]) * latScale,
  };
}

function fromMetricVector(origin: [number, number], vector: { x: number; y: number }): [number, number] {
  const latScale = METERS_PER_DEGREE_LAT;
  const lngScale = Math.max(1, METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180));
  return [origin[0] + vector.y / latScale, origin[1] + vector.x / lngScale];
}

function getRoadArrows(road: Road, zoom: number): Array<Array<[number, number]>> {
  if (road.direction === 'twoway') return [];

  const path = road.direction === 'backward' ? [...road.path].reverse() : road.path;
  const origin = path[0];
  const metersPerPixel = (360 * METERS_PER_DEGREE_LAT * Math.cos((origin[0] * Math.PI) / 180)) / (256 * 2 ** zoom);
  const arrowLength = ARROW_LENGTH_PX * metersPerPixel;
  const arrowHalfWidth = (ARROW_WIDTH_PX * metersPerPixel) / 2;

  const points = path.map(point => toMetricVector(origin, point));
  const segmentLengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y));
  const totalLength = segmentLengths.reduce((sum, length) => sum + length, 0);
  if (totalLength < arrowLength) return [];

  const spacing = Math.max(ARROW_SPACING_PX * metersPerPixel, ARROW_MIN_SPACING_METERS);
  const count = Math.max(1, Math.floor(totalLength / spacing));
  const arrows: Array<Array<[number, number]>> = [];
  let segmentIndex = 0;
  let segmentStart = 0;

  for (let i = 0; i < count; i++) {
    const distance = ((i + 0.5) * totalLength) / count;
    while (segmentIndex < segmentLengths.length - 1 && segmentStart + segmentLengths[segmentIndex] < distance) {
      segmentStart += segmentLengths[segmentIndex];
      segmentIndex++;
    }

    const length = segmentLengths[segmentIndex];
    if (length === 0) continue;
    const start = points[segmentIndex];
    const end = points[segmentIndex + 1];
    const directionX = (end.x - start.x) / length;
    const directionY = (end.y - start.y) / length;
    const centerX = start.x + directionX * (distance - segmentStart);
    const centerY = start.y + directionY * (distance - segmentStart);
    const backX = centerX - (directionX * arrowLength) / 2;
    const backY = centerY - (directionY * arrowLength) / 2;

    arrows.push([
      { x: centerX + (directionX * arrowLength) / 2, y: centerY + (directionY * arrowLength) / 2 },
      { x: backX - directionY * arrowHalfWidth, y: backY + directionX * arrowHalfWidth },
      { x: centerX - directionX * arrowLength * 0.2, y: centerY - directionY * arrowLength * 0.2 },
      { x: backX + directionY * arrowHalfWidth, y: backY - directionX * arrowHalfWidth },
    ].map(vector => fromMetricVector(origin, vector)));
  }

  return arrows;
}

function getCarRectangle(lat: number, lng: number, heading: number): Array<[number, number]> {
  const angleRad = ((0 - heading) * Math.PI) / 180;
  const cosH = Math.cos(angleRad);
  const sinH = Math.sin(angleRad);

  const latScale = 1;
  const lngScale = Math.cos((lat * Math.PI) / 180);

  const corners = [
    [-CAR_SIZE_LAT / 2, -CAR_SIZE_LNG / 2],
    [CAR_SIZE_LAT / 2, -CAR_SIZE_LNG / 2],
    [CAR_SIZE_LAT / 2, CAR_SIZE_LNG / 2],
    [-CAR_SIZE_LAT / 2, CAR_SIZE_LNG / 2],
  ];

  return corners.map(([dLat, dLng]) => {
    const x = dLng * lngScale;
    const y = dLat * latScale;

    const rx = x * cosH - y * sinH;
    const ry = x * sinH + y * cosH;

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

function MapClickHandler({ onMapClick }: { onMapClick?: (position: [number, number]) => void }) {
  useMapEvents({
    click: event => onMapClick?.([event.latlng.lat, event.latlng.lng]),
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

function CustomPane({ name, zIndex }: { name: string; zIndex: number }) {
  const map = useMap();

  useEffect(() => {
    const existingPane = map.getPane(name);
    if (existingPane) {
      existingPane.style.zIndex = String(zIndex);
      return;
    }

    const pane = map.createPane(name);
    pane.style.zIndex = String(zIndex);
  }, [map, name, zIndex]);

  return null;
}

function getDefaultRoadLabel(road: Road): string {
  return `${road.name}: ${ROAD_DIRECTION_LABELS[road.direction]}`;
}

function RoadHitLines({
  roads,
  onRoadClick,
  roadLabel,
}: {
  roads: Road[];
  onRoadClick: (id: string) => void;
  roadLabel: (road: Road) => string;
}) {
  const [hoveredRoadId, setHoveredRoadId] = useState<string | null>(null);

  return roads.map(road => (
    <Polyline
      key={road.id}
      positions={road.path}
      pathOptions={road.id === hoveredRoadId ? ROAD_HIT_HOVER_PATH_OPTIONS : ROAD_HIT_PATH_OPTIONS}
      eventHandlers={{
        click: event => {
          onRoadClick(road.id);
          event.originalEvent?.stopPropagation?.();
        },
        mouseover: () => setHoveredRoadId(road.id),
        mouseout: () => setHoveredRoadId(current => (current === road.id ? null : current)),
      }}
    >
      <Tooltip sticky direction="top" offset={[0, -6]}>
        {roadLabel(road)}
      </Tooltip>
    </Polyline>
  ));
}

export default function MapView({
  simulation,
  currentTick,
  tickProgress = 0,
  interactive = true,
  showRoads = true,
  showTrafficLights = true,
  entryNodes = [],
  entryNodeDragEnabled = false,
  selectedCarId = null,
  onCarSelect,
  onMapClick,
  onEntryNodeMove,
  onRoadClick,
  roadLabel = getDefaultRoadLabel,
  closedRoadIds,
  trafficLightColors,
  onTrafficLightClick,
  approachBadges = [],
  onApproachClick,
  trafficLightStates = [],
}: Props) {
  const { metadata, cars, roads, trafficLights } = simulation;
  const [zoom, setZoom] = useState(metadata.mapZoom);

  const roadArrows = useMemo(() => {
    if (zoom < ARROW_MIN_ZOOM) return [];
    return roads
      .map(road => ({ id: road.id, arrows: getRoadArrows(road, zoom) }))
      .filter(item => item.arrows.length > 0);
  }, [roads, zoom]);

  const approachBadgePositions = useMemo(() => approachBadges
    .map(badge => ({ badge, position: getApproachBadgePosition(badge, zoom) }))
    .filter((item): item is { badge: ApproachBadge; position: [number, number] } => item.position !== null), [approachBadges, zoom]);

  const selectedPosition = useMemo(() => {
    if (!selectedCarId) return null;
    const target = cars.find(car => car.id === selectedCarId);
    if (!target) return null;
    const pos = getCarPosition(target, currentTick, tickProgress);
    if (!pos) return null;
    return [pos.lat, pos.lng] as [number, number];
  }, [cars, currentTick, selectedCarId, tickProgress]);

  const lightIndicators = useMemo(() => {
    const byId = new Map<string, TrafficLightStateSnapshot | null>();
    if (trafficLightStates.length === 0 || trafficLights.length === 0) return byId;

    const statesPerTick = trafficLights.length;
    const startIndex = currentTick * statesPerTick;
    const currentStates = trafficLightStates.slice(startIndex, startIndex + statesPerTick);
    const remaining = [...currentStates];

    trafficLights.forEach(light => {
      let bestIndex = -1;
      let bestDistance = Infinity;

      remaining.forEach((state, index) => {
        const distance = (state.x - light.position[1]) ** 2 + (state.y - light.position[0]) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });

      if (bestIndex >= 0) {
        byId.set(light.id, remaining[bestIndex]);
        remaining.splice(bestIndex, 1);
      } else {
        byId.set(light.id, null);
      }
    });

    return byId;
  }, [currentTick, trafficLightStates, trafficLights]);

  const lightCones = useMemo(() => {
    const byId = new Map<string, LightConeLayer[]>();
    trafficLights.forEach(light => {
      byId.set(light.id, getTrafficLightCones(light.position, lightIndicators.get(light.id) ?? null));
    });
    return byId;
  }, [lightIndicators, trafficLights]);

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
      <CustomPane name={ROAD_PANE} zIndex={390} />
      <CustomPane name={TRAFFIC_LIGHT_PANE} zIndex={1000} />

      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxNativeZoom={MAX_TILE_ZOOM}
        maxZoom={MAX_ZOOM}
      />

      {showRoads ? roads.map(road => (
        <Polyline
          key={road.id}
          positions={road.path}
          pane={ROAD_PANE}
          pathOptions={ROAD_PATH_OPTIONS}
        />
      )) : null}

      {showRoads ? roadArrows.map(({ id, arrows }) => (
        <Polygon
          key={`${id}-arrows`}
          positions={arrows.map(arrow => [arrow])}
          interactive={false}
          pane={ROAD_PANE}
          pathOptions={ROAD_ARROW_PATH_OPTIONS}
        />
      )) : null}

      {closedRoadIds ? roads.filter(road => closedRoadIds.has(road.id)).map(road => (
        <Polyline
          key={`${road.id}-closed`}
          positions={road.path}
          interactive={false}
          pane={ROAD_PANE}
          pathOptions={CLOSED_ROAD_PATH_OPTIONS}
        />
      )) : null}

      {showRoads && onRoadClick ? <RoadHitLines roads={roads} onRoadClick={onRoadClick} roadLabel={roadLabel} /> : null}

      {approachBadgePositions.map(({ badge, position }) => (
        <Fragment key={`${badge.id}-${onApproachClick ? 'edit' : 'view'}`}>
          <Polyline
            positions={[badge.lightPosition, position]}
            interactive={false}
            pathOptions={{
              color: badge.active ? APPROACH_ACTIVE_COLOR : APPROACH_INACTIVE_COLOR,
              weight: badge.active ? 5 : 3,
              opacity: badge.active ? 0.9 : 0.6,
            }}
          />
          <Marker
            position={position}
            icon={getApproachIcon(badge.label, badge.active, Boolean(onApproachClick))}
            interactive={Boolean(onApproachClick)}
            keyboard={false}
            eventHandlers={{
              click: event => {
                onApproachClick?.(badge.id);
                event.originalEvent?.stopPropagation?.();
              },
            }}
          />
        </Fragment>
      ))}

      {entryNodes.map(entryNode => (
        <Marker
          key={entryNode.id}
          position={entryNode.position}
          icon={ENTRY_NODE_ICON}
          draggable={entryNodeDragEnabled}
          eventHandlers={{
            click: event => {
              event.originalEvent?.stopPropagation?.();
            },
            dragend: event => {
              if (!onEntryNodeMove) return;
              const marker = event.target as LeafletMarker;
              const latLng = marker.getLatLng();
              const snapped = snapToRoad([latLng.lat, latLng.lng], roads);
              marker.setLatLng(snapped);
              onEntryNodeMove(entryNode.id, snapped);
            },
          }}
        >
          <Tooltip direction="top" offset={[0, -6]} permanent={false}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>Węzeł wjazdu</span>
              <span>Źródło: {entryNode.sourcePriority}, cel: {entryNode.destinationPriority}</span>
            </div>
          </Tooltip>
        </Marker>
      ))}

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

      {showTrafficLights ? trafficLights.map(light => {
        const state = lightIndicators.get(light.id) ?? null;
        const cones = lightCones.get(light.id) ?? [];
        const greenDirectionCount = state ? Math.min(state.greenDirectionX.length, state.greenDirectionY.length) : 0;

        return (
          <Fragment key={light.id}>
            {cones.map((layer, index) => (
              <Polygon
                key={`${light.id}-cone-${index}`}
                positions={layer.points}
                interactive={false}
                pane={TRAFFIC_LIGHT_PANE}
                pathOptions={{
                  color: '#22c55e',
                  weight: 0,
                  fillColor: '#22c55e',
                  fillOpacity: layer.opacity,
                  opacity: 0,
                }}
              />
            ))}
            <CircleMarker
              center={light.position}
              radius={onTrafficLightClick ? 6 : 4}
              pane={TRAFFIC_LIGHT_PANE}
              pathOptions={{
                color: '#111827',
                weight: 1,
                fillColor: trafficLightColors?.get(light.id) ?? LIGHT_CENTER_COLOR,
                fillOpacity: 1,
                bubblingMouseEvents: !onTrafficLightClick,
              }}
              eventHandlers={onTrafficLightClick ? {
                click: event => {
                  onTrafficLightClick(light.id);
                  event.originalEvent?.stopPropagation?.();
                },
              } : {}}
            >
              <Tooltip direction="top" offset={[0, -6]} permanent={false}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span>{light.id}</span>
                  {state ? <span>Zielone kierunki: {greenDirectionCount}</span> : null}
                </div>
              </Tooltip>
            </CircleMarker>
          </Fragment>
        );
      }) : null}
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
