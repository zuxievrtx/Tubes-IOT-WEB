import { AQI_COLORS } from "@/lib/colors";
import type { AqiCategory } from "@/lib/calibration";
import type { AuditReport } from "@/lib/types";

const ORDER: AqiCategory[] = ["GOOD", "MODERATE", "USG", "UNHEALTHY", "VERY_UNHEALTHY", "HAZARDOUS"];

function DistBar({ label, counts, total }: { label: string; counts: Record<string, number>; total: number }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{label}</div>
      <div className="flex h-5 overflow-hidden rounded">
        {ORDER.filter((c) => counts[c]).map((c) => (
          <div
            key={c}
            className="flex items-center justify-center text-[10px] font-semibold"
            style={{ width: `${(counts[c] / total) * 100}%`, background: AQI_COLORS[c].bg, color: AQI_COLORS[c].fg }}
            title={`${c}: ${counts[c]}`}
          >
            {counts[c] / total > 0.06 ? `${c} ${counts[c]}` : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AuditPanel({ audit }: { audit: AuditReport }) {
  const total = Object.values(audit.aqiRecalibrated).reduce((a, b) => a + b, 0);
  return (
    <section className="rounded-lg bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Ingestion audit</h2>
      <div className="space-y-3">
        <DistBar label="AQI as recorded by the device" counts={audit.aqiDevice} total={total} />
        <DistBar label="AQI after US EPA recalibration" counts={audit.aqiRecalibrated} total={total} />
      </div>
      <ul className="mt-3 space-y-1 text-xs text-slate-700">
        <li>
          The device humidity correction removed {audit.deviceCorrectionRemovedPct.min.toFixed(0)}–
          {audit.deviceCorrectionRemovedPct.max.toFixed(0)}% of raw PM2.5. Mean PM2.5 goes from{" "}
          {audit.pm25Device.mean.toFixed(1)} (device) to {audit.pm25Cal.mean.toFixed(1)} µg/m³ (calibrated), peak{" "}
          {audit.pm25Cal.max.toFixed(1)} µg/m³.
        </li>
        <li>
          {audit.envImputedPoints} readings had no RH or heat index (sensor dropout) and borrowed them from the nearest valid
          reading within 2 minutes, so they can still be calibrated.
        </li>
        {audit.joins.map((j) => (
          <li key={j.toSession}>
            Sessions <code>{j.fromSession}</code> → <code>{j.toSession}</code>: {j.merged ? "merged" : "kept separate"} (
            {j.gapS.toFixed(0)} s gap, {j.distanceM.toFixed(1)} m). {j.reason}.
          </li>
        ))}
        <li>
          {audit.graphEligiblePoints} of {total} readings have accuracy ≤ 5 m and feed the route graph. {audit.hotspotPoints}{" "}
          readings exceed raw PM2.5 60 µg/m³.
        </li>
      </ul>
    </section>
  );
}
