"use client";

import { useEffect, useRef } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
  ZoomControl,
} from "react-leaflet";
import type { LatLngExpression } from "leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import type { GeoPoint, NearbyStop } from "@/lib/types";

import { OPERATOR_COLOR, OPERATOR_LABEL } from "./operators";

const HONG_KONG: LatLngExpression = [22.302, 114.174];

export interface MapJourney {
  id: string;
  paths: GeoPoint[][];
  points: { location: GeoPoint; label: string }[];
}

interface TransitMapProps {
  origin: GeoPoint | null;
  destination: GeoPoint | null;
  stops: readonly NearbyStop[];
  journey: MapJourney | null;
  onPick: (point: GeoPoint) => void;
}

function toTuple(point: GeoPoint): LatLngExpression {
  return [point.lat, point.lng];
}

function MapClick({ onPick }: { onPick: (point: GeoPoint) => void }) {
  useMapEvents({
    click(event) {
      onPick({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
  });
  return null;
}

function Frame({ points }: { points: readonly GeoPoint[] }) {
  const map = useMap();
  const key = points.map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`).join("|");
  const fitted = useRef("");
  useEffect(() => {
    if (fitted.current === key || points.length === 0) {
      return;
    }
    fitted.current = key;
    if (points.length === 1) {
      const only = points[0];
      if (only) {
        map.setView(toTuple(only), 16);
      }
      return;
    }
    map.fitBounds(L.latLngBounds(points.map((point) => toTuple(point))), {
      padding: [36, 36],
      maxZoom: 16,
    });
  }, [key, map, points]);
  return null;
}

export function TransitMap({ origin, destination, stops, journey, onPick }: TransitMapProps) {
  const frame = [
    ...(origin ? [origin] : []),
    ...(destination ? [destination] : []),
    ...(journey?.points.map((point) => point.location) ?? []),
  ];
  return (
    <MapContainer
      center={HONG_KONG}
      zoom={12}
      className="transit-map"
      zoomControl={false}
      attributionControl
      aria-label="Hong Kong transit map"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZoomControl position="topright" />
      <MapClick onPick={onPick} />
      <Frame points={frame} />
      {stops.map((stop) => (
        <CircleMarker
          key={`${stop.operator}:${stop.stopId}`}
          center={toTuple(stop.location)}
          radius={6}
          pathOptions={{
            color: "#ffffff",
            weight: 1,
            fillColor: OPERATOR_COLOR[stop.operator],
            fillOpacity: 0.95,
          }}
          eventHandlers={{
            click: (event) => {
              L.DomEvent.stopPropagation(event.originalEvent);
              onPick(stop.location);
            },
          }}
        >
          <Tooltip>
            {OPERATOR_LABEL[stop.operator]} · {stop.name.en || stop.name.tc}
          </Tooltip>
        </CircleMarker>
      ))}
      {journey?.paths.map((path, index) => (
        <Polyline
          key={`${journey.id}:${index}`}
          positions={path.map((point) => toTuple(point))}
          pathOptions={{ color: "#2563EB", weight: 5, opacity: 0.9 }}
        />
      ))}
      {journey?.points.map((point, index) => (
        <CircleMarker
          key={`${journey.id}:point:${index}`}
          center={toTuple(point.location)}
          radius={7}
          pathOptions={{ color: "#0F172A", weight: 2, fillColor: "#FFFFFF", fillOpacity: 1 }}
        >
          <Tooltip>{point.label}</Tooltip>
        </CircleMarker>
      ))}
      {origin ? (
        <CircleMarker
          center={toTuple(origin)}
          radius={9}
          pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#2563EB", fillOpacity: 1 }}
        >
          <Tooltip>Origin</Tooltip>
        </CircleMarker>
      ) : null}
      {destination ? (
        <CircleMarker
          center={toTuple(destination)}
          radius={9}
          pathOptions={{ color: "#111111", weight: 2, fillColor: "#EA580C", fillOpacity: 1 }}
        >
          <Tooltip>Destination</Tooltip>
        </CircleMarker>
      ) : null}
    </MapContainer>
  );
}
