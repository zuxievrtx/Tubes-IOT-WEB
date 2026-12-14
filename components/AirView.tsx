"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Icon, Pill, TONE } from "./ui";
import { AQI_CATEGORIES } from "@/lib/calibration";
import { fmtDate, fmtTime } from "@/lib/format";
import { AQI_ID, type Tone } from "@/lib/insights";
import type { ProcessedDataset } from "@/lib/types";

const AXIS = { fontSize: 11, fill: "#475569" };

export default function AirView({ dataset, status }: { dataset: ProcessedDataset; status: { label: string; tone: Tone; pm: number } }) {
  const { points, audit } = dataset;
  const series = useMemo(
    () => points.map((p) => ({ t: p.t, pm: +p.pm25Cal.toFixed(1), hi: +p.heatIndexC.toFixed(1) })),
    [points],
  );
  const temps = points.flatMap((p) => (p.tempC === null ? [] : [p.tempC]));
  const meanHi = points.reduce((s, p) => s + p.heatIndexC, 0) / points.length;
  const deviceGood = audit.aqiDevice.GOOD ?? 0;
  const cats = AQI_CATEGORIES.filter((c) => audit.aqiRecalibrated[c] > 0);
  const first = dataset.traces[0];
  const last = dataset.traces[dataset.traces.length - 1];

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-card-gap overflow-y-auto [&>*]:shrink-0 p-page-margin">
      <header>
        <h1 className="text-headline-lg text-light-on-surface">Pantau Udara</h1>
        <p className="text-body-md text-light-on-surface-variant">
          Pengukuran sensor {fmtDate(first.startT)}, {fmtTime(first.startT).slice(0, 5)}–{fmtTime(last.endT).slice(0, 5)} WIB
        </p>
      </header>

      <section className="grid grid-cols-3 gap-gutter-sm">
        <Tile label="PM2.5 rata-rata" value={status.pm.toFixed(1)} unit="µg/m³" tone={status.tone} />
        <Tile label="Suhu rata-rata" value={temps.length ? (temps.reduce((s, t) => s + t, 0) / temps.length).toFixed(1) : "–"} unit="°C" />
        <Tile label="Terasa seperti" value={meanHi.toFixed(1)} unit="°C" />
      </section>

      <ChartCard title="PM2.5 terkalibrasi sepanjang survei" note="Garis putus-putus: batas udara Baik (12 µg/m³).">
        <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => fmtTime(t).slice(0, 5)} tick={AXIS} stroke="#cbd5e1" minTickGap={32} />
          <YAxis tick={AXIS} stroke="#cbd5e1" width={44} />
          <ReferenceLine y={12} stroke="#065f46" strokeDasharray="4 4" />
          <Tooltip labelFormatter={(t) => `${fmtTime(Number(t))} WIB`} formatter={(v) => [`${v} µg/m³`, "PM2.5"]} />
          <Line type="monotone" dataKey="pm" stroke="#2563eb" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ChartCard>

      <ChartCard title="Heat index (suhu terasa)" note="Di atas 26.7°C: waspada kelelahan saat berlari lama.">
        <LineChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => fmtTime(t).slice(0, 5)} tick={AXIS} stroke="#cbd5e1" minTickGap={32} />
          <YAxis tick={AXIS} stroke="#cbd5e1" width={44} domain={["dataMin - 1", "dataMax + 1"]} tickFormatter={(v) => Math.round(v).toString()} />
          <ReferenceLine y={26.7} stroke="#92400e" strokeDasharray="4 4" />
          <Tooltip labelFormatter={(t) => `${fmtTime(Number(t))} WIB`} formatter={(v) => [`${v}°C`, "Heat index"]} />
          <Line type="monotone" dataKey="hi" stroke="#2563eb" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ChartCard>

      <section className="flex flex-col gap-card-gap rounded-lg border border-outline-variant bg-light-surface p-page-margin">
        <h2 className="text-title-md text-light-on-surface">Kategori udara setelah kalibrasi</h2>
        <ul className="flex flex-col gap-gutter-sm">
          {cats.map((c) => {
            const n = audit.aqiRecalibrated[c];
            const pct = Math.round((n / points.length) * 100);
            return (
              <li key={c} className="flex items-center gap-gutter-sm">
                <Pill tone={AQI_ID[c].tone} className="w-28 shrink-0">
                  {AQI_ID[c].label}
                </Pill>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-light-surface-variant" aria-hidden="true">
                  <div className={`h-full rounded-full ${TONE[AQI_ID[c].tone].bar}`} style={{ width: `${pct}%` }} />
                </div>
                <span className="w-16 text-right text-label-sm text-light-on-surface tabular-nums">
                  {pct}% <span className="sr-only">({n} titik)</span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="flex items-start gap-gutter-sm rounded-md bg-primary-container p-card-gap text-body-md text-on-primary-container">
          <Icon name="info" className="text-primary" />
          <span>
            Koreksi bawaan sensor menandai {Math.round((deviceGood / points.length) * 100)}% titik sebagai &quot;Baik&quot; karena membuang{" "}
            {audit.deviceCorrectionRemovedPct.min.toFixed(0)}–{audit.deviceCorrectionRemovedPct.max.toFixed(0)}% nilai PM2.5. Dengan rumus US EPA,
            hanya {Math.round((audit.aqiRecalibrated.GOOD / points.length) * 100)}% yang benar-benar Baik.
          </span>
        </p>
      </section>

      <a href="/analis" className="inline-flex items-center justify-center gap-gutter-xs py-gutter-sm text-label-lg text-primary hover:underline">
        Lihat audit data teknis
        <Icon name="chevron_right" />
      </a>
    </main>
  );
}

function Tile({ label, value, unit, tone }: { label: string; value: string; unit: string; tone?: Tone }) {
  return (
    <div className={`flex flex-col gap-gutter-xs rounded-lg border border-outline-variant p-card-gap ${tone ? TONE[tone].badge : "bg-light-surface"}`}>
      <span className="text-caption">{label}</span>
      <span className="text-headline-lg tabular-nums">
        {value}
        <span className="ml-gutter-xs text-caption">{unit}</span>
      </span>
    </div>
  );
}

function ChartCard({ title, note, children }: { title: string; note: string; children: React.ReactElement }) {
  return (
    <section className="flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-light-surface p-page-margin">
      <h2 className="text-title-md text-light-on-surface">{title}</h2>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
      <p className="text-caption text-light-on-surface-variant">{note}</p>
    </section>
  );
}
