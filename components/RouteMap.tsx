"use client";

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import { AQI_COLORS, colorFor, type MapMode } from "@/lib/colors";
import { fmtTime } from "@/lib/format";
import type { RouteCandidate } from "@/lib/recommender";
import type { Hotspot, ProcessedPoint, RouteGraph } from "@/lib/types";

export interface RouteMapProps {
  points: ProcessedPoint[];
  graph: RouteGraph;
  hotspots: (Hotspot & { cells: number })[];
  mode: MapMode;
  showGrid: boolean;
  routes: RouteCandidate[];
  selectedRoute: number | null;
  hoverPoint: ProcessedPoint | null;
}

const valueOf = (mode: MapMode, p: { pm25Cal: number; heatIndexC: number; rsi: number }) =>
  mode === "pm25" ? p.pm25Cal : mode === "heat" ? p.heatIndexC : p.rsi;

const hotspotIcon = L.divIcon({ className: "", html: '<div class="hotspot-icon">!</div>', iconSize: [26, 26], iconAnchor: [13, 13] });
const pinIcon = (label: string) =>
  L.divIcon({ className: "", html: `<div class="route-pin">${label}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] });

function FitBounds({ points }: { points: ProcessedPoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 0) return;
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng])), { padding: [24, 24] });
  }, [map, points]);
  return null;
}

function FitRoute({ route }: { route: RouteCandidate | null }) {
  const map = useMap();
  useEffect(() => {
    if (route) map.fitBounds(L.latLngBounds(route.path), { padding: [48, 48], maxZoom: 17 });
  }, [map, route]);
  return null;
}

export default function RouteMap({ points, graph, hotspots, mode, showGrid, routes, selectedRoute, hoverPoint }: RouteMapProps) {
  // One coloured segment per consecutive pair of fixes in the same trace.
  const segments = useMemo(() => {
    const out: { key: string; positions: [number, number][]; color: string; p: ProcessedPoint }[] = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (a.traceId !== b.traceId) continue;
      const v = (valueOf(mode, a) + valueOf(mode, b)) / 2;
      out.push({ key: b.key, positions: [[a.lat, a.lng], [b.lat, b.lng]], color: colorFor(mode, v), p: b });
    }
    return out;
  }, [points, mode]);

  const route = selectedRoute !== null ? (routes[selectedRoute] ?? null) : null;
  const dim = route !== null;

  return (
    <MapContainer center={[-7.05, 110.44]} zoom={15} className="h-full w-full" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      <FitBounds points={points} />
      <FitRoute route={route} />

      {showGrid &&
        Object.values(graph.cells).map((c) => (
          <Polygon
            key={c.id}
            positions={c.polygon}
            pathOptions={{ color: "#334155", weight: 0.5, fillColor: colorFor(mode, valueOf(mode, c)), fillOpacity: 0.55 }}
          >
            <Tooltip sticky>
              <div className="text-xs">
                <div className="font-semibold">Cell {c.id}</div>
                <div>PM2.5 {c.pm25Cal.toFixed(1)} µg/m³ ({c.aqi})</div>
                <div>Heat index {c.heatIndexC.toFixed(1)} °C</div>
                <div>Runner score {c.rsi.toFixed(0)}</div>
                <div>
                  {c.passes} pass{c.passes > 1 ? "es" : ""}, {c.samples} samples
                </div>
              </div>
            </Tooltip>
          </Polygon>
        ))}

      {!showGrid &&
        segments.map((s) => (
          <Polyline key={s.key} positions={s.positions} pathOptions={{ color: s.color, weight: 6, opacity: dim ? 0.3 : 0.95, lineCap: "round" }}>
            <Popup>
              <PointDetails p={s.p} />
            </Popup>
          </Polyline>
        ))}

      {route && (
        <>
          <Polyline positions={route.path} pathOptions={{ color: "#ffffff", weight: 11, opacity: 0.9 }} />
          <Polyline positions={route.path} pathOptions={{ color: "#1e3a8a", weight: 6, opacity: 0.95 }} />
          <Marker position={route.path[0]} icon={pinIcon("S")}>
            <Tooltip>Start / finish</Tooltip>
          </Marker>
          {route.kind !== "loop" && (
            <Marker position={route.path[Math.floor(route.path.length / 2)]} icon={pinIcon("T")}>
              <Tooltip>Turnaround</Tooltip>
            </Marker>
          )}
        </>
      )}

      {hotspots.map((h) => (
        <Marker key={h.cellId} position={h.center} icon={hotspotIcon}>
          <Popup>
            <div className="text-xs">
              <div className="font-semibold text-red-700">Exposure hotspot ({h.cells} cell{h.cells > 1 ? "s" : ""})</div>
              <div>Raw PM2.5 peak {h.maxRaw} µg/m³</div>
              <div>Calibrated {h.maxCal.toFixed(1)} µg/m³</div>
              <div>
                {h.count} reading{h.count > 1 ? "s" : ""} above the raw threshold, first at {fmtTime(h.firstT)} WIB
              </div>
            </div>
          </Popup>
        </Marker>
      ))}

      {hoverPoint && (
        <CircleMarker
          center={[hoverPoint.lat, hoverPoint.lng]}
          radius={9}
          pathOptions={{ color: "#0f172a", weight: 3, fillColor: "#ffffff", fillOpacity: 1 }}
        />
      )}
    </MapContainer>
  );
}

function PointDetails({ p }: { p: ProcessedPoint }) {
  const aqi = AQI_COLORS[p.aqi];
  return (
    <div className="space-y-0.5 text-xs">
      <div className="font-semibold">{fmtTime(p.t)} WIB</div>
      <div>
        PM2.5 calibrated <b>{p.pm25Cal.toFixed(1)}</b> µg/m³{" "}
        <span className="rounded px-1" style={{ background: aqi.bg, color: aqi.fg }}>
          {p.aqi}
        </span>
      </div>
      <div>
        raw {p.pm25Raw} · device {p.pm25Device}
      </div>
      <div>
        Heat index {p.heatIndexC.toFixed(1)} °C · RH {p.rhPct.toFixed(1)}%{p.envImputed ? " (filled)" : ""}
      </div>
      <div>Runner score {p.rsi.toFixed(0)}</div>
      <div>
        {p.speedKmh.toFixed(1)} km/h · ±{p.accuracyM.toFixed(1)} m
      </div>
    </div>
  );
}
