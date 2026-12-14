"use client";

import { useMemo } from "react";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtTime } from "@/lib/format";
import type { ProcessedPoint, Trace } from "@/lib/types";

interface Props {
  trace: Trace;
  points: ProcessedPoint[];
  onHover: (p: ProcessedPoint | null) => void;
}

const SERIES = [
  { key: "pm25Cal", label: "PM2.5 calibrated" },
  { key: "pm25Raw", label: "PM2.5 raw" },
  { key: "rhPct", label: "RH" },
  { key: "heatIndexC", label: "Heat index" },
  { key: "speedKmh", label: "Speed" },
] as const;

function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
}

export default function TelemetryInspector({ trace, points, onHover }: Props) {
  const data = useMemo(
    () =>
      points.map((p) => ({
        km: +(p.distM / 1000).toFixed(3),
        time: fmtTime(p.t),
        pm25Cal: +p.pm25Cal.toFixed(1),
        pm25Device: p.pm25Device,
        pm25Raw: p.pm25Raw,
        rhPct: p.rhPct,
        heatIndexC: p.heatIndexC,
        tempC: p.tempC,
        speedKmh: p.speedKmh,
        imputed: p.envImputed,
      })),
    [points],
  );

  const corr = useMemo(() => {
    const cols = SERIES.map((s) => points.map((p) => p[s.key]));
    return cols.map((a) => cols.map((b) => pearson(a, b)));
  }, [points]);

  const imputedFrom = data.find((d) => d.imputed)?.km;
  const imputedTo = [...data].reverse().find((d) => d.imputed)?.km;

  const handleMove = (state: { activeTooltipIndex?: number | string | null }) => {
    const i = Number(state?.activeTooltipIndex);
    onHover(Number.isInteger(i) && points[i] ? points[i] : null);
  };

  const common = {
    data,
    syncId: "telemetry",
    margin: { top: 8, right: 16, bottom: 0, left: 0 },
    onMouseMove: handleMove,
    onMouseLeave: () => onHover(null),
  };

  const xAxis = <XAxis dataKey="km" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => `${v} km`} fontSize={11} />;
  const tooltip = (
    <Tooltip
      labelFormatter={(_, payload) => {
        const d = payload?.[0]?.payload as (typeof data)[number] | undefined;
        return d ? `${d.km.toFixed(2)} km · ${d.time} WIB${d.imputed ? " · RH/heat filled" : ""}` : "";
      }}
      contentStyle={{ fontSize: 12 }}
    />
  );
  const imputedMarks =
    imputedFrom !== undefined ? (
      <>
        <ReferenceLine x={imputedFrom} stroke="#94a3b8" strokeDasharray="3 3" />
        <ReferenceLine x={imputedTo} stroke="#94a3b8" strokeDasharray="3 3" label={{ value: "RH filled", fontSize: 10, position: "insideTopRight" }} />
      </>
    ) : null;

  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Telemetry inspector</h2>
        <span className="text-xs text-slate-500">
          {trace.id} · {trace.pointCount} readings · {(trace.distanceM / 1000).toFixed(2)} km · hover a chart to locate it on the map
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="PM2.5 (µg/m³): EPA-calibrated vs device-corrected vs raw">
          <LineChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            {xAxis}
            <YAxis fontSize={11} width={36} />
            {tooltip}
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine y={12} stroke="#ca8a04" strokeDasharray="4 4" />
            <ReferenceLine y={35.4} stroke="#ea580c" strokeDasharray="4 4" />
            <Line dataKey="pm25Raw" name="raw" stroke="#94a3b8" dot={false} strokeWidth={1} isAnimationActive={false} />
            <Line dataKey="pm25Device" name="device" stroke="#a855f7" dot={false} strokeWidth={1} isAnimationActive={false} />
            <Line dataKey="pm25Cal" name="calibrated" stroke="#dc2626" dot={false} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ChartBox>

        <ChartBox title="Heat index and air temperature (°C)">
          <LineChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            {xAxis}
            <YAxis fontSize={11} width={36} domain={["auto", "auto"]} />
            {tooltip}
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <ReferenceLine y={32.2} stroke="#ea580c" strokeDasharray="4 4" label={{ value: "extreme caution", fontSize: 10, position: "insideTopLeft" }} />
            {imputedMarks}
            <Line dataKey="heatIndexC" name="heat index" stroke="#ea580c" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line dataKey="tempC" name="temperature" stroke="#0ea5e9" dot={false} strokeWidth={1} isAnimationActive={false} connectNulls />
          </LineChart>
        </ChartBox>

        <ChartBox title="Relative humidity (%)">
          <LineChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            {xAxis}
            <YAxis fontSize={11} width={36} domain={["auto", 100]} />
            {tooltip}
            {imputedMarks}
            <Line dataKey="rhPct" name="RH" stroke="#2563eb" dot={false} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ChartBox>

        <ChartBox title="Survey speed (km/h)">
          <LineChart {...common}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            {xAxis}
            <YAxis fontSize={11} width={36} />
            {tooltip}
            <Line dataKey="speedKmh" name="speed" stroke="#16a34a" dot={false} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ChartBox>
      </div>

      <div className="mt-4 overflow-x-auto">
        <h3 className="mb-1 text-xs font-semibold text-slate-600">Pearson correlation along the trace (n = {points.length})</h3>
        <table className="text-xs tabular-nums">
          <thead>
            <tr>
              <th />
              {SERIES.map((s) => (
                <th key={s.key} className="px-2 py-1 font-medium text-slate-600">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SERIES.map((row, i) => (
              <tr key={row.key}>
                <th className="px-2 py-1 text-left font-medium text-slate-600">{row.label}</th>
                {corr[i].map((r, j) => (
                  <td
                    key={j}
                    className="px-2 py-1 text-center"
                    style={{ background: r >= 0 ? `rgba(220,38,38,${Math.abs(r) * 0.5})` : `rgba(37,99,235,${Math.abs(r) * 0.5})` }}
                  >
                    {r.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-slate-500">
          The track has no elevation data, so profiles use distance along the merged trace.
        </p>
      </div>
    </section>
  );
}

function ChartBox({ title, children }: { title: string; children: React.ReactElement }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold text-slate-600">{title}</h3>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
