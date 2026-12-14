"use client";

import dynamic from "next/dynamic";
import { useDeferredValue, useMemo, useState } from "react";
import AuditPanel from "./AuditPanel";
import RecommenderPanel, { type RecommenderInputs } from "./RecommenderPanel";
import TelemetryInspector from "./TelemetryInspector";
import { MODE_META, type MapMode } from "@/lib/colors";
import { buildRouteGraph, clusterHotspots, findHotspots } from "@/lib/dataProcessor";
import { fmtDate, fmtKm, fmtTime } from "@/lib/format";
import { recommendRoutes } from "@/lib/recommender";
import type { ProcessedDataset, ProcessedPoint } from "@/lib/types";

// Leaflet touches `window` on import, so the map only renders on the client.
const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-slate-500">Loading map…</div>,
});

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export default function Dashboard({ dataset }: { dataset: ProcessedDataset }) {
  const [mode, setMode] = useState<MapMode>("pm25");
  const [showGrid, setShowGrid] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [hoverPoint, setHoverPoint] = useState<ProcessedPoint | null>(null);
  const [traceId, setTraceId] = useState(dataset.traces[0]?.id ?? "");
  const [inputs, setInputs] = useState<RecommenderInputs>({
    targetKm: 5,
    profile: "general",
    preferredTime: "06:00",
    paceMinPerKm: 6.5,
  });
  const deferredInputs = useDeferredValue(inputs);

  const fullGraph = useMemo(() => buildRouteGraph(dataset.points, dataset.gridOrigin, dataset.cellSizeM), [dataset]);
  const hotspots = useMemo(() => clusterHotspots(findHotspots(dataset.points, fullGraph)), [dataset, fullGraph]);
  const recommendation = useMemo(
    () =>
      recommendRoutes(dataset, {
        targetKm: deferredInputs.targetKm,
        profile: deferredInputs.profile,
        preferredMin: toMinutes(deferredInputs.preferredTime),
        paceMinPerKm: deferredInputs.paceMinPerKm,
      }),
    [dataset, deferredInputs],
  );

  const trace = dataset.traces.find((t) => t.id === traceId) ?? dataset.traces[0];
  const tracePoints = useMemo(() => dataset.points.filter((p) => p.traceId === trace?.id), [dataset, trace]);
  const totalM = dataset.traces.reduce((s, t) => s + t.distanceM, 0);
  const first = dataset.traces[0];
  const last = dataset.traces[dataset.traces.length - 1];

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-4 p-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{first?.trackName ?? "Survey"} · Route Recommender</h1>
          <p className="text-sm text-slate-600">
            {fmtDate(first.startT)}, {fmtTime(first.startT)}–{fmtTime(last.endT)} WIB · {dataset.traces.length} trace
            {dataset.traces.length > 1 ? "s" : ""} from {dataset.audit.sessions} sessions · {dataset.points.length} readings ·{" "}
            {fmtKm(totalM, 1)} surveyed ({first.surveyMode})
          </p>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white" role="radiogroup" aria-label="Map layer">
              {(Object.keys(MODE_META) as MapMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={`px-3 py-1.5 text-sm ${mode === m ? "bg-slate-900 text-white" : "hover:bg-slate-50"}`}
                >
                  {MODE_META[m].label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
              {dataset.cellSizeM} m hex grid
            </label>
            {selected !== null && (
              <button type="button" onClick={() => setSelected(null)} className="text-sm text-blue-800 underline">
                Clear route
              </button>
            )}
          </div>

          <div className="relative h-[560px] overflow-hidden rounded-lg shadow-sm xl:h-[680px]">
            <RouteMap
              points={dataset.points}
              graph={fullGraph}
              hotspots={hotspots}
              mode={mode}
              showGrid={showGrid}
              routes={recommendation.routes}
              selectedRoute={selected}
              hoverPoint={hoverPoint}
            />
            <Legend mode={mode} zones={hotspots.length} cells={hotspots.reduce((s, h) => s + h.cells, 0)} />
          </div>
        </div>

        <aside>
          <RecommenderPanel
            inputs={inputs}
            onChange={(next) => {
              setInputs(next);
              setSelected(null);
            }}
            result={recommendation}
            selected={selected}
            onSelect={setSelected}
          />
        </aside>
      </div>

      {dataset.traces.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          Trace
          <select value={trace?.id} onChange={(e) => setTraceId(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1">
            {dataset.traces.map((t) => (
              <option key={t.id} value={t.id}>
                {t.id}
              </option>
            ))}
          </select>
        </label>
      )}
      {trace && <TelemetryInspector trace={trace} points={tracePoints} onHover={setHoverPoint} />}
      <AuditPanel audit={dataset.audit} />
    </main>
  );
}

function Legend({ mode, zones, cells }: { mode: MapMode; zones: number; cells: number }) {
  const meta = MODE_META[mode];
  const stops = meta.stops;
  const lo = stops[0][0];
  const hi = stops[stops.length - 1][0];
  const gradient = stops.map(([v, c]) => `${c} ${((v - lo) / (hi - lo)) * 100}%`).join(", ");
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-[1000] w-64 rounded-md bg-white/95 p-2 text-xs shadow">
      <div className="mb-1 font-semibold">
        {meta.label} ({meta.unit})
      </div>
      <div className="h-2.5 rounded" style={{ background: `linear-gradient(to right, ${gradient})` }} />
      <div className="mt-0.5 flex justify-between tabular-nums text-slate-600">
        {stops.map(([v]) => (
          <span key={v}>{v}</span>
        ))}
      </div>
      {zones > 0 && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-700 text-[10px] font-bold text-white">!</span>
          {zones} hotspot zone{zones > 1 ? "s" : ""}, {cells} cells (raw PM2.5 &gt; 60 µg/m³)
        </div>
      )}
    </div>
  );
}
