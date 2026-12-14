"use client";

import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import { haversineM, type LatLng } from "@/lib/geo";

export interface MapSegment {
  key: string;
  positions: LatLng[];
  color: string;
}

export interface MapCanvasProps {
  theme: "light" | "dark";
  route?: LatLng[];
  /** "gradient" = blue→green recommended route, "outline" = thin guide over a data layer. */
  routeStyle?: "gradient" | "outline" | "remaining";
  done?: LatLng[];
  segments?: MapSegment[];
  hotspots?: { key: string; center: LatLng }[];
  hotspotLabel?: string;
  user?: LatLng | null;
  interactive?: boolean;
  /** Extra space kept clear of the route when fitting, px: [left, top] and [right, bottom]. */
  padTopLeft?: [number, number];
  padBottomRight?: [number, number];
  /** Increment to fly to the user's position (falls back to the route on error). */
  locateKey?: number;
  onLocateError?: () => void;
}

// CARTO basemaps now need an API key; OSM tiles are restyled in CSS (.map-light / .map-dark) instead.
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const icon = (cls: string, html: string, anchor: [number, number] = [12, 12]) =>
  L.divIcon({ className: "", html: `<div class="pin ${cls}">${html}</div>`, iconSize: [24, 24], iconAnchor: anchor });
const START = icon("pin-s", "S");
const FINISH = icon("pin-f", "F");
// Start and finish share a spot on loops: place them side by side.
const START_SIDE = icon("pin-s", "S", [24, 12]);
const FINISH_SIDE = icon("pin-f", "F", [0, 12]);
const HOT = icon("pin-hot", "!", [11, 11]);
const USER = icon("pin-user", "", [9, 9]);

function lerpColor(a: number[], b: number[], f: number) {
  return `rgb(${a.map((x, i) => Math.round(x + f * (b[i] - x))).join(",")})`;
}

function Fit({ route, tl, br }: { route?: LatLng[]; tl: [number, number]; br: [number, number] }) {
  const map = useMap();
  const key = `${route?.length}:${route?.[0]}:${tl}:${br}`;
  useEffect(() => {
    if (route && route.length > 1) {
      map.fitBounds(L.latLngBounds(route), { paddingTopLeft: tl, paddingBottomRight: br, maxZoom: 17 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

function Locate({ locateKey, onFound, onError }: { locateKey?: number; onFound: (p: LatLng) => void; onError?: () => void }) {
  const map = useMap();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const found = (e: L.LocationEvent) => onFound([e.latlng.lat, e.latlng.lng]);
    const error = () => onError?.();
    map.once("locationfound", found).once("locationerror", error);
    map.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true, timeout: 10_000 });
    return () => {
      map.off("locationfound", found).off("locationerror", error);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, locateKey]);
  return null;
}

export default function MapCanvas({
  theme,
  route,
  routeStyle = "gradient",
  done,
  segments,
  hotspots,
  hotspotLabel,
  user,
  interactive = true,
  padTopLeft = [24, 24],
  padBottomRight = [24, 24],
  locateKey,
  onLocateError,
}: MapCanvasProps) {
  const located = useRef<L.Marker>(null);

  const gradient = useMemo(() => {
    if (!route || routeStyle !== "gradient") return [];
    const n = route.length - 1;
    return route.slice(1).map((p, i) => ({
      positions: [route[i], p] as LatLng[],
      // Blue at the start, green at the far point: the return leg of an out-and-back repaints the same colours.
      color: lerpColor([37, 99, 235], [16, 185, 129], n > 1 ? 1 - Math.abs(1 - (2 * i) / (n - 1)) : 0),
    }));
  }, [route, routeStyle]);

  const loop = route && route.length > 1 && haversineM(route[0], route[route.length - 1]) < 30;
  const dark = theme === "dark";

  return (
    <MapContainer
      center={[-7.05, 110.439]}
      zoom={15}
      className={`h-full w-full ${dark ? "map-dark" : "map-light"}`}
      preferCanvas
      zoomControl={false}
      attributionControl={false}
      dragging={interactive}
      touchZoom={interactive}
      doubleClickZoom={interactive}
      scrollWheelZoom={interactive}
      boxZoom={interactive}
      keyboard={interactive}
    >
      <TileLayer url={TILES} maxZoom={19} crossOrigin="anonymous" />
      <Fit route={route} tl={padTopLeft} br={padBottomRight} />
      <Locate
        locateKey={locateKey}
        onFound={(p) => located.current?.setLatLng(p).setOpacity(1)}
        onError={() => {
          onLocateError?.();
        }}
      />

      {segments?.map((s) => (
        <Polyline key={s.key} positions={s.positions} pathOptions={{ color: s.color, weight: 5, opacity: 0.9, lineCap: "round" }} />
      ))}

      {route && routeStyle === "gradient" && (
        <>
          <Polyline positions={route} pathOptions={{ color: "#ffffff", weight: 11, opacity: 0.9 }} />
          {gradient.map((g, i) => (
            <Polyline key={i} positions={g.positions} pathOptions={{ color: g.color, weight: 6, lineCap: "round", lineJoin: "round" }} />
          ))}
        </>
      )}
      {route && routeStyle === "outline" && (
        <Polyline positions={route} pathOptions={{ color: "#0f172a", weight: 3, opacity: 0.8, dashArray: "6 6" }} />
      )}
      {route && routeStyle === "remaining" && (
        <Polyline positions={route} pathOptions={{ color: "#60a5fa", weight: 6, opacity: 0.85, lineCap: "round", lineJoin: "round" }} />
      )}
      {done && done.length > 1 && (
        <Polyline positions={done} pathOptions={{ color: "#34d399", weight: 7, lineCap: "round", lineJoin: "round" }} />
      )}

      {route && route.length > 1 && (
        <>
          <Marker position={route[0]} icon={loop ? START_SIDE : START} keyboard={false} />
          <Marker position={route[route.length - 1]} icon={loop ? FINISH_SIDE : FINISH} keyboard={false} />
        </>
      )}

      {hotspots?.map((h, i) => (
        <Marker key={h.key} position={h.center} icon={HOT} keyboard={false}>
          {hotspotLabel && i === 0 && (
            <Tooltip permanent direction="right" offset={[12, 0]} className="tip-warning">
              {hotspotLabel}
            </Tooltip>
          )}
        </Marker>
      ))}

      {user && <Marker position={user} icon={USER} keyboard={false} zIndexOffset={1000} />}
      {/* Position from the "Pusatkan lokasi saya" button; hidden until found. */}
      <Marker ref={located} position={[0, 0]} icon={USER} opacity={0} keyboard={false} interactive={false} />
    </MapContainer>
  );
}
