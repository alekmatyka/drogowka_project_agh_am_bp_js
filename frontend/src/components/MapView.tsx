import { Fragment, useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { canvas, divIcon, type DivIcon, type LeafletMouseEvent, type Marker as LeafletMarker } from 'leaflet';
import type { Road, RoadDirection, Simulation, TrafficLightStateSnapshot } from '../types/simulation';
import type { EntryNodeDraft } from '../utils/mapPreview';
import { getCarPosition } from '../utils/simulation';
import { snapToRoad } from '../utils/roadSnap';
import { toPositionKey } from '../utils/trafficLights';
import { getDirection, getDistance, getMetersPerPixel, offsetPoint, type Vector } from '../utils/geo';

interface Props {
  simulation: Simulation;
  currentTick: number;
  tickProgress?: number;
  interactive?: boolean;
  showRoads?: boolean;
  showTrafficLights?: boolean;
  entryNodes?: EntryNodeDraft[];
  customNodes?: { id: string; position: [number, number] }[];
  highlightedId?: string | null;
  highlightedPath?: [number, number][] | null;
  onEntryNodeHover?: (id: string | null) => void;
  entryNodeDragEnabled?: boolean;
  selectedCarId?: string | null;
  onCarSelect?: (id: string) => void;
  onMapClick?: (position: [number, number]) => void;
  onEntryNodeMove?: (id: string, position: [number, number]) => void;
  onCustomNodeMove?: (id: string, position: [number, number]) => void;
  onCustomNodeDrag?: (id: string, position: [number, number]) => [number, number] | undefined;
  onRoadClick?: (id: string) => void;
  roadLabel?: (road: Road) => string;
  hitLines?: HitLine[];
  closedPaths?: { id: string; path: [number, number][] }[];
  trafficLightColors?: Map<string, string>;
  onTrafficLightClick?: (id: string) => void;
  directionBadges?: DirectionBadge[];
  lightStates?: Map<string, TrafficLightStateSnapshot>;
  onContextMenu?: (event: MapContextMenuEvent) => void;
  getPlacementPreview?: (position: [number, number]) => PlacementPreview | null;
  showRoadVertices?: boolean;
}

export interface PlacementPreview {
  kind: 'node' | 'entry' | 'light';
  point: [number, number];
  from?: [number, number];
  existing?: boolean;
}

export interface MapContextMenuEvent {
  position: [number, number];
  point: [number, number];
  metersPerPixel: number;
}

export interface HitLine {
  id: string;
  path: [number, number][];
  label: string;
}

export interface DirectionBadge {
  id: string;
  lightPosition: [number, number];
  position: [number, number];
  label: string;
}

const MAX_ZOOM = 18;
const DEFAULT_CAR_LENGTH_METERS = 4.5;
const CAR_WIDTH_METERS = 1.8;
const LIGHT_CONE_LENGTH_METERS = 24;
const LIGHT_CONE_WIDTH_METERS = 16;
const LIGHT_CENTER_COLOR = '#3b82f6';
const LIGHT_HIT_RADIUS_PX = 12;
const LIGHT_HIT_PATH_OPTIONS = { color: '#111827', weight: 0, opacity: 0, fillOpacity: 0, bubblingMouseEvents: false };
const LIGHT_CONE_LAYERS = [
  { lengthScale: 1, widthScale: 1, opacity: 0.12 },
  { lengthScale: 0.82, widthScale: 0.78, opacity: 0.18 },
  { lengthScale: 0.64, widthScale: 0.58, opacity: 0.28 },
  { lengthScale: 0.46, widthScale: 0.38, opacity: 0.4 },
] as const;
const TRAFFIC_LIGHT_PANE = 'traffic-light-pane';
const ROAD_PANE = 'road-pane';
const CUSTOM_NODE_PANE = 'custom-node-pane';
const ROAD_COLOR = '#3711d1';
const ROAD_PATH_OPTIONS = { color: ROAD_COLOR, weight: 3, opacity: 0.35 };
const ROAD_ARROW_PATH_OPTIONS = { color: ROAD_COLOR, weight: 0, opacity: 0, fillColor: ROAD_COLOR, fillOpacity: 0.75 };
const CUSTOM_ROAD_COLOR = '#0f8f8a';
const CUSTOM_ROAD_PATH_OPTIONS = { ...ROAD_PATH_OPTIONS, color: CUSTOM_ROAD_COLOR, opacity: 0.5 };
const CUSTOM_ROAD_ARROW_PATH_OPTIONS = { ...ROAD_ARROW_PATH_OPTIONS, fillColor: CUSTOM_ROAD_COLOR };
const ROAD_HIT_PATH_OPTIONS = { color: '#f59e0b', weight: 14, opacity: 0, bubblingMouseEvents: false };
const ROAD_HIT_HOVER_PATH_OPTIONS = { ...ROAD_HIT_PATH_OPTIONS, opacity: 0.45 };
const CLOSED_ROAD_PATH_OPTIONS = { color: '#dc2626', weight: 5, opacity: 0.85, dashArray: '8 6' };
const HIGHLIGHT_COLOR = '#f59e0b';
const CUSTOM_NODE_ICON = divIcon({ className: 'custom-node-icon', iconSize: [10, 10], iconAnchor: [5, 5] });
const CUSTOM_NODE_HIGHLIGHT_ICON = divIcon({ className: 'custom-node-icon highlighted', iconSize: [12, 12], iconAnchor: [6, 6] });
const CUSTOM_NODE_COVERED_ICON = divIcon({ className: 'custom-node-icon covered', iconSize: [10, 10], iconAnchor: [5, 5] });
const HIGHLIGHT_ROAD_PATH_OPTIONS = { color: HIGHLIGHT_COLOR, weight: 7, opacity: 0.8 };
const HIGHLIGHT_SEGMENT_PATH_OPTIONS = { color: '#d97706', weight: 7, opacity: 1 };
const HIGHLIGHT_LIGHT_PATH_OPTIONS = { color: '#111827', weight: 2, fillOpacity: 0 };
const PREVIEW_FILL_COLORS: Record<PlacementPreview['kind'], string> = { node: '#fff', entry: '#ea580c', light: LIGHT_CENTER_COLOR };
const ROAD_VERTEX_PATH_OPTIONS = { stroke: false, fillColor: '#1f2328', fillOpacity: 0.45 };
const PREVIEW_LINE_PATH_OPTIONS = { color: '#111827', weight: 2, opacity: 0.6, dashArray: '6 5' };
const DIRECTION_OFFSET_PX = 30;
const DIRECTION_LINE_PATH_OPTIONS = { color: '#6b7280', weight: 3, opacity: 0.6 };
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
const entryNodeIcons = new Map<string, DivIcon>();

const directionIcons = new Map<string, DivIcon>();

function getEntryNodeIcon(label: string, highlighted: boolean): DivIcon {
  const key = `${label}|${highlighted}`;
  let icon = entryNodeIcons.get(key);
  if (!icon) {
    icon = divIcon({
      className: `entry-node-icon${highlighted ? ' highlighted' : ''}`,
      html: `<span>${label}</span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    entryNodeIcons.set(key, icon);
  }
  return icon;
}

function getDirectionIcon(label: string): DivIcon {
  let icon = directionIcons.get(label);
  if (!icon) {
    icon = divIcon({
      className: 'direction-icon',
      html: `<span>${label}</span>`,
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    });
    directionIcons.set(label, icon);
  }
  return icon;
}

function getDirectionBadgePosition(badge: DirectionBadge, zoom: number): [number, number] {
  const direction = getDirection(badge.lightPosition, badge.position);
  if (!direction) return badge.position;
  return offsetPoint(badge.lightPosition, direction, DIRECTION_OFFSET_PX * getMetersPerPixel(badge.lightPosition[0], zoom), 0);
}

type LightConeLayer = {
  points: Array<[number, number]>;
  opacity: number;
};

function getTrafficLightCones(lightPosition: [number, number], state: TrafficLightStateSnapshot | null): LightConeLayer[] {
  if (!state) return [];

  const layers: LightConeLayer[] = [];
  const count = Math.min(state.greenDirectionX.length, state.greenDirectionY.length);
  for (let index = 0; index < count; index++) {
    const direction = getDirection(lightPosition, [state.greenDirectionY[index], state.greenDirectionX[index]]);
    if (!direction) continue;

    for (const layer of LIGHT_CONE_LAYERS) {
      const length = LIGHT_CONE_LENGTH_METERS * layer.lengthScale;
      const halfWidth = (LIGHT_CONE_WIDTH_METERS * layer.widthScale) / 2;
      layers.push({
        points: [
          lightPosition,
          offsetPoint(lightPosition, direction, length, halfWidth),
          offsetPoint(lightPosition, direction, length, -halfWidth),
        ],
        opacity: layer.opacity,
      });
    }
  }
  return layers;
}

function getRoadArrows(road: Road, zoom: number): Array<Array<[number, number]>> {
  if (road.direction === 'twoway') return [];

  const path = road.direction === 'backward' ? [...road.path].reverse() : road.path;
  const metersPerPixel = getMetersPerPixel(path[0][0], zoom);
  const arrowLength = ARROW_LENGTH_PX * metersPerPixel;
  const arrowHalfWidth = (ARROW_WIDTH_PX * metersPerPixel) / 2;

  const segmentLengths = path.slice(1).map((point, index) => getDistance(path[index], point));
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

    const start = path[segmentIndex];
    const end = path[segmentIndex + 1];
    const direction = getDirection(start, end);
    if (!direction) continue;
    const progress = (distance - segmentStart) / segmentLengths[segmentIndex];
    const center: [number, number] = [start[0] + (end[0] - start[0]) * progress, start[1] + (end[1] - start[1]) * progress];

    arrows.push([
      offsetPoint(center, direction, arrowLength / 2, 0),
      offsetPoint(center, direction, -arrowLength / 2, arrowHalfWidth),
      offsetPoint(center, direction, -arrowLength * 0.2, 0),
      offsetPoint(center, direction, -arrowLength / 2, -arrowHalfWidth),
    ]);
  }

  return arrows;
}

function getCarRectangle(center: [number, number], direction: Vector, length: number): Array<[number, number]> {
  const halfLength = length / 2;
  const halfWidth = CAR_WIDTH_METERS / 2;
  return [
    offsetPoint(center, direction, -halfLength, halfWidth),
    offsetPoint(center, direction, halfLength, halfWidth),
    offsetPoint(center, direction, halfLength, -halfWidth),
    offsetPoint(center, direction, -halfLength, -halfWidth),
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

function PlacementPreviewLayer({ getPreview }: { getPreview: (position: [number, number]) => PlacementPreview | null }) {
  const [preview, setPreview] = useState<PlacementPreview | null>(null);
  useMapEvents({
    mousemove: event => setPreview(getPreview([event.latlng.lat, event.latlng.lng])),
    mouseout: () => setPreview(null),
  });
  if (!preview) return null;

  return (
    <>
      {preview.from ? <Polyline positions={[preview.from, preview.point]} interactive={false} pathOptions={PREVIEW_LINE_PATH_OPTIONS} /> : null}
      <CircleMarker
        center={preview.point}
        radius={preview.existing ? 7 : 5}
        interactive={false}
        pathOptions={{
          color: '#111827',
          weight: 2,
          fillColor: preview.existing ? HIGHLIGHT_COLOR : PREVIEW_FILL_COLORS[preview.kind],
          fillOpacity: 0.85,
        }}
      />
    </>
  );
}

function MapClickHandler({
  onMapClick,
  onContextMenu,
}: {
  onMapClick?: (position: [number, number]) => void;
  onContextMenu?: (event: LeafletMouseEvent) => void;
}) {
  useMapEvents({
    click: event => onMapClick?.([event.latlng.lat, event.latlng.lng]),
    contextmenu: event => onContextMenu?.(event),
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
  lines,
  onRoadClick,
  onContextMenu,
}: {
  lines: HitLine[];
  onRoadClick: (id: string) => void;
  onContextMenu: (event: LeafletMouseEvent) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return lines.map(line => (
    <Polyline
      key={line.id}
      positions={line.path}
      pathOptions={line.id === hoveredId ? ROAD_HIT_HOVER_PATH_OPTIONS : ROAD_HIT_PATH_OPTIONS}
      eventHandlers={{
        click: event => {
          onRoadClick(line.id);
          event.originalEvent?.stopPropagation?.();
        },
        mouseover: () => setHoveredId(line.id),
        mouseout: () => setHoveredId(current => (current === line.id ? null : current)),
        contextmenu: onContextMenu,
      }}
    >
      <Tooltip sticky direction="top" offset={[0, -6]}>
        {line.label}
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
  customNodes = [],
  highlightedId = null,
  highlightedPath = null,
  onEntryNodeHover,
  entryNodeDragEnabled = false,
  selectedCarId = null,
  onCarSelect,
  onMapClick,
  onEntryNodeMove,
  onCustomNodeMove,
  onCustomNodeDrag,
  onRoadClick,
  roadLabel = getDefaultRoadLabel,
  hitLines,
  closedPaths = [],
  trafficLightColors,
  onTrafficLightClick,
  directionBadges = [],
  lightStates,
  onContextMenu,
  getPlacementPreview,
  showRoadVertices = false,
}: Props) {
  const { metadata, cars, roads, trafficLights } = simulation;
  const [zoom, setZoom] = useState(metadata.mapZoom);

  const roadArrows = useMemo(() => {
    if (zoom < ARROW_MIN_ZOOM) return [];
    return roads
      .map(road => ({ id: road.id, custom: road.custom, arrows: getRoadArrows(road, zoom) }))
      .filter(item => item.arrows.length > 0);
  }, [roads, zoom]);

  const directionBadgePositions = useMemo(
    () => directionBadges.map(badge => ({ badge, position: getDirectionBadgePosition(badge, zoom) })),
    [directionBadges, zoom],
  );

  const selectedPosition = useMemo(() => {
    if (!selectedCarId) return null;
    const target = cars.find(car => car.id === selectedCarId);
    if (!target) return null;
    const pos = getCarPosition(target, currentTick, tickProgress);
    if (!pos) return null;
    return [pos.lat, pos.lng] as [number, number];
  }, [cars, currentTick, selectedCarId, tickProgress]);

  const openContextMenu = (event: LeafletMouseEvent, position?: [number, number]) => {
    const target: [number, number] = position ?? [event.latlng.lat, event.latlng.lng];
    onContextMenu?.({
      position: target,
      point: [event.containerPoint.x, event.containerPoint.y],
      metersPerPixel: getMetersPerPixel(target[0], zoom),
    });
  };

  const vertexRenderer = useMemo(() => canvas({ pane: ROAD_PANE }), []);
  const roadVertices = useMemo(
    () => (showRoadVertices ? [...new Map(roads.flatMap(road => road.path).map(point => [`${point[0]},${point[1]}`, point])).values()] : []),
    [roads, showRoadVertices],
  );

  const lightCones = useMemo(() => {
    const byId = new Map<string, LightConeLayer[]>();
    trafficLights.forEach(light => {
      byId.set(light.id, getTrafficLightCones(light.position, lightStates?.get(light.id) ?? null));
    });
    return byId;
  }, [lightStates, trafficLights]);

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
      <MapClickHandler onMapClick={onMapClick} onContextMenu={onContextMenu ? event => openContextMenu(event) : undefined} />
      {getPlacementPreview ? <PlacementPreviewLayer getPreview={getPlacementPreview} /> : null}
      <SelectionFollower position={selectedPosition} minZoom={metadata.mapZoom + 1} />
      <CustomPane name={ROAD_PANE} zIndex={390} />
      <CustomPane name={TRAFFIC_LIGHT_PANE} zIndex={1000} />
      <CustomPane name={CUSTOM_NODE_PANE} zIndex={1010} />

      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={MAX_ZOOM}
      />

      {showRoads ? roads.map(road => (
        <Polyline
          key={road.id}
          positions={road.path}
          pane={ROAD_PANE}
          pathOptions={road.custom ? CUSTOM_ROAD_PATH_OPTIONS : ROAD_PATH_OPTIONS}
        />
      )) : null}

      {showRoads ? roadArrows.map(({ id, custom, arrows }) => (
        <Polygon
          key={`${id}-arrows`}
          positions={arrows.map(arrow => [arrow])}
          interactive={false}
          pane={ROAD_PANE}
          pathOptions={custom ? CUSTOM_ROAD_ARROW_PATH_OPTIONS : ROAD_ARROW_PATH_OPTIONS}
        />
      )) : null}

      {showRoads ? roadVertices.map(point => (
        <CircleMarker
          key={`${point[0]},${point[1]}`}
          center={point}
          radius={2}
          interactive={false}
          renderer={vertexRenderer}
          pathOptions={ROAD_VERTEX_PATH_OPTIONS}
        />
      )) : null}

      {closedPaths.map(closed => (
        <Polyline
          key={`${closed.id}-closed`}
          positions={closed.path}
          interactive={false}
          pane={ROAD_PANE}
          pathOptions={CLOSED_ROAD_PATH_OPTIONS}
        />
      ))}

      {showRoads && onRoadClick ? (
        <RoadHitLines
          lines={hitLines ?? roads.map(road => ({ id: road.id, path: road.path, label: roadLabel(road) }))}
          onRoadClick={onRoadClick}
          onContextMenu={event => openContextMenu(event)}
        />
      ) : null}

      {highlightedId ? [...roads, ...closedPaths].filter(road => road.id === highlightedId).map(road => (
        <Polyline
          key={`${road.id}-highlight`}
          positions={road.path}
          interactive={false}
          pathOptions={HIGHLIGHT_ROAD_PATH_OPTIONS}
        />
      )) : null}

      {highlightedPath ? <Polyline positions={highlightedPath} interactive={false} pathOptions={HIGHLIGHT_SEGMENT_PATH_OPTIONS} /> : null}

      {customNodes.map(node => {
        const key = toPositionKey(node.position);
        const light = trafficLights.find(current => toPositionKey(current.position) === key);
        const isCovered = !!light || entryNodes.some(entryNode => toPositionKey(entryNode.position) === key);
        return (
          <Marker
            key={node.id}
            position={node.position}
            pane={CUSTOM_NODE_PANE}
            icon={node.id === highlightedId ? CUSTOM_NODE_HIGHLIGHT_ICON : isCovered ? CUSTOM_NODE_COVERED_ICON : CUSTOM_NODE_ICON}
            draggable={!!onCustomNodeMove}
            keyboard={false}
            eventHandlers={{
              click: event => {
                if (light && onTrafficLightClick) {
                  onTrafficLightClick(light.id);
                } else {
                  onMapClick?.(node.position);
                }
                event.originalEvent?.stopPropagation?.();
              },
              contextmenu: event => openContextMenu(event, node.position),
              drag: event => {
                const marker = event.target as LeafletMarker;
                const latLng = marker.getLatLng();
                const snapped = onCustomNodeDrag?.(node.id, [latLng.lat, latLng.lng]);
                if (snapped) marker.setLatLng(snapped);
              },
              dragend: event => {
                const marker = event.target as LeafletMarker;
                const latLng = marker.getLatLng();
                marker.setLatLng(node.position);
                onCustomNodeMove?.(node.id, [latLng.lat, latLng.lng]);
              },
            }}
          />
        );
      })}

      {directionBadgePositions.map(({ badge, position }) => (
        <Fragment key={badge.id}>
          <Polyline
            positions={[badge.lightPosition, position]}
            interactive={false}
            pathOptions={DIRECTION_LINE_PATH_OPTIONS}
          />
          <Marker
            position={position}
            icon={getDirectionIcon(badge.label)}
            interactive={false}
            keyboard={false}
          />
        </Fragment>
      ))}

      {entryNodes.map((entryNode, index) => (
        <Marker
          key={entryNode.id}
          position={entryNode.position}
          icon={getEntryNodeIcon(String(index + 1), entryNode.id === highlightedId)}
          draggable={entryNodeDragEnabled}
          eventHandlers={{
            click: event => {
              event.originalEvent?.stopPropagation?.();
            },
            mouseover: () => onEntryNodeHover?.(entryNode.id),
            mouseout: () => onEntryNodeHover?.(null),
            contextmenu: event => openContextMenu(event, entryNode.position),
            drag: event => {
              const marker = event.target as LeafletMarker;
              const latLng = marker.getLatLng();
              marker.setLatLng(snapToRoad([latLng.lat, latLng.lng], roads));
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
              <span>Węzeł wjazdu {index + 1}</span>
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
        const corners = getCarRectangle([pos.lat, pos.lng], pos.direction, car.length ?? DEFAULT_CAR_LENGTH_METERS);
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
        const state = lightStates?.get(light.id) ?? null;
        const cones = lightCones.get(light.id) ?? [];
        const greenDirectionCount = state ? Math.min(state.greenDirectionX.length, state.greenDirectionY.length) : 0;
        const tooltip = (
          <Tooltip direction="top" offset={[0, -6]} permanent={false}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span>{light.id}</span>
              {state ? <span>Zielone kierunki: {greenDirectionCount}</span> : null}
            </div>
          </Tooltip>
        );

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
              }}
            >
              {onTrafficLightClick ? null : tooltip}
            </CircleMarker>
            {light.id === highlightedId ? (
              <CircleMarker
                center={light.position}
                radius={10}
                interactive={false}
                pane={TRAFFIC_LIGHT_PANE}
                pathOptions={HIGHLIGHT_LIGHT_PATH_OPTIONS}
              />
            ) : null}
            {onTrafficLightClick ? (
              <CircleMarker
                center={light.position}
                radius={LIGHT_HIT_RADIUS_PX}
                pane={TRAFFIC_LIGHT_PANE}
                pathOptions={LIGHT_HIT_PATH_OPTIONS}
                eventHandlers={{
                  click: event => {
                    onTrafficLightClick(light.id);
                    event.originalEvent?.stopPropagation?.();
                  },
                  contextmenu: event => openContextMenu(event, light.position),
                }}
              >
                {tooltip}
              </CircleMarker>
            ) : null}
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
