"use client";

import { useEffect } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Pane,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
  ZoomControl,
} from "react-leaflet";
import type { LatLngExpression } from "leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { haversineMeters } from "@/lib/maps/haversine";
import type { GeoPoint, Operator, PlanStopRole, RouteIdentity } from "@/lib/types";
import { liveLocationLayers, type LiveFix } from "@/lib/maps/locate";

import { framePadding } from "./frame";
import { NavigateLink } from "./navigate-link";
import { OperatorBadge } from "./operator-badge";
import { operatorBadge, operatorMarkerHtml } from "./operators";

const HONG_KONG: LatLngExpression = [22.302, 114.174];

export interface MapPath {
  points: GeoPoint[];
  color: string;
}

export interface MapPin {
  id: string;
  operator: Operator;
  route: RouteIdentity | null;
  name: string;
  location: GeoPoint;
  /** Set for stops on the selected route. Nearby pins leave this empty. */
  role?: PlanStopRole;
}

export interface MapJourney {
  id: string;
  paths: MapPath[];
  pins: MapPin[];
}

export interface MapWalk {
  from: GeoPoint;
  to: GeoPoint;
}

interface TransitMapProps {
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  /** When true, the blue dot is the origin and the 起點 pin is hidden. */
  originIsLive?: boolean;
  liveFix: LiveFix | null;
  /** Live coordinates for the walking link. Null lets Google Maps use device GPS. */
  navigateFrom: GeoPoint | null;
  stops: readonly MapPin[];
  journey: MapJourney | null;
  selectedStopId: string | null;
  walk: MapWalk | null;
  frame: readonly GeoPoint[];
  onPick?: (point: GeoPoint) => void;
  onSelectStop?: (id: string) => void;
}

function toTuple(point: GeoPoint): LatLngExpression {
  return [point.lat, point.lng];
}

function pinIcon(pin: MapPin, selected: boolean): L.DivIcon {
  const badge = operatorBadge(pin.operator, pin.route);
  const html = operatorMarkerHtml(badge, selected);
  const width = Math.max(76, 48 + badge.markerText.length * 10);
  return L.divIcon({
    className: "op-pin",
    html,
    iconSize: [width, 28],
    iconAnchor: [Math.round(width / 2), 30],
    popupAnchor: [0, -32],
  });
}

