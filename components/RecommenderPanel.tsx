"use client";

import { AQI_COLORS, THERMAL_META } from "@/lib/colors";
import type { AqiCategory } from "@/lib/calibration";
import { fmtDuration, fmtKm, fmtMinuteOfDay } from "@/lib/format";
import { PROFILES, RUNNING_VENTILATION_M3_PER_MIN, type Recommendation, type RunnerProfile } from "@/lib/recommender";

export interface RecommenderInputs {
  targetKm: number;
  profile: RunnerProfile;
  preferredTime: string;
  paceMinPerKm: number;
}

interface Props {
  inputs: RecommenderInputs;
  onChange: (next: RecommenderInputs) => void;
  result: Recommendation;
  selected: number | null;
  onSelect: (i: number | null) => void;
}

const LETTERS = ["A", "B", "C"];
const AQI_ORDER: AqiCategory[] = ["GOOD", "MODERATE", "USG", "UNHEALTHY", "VERY_UNHEALTHY", "HAZARDOUS"];

export default function RecommenderPanel({ inputs, onChange, result, selected, onSelect }: Props) {
  const set = <K extends keyof RecommenderInputs>(k: K, v: RecommenderInputs[K]) => onChange({ ...inputs, [k]: v });
  const cov = result.timeFilter.coverage;

  return (
    <section className="flex flex-col gap-4">
      <form className="grid grid-cols-2 gap-3 rounded-lg bg-white p-4 shadow-sm" onSubmit={(e) => e.preventDefault()}>
        <h2 className="col-span-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Plan a run</h2>

        <label className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="font-medium">Target distance</span>
          <div className="flex items-center gap-2">
            {[3, 5, 10].map((km) => (
              <button
                key={km}
                type="button"
                onClick={() => set("targetKm", km)}
                className={`rounded-md border px-3 py-1 text-sm ${inputs.targetKm === km ? "border-blue-800 bg-blue-800 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`}
              >
                {km} km
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={42}
              step={0.5}
              value={inputs.targetKm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 1 && v <= 42) set("targetKm", v);
              }}
              className="w-20 rounded-md border border-slate-300 px-2 py-1"
              aria-label="Target distance in km"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Runner profile</span>
          <select
            value={inputs.profile}
            onChange={(e) => set("profile", e.target.value as RunnerProfile)}
            className="rounded-md border border-slate-300 px-2 py-1"
          >
            {(Object.keys(PROFILES) as RunnerProfile[]).map((p) => (
              <option key={p} value={p}>
                {PROFILES[p].label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Preferred start (WIB)</span>
          <input
            type="time"
            value={inputs.preferredTime}
            onChange={(e) => e.target.value && set("preferredTime", e.target.value)}
            className="rounded-md border border-slate-300 px-2 py-1"
          />
        </label>

        <label className="col-span-2 flex flex-col gap-1 text-sm">
          <span className="font-medium">
            Pace: {Math.floor(inputs.paceMinPerKm)}:{String(Math.round((inputs.paceMinPerKm % 1) * 60)).padStart(2, "0")} min/km
          </span>
          <input
            type="range"
            min={4}
            max={10}
            step={0.25}
            value={inputs.paceMinPerKm}
            onChange={(e) => set("paceMinPerKm", Number(e.target.value))}
          />
        </label>

        <p className="col-span-2 text-xs text-slate-500">
          Data covers {fmtMinuteOfDay(cov.fromMin)}–{fmtMinuteOfDay(cov.toMin)} WIB.{" "}
          {result.timeFilter.matched
            ? `Using ${result.timeFilter.points.length} readings within 90 min of ${inputs.preferredTime}.`
            : ""}
        </p>
      </form>

      {result.notes.map((n) => (
        <p key={n} className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
          {n}
        </p>
      ))}

      {result.routes.length === 0 && <p className="text-sm text-slate-500">No routes available.</p>}

      <ol className="flex flex-col gap-3">
        {result.routes.map((r, i) => {
          const m = r.metrics;
          const aqi = AQI_COLORS[m.aqi];
          const heat = THERMAL_META[m.thermal];
          const active = selected === i;
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(active ? null : i)}
                className={`w-full rounded-lg bg-white p-4 text-left shadow-sm ring-2 transition ${active ? "ring-blue-800" : "ring-transparent hover:ring-slate-300"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase text-slate-500">Route {LETTERS[i]}</div>
                    <div className="font-semibold">{r.description}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-2xl font-bold tabular-nums">{m.score.toFixed(0)}</div>
                    <div className="text-[10px] uppercase text-slate-500">runner score</div>
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Distance</dt>
                    <dd className="font-semibold tabular-nums">{fmtKm(m.totalM)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Duration</dt>
                    <dd className="font-semibold tabular-nums">{fmtDuration(m.durationMin)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Hotspots</dt>
                    <dd className={`font-semibold tabular-nums ${m.hotspotCells ? "text-red-700" : ""}`}>{m.hotspotCells}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Mean PM2.5</dt>
                    <dd className="font-semibold tabular-nums">{m.meanPm25.toFixed(1)} µg/m³</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Peak PM2.5</dt>
                    <dd className="font-semibold tabular-nums">{m.maxPm25.toFixed(1)} µg/m³</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500" title={`Mean PM2.5 × ${RUNNING_VENTILATION_M3_PER_MIN} m³/min × duration`}>
                      Inhaled dose
                    </dt>
                    <dd className="font-semibold tabular-nums">{m.inhaledUg.toFixed(0)} µg</dd>
                  </div>
                </dl>

                <div className="mt-3 flex h-2 overflow-hidden rounded-full" title="Share of distance per AQI category">
                  {AQI_ORDER.filter((c) => m.aqiShare[c]).map((c) => (
                    <div key={c} style={{ width: `${(m.aqiShare[c] ?? 0) * 100}%`, background: AQI_COLORS[c].bg }} />
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="rounded px-2 py-0.5 font-medium" style={{ background: aqi.bg, color: aqi.fg }}>
                    AQI {aqi.label}
                  </span>
                  <span className="rounded px-2 py-0.5 font-medium" style={{ background: heat.bg, color: heat.fg }}>
                    Heat: {heat.label} (max {m.maxHeatIndex.toFixed(1)} °C)
                  </span>
                </div>
                {m.thermal !== "SAFE" && <p className="mt-2 text-xs text-slate-600">{heat.advice}</p>}
                <p className="mt-2 text-xs text-slate-700">{result.comparisons[i]}</p>
              </button>
            </li>
          );
        })}
      </ol>
      {result.routes.length > 0 && (
        <p className="text-xs text-slate-500">
          Ranked from {result.candidatesEvaluated} candidate routes. Dose assumes {RUNNING_VENTILATION_M3_PER_MIN} m³/min
          ventilation (US EPA Exposure Factors Handbook, high intensity).
        </p>
      )}
    </section>
  );
}