function routeStopIcon(pin: MapPin, selected: boolean): L.DivIcon {
  const badge = operatorBadge(pin.operator, pin.route);
  const end = pin.role === "board" || pin.role === "alight";
  const tag = pin.role === "board" ? "上車" : pin.role === "alight" ? "落車" : "";
  const width = tag ? 92 : 36;
  const html = `<span class="route-stop${end ? " is-end" : ""}${selected ? " is-selected" : ""}"><span class="route-stop-dot" style="background:${badge.background}"></span>${tag ? `<span class="route-stop-tag">${tag}</span>` : ""}</span>`;
  return L.divIcon({
    className: "route-stop-pin",
    html,
    iconSize: [width, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
  });
}

/** Hide the trip-end pin when the route stop already marks that end. */
const ENDPOINT_CLEARANCE_M = 250;

function coveredByStop(point: GeoPoint, pins: readonly MapPin[], role: "board" | "alight"): boolean {
  return pins.some(
    (pin) => pin.role === role && haversineMeters(pin.location, point) <= ENDPOINT_CLEARANCE_M,
  );
}

function MapClick({ onPick }: { onPick?: (point: GeoPoint) => void }) {
  useMapEvents({
    click(event) {
      if (!onPick) {
        return;
      }
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function Frame({ points }: { points: readonly GeoPoint[] }) {
  const map = useMap();
  const key = points.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join("|");
  useEffect(() => {
    if (points.length === 0) {
      return;
    }
    let frameId = 0;
    const fit = () => {
      map.invalidateSize();
      const size = map.getSize();
      if (size.x < 16 || size.y < 16) {
        return;
      }
      if (points.length === 1) {
        const only = points[0];
        if (only) {
          map.setView(toTuple(only), 16, { animate: false });
        }
        return;
      }
      const pad = framePadding(size.x, size.y);
      map.fitBounds(L.latLngBounds(points.map((point) => toTuple(point))), {
        paddingTopLeft: L.point(pad.left, pad.top),
        paddingBottomRight: L.point(pad.right, pad.bottom),
        maxZoom: 16,
        animate: false,
      });
    };
    frameId = requestAnimationFrame(() => {
      frameId = requestAnimationFrame(fit);
    });
    const observer = new ResizeObserver(() => {
      fit();
    });
    observer.observe(map.getContainer());
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [key, map, points]);
  return null;
}

function StopMarker({
  pin,
  selected,
  onSelectStop,
  navigateFrom,
}: {
  pin: MapPin;
  selected: boolean;
  navigateFrom: GeoPoint | null;
  onSelectStop?: (id: string) => void;
}) {
  return (
    <Marker
      position={toTuple(pin.location)}
      icon={pin.role ? routeStopIcon(pin, selected) : pinIcon(pin, selected)}
      zIndexOffset={selected ? 400 : 0}
      eventHandlers={{
        click: (event) => {
          L.DomEvent.stopPropagation(event.originalEvent);
          onSelectStop?.(pin.id);
        },
      }}
    >
      <Popup>
        <div className="pin-popup">
          <strong>{pin.name}</strong>
          <span className="pin-popup-id">
            <OperatorBadge operator={pin.operator} route={pin.route} />
            <span className="eta-route">{operatorBadge(pin.operator, pin.route).routeText}</span>
          </span>
          <NavigateLink
            destination={pin.location}
            stopName={pin.name}
            origin={navigateFrom}
            onHighlight={() => onSelectStop?.(pin.id)}
          />
        </div>
      </Popup>
    </Marker>
  );
}

export function TransitMap({
  origin,
  destination,
  originIsLive = false,
  liveFix,
  navigateFrom,
  stops,
  journey,
  selectedStopId,
  walk,
  frame,
  onPick,
  onSelectStop,
}: TransitMapProps) {
  const seen = new Set<string>();
  const journeyPins = journey?.pins ?? [];
  const pins = [...journeyPins, ...stops].filter((pin) => {
    if (seen.has(pin.id)) {
      return false;
    }
    seen.add(pin.id);
    return true;
  });
  return (
    <MapContainer
      center={HONG_KONG}
      zoom={12}
      className="transit-map"
      zoomControl={false}
      attributionControl
      aria-label="香港交通地圖"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZoomControl position="topright" />
      <MapClick onPick={onPick} />
      <Frame points={frame} />
      {journey?.paths.map((path, index) => (
        <Polyline
          key={`${journey.id}:${index}:case`}
          positions={path.points.map((point) => toTuple(point))}
          pathOptions={{
            color: "#0F172A",
            weight: 7,
            opacity: 0.55,
            lineCap: "round",
            lineJoin: "round",
          }}
        />
      ))}
      {journey?.paths.map((path, index) => (
        <Polyline
          key={`${journey.id}:${index}`}
          positions={path.points.map((point) => toTuple(point))}
          pathOptions={{
            color: path.color,
            weight: 4,
            opacity: 1,
            lineCap: "round",
            lineJoin: "round",
          }}
        />
      ))}
      {walk ? (
        <Polyline
          positions={[toTuple(walk.from), toTuple(walk.to)]}
          pathOptions={{ color: "#1D4ED8", weight: 4, opacity: 0.95, dashArray: "7 8" }}
        />
      ) : null}
      {pins.map((pin) => (
        <StopMarker
          key={pin.id}
          pin={pin}
          selected={pin.id === selectedStopId}
          navigateFrom={navigateFrom}
          onSelectStop={onSelectStop}
        />
      ))}
      {liveFix ? <LiveLocation fix={liveFix} /> : null}
      <Pane name="endpoints" style={{ zIndex: 650 }}>
        {origin && !originIsLive && !coveredByStop(origin, journeyPins, "board") ? (
          <Marker
            position={toTuple(origin)}
            icon={endpointIcon("起點", "#2563EB")}
            interactive={false}
          />
        ) : null}
        {destination && !coveredByStop(destination, journeyPins, "alight") ? (
          <Marker
            position={toTuple(destination)}
            icon={endpointIcon("終點", "#0F172A")}
            interactive={false}
          />
        ) : null}
      </Pane>
    </MapContainer>
  );
}

function LiveLocation({ fix }: { fix: LiveFix }) {
  const [circle, dot] = liveLocationLayers(fix);
  return (
    <Pane name="user-location" style={{ zIndex: 640 }}>
      <Circle
        center={toTuple(circle.center)}
        radius={circle.radiusMeters}
        pathOptions={{
          color: circle.color,
          weight: circle.weight,
          fillColor: circle.fillColor,
          fillOpacity: circle.fillOpacity,
          opacity: circle.opacity,
        }}
        interactive={false}
      />
      <CircleMarker
        center={toTuple(dot.center)}
        radius={dot.radiusPx}
        pathOptions={{
          color: dot.color,
          weight: dot.weight,
          fillColor: dot.fillColor,
          fillOpacity: dot.fillOpacity,
        }}
        interactive={false}
      />
    </Pane>
  );
}

function endpointIcon(label: string, color: string): L.DivIcon {
  return L.divIcon({
    className: "endpoint-pin",
    html: `<span class="endpoint-dot" style="background:${color}"></span><span class="endpoint-name">${label}</span>`,
    iconSize: [64, 28],
    iconAnchor: [8, 0],
  });
}
